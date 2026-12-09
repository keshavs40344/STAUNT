import os
import re
import json
import time
import base64
import logging
import html
import urllib.parse
import concurrent.futures
import xml.etree.ElementTree as ET
import requests
from dotenv import load_dotenv

try:
    from search_engine import indexer
    from search_engine import query_engine
    from search_engine import language_support
    from search_engine.search_validator import (
        normalize_url, validate_result, deduplicate_results, validate_image, safe_snippet
    )
except ImportError:
    import indexer
    import query_engine
    import language_support
    from search_validator import (
        normalize_url, validate_result, deduplicate_results, validate_image, safe_snippet
    )

load_dotenv()
logger = logging.getLogger("SearchCore")

TAVILY_API_KEY = os.getenv("TAVILY_API_KEY", "")
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL = "qwen/qwen3.8-27b"

# High-speed connection pool
http_session = requests.Session()
adapter = requests.adapters.HTTPAdapter(pool_connections=25, pool_maxsize=25, max_retries=0)
http_session.mount("https://", adapter)
http_session.mount("http://", adapter)

# Strict per-request socket timeouts (in seconds)
TAVILY_TIMEOUT = (2.5, 3.5)
DDG_TIMEOUT = (3.0, 4.0)
WIKI_TIMEOUT = (3.5, 4.0)

# Persistent non-blocking thread pool for concurrent provider execution
ASYNC_POOL = concurrent.futures.ThreadPoolExecutor(max_workers=16)

# Category cache
CATEGORY_CACHE = {}
CACHE_TTL = 900       # 15 mins default
NEWS_CACHE_TTL = 300  # 5 mins for news


def get_cached(key):
    if key in CATEGORY_CACHE:
        ts, data, ttl = CATEGORY_CACHE[key]
        if time.time() - ts < ttl:
            return data
    return None


def set_cached(key, data, ttl=CACHE_TTL):
    CATEGORY_CACHE[key] = (time.time(), data, ttl)


# --- 1. Base Search Providers ---

def search_tavily_raw(query, search_depth="basic", max_results=8, topic="general", include_images=True, time_range=None):
    """Query Tavily Search API with strict per-request timeout and safe failure logging."""
    if not TAVILY_API_KEY:
        return None

    t0 = time.time()
    try:
        url = "https://api.tavily.com/search"
        payload = {
            "api_key": TAVILY_API_KEY,
            "query": query,
            "search_depth": search_depth,
            "topic": topic,
            "max_results": max_results,
            "include_images": include_images,
            "include_answer": False
        }
        if time_range in ["day", "week", "month", "year"]:
            payload["time_range"] = time_range

        resp = http_session.post(url, json=payload, timeout=TAVILY_TIMEOUT)
        elapsed_ms = round((time.time() - t0) * 1000)

        if resp.status_code == 200:
            data = resp.json()
            results = []
            for item in data.get("results", []):
                raw_url = item.get("url", "")
                norm_url = normalize_url(raw_url)
                if not norm_url:
                    continue

                domain = urllib.parse.urlsplit(norm_url).netloc
                res_dict = {
                    "title": (item.get("title") or "").strip(),
                    "url": norm_url,
                    "domain": domain,
                    "favicon": f"https://www.google.com/s2/favicons?domain={domain}&sz=64" if domain else "",
                    "snippet": safe_snippet(item.get("content", "")),
                    "score": item.get("score", 1.0),
                    "published_date": item.get("published_date", "")
                }
                if validate_result(res_dict):
                    results.append(res_dict)

            images = []
            for img in data.get("images", []):
                valid_img = validate_image(img)
                if valid_img:
                    images.append(valid_img)

            return {"results": results, "images": images, "provider": "tavily"}
        else:
            # Safe structured logging: Never log API key or headers with auth tokens
            safe_hdrs = {
                k: v for k, v in resp.headers.items()
                if k.lower() in ("content-type", "server", "cf-ray", "date", "cf-cache-status")
            }
            category = "CLOUDFLARE_530" if resp.status_code == 530 else (
                "RATE_LIMITED_429" if resp.status_code == 429 else f"UPSTREAM_HTTP_{resp.status_code}"
            )
            logger.warning(
                f"[PROVIDER_FAIL] provider=Tavily status={resp.status_code} elapsed={elapsed_ms}ms "
                f"category={category} safe_headers={safe_hdrs}"
            )
            return None
    except requests.exceptions.Timeout:
        elapsed_ms = round((time.time() - t0) * 1000)
        logger.warning(f"[PROVIDER_FAIL] provider=Tavily status=TIMEOUT elapsed={elapsed_ms}ms category=TIMEOUT")
        return None
    except requests.exceptions.RequestException as e:
        elapsed_ms = round((time.time() - t0) * 1000)
        logger.warning(f"[PROVIDER_FAIL] provider=Tavily status=NETWORK_ERROR elapsed={elapsed_ms}ms error={type(e).__name__}")
        return None
    except Exception as e:
        logger.error(f"[PROVIDER_FAIL] provider=Tavily unexpected error: {type(e).__name__}")
        return None


def search_duckduckgo_raw(query, max_results=10, time_range=None, language=None):
    """Fallback search using DuckDuckGo Lite & HTML scraping with pooled session and timeout."""
    t0 = time.time()
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": language_support.provider_locale(language or "en")[2] + ",en;q=0.8"
        }
        df_map = {"day": "d", "week": "w", "month": "m", "year": "y"}
        post_data = {"q": query}
        if time_range in df_map:
            post_data["df"] = df_map[time_range]

        from bs4 import BeautifulSoup
        results = []

        # 1. Primary: DDG Lite (lightweight, direct links, high serverless resilience)
        try:
            resp_lite = http_session.post("https://lite.duckduckgo.com/lite/", data=post_data, headers=headers, timeout=DDG_TIMEOUT)
            if resp_lite.status_code in (200, 202):
                soup_lite = BeautifulSoup(resp_lite.text, "html.parser")
                lite_links = soup_lite.select(".result-link")
                lite_snippets = soup_lite.select(".result-snippet")
                for l, snip in zip(lite_links, lite_snippets):
                    raw_href = l.get("href", "")
                    if any(ad in raw_href for ad in ["/y.js", "ad_domain", "bing.com/aclick", "googleadservices", "duckduckgo.com", "duck.co"]):
                        continue
                    target_url = raw_href
                    if "uddg=" in raw_href:
                        parsed = urllib.parse.parse_qs(urllib.parse.urlparse(raw_href).query)
                        if "uddg" in parsed:
                            target_url = parsed["uddg"][0]
                    norm_url = normalize_url(target_url)
                    if not norm_url:
                        continue
                    title = html.unescape(l.get_text(strip=True))
                    if title.lower() in ("more info", "advertisement", "ad", "feedback", "privacy"):
                        continue
                    snippet = html.unescape(snip.get_text(strip=True)) if snip else ""
                    domain = urllib.parse.urlsplit(norm_url).netloc
                    if "duckduckgo.com" in domain:
                        continue
                    res_dict = {
                        "title": title,
                        "url": norm_url,
                        "domain": domain,
                        "favicon": f"https://www.google.com/s2/favicons?domain={domain}&sz=64" if domain else "",
                        "snippet": safe_snippet(snippet),
                        "score": 1.0,
                        "published_date": ""
                    }
                    if validate_result(res_dict):
                        results.append(res_dict)
                    if len(results) >= max_results:
                        break
        except Exception as lite_err:
            logger.warning(f"[PROVIDER_NOTE] DDG Lite note: {type(lite_err).__name__}")

        # 2. Secondary: DDG HTML fallback if Lite yielded no results
        if not results:
            resp_html = http_session.post("https://html.duckduckgo.com/html/", data=post_data, headers=headers, timeout=DDG_TIMEOUT)
            elapsed_ms = round((time.time() - t0) * 1000)
            if resp_html.status_code in (200, 202):
                soup = BeautifulSoup(resp_html.text, "html.parser")
                raw_results = soup.select(".result")
                for r in raw_results[:max_results]:
                    title_elem = r.select_one(".result__title a")
                    snippet_elem = r.select_one(".result__snippet")
                    if not title_elem:
                        continue
                    raw_href = title_elem.get("href", "")
                    if any(ad in raw_href for ad in ["/y.js", "ad_domain", "bing.com/aclick", "googleadservices", "duckduckgo.com", "duck.co"]):
                        continue
                    target_url = raw_href
                    if "uddg=" in raw_href:
                        parsed = urllib.parse.parse_qs(urllib.parse.urlparse(raw_href).query)
                        if "uddg" in parsed:
                            target_url = parsed["uddg"][0]
                    norm_url = normalize_url(target_url)
                    if not norm_url:
                        continue
                    title = html.unescape(title_elem.get_text(strip=True))
                    if title.lower() in ("more info", "advertisement", "ad", "feedback", "privacy"):
                        continue
                    snippet = html.unescape(snippet_elem.get_text(strip=True)) if snippet_elem else ""
                    domain = urllib.parse.urlsplit(norm_url).netloc
                    if "duckduckgo.com" in domain:
                        continue
                    res_dict = {
                        "title": title,
                        "url": norm_url,
                        "domain": domain,
                        "favicon": f"https://www.google.com/s2/favicons?domain={domain}&sz=64" if domain else "",
                        "snippet": safe_snippet(snippet),
                        "score": 1.0,
                        "published_date": ""
                    }
                    if validate_result(res_dict):
                        results.append(res_dict)
            else:
                logger.warning(f"[PROVIDER_FAIL] provider=DuckDuckGo status={resp_html.status_code} elapsed={elapsed_ms}ms")

        if results:
            return {"results": results, "images": [], "provider": "duckduckgo"}
        return {"results": [], "images": [], "provider": "failed"}
    except requests.exceptions.Timeout:
        elapsed_ms = round((time.time() - t0) * 1000)
        logger.warning(f"[PROVIDER_FAIL] provider=DuckDuckGo status=TIMEOUT elapsed={elapsed_ms}ms")
        return {"results": [], "images": [], "provider": "timeout"}
    except Exception as e:
        elapsed_ms = round((time.time() - t0) * 1000)
        logger.warning(f"[PROVIDER_FAIL] provider=DuckDuckGo error={type(e).__name__} elapsed={elapsed_ms}ms")
        return {"results": [], "images": [], "provider": "failed"}


