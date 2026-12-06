"""
STAUNT Search Engine 2.1 — Selective Public Dataset & Common Crawl WARC Ingestion Adapters.
- Checks available disk space before ingestion (>= 200 MB free)
- Queries Common Crawl CDX index selectively (no full-corpus download)
- Fetches exact byte-range WARC records with exponential backoff & size cap
- Safely decompresses gzipped WARC records (zip-bomb protected)
- Extracts HTML, computes SimHash fingerprint, deduplicates, stores with provenance
- Saves persistent resume checkpoints in crawl_checkpoints
"""
import json
import logging
import os
import shutil
import time
import urllib.parse
import zlib
import requests

try:
    from search_engine import crawler, db, indexer
except ImportError:
    import crawler
    import db
    import indexer

logger = logging.getLogger("staunt.dataset_adapters")

DEFAULT_CC_COLLECTION = "CC-MAIN-2024-51"
ALLOWED_MIMES = {"text/html", "application/xhtml+xml"}
MAX_WARC_RECORD_BYTES = 2 * 1024 * 1024
MIN_FREE_DISK_BYTES = 200 * 1024 * 1024


def has_sufficient_disk_space(min_bytes: int = MIN_FREE_DISK_BYTES) -> tuple:
    """Verify sufficient free disk space before ingesting documents."""
    try:
        db_dir = os.path.dirname(getattr(db, "DB_PATH", os.path.abspath(__file__)))
        usage = shutil.disk_usage(db_dir)
        return (usage.free >= min_bytes, usage.free)
    except Exception:
        return (True, 0)


def save_checkpoint(checkpoint_id: str, adapter: str, cursor: str, processed_count: int):
    try:
        with db.get_db() as conn:
            conn.execute("""
                INSERT INTO crawl_checkpoints (checkpoint_id, adapter, cursor, processed_count, updated_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(checkpoint_id) DO UPDATE SET
                    cursor = excluded.cursor,
                    processed_count = excluded.processed_count,
                    updated_at = excluded.updated_at
            """, (checkpoint_id, adapter, cursor, processed_count, int(time.time())))
            conn.commit()
    except Exception as e:
        logger.warning(f"Checkpoint save note: {e}")


def load_checkpoint(checkpoint_id: str) -> dict:
    try:
        with db.get_db() as conn:
            row = conn.execute(
                "SELECT checkpoint_id, adapter, cursor, processed_count, updated_at FROM crawl_checkpoints WHERE checkpoint_id = ?",
                (checkpoint_id,)
            ).fetchone()
            return dict(row) if row else {}
    except Exception:
        return {}


