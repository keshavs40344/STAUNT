"""
STAUNT Search Engine 2.0 — 300-Query Evaluation Dataset & Benchmark Harness.
Measures Precision@5, Precision@10, Recall@10, MRR, NDCG@10, Zero-Result Rate,
Duplicate-Result Rate, and Search Latency (P50 / P95).
"""
import json
import math
import os
import sys
import time

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend"))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

import indexer
import query_engine

EVAL_JSON_PATH = os.path.join(os.path.dirname(__file__), "eval_queries_300.json")


def build_eval_dataset():
    judged = [
        {"query": "Indian constitution", "lang": "en", "category": "government", "expected_terms": ["constitution", "india", "articles", "samvidhan"], "expected_domains": ["india.gov.in", "wikipedia.org"]},
        {"query": "भारत का संविधान", "lang": "hi", "category": "government", "expected_terms": ["constitution", "india", "संविधान", "भारत"], "expected_domains": ["india.gov.in", "wikipedia.org"]},
        {"query": "bharat ka samvidhan", "lang": "hinglish", "category": "government", "expected_terms": ["constitution", "india", "samvidhan", "bharat"], "expected_domains": ["india.gov.in", "wikipedia.org"]},
        {"query": "indian economy", "lang": "en", "category": "informational", "expected_terms": ["economy", "india", "gdp", "rbi"], "expected_domains": ["rbi.org.in", "wikipedia.org"]},
        {"query": "भारत की अर्थव्यवस्था", "lang": "hi", "category": "informational", "expected_terms": ["economy", "india", "अर्थव्यवस्था", "gdp"], "expected_domains": ["rbi.org.in", "wikipedia.org"]},
        {"query": "climate change ke effects", "lang": "hinglish", "category": "academic", "expected_terms": ["climate", "change", "warming", "carbon", "environment"], "expected_domains": ["nasa.gov", "wikipedia.org"]},
        {"query": "UPSC current affairs", "lang": "hinglish", "category": "government", "expected_terms": ["upsc", "india", "current", "governance", "pib"], "expected_domains": ["upsc.gov.in", "pib.gov.in", "india.gov.in"]},
        {"query": "python asyncio tutorial", "lang": "en", "category": "technical", "expected_terms": ["python", "async", "asyncio", "documentation"], "expected_domains": ["docs.python.org", "github.com"]},
        {"query": "ISRO Chandrayaan mission", "lang": "en", "category": "government", "expected_terms": ["isro", "space", "chandrayaan", "india"], "expected_domains": ["isro.gov.in", "wikipedia.org"]},
        {"query": "machine learning neural networks", "lang": "en", "category": "academic", "expected_terms": ["machine", "learning", "neural", "ai"], "expected_domains": ["arxiv.org", "wikipedia.org", "github.com"]},
        {"query": "Reserve Bank of India repo rate", "lang": "en", "category": "news", "expected_terms": ["rbi", "bank", "india", "rate", "monetary"], "expected_domains": ["rbi.org.in", "wikipedia.org"]},
        {"query": "github open source repositories", "lang": "en", "category": "navigational", "expected_terms": ["github", "code", "repository", "git"], "expected_domains": ["github.com"]},
        {"query": "react hooks documentation", "lang": "en", "category": "technical", "expected_terms": ["react", "hooks", "javascript", "component"], "expected_domains": ["react.dev", "github.com", "developer.mozilla.org"]},
        {"query": "digital india portal", "lang": "en", "category": "government", "expected_terms": ["digital", "india", "government", "portal"], "expected_domains": ["india.gov.in", "digitalindia.gov.in"]},
        {"query": "stack overflow python list comprehension", "lang": "en", "category": "technical", "expected_terms": ["python", "list", "stack"], "expected_domains": ["stackoverflow.com", "docs.python.org"]},
        {"query": "wikipedia solar system planets", "lang": "en", "category": "informational", "expected_terms": ["solar", "system", "planet", "sun"], "expected_domains": ["wikipedia.org", "nasa.gov"]},
        {"query": "best laptop under 50000 in india", "lang": "en", "category": "product", "expected_terms": ["laptop", "india", "price", "processor"], "expected_domains": []},
        {"query": "weather in delhi today", "lang": "en", "category": "local", "expected_terms": ["delhi", "weather", "india"], "expected_domains": []},
        {"query": "javascript promises mdn", "lang": "en", "category": "technical", "expected_terms": ["javascript", "promise", "mdn"], "expected_domains": ["developer.mozilla.org"]},
        {"query": "quantum computing research papers", "lang": "en", "category": "academic", "expected_terms": ["quantum", "computing", "research", "paper"], "expected_domains": ["arxiv.org", "wikipedia.org"]},
    ]

    templates_en = [
        ("informational", ["history of {}", "what is {}", "overview of {}", "{} explained", "guide to {}"]),
        ("technical", ["{} documentation", "{} tutorial", "how to use {}", "{} best practices", "{} error fix"]),
        ("news", ["latest {} news", "{} updates today", "{} announcement 2026", "{} report"]),
        ("government", ["{} government scheme", "{} official portal india", "{} ministry guidelines", "{} pib release"]),
        ("academic", ["{} research paper", "{} arxiv study", "{} journal article", "{} dataset"]),
        ("navigational", ["{} official website", "{} login portal", "{} github repo"]),
        ("product", ["{} price in india", "best {} 2026", "{} specifications review"]),
        ("local", ["{} near me", "{} in mumbai", "{} in bangalore", "{} timings"]),
    ]
    topics = [
        "python", "javascript", "rust", "linux", "docker", "kubernetes", "ai", "sql",
        "isro", "upi", "aadhaar", "gst", "rbi", "railways", "metro", "solar energy",
        "electric vehicles", "cricket", "chess", "diabetes", "nutrition", "physics",
        "chemistry", "mathematics", "economics", "space", "climate", "cybersecurity"
    ]
    hindi_queries = [
        "भारत का इतिहास", "भारतीय अंतरिक्ष अनुसंधान संगठन", "डिजिटल इंडिया योजना",
        "कृत्रिम बुद्धिमत्ता क्या है", "सौर ऊर्जा के लाभ", "भारतीय रिजर्व बैंक",
        "जलवायु परिवर्तन के कारण", "पायथन प्रोग्रामिंग भाषा", "स्वास्थ्य और योग",
        "भारतीय रेल टिकट बुकिंग", "यूपीआई डिजिटल भुगतान", "शिक्षा नीति भारत",
        "स्टार्टअप इंडिया योजना", "जीएसटी क्या है", "मौसम की जानकारी दिल्ली",
        "क्रिकेट विश्व कप", "पर्यावरण संरक्षण", "कंप्यूटर विज्ञान", "डेटा साइंस", "मशीन लर्निंग"
    ]
    hinglish_queries = [
        "python kaise sikhe", "bharat me digital payment", "upsc ki taiyari kaise kare",
        "isro ka naya mission", "laptop konsa lena chahiye", "share market basics in hindi",
        "ai se paise kaise kamaye", "github par project kaise upload kare", "rbi repo rate kya hai",
        "aadhaar card update status", "pan card link kaise kare", "train ticket status check",
        "weather delhi aaj ka", "best coding language 2026", "cyber security kya hota hai",
        "cloud computing ke fayde", "startup india registration", "mutual fund sahi hai kya",
        "electric car price india", "solar panel subsidy yojana"
    ]

    queries = []
    for item in judged:
        item_copy = dict(item)
        item_copy["judged"] = True
        queries.append(item_copy)

    for hq in hindi_queries:
        queries.append({"query": hq, "lang": "hi", "category": "informational", "judged": False})
    for hl in hinglish_queries:
        queries.append({"query": hl, "lang": "hinglish", "category": "informational", "judged": False})

    idx = 0
    while len(queries) < 305:
        cat, pats = templates_en[idx % len(templates_en)]
        topic = topics[(idx * 3 + len(queries)) % len(topics)]
        pat = pats[idx % len(pats)]
        queries.append({
            "query": pat.format(topic),
            "lang": "en",
            "category": cat,
            "judged": False
        })
        idx += 1

    with open(EVAL_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(queries, f, ensure_ascii=False, indent=2)
    return queries


def is_relevant(doc, item):
    hay = f"{doc.get('title', '')} {doc.get('snippet', '')} {doc.get('body_text', '')}".lower()
    dom = (doc.get("domain") or doc.get("canonical_domain") or "").lower()
    terms = item.get("expected_terms") or []
    doms = item.get("expected_domains") or []
    term_hits = sum(1 for t in terms if t.lower() in hay)
    dom_hit = any(d in dom for d in doms)
    return term_hits >= 1 or dom_hit


def dcg(rels):
    return sum((rel / math.log2(i + 2)) for i, rel in enumerate(rels))


def run_evaluation():
    if not os.path.exists(EVAL_JSON_PATH):
        queries = build_eval_dataset()
    else:
        with open(EVAL_JSON_PATH, "r", encoding="utf-8") as f:
            queries = json.load(f)

    latencies = []
    zero_results = 0
    total_results = 0
    duplicate_urls = 0
    p5_list, p10_list, r10_list, mrr_list, ndcg10_list = [], [], [], [], []

    for item in queries:
        q = item["query"]
        t0 = time.perf_counter()
        q_info = query_engine.understand_query(q)
        res = indexer.search_local_index(q, limit=10, query_info=q_info)
        dt_ms = (time.perf_counter() - t0) * 1000.0
        latencies.append(dt_ms)

        if not res:
            zero_results += 1
        total_results += len(res)

        seen_urls = set()
        for r in res:
            u = (r.get("canonical_url") or r.get("url") or "").lower()
            if u in seen_urls:
                duplicate_urls += 1
            seen_urls.add(u)

        if item.get("judged"):
            rels = [1 if is_relevant(r, item) else 0 for r in res[:10]]
            p5 = sum(rels[:5]) / 5.0
            p10 = sum(rels[:10]) / 10.0
            r10 = 1.0 if sum(rels[:10]) > 0 else 0.0
            rr = 0.0
            for idx, rel in enumerate(rels):
                if rel:
                    rr = 1.0 / (idx + 1)
                    break
            ideal = sorted(rels, reverse=True)
            idcg = dcg(ideal)
            ndcg = (dcg(rels) / idcg) if idcg > 0 else 0.0
            p5_list.append(p5)
            p10_list.append(p10)
            r10_list.append(r10)
            mrr_list.append(rr)
            ndcg10_list.append(ndcg)

    lat_sorted = sorted(latencies)
    p50 = lat_sorted[len(lat_sorted) // 2] if lat_sorted else 0.0
    p95 = lat_sorted[int(len(lat_sorted) * 0.95)] if lat_sorted else 0.0

    summary = {
        "total_queries": len(queries),
        "judged_queries": len(p5_list),
        "precision_at_5": round(sum(p5_list) / max(len(p5_list), 1), 4),
        "precision_at_10": round(sum(p10_list) / max(len(p10_list), 1), 4),
        "recall_at_10": round(sum(r10_list) / max(len(r10_list), 1), 4),
        "mrr": round(sum(mrr_list) / max(len(mrr_list), 1), 4),
        "ndcg_at_10": round(sum(ndcg10_list) / max(len(ndcg10_list), 1), 4),
        "zero_result_rate": round(zero_results / max(len(queries), 1), 4),
        "duplicate_result_rate": round(duplicate_urls / max(total_results, 1), 4),
        "latency_p50_ms": round(p50, 2),
        "latency_p95_ms": round(p95, 2)
    }
    print(json.dumps(summary, indent=2))
    return summary


if __name__ == "__main__":
    run_evaluation()