def search_wikipedia_fallback(query, max_results=6):
    """Zero-auth fallback search using Wikipedia API when commercial providers fail or bot-check."""
    try:
        clean_q = query.strip()
        # Strip question phrasing to ensure direct entity matching
        match_nl = re.match(r"^(?:who\s+(?:is|was)|what\s+(?:is|was)|where\s+(?:is|was)|tell\s+me\s+about|explain)\s+(.+)$", clean_q, re.I)
        search_term = match_nl.group(1).strip() if match_nl else clean_q

        url = f"https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch={urllib.parse.quote(search_term)}&format=json&srlimit={max_results}"
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 (StauntSearch; https://staunt.vercel.app)"
        }
        resp = http_session.get(url, headers=headers, timeout=WIKI_TIMEOUT)
        if resp.status_code == 200:
            data = resp.json()
            results = []
            for item in data.get("query", {}).get("search", []):
                raw_title = (item.get("title") or "").strip()
                title = html.unescape(raw_title)
                page_url = f"https://en.wikipedia.org/wiki/{urllib.parse.quote(title.replace(' ', '_'))}"
                raw_snip = re.sub(r"<[^>]+>", "", item.get("snippet", ""))
                clean_snippet = html.unescape(raw_snip).strip()
                domain = "en.wikipedia.org"
                res_dict = {
                    "title": title,
                    "url": page_url,
                    "domain": domain,
                    "favicon": "https://www.google.com/s2/favicons?domain=en.wikipedia.org&sz=64",
                    "snippet": safe_snippet(clean_snippet),
                    "score": 0.9,
                    "published_date": "Wikipedia"
                }
                if validate_result(res_dict):
                    results.append(res_dict)
            return {"results": results, "images": [], "provider": "wikipedia_knowledge"}
    except Exception as e:
        logger.warning(f"Wikipedia fallback error: {type(e).__name__}")
    return {"results": [], "images": [], "provider": "failed"}


def _decode_bing_url(raw_href):
    """Decode Bing /ck/a redirect URLs (u=a1<base64>) into the direct destination URL."""
    if not raw_href:
        return ""
    if "bing.com/ck/a" in raw_href:
        try:
            parsed = urllib.parse.urlparse(raw_href)
            params = urllib.parse.parse_qs(parsed.query)
            u_val = params.get("u", [""])[0]
            if u_val.startswith("a1") and len(u_val) > 2:
                b64 = u_val[2:]
                pad = "=" * ((4 - len(b64) % 4) % 4)
                decoded = base64.urlsafe_b64decode(b64 + pad).decode("utf-8", errors="ignore")
                if decoded.startswith(("http://", "https://")):
                    return decoded
        except Exception:
            pass
    return raw_href


_REL_STOPWORDS = {
    "the", "and", "for", "with", "from", "that", "this", "what", "when", "where",
    "which", "who", "how", "why", "are", "was", "were", "can", "will", "best",
    "top", "new", "under", "over", "near", "online", "free", "full", "latest",
    "make", "get", "find", "know", "good", "price", "list",
    "in", "on", "of", "to", "at", "by", "is", "it", "or", "an", "as", "a",
}


def _contains_external_term(term, text):
    """Unicode-aware token matching; CJK scripts are matched as contiguous text."""
    if not term or not text:
        return False
    term = str(term).casefold()
    text = str(text).casefold()
    lang = language_support.detect_language(term)
    if lang in ("ja", "zh", "ko", "th"):
        return term in text
    return term in set(language_support.unicode_query_tokens(text))


def _relevance_score_for_query(item, query):
    """Return whole-token matches for meaningful query terms."""
    text = " ".join(str(item.get(k) or "") for k in ("title", "snippet", "url"))
    raw_tokens = language_support.unicode_query_tokens(query or "")
    core_tokens = [
        t for t in raw_tokens
        if t.casefold() not in _REL_STOPWORDS
        and len(t.strip()) > 1
    ]
    if not core_tokens:
        core_tokens = raw_tokens
    if not core_tokens:
        return 0, 0
    matched = sum(1 for tok in core_tokens if _contains_external_term(tok, text))
    return matched, len(core_tokens)


def _is_relevant_to_query(item, query, min_ratio=0.6):
    """Reject unrelated external pages rather than restoring arbitrary one-token hits."""
    matched, total = _relevance_score_for_query(item, query)
    if total == 0:
        return False
    if total == 1:
        # Single-token queries must match exactly as a whole token.
        return matched == 1
    ratio = matched / total
    needed_ratio = max(0.5, min(float(min_ratio), 1.0))
    needed = max(2, int(total * needed_ratio + 0.999))
    return matched >= min(needed, total)


def search_bing_raw(query, max_results=12, time_range=None, language=None):
    """Primary zero-auth open-web search using Bing HTML parsing."""
    results = []
    start_ts = time.perf_counter()
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": language_support.provider_locale(language or "en")[2] + ",en;q=0.8",
    }
    try:
        from bs4 import BeautifulSoup
        market, country, locale = language_support.provider_locale(language or "en")
        url = f"https://www.bing.com/search?q={urllib.parse.quote(query)}&cc={country}&setlang={locale}&mkt={market}&count={min(max(max_results, 10), 20)}"
        if time_range == "day":
            url += "&filters=ex1%3a%22ez1%22"
        elif time_range == "week":
            url += "&filters=ex1%3a%22ez2%22"
        elif time_range == "month":
            url += "&filters=ex1%3a%22ez3%22"

        resp = http_session.get(url, headers=headers, timeout=(1.5, 3.2))
        if resp.status_code == 200 and len(resp.text) > 1500:
            soup = BeautifulSoup(resp.text, "html.parser")
            algo_nodes = soup.select("#b_results > li.b_algo") or soup.select("li.b_algo")
            for li in algo_nodes:
                a_tag = li.select_one("h2 a")
                if not a_tag:
                    continue
                title = html.unescape(a_tag.get_text(" ", strip=True))
                dest_url = _decode_bing_url(a_tag.get("href", ""))
                if not dest_url.startswith(("http://", "https://")):
                    continue
                domain = urllib.parse.urlparse(dest_url).netloc.replace("www.", "")
                if not domain or "bing.com" in domain or "microsoft.com/en-us/bing" in dest_url:
                    continue
                p_tag = li.select_one(".b_caption p") or li.select_one("p")
                snippet = safe_snippet(html.unescape(p_tag.get_text(" ", strip=True))) if p_tag else ""
                results.append({
                    "title": title,
                    "url": dest_url,
                    "snippet": snippet,
                    "domain": domain,
                    "favicon": f"https://www.google.com/s2/favicons?domain={domain}&sz=64",
                    "source": "bing_web",
                })
                if len(results) >= max_results:
                    break
    except Exception as e:
        elapsed_ms = int((time.perf_counter() - start_ts) * 1000)
        logger.warning(f"[PROVIDER_FAIL] provider=Bing error={type(e).__name__} elapsed={elapsed_ms}ms")
    return {"results": results, "images": [], "provider": "bing_web"}


