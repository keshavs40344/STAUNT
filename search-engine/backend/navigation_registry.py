"""Curated direct-navigation routes for well-known platform destinations.

This is deliberately an allow-list: the module never constructs a URL from an
arbitrary query or guesses a person's profile URL.
"""
import re
import unicodedata


PLATFORM_ROUTES = {
    "instagram": {
        "aliases": ("instagram",),
        "name": "Instagram",
        "home": "https://www.instagram.com/",
        "login": "https://www.instagram.com/accounts/login/",
        "docs": "https://developers.facebook.com/docs/instagram-api/",
        "domain": "instagram.com",
    },
    "facebook": {
        "aliases": ("facebook", "fb"),
        "name": "Facebook",
        "home": "https://www.facebook.com/",
        "login": "https://www.facebook.com/login/",
        "docs": "https://developers.facebook.com/docs/graph-api/",
        "domain": "facebook.com",
    },
    "youtube": {
        "aliases": ("youtube", "you tube"),
        "name": "YouTube",
        "home": "https://www.youtube.com/",
        "login": "https://accounts.google.com/",
        "docs": "https://developers.google.com/youtube/v3",
        "domain": "youtube.com",
    },
    "linkedin": {
        "aliases": ("linkedin", "linked in"),
        "name": "LinkedIn",
        "home": "https://www.linkedin.com/",
        "login": "https://www.linkedin.com/login",
        "docs": "https://learn.microsoft.com/en-us/linkedin/shared/api-guide/concepts",
        "domain": "linkedin.com",
    },
    "github": {
        "aliases": ("github", "git hub"),
        "name": "GitHub",
        "home": "https://github.com/",
        "login": "https://github.com/login",
        "docs": "https://docs.github.com/en",
        "domain": "github.com",
    },
    "reddit": {
        "aliases": ("reddit",),
        "name": "Reddit",
        "home": "https://www.reddit.com/",
        "login": "https://www.reddit.com/login/",
        "docs": "https://www.reddit.com/dev/api/",
        "domain": "reddit.com",
    },
    "x": {
        "aliases": ("twitter",),
        "name": "X",
        "home": "https://x.com/",
        "login": "https://x.com/i/flow/login",
        "docs": "https://docs.x.com/overview",
        "domain": "x.com",
    },
    "tiktok": {
        "aliases": ("tiktok", "tik tok"),
        "name": "TikTok",
        "home": "https://www.tiktok.com/",
        "login": "https://www.tiktok.com/login",
        "docs": "https://developers.tiktok.com/doc/overview",
        "domain": "tiktok.com",
    },
    "wikipedia": {
        "aliases": ("wikipedia", "wiki"),
        "name": "Wikipedia",
        "home": "https://www.wikipedia.org/",
        "login": "https://en.wikipedia.org/w/index.php?title=Special:UserLogin",
        "docs": "https://www.mediawiki.org/wiki/API:Main_page",
        "domain": "wikipedia.org",
    },
    "google": {
        "aliases": ("google",),
        "name": "Google",
        "home": "https://www.google.com/",
        "login": "https://accounts.google.com/",
        "docs": "https://developers.google.com/",
        "domain": "google.com",
    },
    "gmail": {
        "aliases": ("gmail", "google mail"),
        "name": "Gmail",
        "home": "https://mail.google.com/",
        "login": "https://accounts.google.com/",
        "docs": "https://developers.google.com/gmail",
        "domain": "mail.google.com",
    },
    "whatsapp": {
        "aliases": ("whatsapp", "whats app"),
        "name": "WhatsApp",
        "home": "https://www.whatsapp.com/",
        "login": "https://web.whatsapp.com/",
        "docs": "https://developers.facebook.com/docs/whatsapp/",
        "domain": "whatsapp.com",
    },
    "telegram": {
        "aliases": ("telegram",),
        "name": "Telegram",
        "home": "https://telegram.org/",
        "login": "https://web.telegram.org/",
        "docs": "https://core.telegram.org/",
        "domain": "telegram.org",
    },
}

_LOGIN_SUFFIXES = {"login", "log in", "sign in", "signin", "sign-in"}
_DOC_SUFFIXES = {
    "api", "api docs", "api documentation", "developer docs",
    "developer documentation", "docs", "documentation",
}
_HOME_SUFFIXES = {"", "home", "homepage", "website", "official", "official website", "official site"}
_NON_NAVIGATION_TERMS = {
    "vs", "versus", "compare", "comparison", "alternative", "alternatives",
    "review", "reviews", "features", "meaning", "history", "news", "price",
    "pricing", "pros", "cons",
}


def _normalize(value):
    value = unicodedata.normalize("NFKC", value or "").casefold()
    value = value.replace("&", " and ")
    value = re.sub(r"[\u200c\u200d]", "", value)
    return re.sub(r"[\s\-_]+", " ", value).strip(" .:/?")


def resolve_navigation_query(query):
    """Return an allow-listed destination for exact platform navigation queries."""
    normalized = _normalize(query)
    if not normalized:
        return None

    # Do not hijack comparisons, reviews, alternatives, or person/entity searches.
    if any(term in normalized.split() for term in _NON_NAVIGATION_TERMS):
        return None

    aliases = sorted(
        ((alias, route) for route in PLATFORM_ROUTES.values() for alias in route["aliases"]),
        key=lambda item: len(item[0]),
        reverse=True,
    )
    for alias, route in aliases:
        if normalized == alias:
            suffix = ""
        elif normalized.startswith(alias + " "):
            suffix = normalized[len(alias):].strip()
        else:
            continue

        if suffix in _LOGIN_SUFFIXES:
            action = "login"
            destination = route["login"]
            label = "Sign in"
        elif suffix in _DOC_SUFFIXES:
            action = "documentation"
            destination = route["docs"]
            label = "Developer documentation"
        elif suffix in _HOME_SUFFIXES:
            action = "website"
            destination = route["home"]
            label = "Official website"
        else:
            return None

        return {
            "platform": route["name"],
            "action": action,
            "title": f"{route['name']} — {label}",
            "url": destination,
            "domain": route["domain"],
            "source": "curated_official_destination_registry",
        }

    return None