def query_common_crawl_cdx(url_pattern: str, collection: str = DEFAULT_CC_COLLECTION, limit: int = 15) -> list:
    """
    Query Common Crawl CDX index selectively (no full-corpus download).
    Returns filtered HTTP 200 HTML records including WARC filename, offset, length.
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
        resp = requests.get(cdx_endpoint, params=params, timeout=12, headers={"User-Agent": crawler.USER_AGENT})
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
                    "digest": obj.get("digest", ""),
                    "filename": obj.get("filename", ""),
                    "offset": int(obj.get("offset", 0) or 0),
                    "length": int(obj.get("length", 0) or 0)
                })
    except Exception as e:
        logger.warning(f"Common Crawl CDX query failed: {e}")
    return records


def extract_html_from_warc_bytes(compressed_bytes: bytes) -> str:
    """
    Safely decompress a single gzipped WARC record with strict output byte cap
    and extract the HTTP HTML response body.
    """
    if not compressed_bytes or len(compressed_bytes) > MAX_WARC_RECORD_BYTES:
        return ""
    decompressor = zlib.decompressobj(16 + zlib.MAX_WBITS)
    raw = decompressor.decompress(compressed_bytes, MAX_WARC_RECORD_BYTES)
    text = raw.decode("utf-8", errors="replace")
    # WARC record structure: WARC headers \r\n\r\n HTTP headers \r\n\r\n HTML body
    parts = text.split("\r\n\r\n", 2)
    if len(parts) >= 3:
        return parts[2]
    if len(parts) == 2:
        return parts[1]
    return ""


def fetch_warc_record_html(filename: str, offset: int, length: int, retries: int = 2) -> str:
    """Fetch a single WARC byte-range record from Common Crawl with backoff and size cap."""
    if not filename or length <= 0 or length > MAX_WARC_RECORD_BYTES:
        return ""
    url = f"https://data.commoncrawl.org/{filename.lstrip('/')}"
    headers = {
        "User-Agent": crawler.USER_AGENT,
        "Range": f"bytes={offset}-{offset + length - 1}"
    }
    for attempt in range(retries + 1):
        try:
            resp = requests.get(url, headers=headers, timeout=12)
            if resp.status_code in (200, 206):
                return extract_html_from_warc_bytes(resp.content[:MAX_WARC_RECORD_BYTES])
        except Exception:
            pass
        if attempt < retries:
            time.sleep(0.5 * (2 ** attempt))
    return ""


def ingest_common_crawl_subset(
    url_pattern: str,
    collection: str = DEFAULT_CC_COLLECTION,
    limit: int = 10,
    checkpoint_id: str = ""
) -> dict:
    """
    Selectively discover and ingest records from Common Crawl WARC byte-ranges
    (with disk-space check, resume checkpoint, SimHash deduplication, and provenance).
    """
    ok_disk, free_bytes = has_sufficient_disk_space()
    if not ok_disk:
        return {"adapter": "common_crawl_warc", "status": "aborted_low_disk", "free_bytes": free_bytes}

    cp_id = checkpoint_id or f"cc:{collection}:{url_pattern}"
    cp = load_checkpoint(cp_id)
    last_cursor = cp.get("cursor", "")

    candidates = query_common_crawl_cdx(url_pattern, collection=collection, limit=limit)
    ingested = 0
    skipped = 0
    parsed = 0

    for rec in candidates:
        target_url = rec["url"]
        if last_cursor and target_url == last_cursor:
            skipped += 1
            continue

        html_body = fetch_warc_record_html(rec.get("filename", ""), rec.get("offset", 0), rec.get("length", 0))
        if not html_body:
            # Fallback to direct safe crawl if WARC byte-range failed
            c_res = crawler.crawl_url(target_url, max_depth=0, source_type="public_dataset", quality_score=1.1)
            if c_res.get("status") in ("indexed", "ok"):
                ingested += 1
            else:
                skipped += 1
            continue

        extracted = crawler.extract_page_content(target_url, html_body)
        parsed += 1
        title = extracted.get("title", "").strip()
        body = extracted.get("body_text", "").strip()
        if not title or len(body) < 80:
            skipped += 1
            continue

        simhash = indexer.compute_simhash(body)
        ok = indexer.upsert_document(
            url=target_url,
            title=title,
            body_text=body,
            headings=extracted.get("headings", ""),
            meta_desc=extracted.get("meta_desc", ""),
            language=extracted.get("language", "en"),
            quality_score=1.15,
            source_type="public_dataset",
            content_type="text/html",
            simhash=simhash,
            source_provenance=f"common_crawl:{collection}"
        )
        if ok:
            ingested += 1
            save_checkpoint(cp_id, "common_crawl_warc", target_url, ingested)
        else:
            skipped += 1

    return {
        "adapter": "common_crawl_warc",
        "collection": collection,
        "candidates_found": len(candidates),
        "parsed": parsed,
        "ingested": ingested,
        "skipped": skipped
    }


def ingest_open_data_records(records: list, source_name: str = "open_dataset") -> dict:
    """
    Ingest structured public dataset records (e.g., government open-data, research abstracts)
    directly into STAUNT's FTS5 index with explicit provenance, SimHash, and deduplication.
    """
    ok_disk, free_bytes = has_sufficient_disk_space()
    if not ok_disk:
        return {"adapter": source_name, "status": "aborted_low_disk", "free_bytes": free_bytes, "ingested": 0}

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
            content_type=rec.get("content_type", "dataset_record"),
            simhash=indexer.compute_simhash(body),
            source_provenance=f"public_dataset:{source_name}"
        )
        if ok:
            ingested += 1
    return {"adapter": source_name, "ingested": ingested}