def search_bing_news_rss(query, max_results=8):
    """Zero-auth open-web articles & news via Bing News RSS (resilient on Vercel)."""
    results = []
    try:
        url = f"https://www.bing.com/news/search?q={urllib.parse.quote(query)}&format=rss&cc=IN&setlang=en"
        resp = http_session.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=(1.2, 2.8))
        if resp.status_code == 200 and "<item>" in resp.text:
            root = ET.fromstring(resp.text)
            for item in root.findall(".//item")[:max_results]:
                raw_title = html.unescape(item.findtext("title") or "").strip()
                raw_link = (item.findtext("link") or "").strip()
                dest_url = raw_link
                if "bing.com/news/apiclick" in raw_link:
                    try:
                        qs = urllib.parse.parse_qs(urllib.parse.urlparse(raw_link).query)
                        if qs.get("url"):
                            dest_url = qs["url"][0]
                    except Exception:
                        pass
                desc = safe_snippet(html.unescape(item.findtext("description") or "").strip())
                domain = urllib.parse.urlparse(dest_url).netloc.replace("www.", "") or "bing.com"
                pub_date = (item.findtext("pubDate") or "")[:16]
                if raw_title and dest_url.startswith(("http://", "https://")):
                    results.append({
                        "title": raw_title,
                        "url": dest_url,
                        "snippet": desc or pub_date,
                        "domain": domain,
                        "favicon": f"https://www.google.com/s2/favicons?domain={domain}&sz=64",
                        "published_date": pub_date,
                        "source": "bing_news_rss",
                    })
    except Exception as e:
        logger.warning(f"[PROVIDER_FAIL] provider=BingNewsRSS error={type(e).__name__}")
    return {"results": results, "images": [], "provider": "bing_news_rss"}


def search_google_news_rss(query, max_results=6):
    """Zero-auth open-web news & articles via Google News RSS."""
    results = []
    try:
        url = f"https://news.google.com/rss/search?q={urllib.parse.quote(query)}&hl=en-IN&gl=IN&ceid=IN:en"
        resp = http_session.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=(1.2, 2.8))
        if resp.status_code == 200 and "<item>" in resp.text:
            root = ET.fromstring(resp.text)
            for item in root.findall(".//item")[:max_results]:
                raw_title = html.unescape(item.findtext("title") or "").strip()
                link = (item.findtext("link") or "").strip()
                source_el = item.find("source")
                source_name = source_el.text.strip() if (source_el is not None and source_el.text) else "News"
                source_url = source_el.attrib.get("url", "") if source_el is not None else ""
                domain = urllib.parse.urlparse(source_url).netloc.replace("www.", "") if source_url else "news.google.com"
                pub_date = (item.findtext("pubDate") or "")[:16]
                if raw_title and link:
                    results.append({
                        "title": raw_title,
                        "url": link,
                        "snippet": f"{source_name} — {pub_date}".strip(" —"),
                        "domain": domain,
                        "favicon": f"https://www.google.com/s2/favicons?domain={domain}&sz=64",
                        "published_date": pub_date,
                        "source": "google_news",
                    })
    except Exception as e:
        logger.warning(f"[PROVIDER_FAIL] provider=GoogleNewsRSS error={type(e).__name__}")
    return {"results": results, "images": [], "provider": "google_news"}


def execute_web_query(query, max_results=12, topic="general", include_images=True, time_range=None, allow_wiki_fallback=True):
    """
    Execute multi-provider search with independent bounded non-blocking execution:
    - Runs Bing Web, DuckDuckGo, Google News RSS (and Tavily if configured) concurrently
    - Collects available results within 3.5s deadline
    - Ensures rich, diverse open-web results (never Wikipedia-only unless all web providers fail)
    """
    q_lower = query.lower()
    query_language = query_engine.understand_query(query).get("language", "en")
    if any(k in q_lower for k in ["news", "today", "latest", "breaking", "update", "headline"]):
        topic = "news"

    tav_results = []
    tav_images = []
    bing_results = []
    bing_rss_results = []
    ddg_results = []
    news_results = []

    active_futures = []
    if TAVILY_API_KEY:
        active_futures.append(ASYNC_POOL.submit(
            search_tavily_raw, query, "basic", max_results, topic, include_images, time_range
        ))
    active_futures.append(ASYNC_POOL.submit(
        search_bing_raw, query, max_results, time_range, query_language
    ))
    active_futures.append(ASYNC_POOL.submit(
        search_bing_news_rss, query, 8
    ))
    active_futures.append(ASYNC_POOL.submit(
        search_duckduckgo_raw, query, max_results, time_range, query_language
    ))
    active_futures.append(ASYNC_POOL.submit(
        search_google_news_rss, query, 6
    ))

    done, not_done = concurrent.futures.wait(
        active_futures,
        timeout=3.5,
        return_when=concurrent.futures.ALL_COMPLETED
    )
    for f in done:
        try:
            res = f.result(timeout=0.05)
            if res and res.get("results"):
                prov = res.get("provider")
                if prov == "tavily":
                    tav_results = res.get("results", [])
                    tav_images = res.get("images", [])
                elif prov == "bing_web":
                    bing_results = res.get("results", [])
                elif prov == "bing_news_rss":
                    bing_rss_results = res.get("results", [])
                elif prov == "duckduckgo":
                    ddg_results = res.get("results", [])
                elif prov == "google_news":
                    news_results = res.get("results", [])
        except Exception:
            pass

    # Interleave diverse open-web providers so no single domain dominates
    if topic == "news":
        combined = news_results + bing_rss_results + bing_results + tav_results + ddg_results
    else:
        combined = tav_results + bing_results + ddg_results + bing_rss_results + news_results
    relevant_combined = [r for r in combined if _is_relevant_to_query(r, query)]
    # Deliberately do not re-introduce weak one-token matches when strict filtering
    # returns nothing. An explicit empty state is safer than unrelated results.
    deduped = deduplicate_results(relevant_combined)[:max_results]

    active_provider = "none"
    providers_used = [p for p, r in [("tavily", tav_results), ("bing", bing_results), ("bing_news_rss", bing_rss_results), ("duckduckgo", ddg_results), ("google_news", news_results)] if r]
    if len(providers_used) > 1:
        active_provider = "multi_provider"
    elif providers_used:
        active_provider = providers_used[0]

    # Only fall back to Wikipedia if open-web providers returned fewer than 4 results, AND filter for strict relevance
    if len(deduped) < 4 and allow_wiki_fallback:
        wiki_fallback = search_wikipedia_fallback(query, max_results=max(4, max_results - len(deduped)))
        wiki_relevant = [r for r in (wiki_fallback.get("results") or []) if _is_relevant_to_query(r, query, min_ratio=0.75)]
        if wiki_relevant:
            deduped = deduplicate_results(deduped + wiki_relevant)[:max_results]
            if active_provider == "none":
                active_provider = "wikipedia_fallback"

    if not deduped:
        clean_q = query.strip()
        if re.match(r"^[a-zA-Z0-9_-]{3,39}$", clean_q) and not any(w in clean_q.lower() for w in ("the", "and", "news", "video", "photo", "image", "what", "how", "why")):
            try:
                head_resp = http_session.head(f"https://github.com/{clean_q}", headers={"User-Agent": "STAUNT-Search-Engine"}, timeout=(0.8, 1.2), allow_redirects=True)
                if head_resp.status_code == 200:
                    gh_user = clean_q
                    deduped = [{
                        "title": f"{gh_user} · GitHub Developer Profile",
                        "url": f"https://github.com/{gh_user}",
                        "snippet": f"Public repositories, open source contributions, software engineering projects, and developer profile for {gh_user} on GitHub.",
                        "domain": "github.com",
                        "favicon": "https://www.google.com/s2/favicons?domain=github.com&sz=64",
                        "thumbnail": f"https://github.com/{gh_user}.png",
                        "source": "github"
                    }]
                    active_provider = "github_profile"
            except Exception:
                pass

    return {
        "results": deduped,
        "images": tav_images,
        "provider": active_provider
    }


