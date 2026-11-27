"""
STAUNT — Configuration Module (Backend)
Provides centralized, safe environment variable retrieval with production fallbacks.
"""
import os
import hashlib
import logging

logger = logging.getLogger("STAUNT_Config")


def get_secret_key(root_dir=None):
    """
    Safely retrieves SECRET_KEY from environment.
    In production environments, a cryptographically secure SECRET_KEY must be provided.
    In local development or testing environments, falls back to a development secret.
    """
    raw_key = os.environ.get("SECRET_KEY", "").strip()
    if raw_key:
        if len(raw_key) < 32 and (os.getenv("FLASK_ENV", "").lower() in ("production", "prod")):
            logger.warning("[SECURITY] SECRET_KEY in production is shorter than recommended 32 characters.")
        return raw_key

    is_prod = (
        os.getenv("FLASK_ENV", "").lower() in ("production", "prod")
        or bool(os.getenv("RAILWAY_ENVIRONMENT") or os.getenv("VERCEL") or os.getenv("RENDER") or os.getenv("PRODUCTION"))
    )

    if is_prod:
        logger.critical(
            "[SECURITY FATAL] SECRET_KEY environment variable is not set in production! "
            "Deterministic fallback has been eliminated. Set SECRET_KEY in deployment environment variables."
        )
        raise RuntimeError(
            "FATAL: SECRET_KEY environment variable is required in production environments to secure session state."
        )

    logger.warning("[SECURITY] SECRET_KEY not set. Using local development fallback secret.")
    return "staunt-dev-secret-key-32-bytes-long-padding"
