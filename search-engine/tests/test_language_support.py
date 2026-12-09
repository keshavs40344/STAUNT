import os
import sys
import unittest

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend"))
if BACKEND not in sys.path:
    sys.path.insert(0, BACKEND)

import language_support


class LanguageSupportTests(unittest.TestCase):
    def test_script_detection(self):
        cases = {
            "नमस्ते दुनिया": "hi",
            "বাংলা ভাষা": "bn",
            "ਸਤ ਸ੍ਰੀ ਅਕਾਲ": "pa",
            "ગુજરાતી ભાષા": "gu",
            "தமிழ் மொழி": "ta",
            "తెలుగు భాష": "te",
            "ಕನ್ನಡ ಭಾಷೆ": "kn",
            "മലയാളം ഭാഷ": "ml",
            "العربية": "ar",
            "日本語の天気": "ja",
            "한국어 날씨": "ko",
            "ภาษาไทย": "th",
            "русский язык": "ru",
        }
        for query, expected in cases.items():
            with self.subTest(query=query):
                self.assertEqual(language_support.detect_language(query), expected)

    def test_hinglish_and_english_separation(self):
        self.assertEqual(language_support.detect_language("python kaise sikhe"), "hinglish")
        self.assertEqual(language_support.detect_language("weather in Delhi"), "en")
        self.assertEqual(language_support.detect_language("best laptop for coding"), "en")

    def test_latin_language_markers(self):
        self.assertEqual(language_support.detect_language("hola gracias por favor"), "es")
        self.assertEqual(language_support.detect_language("bonjour merci comment"), "fr")
        self.assertEqual(language_support.detect_language("hallo danke warum"), "de")

    def test_cjk_bigram_tokenization(self):
        tokens = language_support.unicode_query_tokens("日本語の天気")
        self.assertIn("日本", tokens)
        self.assertIn("本語", tokens)
        self.assertIn("天気", tokens)

    def test_provider_locale(self):
        self.assertEqual(language_support.provider_locale("hi"), ("hi-IN", "IN", "hi"))
        self.assertEqual(language_support.provider_locale("ja"), ("ja-JP", "JP", "ja"))
        self.assertEqual(language_support.provider_locale("unknown"), ("en-IN", "IN", "en"))


if __name__ == "__main__":
    unittest.main()