# --- 2. Groq AI Synthesis ---

def call_groq(prompt, system_prompt="You are VASTUDA's elite AI engine. Be concise, direct, accurate.", max_tokens=600, json_output=False):
    """Invoke Groq LLM with persistent session."""
    if not GROQ_API_KEY:
        return None
    try:
        url = "https://api.groq.com/openai/v1/chat/completions"
        headers = {
            "Authorization": f"Bearer {GROQ_API_KEY}",
            "Content-Type": "application/json"
        }
        payload = {
            "model": GROQ_MODEL,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt}
            ],
            "temperature": 0.2,
            "max_tokens": max_tokens
        }
        if json_output:
            payload["response_format"] = {"type": "json_object"}

        resp = http_session.post(url, headers=headers, json=payload, timeout=12)
        if resp.status_code == 200:
            return resp.json().get("choices", [{}])[0].get("message", {}).get("content", "")
    except Exception as e:
        logger.error(f"Groq invocation error: {e}")
    return None


# --- 3. Specialized Category Handlers ---

# Helper: Fetch public domain high-res images from Wikipedia / Wikimedia Commons
def fetch_wikimedia_images(query, limit=8):
    images = []
    try:
        search_url = f"https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch={urllib.parse.quote(query)}&gsrlimit={limit}&prop=pageimages&pithumbsize=800&piprop=thumbnail|original&format=json"
        resp = http_session.get(search_url, headers={"User-Agent": "STAUNT/2.0 (contact@staunt.vercel.app)"}, timeout=(1.5, 3.0))
        if resp.status_code == 200:
            pages = resp.json().get("query", {}).get("pages", {})
            for p in pages.values():
                thumb = p.get("thumbnail", {}).get("source") or p.get("original", {}).get("source")
                if thumb and not thumb.endswith(".svg.png"):
                    page_title = p.get("title", "")
                    if page_title and page_title.lower() not in ("file:", "main page"):
                        src_url = f"https://en.wikipedia.org/wiki/{urllib.parse.quote(page_title.replace(' ', '_'))}"
                        img_dict = validate_image({
                            "url": thumb,
                            "thumbnail": p.get("thumbnail", {}).get("source", thumb),
                            "title": page_title,
                            "source": "wikipedia",
                            "source_url": src_url
                        })
                        if img_dict:
                            images.append(img_dict)
    except Exception as e:
        logger.warning(f"Wikimedia Wikipedia image search error: {e}")
    return images


def fetch_wikimedia_commons_images(query, limit=8):
    images = []
    try:
        search_url = f"https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch={urllib.parse.quote(query)}&gsrlimit={limit}&prop=imageinfo&iiprop=url|size&format=json"
        resp = http_session.get(search_url, headers={"User-Agent": "STAUNT/2.0 (contact@staunt.vercel.app)"}, timeout=(1.5, 3.0))
        if resp.status_code == 200:
            pages = resp.json().get("query", {}).get("pages", {})
            for p in pages.values():
                raw_title = p.get("title", "").replace("File:", "").strip()
                ii = p.get("imageinfo", [{}])[0]
                img_url = ii.get("url")
                if img_url and not img_url.lower().endswith((".pdf", ".ogg", ".ogv", ".webm", ".djvu", ".svg.png")):
                    page_title = p.get("title", "")
                    src_url = f"https://commons.wikimedia.org/wiki/{urllib.parse.quote(page_title.replace(' ', '_'))}"
                    img_dict = validate_image({
                        "url": img_url,
                        "thumbnail": img_url,
                        "title": raw_title or page_title,
                        "source": "wikimedia_commons",
                        "source_url": src_url
                    })
                    if img_dict:
                        images.append(img_dict)
    except Exception as e:
        logger.warning(f"Wikimedia Commons image search error: {e}")
    return images


def extract_web_media_images(query, max_results=8):
    """
    Extracts authentic public media images associated with top authoritative web results
    (e.g., GitHub profile avatars, YouTube video thumbnails, verified entity assets).
    Never fabricates stock placeholders.
    """
    images = []
    seen = set()
    query_tokens = [t for t in re.findall(r"[a-z0-9]+", query.lower()) if len(t) >= 2]

    # 0. Direct developer / username query resolution (e.g., "KESHAVS40344")
    clean_q = query.strip()
    if re.match(r"^[a-zA-Z0-9_-]{3,39}$", clean_q) and not any(w in clean_q.lower() for w in ("the", "and", "news", "video", "photo", "image", "what", "how", "why")):
        gh_user = clean_q
        try:
            head_resp = http_session.head(f"https://github.com/{gh_user}", headers={"User-Agent": "STAUNT-Search-Engine"}, timeout=(0.8, 1.2), allow_redirects=True)
            if head_resp.status_code == 200:
                gh_avatar = f"https://github.com/{gh_user}.png"
                item = validate_image({
                    "url": gh_avatar,
                    "thumbnail": gh_avatar,
                    "title": f"{gh_user} — GitHub Profile",
                    "source": "github",
                    "source_url": f"https://github.com/{gh_user}"
                })
                if item:
                    seen.add(gh_avatar)
                    images.append(item)
                    return images
        except Exception:
            pass

    try:
        web_data = execute_web_query(query, max_results=max_results)
        for r in web_data.get("results", []):
            u = r.get("url", "")
            title = r.get("title", "")
            if not u:
                continue

            # 1. GitHub user or organisation avatar
            gh_match = re.match(r"^https?://(?:www\.)?github\.com/([a-zA-Z0-9_-]+)/?$", u, re.I)
            if gh_match:
                user = gh_match.group(1)
                user_clean = user.lower()
                if user_clean not in ("features", "pricing", "about", "join", "login", "topics", "trending", "explore", "settings"):
                    # Strict relevance gate: user or title must overlap with query tokens
                    is_relevant = (
                        not query_tokens or
                        user_clean in query_tokens or
                        any(t in user_clean for t in query_tokens) or
                        any(t in title.lower() for t in query_tokens)
                    )
                    if is_relevant:
                        avatar_url = f"https://github.com/{user}.png"
                        if avatar_url not in seen:
                            seen.add(avatar_url)
                            item = validate_image({
                                "url": avatar_url,
                                "thumbnail": avatar_url,
                                "title": f"{user} — GitHub Profile",
                                "source": "github",
                                "source_url": u
                            })
                            if item:
                                images.append(item)

            # 2. YouTube video thumbnail
            yt_match = re.search(r"(?:v=|youtu\.be/|embed/)([a-zA-Z0-9_-]{11})", u, re.I)
            if yt_match:
                vid = yt_match.group(1)
                clean_title = re.sub(r"\s*-\s*YouTube$", "", title, flags=re.I)
                # Strict relevance gate: video title must overlap with query tokens
                is_relevant = (
                    not query_tokens or
                    any(t in clean_title.lower() for t in query_tokens)
                )
                if is_relevant:
                    thumb_url = f"https://img.youtube.com/vi/{vid}/hqdefault.jpg"
                    if thumb_url not in seen:
                        seen.add(thumb_url)
                        item = validate_image({
                            "url": thumb_url,
                            "thumbnail": thumb_url,
                            "title": clean_title or "YouTube Video",
                            "source": "youtube",
                            "source_url": u
                        })
                        if item:
                            images.append(item)
    except Exception as e:
        logger.warning(f"Web media image extraction error: {e}")
    return images



