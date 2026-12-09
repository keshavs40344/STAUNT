import os
import sys
import unittest

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend"))
if BACKEND not in sys.path:
    sys.path.insert(0, BACKEND)

import search_core


class ExternalRelevanceTests(unittest.TestCase):
    def test_single_token_must_match_whole_token(self):
        good = {"title": "Python tutorial", "url": "https://docs.python.org/", "snippet": ""}
        bad = {"title": "Pythonesque patterns", "url": "https://example.com/", "snippet": ""}
        self.assertTrue(search_core._is_relevant_to_query(good, "python"))
        self.assertFalse(search_core._is_relevant_to_query(bad, "python"))

    def test_multi_token_requires_core_overlap(self):
        good = {"title": "Python asyncio documentation", "url": "https://docs.python.org/", "snippet": ""}
        bad = {"title": "Python history", "url": "https://example.com/", "snippet": ""}
        self.assertTrue(search_core._is_relevant_to_query(good, "python asyncio tutorial"))
        self.assertFalse(search_core._is_relevant_to_query(bad, "python asyncio tutorial"))

    def test_empty_query_has_no_false_relevance(self):
        self.assertFalse(search_core._is_relevant_to_query({"title": "Home"}, ""))


if __name__ == "__main__":
    unittest.main()
