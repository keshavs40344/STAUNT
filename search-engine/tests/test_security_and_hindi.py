import os
import sys

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend"))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

import crawler
import query_engine
import dataset_adapters


def test_ssrf_blocking():
    unsafe = [
        "http://127.0.0.1:8080/admin",
        "http://localhost/secret",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.1/",
        "http://192.168.1.1/",
        "file:///etc/passwd",
        "javascript:alert(1)",
        "https://user:pass@example.com/",
    ]
    for u in unsafe:
        assert crawler.is_safe_url(u) is False, f"SSRF URL was NOT blocked: {u}"


def test_archive_bomb_byte_cap():
    class OversizedResp:
        headers = {"Content-Length": "1000"}
        encoding = "utf-8"
        closed = False
        def iter_content(self, chunk_size=16384):
            yield b"A" * 500
        def close(self):
            self.closed = True

    r1 = OversizedResp()
    try:
        crawler.safe_read_limited_body(r1, max_bytes=300)
        assert False, "Should reject oversized Content-Length"
    except ValueError:
        assert r1.closed is True

    class StreamBombResp:
        headers = {}
        encoding = "utf-8"
        closed = False
        def iter_content(self, chunk_size=16384):
            yield b"A" * 500
            yield b"B" * 500
        def close(self):
            self.closed = True

    r2 = StreamBombResp()
    body = crawler.safe_read_limited_body(r2, max_bytes=300)
    assert len(body) == 300 and r2.closed is True


def test_hindi_and_hinglish_understanding():
    q1 = query_engine.understand_query("भारत का संविधान")
    assert q1["language"] == "hi"
    assert "constitution" in q1["expanded_terms"] and "india" in q1["expanded_terms"]

    q2 = query_engine.understand_query("bharat ka samvidhan")
    assert q2["language"] == "hinglish"
    assert "constitution" in q2["expanded_terms"] and "india" in q2["expanded_terms"]

    q3 = query_engine.understand_query("भारत की अर्थव्यवस्था")
    assert q3["language"] == "hi"
    assert "economy" in q3["expanded_terms"]

    q4 = query_engine.understand_query("climate change ke effects")
    assert q4["language"] == "hinglish"
    assert "impact" in q4["expanded_terms"] or "climate" in q4["tokens"]

    q5 = query_engine.understand_query("UPSC current affairs")
    assert q5["freshness_required"] is True


def test_open_data_adapter():
    import indexer
    res = dataset_adapters.ingest_open_data_records([
        {
            "url": "https://example.org/invalid-test",
            "title": "Test",
            "body_text": "Sample"
        }
    ], source_name="unit_test")
    indexer.delete_document("https://example.org/invalid-test")
    assert "ingested" in res