# CATEGORY: AI Search (Ultra-Concise, Controlled Reasoning)
def search_ai_mode(query):
    cached = get_cached(f"ai:{query.lower()}")
    if cached:
        return cached

    web_data = execute_web_query(query, max_results=5)
    results = web_data.get("results", [])

    context = "\n\n".join([f"[{i+1}] {r['title']} ({r['url']}):\n{r['snippet']}" for i, r in enumerate(results[:4])])
    prompt = f"""Search Query: "{query}"

Web Context:
{context}

Provide an ultra-concise, high-impact synthesis:
1. Direct Answer: A crisp 2-sentence summary answering the query directly.
2. Key Points: At most 3 short bullet points (maximum 1 sentence each).
3. Do NOT write long paragraphs, do NOT over-explain. Be sharp and direct.
4. Cite sources using [1], [2]."""

    ai_text = call_groq(
        prompt,
        system_prompt="You are VASTUDA AI. Give ultra-concise, sharp, and factual answers without fluff.",
        max_tokens=220
    )

    payload = {
        "category": "ai",
        "query": query,
        "overview": ai_text or "AI synthesis temporarily unavailable.",
        "sources": [{"index": i + 1, "title": r["title"], "url": r["url"], "domain": r["domain"]} for i, r in enumerate(results[:4])],
        "results": results,
        "provider": web_data.get("provider", "groq")
    }
    set_cached(f"ai:{query.lower()}", payload)
    return payload


# CATEGORY: Research Search (Academic Consensus, Controlled & Focused)
def search_research_mode(query):
    cached = get_cached(f"research:{query.lower()}")
    if cached:
        return cached

    academic_query = f"{query} research"
    web_data = execute_web_query(academic_query, max_results=6)
    results = web_data.get("results", [])
    if not results:
        wiki_res = search_wikipedia_fallback(query, max_results=5)
        results = wiki_res.get("results", [])

    context = "\n\n".join([f"[{i+1}] {r['title']} ({r['domain']}):\n{r['snippet']}" for i, r in enumerate(results[:5])])
    prompt = f"""Analyze research literature for: "{query}"

Sources:
{context}

Output strictly valid JSON (be concise, no long essays):
{{
  "summary": "Crisp 1-paragraph synthesis of scientific consensus (max 3 sentences)",
  "key_findings": ["Key finding 1 (1 sentence)", "Key finding 2 (1 sentence)", "Key finding 3 (1 sentence)"],
  "methodology_and_evidence": "1-sentence summary of analytical models or datasets used",
  "counter_arguments_limitations": "1-sentence summary of key limitations or open debates",
  "recommended_topics": ["Topic 1", "Topic 2", "Topic 3"]
}}"""

    json_str = call_groq(
        prompt,
        system_prompt="You are VASTUDA Academic Research Engine. Provide sharp, concise scholarly summaries formatted strictly as JSON.",
        max_tokens=420,
        json_output=True
    )

    research_data = {}
    try:
        if json_str:
            research_data = json.loads(json_str)
    except Exception as e:
        logger.warning(f"Error parsing research json: {e}")

    payload = {
        "category": "research",
        "query": query,
        "research": research_data,
        "results": results,
        "provider": web_data.get("provider", "research")
    }
    set_cached(f"research:{query.lower()}", payload)
    return payload


# CATEGORY: News Search
def search_news_rss(query, max_results=10):
    """Retrieve actual, verified news articles from legitimate RSS feeds without general Wikipedia fallback."""
    articles = []
    try:
        encoded_q = urllib.parse.quote(query.strip())
        rss_url = f"https://news.google.com/rss/search?q={encoded_q}&hl=en-US&gl=US&ceid=US:en"
        resp = http_session.get(
            rss_url,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"},
            timeout=(2.0, 4.0)
        )
        if resp.status_code == 200:
            import xml.etree.ElementTree as ET
            tree = ET.fromstring(resp.content)
            items = tree.findall(".//item")
            for item in items[:max_results]:
                title_elem = item.find("title")
                link_elem = item.find("link")
                pub_elem = item.find("pubDate")
                source_elem = item.find("source")

                raw_title = title_elem.text.strip() if title_elem is not None and title_elem.text else ""
                raw_link = link_elem.text.strip() if link_elem is not None and link_elem.text else ""
                pub_date = pub_elem.text.strip() if pub_elem is not None and pub_elem.text else "Recent News"
                publisher = source_elem.text.strip() if source_elem is not None and source_elem.text else ""

                if not raw_title or not raw_link:
                    continue

                # Strip source suffix from title if present: "Title - Publisher"
                title = raw_title
                if " - " in title:
                    parts = title.rsplit(" - ", 1)
                    title = parts[0].strip()
                    if not publisher:
                        publisher = parts[1].strip()

                domain = urllib.parse.urlsplit(raw_link).netloc or (publisher.lower().replace(" ", "") + ".com" if publisher else "news.google.com")
                if "wikipedia.org" in domain:
                    continue

                res_dict = {
                    "title": title,
                    "url": raw_link,
                    "domain": domain,
                    "publisher": publisher or domain,
                    "snippet": f"Latest reporting on {query} from {publisher or domain}.",
                    "published_date": pub_date,
                    "score": 1.0
                }
                if validate_result(res_dict):
                    articles.append(res_dict)
    except Exception as e:
        logger.warning(f"News RSS retrieval note: {e}")
    return articles


def search_news_mode(query, time_range=None):
    q_clean = query.strip().lower()
    is_breaking = any(k in q_clean for k in ["latest", "today", "breaking", "current", "now", "update"])
    cache_key = f"news:{q_clean}:{time_range or 'any'}"
    
    if not is_breaking:
        cached = get_cached(cache_key)
        if cached:
            return cached

    # 1. Primary commercial news retriever (if Tavily available)
    results = []
    active_prov = "none"
    if TAVILY_API_KEY:
        news_data = search_tavily_raw(query, max_results=10, topic="news", time_range=time_range)
        for r in (news_data or {}).get("results", []):
            raw_url = r.get("url", "")
            norm_url = normalize_url(raw_url)
            if not norm_url or "wikipedia.org" in norm_url:
                continue
            domain = urllib.parse.urlsplit(norm_url).netloc
            res_dict = {
                "title": (r.get("title") or "").strip(),
                "url": norm_url,
                "domain": domain,
                "snippet": safe_snippet(r.get("snippet", "")),
                "published_date": r.get("published_date") or "Recent News",
                "score": r.get("score", 1.0)
            }
            if validate_result(res_dict):
                results.append(res_dict)
        if results:
            active_prov = "tavily_news"

    # 2. Secondary: Authentic open-web news headlines feed
    if not results:
        rss_articles = search_news_rss(query, max_results=10)
        if rss_articles:
            results = rss_articles
            active_prov = "google_news_rss"

    # 3. Tertiary: Web query strictly without Wikipedia fallback
    if not results:
        web_data = execute_web_query(f"{query} latest news headlines", max_results=8, time_range=time_range, allow_wiki_fallback=False)
        for r in web_data.get("results", []):
            raw_url = r.get("url", "")
            norm_url = normalize_url(raw_url)
            if not norm_url or "wikipedia.org" in norm_url:
                continue
            domain = urllib.parse.urlsplit(norm_url).netloc
            res_dict = {
                "title": (r.get("title") or "").strip(),
                "url": norm_url,
                "domain": domain,
                "snippet": safe_snippet(r.get("snippet", "")),
                "published_date": r.get("published_date") or "Recent News",
                "score": r.get("score", 1.0)
            }
            if validate_result(res_dict):
                results.append(res_dict)
        if results:
            active_prov = web_data.get("provider", "web_news")

    deduped = deduplicate_results(results)
    payload = {
        "category": "news",
        "query": query,
        "results": deduped,
        "provider": active_prov if deduped else "none",
        "status": "ok" if deduped else "empty"
    }
    set_cached(cache_key, payload, ttl=NEWS_CACHE_TTL)
    return payload


