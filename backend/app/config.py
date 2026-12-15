from functools import lru_cache
from pathlib import Path
import ipaddress
import re
from urllib.parse import urlsplit

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[2]
_DEV_JWT_SECRET = "greentrip-dev-secret-jwt-key-2026-very-secure"
_INSECURE_JWT_DEFAULTS = frozenset({_DEV_JWT_SECRET, "change-me", ""})
_DEPLOYED_ENVS = frozenset({"production", "prod", "staging"})
_SUPABASE_DB_HOST_RE = re.compile(r"^(https?://)db\.([a-z0-9-]+\.supabase\.co)", re.IGNORECASE)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(ROOT_DIR / ".env"), ".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,
    )

    APP_ENV: str = "development"
    RATE_LIMIT_ENABLED: bool = True
    DATABASE_URL: str = ""
    SQLITE_FALLBACK_ENABLED: bool = False
    SQLITE_DATABASE_PATH: str = ""
    TEST_DATABASE_PATH: str = ""
    APP_DATA_DIR: str = ""
    ASSISTANT_STORE_PATH: str = ""
    SUPABASE_URL: str = ""
    SUPABASE_PUBLISHABLE_KEY: str = ""
    SUPABASE_SECRET_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_AVATAR_BUCKET: str = "user-avatars"
    NEO4J_URI: str = ""
    NEO4J_USERNAME: str = ""
    NEO4J_PASSWORD: str = ""
    NEO4J_DATABASE: str = "neo4j"
    JWT_SECRET_KEY: str = _DEV_JWT_SECRET
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=10080, gt=0)
    FRONTEND_URL: str = "http://localhost:5173"
    PUBLIC_API_URL: str = ""
    CORS_ORIGINS: str = ""
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "noreply@greentrip.vn"
    SMTP_FROM_NAME: str = "GreenTrip AI"
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_PLACES_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    REDIS_URL: str = ""
    GEOAPIFY_API_KEY: str = ""
    ORS_API_KEY: str = ""
    POI_CACHE_TTL_SECONDS: int = Field(default=300, ge=10, le=3600)
    ENABLE_EXPERIMENTAL_IN_TRIP_COMMUNITY: bool = False

    @property
    def experimental_in_trip_community_enabled(self) -> bool:
        return bool(self.ENABLE_EXPERIMENTAL_IN_TRIP_COMMUNITY or self.APP_ENV == "test")

    @model_validator(mode="after")
    def validate_security_settings(self) -> "Settings":
        if self.SUPABASE_URL:
            self.SUPABASE_URL = _SUPABASE_DB_HOST_RE.sub(r"\1\2", self.SUPABASE_URL.strip()).rstrip("/")
        normalized_env = self.APP_ENV.strip().lower() or "development"
        self.APP_ENV = normalized_env
        if normalized_env not in {"development", "test", "staging", "production", "prod"}:
            raise ValueError("APP_ENV must be development, test, staging, production or prod.")
        if '*' in self.FRONTEND_URL:
            raise ValueError("FRONTEND_URL cannot use a wildcard origin with credentials.")
        if normalized_env in _DEPLOYED_ENVS:
            secret = self.JWT_SECRET_KEY.strip()
            if secret in _INSECURE_JWT_DEFAULTS or len(secret) < 32:
                raise ValueError(
                    "JWT_SECRET_KEY must be set to a strong secret (>= 32 chars) when APP_ENV is staging or production."
                )
            if not self.DATABASE_URL.strip():
                raise ValueError("DATABASE_URL is required in staging/production.")
            if urlsplit(self.DATABASE_URL.strip()).scheme not in {"postgres", "postgresql"}:
                raise ValueError("DATABASE_URL must be a PostgreSQL connection URI.")
            self._validate_public_url(self.FRONTEND_URL, "FRONTEND_URL", origin_only=True)
            self._validate_public_url(self.PUBLIC_API_URL, "PUBLIC_API_URL")
            for origin in self.CORS_ORIGINS.split(','):
                if origin.strip():
                    self._validate_public_url(origin.strip(), "CORS_ORIGINS", origin_only=True)
            self.FRONTEND_URL = self.FRONTEND_URL.strip().rstrip('/')
            self.PUBLIC_API_URL = self.PUBLIC_API_URL.strip().rstrip('/')
        elif '*' in self.CORS_ORIGINS:
            raise ValueError("CORS_ORIGINS cannot use wildcard origins with credentials.")
        return self

    @staticmethod
    def _validate_public_url(value: str, name: str, *, origin_only: bool = False) -> None:
        try:
            url = urlsplit(value.strip())
            host = (url.hostname or '').lower().rstrip('.')
            port = url.port
            invalid = (url.scheme != 'https' or not host or '*' in value or any(c.isspace() for c in value) or bool(url.username or url.password)
                       or '?' in value or '#' in value or (port is not None and port < 1) or (origin_only and url.path not in ('', '/'))
                       or host == 'localhost' or host.endswith('.localhost'))
            try:
                address = ipaddress.ip_address(host)
                invalid = invalid or address.is_loopback or address.is_unspecified
                if getattr(address, 'ipv4_mapped', None):
                    invalid = invalid or address.ipv4_mapped.is_loopback or address.ipv4_mapped.is_unspecified
            except ValueError:
                invalid = invalid or not all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label) for label in host.encode('idna').decode().split('.'))
            if invalid:
                raise ValueError
        except ValueError:
            raise ValueError(f"{name} must be an explicitly configured public HTTPS {'origin' if origin_only else 'URL'}.") from None

    @property
    def cors_allowed_origins(self) -> list[str]:
        origins = [self.FRONTEND_URL, *self.CORS_ORIGINS.split(',')]
        if self.APP_ENV not in _DEPLOYED_ENVS:
            origins.extend(['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:3000', 'http://127.0.0.1:3000'])
        normalized = []
        for origin in origins:
            value = origin.strip().rstrip('/')
            if not value:
                continue
            url = urlsplit(value)
            if url.hostname and url.path == '':
                host = url.hostname.encode('idna').decode().lower()
                host = f'[{host}]' if ':' in host else host
                port = url.port
                suffix = f':{port}' if port and (url.scheme, port) not in {('https', 443), ('http', 80)} else ''
                value = f'{url.scheme}://{host}{suffix}'
            if value not in normalized:
                normalized.append(value)
        return normalized

    @property
    def gemini_configured(self) -> bool:
        return bool(self.GEMINI_API_KEY and self.GEMINI_API_KEY.strip())

    @property
    def smtp_configured(self) -> bool:
        return bool(self.SMTP_HOST and self.SMTP_USER and self.SMTP_PASSWORD)

    @property
    def neo4j_configured(self) -> bool:
        return bool(self.NEO4J_URI and self.NEO4J_USERNAME and self.NEO4J_PASSWORD)

    @property
    def supabase_configured(self) -> bool:
        return bool(
            self.SUPABASE_URL
            and (
                self.SUPABASE_PUBLISHABLE_KEY
                or self.SUPABASE_SECRET_KEY
                or self.SUPABASE_SERVICE_ROLE_KEY
                or self.SUPABASE_ANON_KEY
            )
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()


def require_experimental_in_trip_community() -> None:
    from fastapi import HTTPException, status

    if not get_settings().experimental_in_trip_community_enabled:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tính năng thử nghiệm này hiện chưa được bật.",
        )
