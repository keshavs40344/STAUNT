"""
STAUNT Search Engine 2.0 — Selective Public Dataset & Common Crawl Ingestion Adapters.
Respects source rights, filters URLs before download, bounds subset size,
deduplicates against local SQLite FTS5 index, and tracks provenance.
"""
import json
import logging
import urllib.parse
import requests

try:
    from search_engine import crawler, indexer
except ImportError:
    import crawler
    import indexer

logger = logging.getLogger("staunt.dataset_adapters")

DEFAULT_CC_COLLECTION = "CC-MAIN-2024-51"
ALLOWED_MIMES = {"text/html", "application/xhtml+xml"}


def query_common_crawl_cdx(url_pattern: str, collection: str = DEFAULT_CC_COLLECTION, limit: int = 15) -> list:
    """
    Query Common Crawl CDX index selectively (no full-corpus download).
    Filters to HTTP 200 HTML pages only.
    """
    limit = min(max(1, int(limit)), 25)
    cdx_endpoint = f"https://index.commoncrawl.org/{collection}-index"
    params = {
        "url": url_pattern,
        "output": "json",
        "limit": limit,
        "filter": "status:200"
    }
    records = []
    try:
        resp = requests.get(cdx_endpoint, params=params, timeout=10, headers={"User-Agent": crawler.USER_AGENT})
        if resp.status_code != 200:
            return []
        for line in resp.text.splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except Exception:
                continue
            mime = (obj.get("mime") or "").lower()
            target_url = obj.get("url") or ""
            if mime in ALLOWED_MIMES and crawler.is_safe_url(target_url):
                records.append({
                    "url": target_url,
                    "timestamp": obj.get("timestamp", ""),
                    "mime": mime,
                    "collection": collection,
                    "digest": obj.get("digest", "")
                })
    except Exception as e:
        logger.warning(f"Common Crawl CDX query failed: {e}")
    return records


def ingest_common_crawl_subset(url_pattern: str, collection: str = DEFAULT_CC_COLLECTION, limit: int = 10) -> dict:
    """
    Selectively discover URLs from Common Crawl CDX and enqueue/crawl them safely
    with provenance metadata (source_type='public_dataset').
    """
    candidates = query_common_crawl_cdx(url_pattern, collection=collection, limit=limit)
    ingested = 0
    skipped = 0
    for rec in candidates:
        res = crawler.crawl_url(rec["url"], max_depth=0, source_type="public_dataset", quality_score=1.1)
        if res.get("status") in ("indexed", "ok"):
            ingested += 1
        else:
            skipped += 1
    return {
        "adapter": "common_crawl_cdx",
        "collection": collection,
        "candidates_found": len(candidates),
        "ingested": ingested,
        "skipped": skipped
    }


def ingest_open_data_records(records: list, source_name: str = "open_dataset") -> dict:
    """
    Ingest structured public dataset records (e.g., government open-data, research abstracts)
    directly into STAUNT's FTS5 index with explicit provenance and deduplication.
    """
    ingested = 0
    for rec in records or []:
        url = (rec.get("url") or "").strip()
        title = (rec.get("title") or "").strip()
        body = (rec.get("body_text") or rec.get("summary") or "").strip()
        if not url or not title or not body or not crawler.is_safe_url(url):
            continue
        ok = indexer.upsert_document(
            url=url,
            title=title,
            body_text=body,
            headings=rec.get("headings", ""),
            meta_desc=body[:160],
            language=rec.get("language", "en"),
            quality_score=float(rec.get("quality_score", 1.2)),
            source_type="public_dataset",
            content_type=rec.get("content_type", "dataset_record")
        )
        if ok:
            ingested += 1
    return {"adapter": source_name, "ingested": ingested}
