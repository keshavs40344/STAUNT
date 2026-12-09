import os
import sys
import unittest

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend"))
if BACKEND not in sys.path:
    sys.path.insert(0, BACKEND)

import navigation_registry


class NavigationRegistryTests(unittest.TestCase):
    def test_exact_homepage_queries(self):
        cases = {
            "Instagram": "https://www.instagram.com/",
            "GitHub": "https://github.com/",
            "YouTube": "https://www.youtube.com/",
            "LinkedIn": "https://www.linkedin.com/",
        }
        for query, expected_url in cases.items():
            with self.subTest(query=query):
                resolved = navigation_registry.resolve_navigation_query(query)
                self.assertIsNotNone(resolved)
                self.assertEqual(resolved["url"], expected_url)

    def test_login_destinations(self):
        result = navigation_registry.resolve_navigation_query("Instagram login")
        self.assertEqual(result["action"], "login")
        self.assertEqual(result["url"], "https://www.instagram.com/accounts/login/")

    def test_documentation_destinations(self):
        result = navigation_registry.resolve_navigation_query("GitHub API documentation")
        self.assertEqual(result["action"], "documentation")
        self.assertEqual(result["url"], "https://docs.github.com/en")

    def test_comparisons_and_alternatives_are_not_redirected(self):
        for query in ("Instagram vs Facebook", "Instagram alternatives", "GitHub review"):
            with self.subTest(query=query):
                self.assertIsNone(navigation_registry.resolve_navigation_query(query))

    def test_person_search_is_not_redirected(self):
        self.assertIsNone(navigation_registry.resolve_navigation_query("Virat Kohli Instagram"))

    def test_arbitrary_query_is_not_redirected(self):
        self.assertIsNone(navigation_registry.resolve_navigation_query("instagram growth strategy"))


if __name__ == "__main__":
    unittest.main()