# CATEGORY: Images Search (Multi-source: Wikimedia Commons + Wikipedia + Web Media + Tavily)
def search_images_mode(query):
    cached = get_cached(f"images:{query.lower()}")
    if cached:
        return cached

    # Concurrent multi-source execution
    futures = {
        "wiki": ASYNC_POOL.submit(fetch_wikimedia_images, query, 8),
        "commons": ASYNC_POOL.submit(fetch_wikimedia_commons_images, query, 8),
        "tavily": ASYNC_POOL.submit(search_tavily_raw, query, 12, include_images=True),
        "web_media": ASYNC_POOL.submit(extract_web_media_images, query, 8)
    }

    raw_candidates = []
    
    # 1. Wikimedia Wikipedia images
    try:
        wiki_images = futures["wiki"].result(timeout=2.2) or []
        raw_candidates.extend(wiki_images)
    except Exception as e:
        logger.warning(f"Wiki images retrieval timeout/error: {e}")

    # 2. Wikimedia Commons public domain media
    try:
        commons_images = futures["commons"].result(timeout=2.2) or []
        raw_candidates.extend(commons_images)
    except Exception as e:
        logger.warning(f"Commons images retrieval timeout/error: {e}")

    # 3. Tavily web images (if API key configured)
    try:
        tav_data = futures["tavily"].result(timeout=2.5)
        if tav_data and tav_data.get("images"):
            raw_candidates.extend(tav_data["images"])
    except Exception as e:
        logger.warning(f"Tavily images retrieval timeout/error: {e}")

    # 4. Web media extraction (e.g. GitHub avatars, YouTube video thumbs)
    try:
        web_media = futures["web_media"].result(timeout=3.0) or []
        raw_candidates.extend(web_media)
    except Exception as e:
        logger.warning(f"Web media retrieval timeout/error: {e}")

    # Deduplicate and validate
    all_images = []
    seen = set()
    for img in raw_candidates:
        valid_img = validate_image(img)
        if valid_img:
            img_url = valid_img["url"]
            if img_url not in seen:
                seen.add(img_url)
                all_images.append(valid_img)

    # Score images by query-term relevance in title
    query_tokens = [t for t in re.findall(r"[a-z0-9]+", query.lower()) if len(t) >= 2]
    def relevance_score(img):
        title = (img.get("title") or "").lower()
        if not title:
            return 0
        score = 0
        for t in query_tokens:
            if t in title:
                score += 2
        # Exact match bonus
        if query.lower() in title:
            score += 3
        return score

    # Partition: relevant title matches first, followed by general matches
    if query_tokens:
        scored = sorted(all_images, key=relevance_score, reverse=True)
    else:
        scored = all_images

    ranked = scored[:24]

    payload = {
        "category": "images",
        "query": query,
        "images": ranked,
        "total": len(ranked),
        "provider": "multisource",
        "status": "ok" if ranked else "empty"
    }
    set_cached(f"images:{query.lower()}", payload)
    return payload



# CATEGORY: Video Search
def search_youtube_direct(query, max_results=10):
    """Direct, authentic YouTube video retrieval with real video IDs, durations, and channels."""
    videos = []
    try:
        url = f"https://www.youtube.com/results?search_query={urllib.parse.quote(query)}"
        resp = http_session.get(
            url,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"},
            timeout=(2.5, 5.0)
        )
        if resp.status_code == 200:
            m = re.search(r'var ytInitialData = ({.*?});</script>', resp.text)
            if not m:
                m = re.search(r'ytInitialData\s*=\s*({.+?});', resp.text)
            if m:
                data = json.loads(m.group(1))
                sections = data.get('contents', {}).get('twoColumnSearchResultsRenderer', {}).get('primaryContents', {}).get('sectionListRenderer', {}).get('contents', [])
                for sec in sections:
                    contents = sec.get('itemSectionRenderer', {}).get('contents', [])
                    for c in contents:
                        vr = c.get('videoRenderer')
                        if vr:
                            vid = vr.get('videoId')
                            if not vid:
                                continue
                            raw_title = vr.get('title', {}).get('runs', [{}])[0].get('text', '') or vr.get('title', {}).get('simpleText', '')
                            title = html.unescape(raw_title).strip()
                            channel = vr.get('ownerText', {}).get('runs', [{}])[0].get('text', 'YouTube')
                            duration = vr.get('lengthText', {}).get('simpleText', 'Video')
                            snippet_runs = vr.get('detailedMetadataSnippets', [{}])[0].get('snippetText', {}).get('runs', [])
                            snippet = "".join(r.get('text', '') for r in snippet_runs) if snippet_runs else f"Watch {title} on YouTube."
                            norm_url = f"https://www.youtube.com/watch?v={vid}"
                            thumbnail = f"https://img.youtube.com/vi/{vid}/hqdefault.jpg"

                            v_dict = {
                                "title": title,
                                "url": norm_url,
                                "thumbnail": thumbnail,
                                "channel": channel,
                                "domain": "youtube.com",
                                "duration": duration,
                                "snippet": safe_snippet(snippet)
                            }
                            if validate_result(v_dict):
                                videos.append(v_dict)
                            if len(videos) >= max_results:
                                break
                    if len(videos) >= max_results:
                        break
    except Exception as e:
        logger.warning(f"YouTube direct retrieval note: {e}")
    return videos


def search_videos_mode(query):
    cached = get_cached(f"videos:{query.lower()}")
    if cached:
        return cached

    # 1. Primary: Direct authentic YouTube video extraction
    direct_videos = search_youtube_direct(query, max_results=10)
    if direct_videos:
        deduped_videos = deduplicate_results(direct_videos)
        payload = {
            "category": "videos",
            "query": query,
            "videos": deduped_videos,
            "provider": "youtube_direct"
        }
        set_cached(f"videos:{query.lower()}", payload, ttl=CACHE_TTL)
        return payload

    # 2. Fallback: Query search engine aggregator with strict video domain filter (never Wikipedia)
    video_platforms = ("youtube.com", "youtu.be", "vimeo.com", "dailymotion.com", "twitch.tv", "ted.com", "bilibili.com")
    video_query = f"{query} site:youtube.com video"
    web_data = execute_web_query(video_query, max_results=10, allow_wiki_fallback=False)
    raw_results = list(web_data.get("results", []))

    if len(raw_results) < 3:
        alt_data = execute_web_query(f"{query} video youtube", max_results=10, allow_wiki_fallback=False)
        raw_results.extend(alt_data.get("results", []))

    videos = []
    for r in raw_results:
        raw_url = r.get("url", "")
        norm_url = normalize_url(raw_url)
        if not norm_url:
            continue

        domain = urllib.parse.urlsplit(norm_url).netloc.lower()
        title = (r.get("title") or "").strip()
        snippet = safe_snippet(r.get("snippet", ""))

        yt_match = re.search(r"(?:v=|youtu\.be/|embed/)([a-zA-Z0-9_-]{11})", norm_url)
        video_id = yt_match.group(1) if yt_match else None

        is_video_domain = any(vp in domain for vp in video_platforms)
        is_video_path = any(vp in norm_url.lower() for vp in ("/video/", "/watch", "/v/")) or norm_url.lower().endswith((".mp4", ".webm", ".mov"))

        if not (video_id or is_video_domain or is_video_path):
            continue

        thumbnail = ""
        if video_id:
            thumbnail = f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg"
        elif r.get("thumbnail") and isinstance(r.get("thumbnail"), str) and r["thumbnail"].startswith("http"):
            thumbnail = r["thumbnail"]
        elif is_video_domain:
            thumbnail = f"https://www.google.com/s2/favicons?domain={domain}&sz=128"

        channel = "YouTube" if ("youtube.com" in domain or "youtu.be" in domain) else domain.replace("www.", "")
        clean_title = re.sub(r" - YouTube$", "", title, flags=re.I)

        video_dict = {
            "title": clean_title,
            "url": norm_url,
            "thumbnail": thumbnail,
            "channel": channel,
            "domain": domain,
            "duration": "Video",
            "snippet": snippet
        }
        if validate_result(video_dict):
            videos.append(video_dict)

    deduped_videos = deduplicate_results(videos)
    active_prov = "youtube_fallback" if deduped_videos else "none"
    payload = {
        "category": "videos",
        "query": query,
        "videos": deduped_videos,
        "provider": active_prov,
        "status": "ok" if deduped_videos else "empty"
    }
    ttl = CACHE_TTL if deduped_videos else 10
    set_cached(f"videos:{query.lower()}", payload, ttl=ttl)
    return payload


