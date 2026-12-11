"""Application configuration loaded from environment variables."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings for the SQUEEZ Golf Trips FastAPI modular monolith."""

    APP_NAME: str = "SQUEEZ Golf Trips API"
    APP_ENV: str = "development"
    API_V1_PREFIX: str = "/api/v1"
    DATABASE_URL: str = "sqlite:///./squeez_golf.db"
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000,https://golf-snowy-xi.vercel.app"

    # Authentication & Demo Guardrails
    JWT_SECRET_KEY: str = "squeez-prototype-dev-secret-change-in-production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720
    DEMO_AUTH_ENABLED: bool = True

    # AI Integration (Zero-cost Google Gemini AI Studio Free Tier + Guardrails)
    AI_ENABLED: bool = False
    AI_PROVIDER: str = "gemini"
    AI_MODEL: str = "gemini-3.1-flash-lite"
    GEMINI_API_KEY: str = ""
    AI_DEMO_EXPIRES_AT: str = ""  # ISO-8601 UTC timestamp (e.g. 2026-12-13T23:59:59Z)
    AI_DAILY_LIMIT_GLOBAL: int = 120
    AI_DAILY_LIMIT_PER_USER: int = 25
    AI_RPM_LIMIT_PER_USER: int = 5
    AI_TIMEOUT_SECONDS: float = 25.0

    # Persistent Media Object Storage (Cloudflare R2 — optional; falls back to local/demo storage)
    R2_ACCOUNT_ID: str = ""
    R2_ACCESS_KEY_ID: str = ""
    R2_SECRET_ACCESS_KEY: str = ""
    R2_BUCKET_NAME: str = ""
    R2_PUBLIC_URL: str = ""  # Optional public custom domain or r2.dev base URL

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        """Return parsed list of allowed CORS origin URLs."""
        return [
            origin.strip().rstrip("/")
            for origin in self.CORS_ORIGINS.split(",")
            if origin.strip()
        ]

    @property
    def database_backend(self) -> str:
        """Identify active database dialect ('sqlite' or 'postgresql')."""
        lowered = self.DATABASE_URL.lower()
        if lowered.startswith("postgresql"):
            return "postgresql"
        if lowered.startswith("sqlite"):
            return "sqlite"
        return lowered.split(":", 1)[0]


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
