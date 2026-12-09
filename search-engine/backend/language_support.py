"""Language and locale helpers for multilingual STAUNT query processing."""
import re
import unicodedata


_SCRIPT_PATTERNS = (
    ("ja", re.compile(r"[\u3040-\u30ff]")),
    ("zh", re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff]")),
    ("ko", re.compile(r"[\uac00-\ud7af\u1100-\u11ff]")),
    ("hi", re.compile(r"[\u0900-\u097f]")),
    ("bn", re.compile(r"[\u0980-\u09ff]")),
    ("pa", re.compile(r"[\u0a00-\u0a7f]")),
    ("gu", re.compile(r"[\u0a80-\u0aff]")),
    ("or", re.compile(r"[\u0b00-\u0b7f]")),
    ("ta", re.compile(r"[\u0b80-\u0bff]")),
    ("te", re.compile(r"[\u0c00-\u0c7f]")),
    ("kn", re.compile(r"[\u0c80-\u0cff]")),
    ("ml", re.compile(r"[\u0d00-\u0d7f]")),
    ("ar", re.compile(r"[\u0600-\u06ff]")),
    ("ru", re.compile(r"[\u0400-\u052f]")),
    ("el", re.compile(r"[\u0370-\u03ff]")),
    ("th", re.compile(r"[\u0e00-\u0e7f]")),
    ("he", re.compile(r"[\u0590-\u05ff]")),
    ("ka", re.compile(r"[\u10a0-\u10ff]")),
    ("hy", re.compile(r"[\u0530-\u058f]")),
    ("am", re.compile(r"[\u1200-\u137f]")),
)

# Distinctive romanized Hindi terms. Common English words such as "in", "me",
# "is", and "on" are intentionally excluded to reduce false Hinglish matches.
_HINGLISH_MARKERS = {
    "kaise", "kya", "hai", "hain", "karna", "karo", "kare", "ka", "ki", "ke",
    "ko", "mein", "se", "nahi", "nahin", "kyun", "kyu", "mujhe", "tum",
    "aap", "kahan", "kab", "kitna", "kitni", "chahiye", "batao", "samjhao",
    "banao", "sikhe", "seekhe", "hota", "hoti", "hote", "mera", "meri",
    "apna", "apni", "unka", "unka", "kyunki", "lekin", "aur", "paise",
}

_LATIN_MARKERS = {
    "es": {"qué", "como", "cómo", "hola", "gracias", "por", "para", "porque", "donde", "cuándo", "precio"},
    "fr": {"bonjour", "merci", "avec", "pour", "pourquoi", "comment", "quel", "quelle", "est", "pas"},
    "de": {"hallo", "danke", "und", "oder", "warum", "wie", "was", "ist", "nicht", "preis"},
    "pt": {"olá", "obrigado", "obrigada", "como", "porque", "para", "preço", "você", "não"},
    "it": {"ciao", "grazie", "come", "perché", "perche", "quanto", "prezzo", "non", "sono"},
    "nl": {"hallo", "dank", "waarom", "hoe", "wat", "niet", "prijs", "met"},
}

# Bing market/language values. Unknown languages fall back to India English
# rather than silently claiming a provider has full native-language support.
_PROVIDER_LOCALES = {
    "en": ("en-IN", "IN", "en"),
    "hi": ("hi-IN", "IN", "hi"),
    "hinglish": ("hi-IN", "IN", "hi"),
    "bn": ("bn-BD", "BD", "bn"),
    "pa": ("pa-IN", "IN", "pa"),
    "gu": ("gu-IN", "IN", "gu"),
    "or": ("or-IN", "IN", "or"),
    "ta": ("ta-IN", "IN", "ta"),
    "te": ("te-IN", "IN", "te"),
    "kn": ("kn-IN", "IN", "kn"),
    "ml": ("ml-IN", "IN", "ml"),
    "ar": ("ar-SA", "SA", "ar"),
    "ru": ("ru-RU", "RU", "ru"),
    "ja": ("ja-JP", "JP", "ja"),
    "zh": ("zh-CN", "CN", "zh"),
    "ko": ("ko-KR", "KR", "ko"),
    "el": ("el-GR", "GR", "el"),
    "th": ("th-TH", "TH", "th"),
    "he": ("he-IL", "IL", "he"),
    "ka": ("ka-GE", "GE", "ka"),
    "hy": ("hy-AM", "AM", "hy"),
    "am": ("am-ET", "ET", "am"),
    "es": ("es-ES", "ES", "es"),
    "fr": ("fr-FR", "FR", "fr"),
    "de": ("de-DE", "DE", "de"),
    "pt": ("pt-BR", "BR", "pt"),
    "it": ("it-IT", "IT", "it"),
    "nl": ("nl-NL", "NL", "nl"),
}


def detect_language(query: str) -> str:
    """Detect common writing systems and selected Latin-script languages."""
    if not query or not query.strip():
        return "en"

    text = unicodedata.normalize("NFKC", query)
    for language, pattern in _SCRIPT_PATTERNS:
        if pattern.search(text):
            # Devanagari is shared by Hindi and Marathi; use a small marker
            # set to distinguish obvious Marathi queries, otherwise retain hi.
            if language == "hi":
                words = set(re.findall(r"[a-zA-Z]+", text.casefold()))
                if words & {"marathi", "maharashtra"}:
                    return "mr"
            return language

    words = set(re.findall(r"[^\W_]+", text.casefold(), flags=re.UNICODE))
    hinglish_hits = words & _HINGLISH_MARKERS
    if len(hinglish_hits) >= 2 or (len(hinglish_hits) == 1 and len(words) <= 3):
        return "hinglish"

    # Prefer a single strong lexical signal only when it is not a common
    # English function word. Otherwise require two language markers.
    for language, markers in _LATIN_MARKERS.items():
        hits = words & markers
        if len(hits) >= 2 or (len(hits) == 1 and len(words) <= 2):
            return language

    return "en"


def provider_locale(language: str):
    """Return (market, country code, Accept-Language tag) for web providers."""
    return _PROVIDER_LOCALES.get((language or "en").lower(), _PROVIDER_LOCALES["en"])


def unicode_query_tokens(text: str):
    """Tokenize Unicode text while retaining combining marks and technical signs."""
    if not text:
        return []
    normalized = unicodedata.normalize("NFKC", text).casefold()
    pattern = r"[\w\u0300-\u036f\u0600-\u06ff\u0900-\u0dff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af+#.]+"
    tokens = [token for token in re.findall(pattern, normalized, flags=re.UNICODE) if token]
    language = detect_language(normalized)
    if language in ("ja", "zh", "ko", "th"):
        # Lightweight overlapping bigrams help index/query alignment where
        # whitespace is not a reliable word boundary. Preserve full token too.
        segmented = []
        for token in tokens:
            if len(token) <= 2:
                segmented.append(token)
            else:
                segmented.extend(token[i:i + 2] for i in range(len(token) - 1))
        return list(dict.fromkeys(segmented))
    return tokens