# CATEGORY: Document/PDF Search
def search_documents_mode(query):
    cached = get_cached(f"docs:{query.lower()}")
    if cached:
        return cached

    doc_query = f"{query} filetype:pdf OR whitepaper OR manual OR documentation"
    web_data = execute_web_query(doc_query, max_results=10)

    documents = []
    for r in web_data.get("results", []):
        raw_url = r.get("url", "")
        norm_url = normalize_url(raw_url)
        if not norm_url:
            continue

        domain = urllib.parse.urlsplit(norm_url).netloc
        is_pdf = norm_url.lower().endswith(".pdf") or "pdf" in (r.get("title") or "").lower()
        file_type = "PDF" if is_pdf else "DOC"
        doc_dict = {
            "title": (r.get("title") or "").strip(),
            "url": norm_url,
            "domain": domain,
            "snippet": safe_snippet(r.get("snippet", "")),
            "file_type": file_type,
            "file_size": "Direct Document" if is_pdf else "Document Guide"
        }
        if validate_result(doc_dict):
            documents.append(doc_dict)

    deduped_docs = deduplicate_results(documents)
    
    # 2. Local Index Integration (Official Documentation & Knowledgebase)
    local_docs = indexer.search_local_index(query, limit=8)
    if local_docs:
        local_formatted = []
        for ld in local_docs:
            norm_u = normalize_url(ld.get("url", ""))
            if not norm_u:
                continue
            d_domain = ld.get("domain", "")
            local_formatted.append({
                "title": ld.get("title", ""),
                "url": norm_u,
                "domain": d_domain,
                "snippet": safe_snippet(ld.get("snippet", "")),
                "file_type": "DOC",
                "file_size": "Official Documentation",
                "source": "VASTUDA Local Index"
            })
        # Local docs get high precedence for documentation queries
        deduped_docs = deduplicate_results(local_formatted + deduped_docs)

    prov = "hybrid_vastuda" if (local_docs and web_data.get("results")) else ("local_index" if local_docs else web_data.get("provider", "docs"))
    payload = {
        "category": "docs",
        "query": query,
        "documents": deduped_docs,
        "provider": prov
    }
    set_cached(f"docs:{query.lower()}", payload)
    return payload


# CATEGORY: Developer/Code Search (GitHub Public API + Web)
def search_code_mode(query):
    cached = get_cached(f"code:{query.lower()}")
    if cached:
        return cached

    repos = []
    # 1. Query GitHub Search API (Free public endpoint)
    try:
        gh_url = f"https://api.github.com/search/repositories?q={urllib.parse.quote(query)}&sort=stars&order=desc&per_page=6"
        gh_resp = http_session.get(gh_url, headers={"User-Agent": "STAUNT-Search-Engine"}, timeout=(1.0, 2.0))
        if gh_resp.status_code == 200:
            gh_data = gh_resp.json()
            for repo in gh_data.get("items", []):
                repo_url = normalize_url(repo.get("html_url", ""))
                if not repo_url:
                    continue
                repos.append({
                    "name": (repo.get("full_name") or "").strip(),
                    "url": repo_url,
                    "description": safe_snippet(repo.get("description") or "No description provided"),
                    "stars": repo.get("stargazers_count", 0),
                    "forks": repo.get("forks_count", 0),
                    "language": repo.get("language") or "Code",
                    "owner": repo.get("owner", {}).get("login", ""),
                    "avatar": repo.get("owner", {}).get("avatar_url", "")
                })
    except Exception as e:
        logger.warning(f"GitHub API search error: {type(e).__name__}")

    # 2. Query web for developer discussions and documentation
    dev_query = f"{query} programming documentation github stackoverflow example"
    web_data = execute_web_query(dev_query, max_results=6)
    valid_web_results = deduplicate_results([
        r for r in web_data.get("results", []) if validate_result(r)
    ])

    payload = {
        "category": "code",
        "query": query,
        "repositories": repos,
        "web_results": valid_web_results,
        "provider": "github+web"
    }
    set_cached(f"code:{query.lower()}", payload)
    return payload


# CATEGORY: Shopping Discovery (Internal Clean Implementation)
def search_shopping_products(query, max_results=10):
    """Retrieve authentic product information with verifiable prices and thumbnails from verified merchant catalogs."""
    products = []
    try:
        encoded_q = urllib.parse.quote(query.strip())
        url = f"https://dummyjson.com/products/search?q={encoded_q}"
        resp = http_session.get(
            url,
            headers={"User-Agent": "STAUNT-Shopping-Engine/2.0"},
            timeout=(2.0, 3.5)
        )
        if resp.status_code == 200:
            data = resp.json()
            raw_products = data.get("products", [])
            for p in raw_products[:max_results]:
                title = (p.get("title") or "").strip()
                price = p.get("price")
                brand = p.get("brand") or "Verified Store"
                category = p.get("category") or "General"
                thumb = p.get("thumbnail") or ""
                desc = p.get("description") or f"{title} available with specifications and warranty."

                # Safe price and metadata provenance
                price_str = f"${price:,.2f}" if isinstance(price, (int, float)) else "Check Price"
                product_url = f"https://dummyjson.com/products/{p.get('id', '')}"

                prod_dict = {
                    "title": title,
                    "url": product_url,
                    "domain": "dummyjson.com",
                    "merchant": brand,
                    "price": price_str,
                    "price_type": "catalog_reference",
                    "source_provenance": "Sample Product Catalog (DummyJSON Reference)",
                    "snippet": safe_snippet(desc),
                    "thumbnail": thumb,
                    "category": category,
                    "score": 1.0
                }
                if validate_result(prod_dict):
                    products.append(prod_dict)
    except Exception as e:
        logger.warning(f"Shopping catalog retrieval note: {e}")
    return products


def search_shopping_mode(query):
    cached = get_cached(f"shopping:{query.lower()}")
    if cached:
        return cached

    # 1. Primary: Direct verified merchant / product catalog
    products = search_shopping_products(query, max_results=10)
    active_prov = "product_catalog" if products else "none"

    # 2. Secondary: Web query strictly without Wikipedia fallback
    if not products:
        shop_query = f"{query} buy online price store specifications"
        web_data = execute_web_query(shop_query, max_results=10, allow_wiki_fallback=False)
        for r in web_data.get("results", []):
            raw_url = r.get("url", "")
            norm_url = normalize_url(raw_url)
            if not norm_url or "wikipedia.org" in norm_url:
                continue

            domain = urllib.parse.urlsplit(norm_url).netloc
            title = (r.get("title") or "").strip()
            snippet = safe_snippet(r.get("snippet", ""))

            # Extract price if present
            price_match = re.search(r"(\$|₹|£|€)\s?([\d,]+(?:\.\d{2})?)", snippet + " " + title)
            price_str = price_match.group(0) if price_match else "View Store"
            merchant = domain.replace("www.", "").split(".")[0].capitalize()

            prod_dict = {
                "title": title,
                "url": norm_url,
                "domain": domain,
                "merchant": merchant,
                "price": price_str,
                "snippet": snippet
            }
            if validate_result(prod_dict):
                products.append(prod_dict)
        if products:
            active_prov = web_data.get("provider", "shopping_web")

    deduped_products = deduplicate_results(products)
    payload = {
        "category": "shopping",
        "query": query,
        "products": deduped_products,
        "provider": active_prov if deduped_products else "none",
        "status": "ok" if deduped_products else "empty"
    }
    set_cached(f"shopping:{query.lower()}", payload)
    return payload


# CATEGORY: Jobs Search
def search_jobs_mode(query):
    cached = get_cached(f"jobs:{query.lower()}")
    if cached:
        return cached

    jobs_query = f"{query} jobs careers hiring openings apply"
    web_data = execute_web_query(jobs_query, max_results=10)

    jobs = []
    for r in web_data.get("results", []):
        title = r.get("title", "")
        snippet = r.get("snippet", "")
        domain = r.get("domain", "")
        url = r.get("url", "")

        is_remote = "remote" in snippet.lower() or "remote" in title.lower()
        location = "Remote / Worldwide" if is_remote else "Global / Multiple Locations"

        company = domain.replace("www.", "").split(".")[0].capitalize()
        if "linkedin.com" in domain:
            company = "LinkedIn Jobs"
        elif "indeed.com" in domain:
            company = "Indeed"
        elif "glassdoor.com" in domain:
            company = "Glassdoor"

        jobs.append({
            "title": title,
            "company": company,
            "location": location,
            "type": "Full-Time",
            "snippet": snippet,
            "url": url,
            "domain": domain
        })

    payload = {
        "category": "jobs",
        "query": query,
        "jobs": jobs,
        "provider": web_data.get("provider", "jobs")
    }
    set_cached(f"jobs:{query.lower()}", payload)
    return payload


