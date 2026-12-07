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


def test_cache_invalidation_and_edge_queries():
    import indexer
    # Empty & special char queries must not crash
    assert indexer.search_local_index("") == []
    assert indexer.search_local_index("!@#$%^&*()") == []

    # Cache invalidation on upsert & delete
    u = "https://example.org/cache-invalidation-test"
    indexer.upsert_document(
        url=u,
        title="UniqueStauntCacheToken991",
        body_text="UniqueStauntCacheToken991 detailed test content for cache invalidation verification across multiple words and sentences."
    )
    res1 = indexer.search_local_index("UniqueStauntCacheToken991", limit=5)
    assert any(r["url"] == u for r in res1)

    indexer.delete_document(u)
    res2 = indexer.search_local_index("UniqueStauntCacheToken991", limit=5)
    assert not any(r["url"] == u for r in res2)


def test_concurrent_search_queries():
    from concurrent.futures import ThreadPoolExecutor
    import indexer
    queries = ["python", "india", "constitution", "economy", "isro", "javascript"]
    with ThreadPoolExecutor(max_workers=4) as ex:
        results = list(ex.map(lambda q: indexer.search_local_index(q, limit=5), queries))
    assert len(results) == len(queries)
    assert all(isinstance(r, list) for r in results)


def test_fts5_update_delete_and_reindex_consistency():
    import indexer
    u = "https://example.org/fts5-sync-test-23"
    # 1. Insert with OldTokenAlpha
    indexer.upsert_document(
        url=u,
        title="FTS5 Sync OldTokenAlpha",
        body_text="FTS5 Sync OldTokenAlpha detailed content for testing external-content FTS5 synchronization."
    )
    assert any(r["url"] == u for r in indexer.search_local_index("OldTokenAlpha", limit=5))

    # 2. Update with NewTokenBeta -> OldTokenAlpha must disappear, NewTokenBeta must appear
    indexer.upsert_document(
        url=u,
        title="FTS5 Sync NewTokenBeta",
        body_text="FTS5 Sync NewTokenBeta updated detailed content replacing the old token completely."
    )
    assert not any(r["url"] == u for r in indexer.search_local_index("OldTokenAlpha", limit=5))
    assert any(r["url"] == u for r in indexer.search_local_index("NewTokenBeta", limit=5))

    # 3. Reindex does not duplicate
    cnt = indexer.reindex_all()
    assert cnt >= 80
    res_after_reindex = indexer.search_local_index("NewTokenBeta", limit=5)
    assert sum(1 for r in res_after_reindex if r["url"] == u) == 1

    # 4. Delete removes from FTS5 search results
    assert indexer.delete_document(u) is True
    assert not any(r["url"] == u for r in indexer.search_local_index("NewTokenBeta", limit=5))


def test_site_operator_rejects_prefix_spoof():
    import indexer
    u_good = "https://docs.example.com/guide-23"
    u_spoof = "https://notexample.com/guide-23"
    indexer.upsert_document(url=u_good, title="ExampleGuideToken23", body_text="ExampleGuideToken23 valid subdomain guide content.")
    indexer.upsert_document(url=u_spoof, title="ExampleGuideToken23", body_text="ExampleGuideToken23 unrelated spoof domain content.")
    try:
        q_info = query_engine.understand_query("site:example.com ExampleGuideToken23")
        res = indexer.search_local_index("ExampleGuideToken23", limit=10, query_info=q_info)
        urls = [r["url"] for r in res]
        assert u_good in urls
        assert u_spoof not in urls
    finally:
        indexer.delete_document(u_good)
        indexer.delete_document(u_spoof)


def test_symspell_and_technical_identifiers():
    import spell_checker
    # Protected technical identifiers
    q_cpp = query_engine.understand_query("C++ pointers")
    assert "c++" in q_cpp["tokens"]
    q_node = query_engine.understand_query("Node.js tutorial")
    assert "node.js" in q_node["tokens"]

    # SymSpell delete-index correction
    res = spell_checker.correct_query("pythn programing")
    assert res["has_correction"] is True
    assert "python" in res["corrected_query"]


def test_api_limit_param():
    import server
    client = server.app.test_client()
    r = client.get("/api/search?q=India&limit=3&region=in&safesearch=strict")
    assert r.status_code == 200
    data = r.get_json()
    assert len(data.get("results", [])) <= 3


def test_hindi_snippet_and_sitemap_ssrf():
    import search_validator
    hindi_body = "यह एक सामान्य परिचय है। भारत का संविधान दुनिया का सबसे लंबा लिखित संविधान है। इसमें नागरिकों के मौलिक अधिकार शामिल हैं।"
    snip = search_validator.generate_best_snippet(hindi_body, query="भारत का संविधान", max_len=140)
    assert "संविधान" in snip, f"Hindi snippet lost query passage: {snip}"
    assert crawler.parse_sitemap("http://127.0.0.1/sitemap.xml") == []


def test_privacy_headers_and_admin_auth_guards():
    import server
    client = server.app.test_client()

    # 1. Privacy headers & no personal LinkedIn exposure
    r_home = client.get("/")
    assert r_home.status_code == 200
    assert r_home.headers.get("Referrer-Policy") == "no-referrer"
    assert "interest-cohort=()" in (r_home.headers.get("Permissions-Policy") or "")
    assert b"keshav-thakur" not in r_home.data

    # 2. Private endpoints must set Cache-Control: no-store and reject unauthenticated mutations
    r_exp = client.get("/api/export")
    assert r_exp.status_code == 401
    assert "no-store" in (r_exp.headers.get("Cache-Control") or "")

    r_pref = client.post("/api/preferences", json={"theme": "dark"})
    assert r_pref.status_code == 401

    # 3. Remote callers without DEBUG_KEY cannot access admin/crawler endpoints
    remote_headers = {"X-Forwarded-For": "203.0.113.5"}
    assert client.get("/api/coverage/metrics", headers=remote_headers).status_code == 403
    assert client.get("/api/crawler/diagnostics", headers=remote_headers).status_code == 403
    assert client.post("/api/index/compact", headers=remote_headers).status_code == 403


def test_coop_corp_headers():
    import server
    client = server.app.test_client()
    r = client.get("/")
    assert r.headers.get("Cross-Origin-Opener-Policy") == "same-origin"
    assert r.headers.get("Cross-Origin-Resource-Policy") == "same-origin"