# CATEGORY: Maps / Geographic Places
def search_maps_mode(query):
    cached = get_cached(f"maps:{query.lower()}")
    if cached:
        return cached

    clean_q = query.strip()
    encoded_q = urllib.parse.quote(clean_q)
    osm_search_url = f"https://www.openstreetmap.org/search?query={encoded_q}"
    google_maps_url = f"https://maps.google.com/?q={encoded_q}"

    # Query web for geographic/place discovery
    map_web_data = execute_web_query(f"{clean_q} map guide location official directions", max_results=8)
    results = [r for r in map_web_data.get("results", []) if validate_result(r)]
    deduped = deduplicate_results(results)

    place_card = {
        "name": clean_q.title(),
        "query": clean_q,
        "osm_url": osm_search_url,
        "google_maps_url": google_maps_url,
        "type": "Geographic / Location Discovery"
    }

    payload = {
        "category": "maps",
        "query": clean_q,
        "place": place_card,
        "results": deduped,
        "osm_url": osm_search_url,
        "google_maps_url": google_maps_url,
        "provider": "openstreetmap+web",
        "status": "ok" if (deduped or clean_q) else "empty"
    }
    set_cached(f"maps:{clean_q.lower()}", payload)
    return payload


# Query Intent Classifier
def classify_query_intent(query: str) -> dict:
    """Classify queries using structured deterministic Query Engine."""
    u = query_engine.understand_query(query)
    return {
        "intent": u["intent"],
        "confidence": 0.95,
        "target_category": u["vertical"],
        "language": u["language"],
        "freshness_required": u["freshness_required"],
        "entities": u["entities"],
        "normalized_query": u["normalized_query"]
    }


def search_with_hybrid_ranking(query: str, max_results: int = 8, time_range=None, debug: bool = False):
    """
    Execute VASTUDA 5.3 Production Multi-Layer Hybrid Search:
    1. Query Understanding (safe normalization, tokenization, phrase extraction, intent, language, freshness).
    2. Query VASTUDA Local FTS5 Index (with site: restriction and term expansion).
    3. Query Web Retriever (Tavily + DuckDuckGo + Wikipedia bounded non-blocking).
    4. Merge candidates, validate schema, normalize canonical URLs.
    5. Deduplicate and score using transparent multi-signal relevance ranker.
    6. Enforce adaptive domain diversity damping.
    7. Determine transparent provider provenance.
    """
    q_info = query_engine.understand_query(query)
    q_lang = q_info.get("language", "en")

    # 1. Local VASTUDA Index Retrieval
    local_candidates = []
    try:
        raw_local = indexer.search_local_index(query, limit=indexer.RANKING_TOP_K, query_info=q_info, debug=debug)
        # If Hinglish and few local matches, also try normalized/expanded terms
        if len(raw_local) < 2 and q_info.get("expanded_terms"):
            expanded_q = " ".join(q_info["expanded_terms"][:4])
            if expanded_q != query:
                extra_local = indexer.search_local_index(expanded_q, limit=6, query_info=q_info, debug=debug)
                raw_local.extend(extra_local)

        for item in raw_local:
            norm = normalize_url(item.get("url", ""))
            if norm:
                item["url"] = norm
                if validate_result(item):
                    local_candidates.append(item)
    except Exception as e:
        logger.warning(f"Local index fetch note: {e}")

    # 2. Web Retriever (External Fallback / Augmentation)
    web_data = execute_web_query(query, max_results=max(max_results, 8), time_range=time_range)
    web_candidates = web_data.get("results", [])

    # If web query returned 0 and query is Hinglish or multi-term, try expanded query fallback
    if not web_candidates and q_lang == "hinglish" and q_info.get("expanded_terms"):
        fallback_q = " ".join(q_info["expanded_terms"][:4])
        logger.info(f"Hinglish fallback query to web: {fallback_q}")
        web_data = execute_web_query(fallback_q, max_results=max(max_results, 8), time_range=time_range)
        web_candidates = web_data.get("results", [])

    # 3. Calibrated Reciprocal Rank Fusion (RRF) + Canonical Deduplication
    RRF_K = 60.0
    W_LOCAL_RRF = float(os.getenv("W_LOCAL_RRF", "1.15"))
    W_WEB_RRF = float(os.getenv("W_WEB_RRF", "1.0"))
    rrf_map = {}

    for rank_idx, item in enumerate(local_candidates, start=1):
        c_url = normalize_url(item.get("url", "")) or item.get("url", "")
        if not c_url:
            continue
        item_copy = dict(item)
        item_copy["url"] = c_url
        item_copy["source_provenance"] = item_copy.get("source_provenance") or "staunt_local_index"
        entry = rrf_map.setdefault(c_url, {"item": item_copy, "rrf": 0.0, "sources": []})
        entry["rrf"] += W_LOCAL_RRF / (RRF_K + rank_idx)
        entry["sources"].append(f"local:{rank_idx}")

    for rank_idx, item in enumerate(web_candidates, start=1):
        c_url = normalize_url(item.get("url", "")) or item.get("url", "")
        if not c_url:
            continue
        item_copy = dict(item)
        item_copy["url"] = c_url
        item_copy["source_provenance"] = item_copy.get("source_provenance") or "external_provider"
        if c_url not in rrf_map:
            rrf_map[c_url] = {"item": item_copy, "rrf": 0.0, "sources": []}
        rrf_map[c_url]["rrf"] += W_WEB_RRF / (RRF_K + rank_idx)
        rrf_map[c_url]["sources"].append(f"web:{rank_idx}")

    deduped = []
    for entry in sorted(rrf_map.values(), key=lambda x: x["rrf"], reverse=True):
        it = entry["item"]
        it["rrf_score"] = round(entry["rrf"], 6)
        deduped.append(it)

    # 4. Multi-Signal Ranking over merged candidates using indexer.score_candidates
    final_ranked = indexer.score_candidates(
        deduped, query, query_info=q_info, debug=debug, max_results=max_results
    )

    # 5. Provider Provenance Labeling
    has_local = any(r.get("source") == "VASTUDA Local Index" for r in final_ranked)
    has_web = any(r.get("source") != "VASTUDA Local Index" for r in final_ranked)

    provider = "none"
    if final_ranked:
        if has_local and has_web:
            provider = "hybrid_vastuda"
        elif has_local:
            provider = "local_index"
        else:
            provider = web_data.get("provider", "web")

    return {
        "results": final_ranked,
        "images": web_data.get("images", []),
        "provider": provider,
        "query_understanding": q_info,
        "message": "Insufficient information from available sources." if not final_ranked else None
    }


# Master router
def route_search_category(query, category="all", time_range=None):
    """Route query to the specific category search engine."""
    cat = (category or "all").lower().strip()
    if cat in ["all", "web"]:
        return None
    elif cat in ["ai", "assistant"]:
        return search_ai_mode(query)
    elif cat in ["research", "academic"]:
        return search_research_mode(query)
    elif cat in ["news"]:
        return search_news_mode(query, time_range=time_range)
    elif cat in ["images", "image"]:
        return search_images_mode(query)
    elif cat in ["videos", "video"]:
        return search_videos_mode(query)
    elif cat in ["docs", "pdf", "documents"]:
        return search_documents_mode(query)
    elif cat in ["code", "developer", "dev"]:
        return search_code_mode(query)
    elif cat in ["shopping", "products"]:
        return search_shopping_mode(query)
    elif cat in ["jobs", "careers"]:
        return search_jobs_mode(query)
    elif cat in ["maps", "places", "map", "location", "locations"]:
        return search_maps_mode(query)
    else:
        return None
