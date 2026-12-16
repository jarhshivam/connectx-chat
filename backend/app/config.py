from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "ConnectX"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"

    # Database: PostgreSQL in production (e.g., postgresql://user:pass@host:5432/connectx)
    # Falls back to local SQLite only if DATABASE_URL is not provided in local dev.
    DATABASE_URL: str = "sqlite:///./connectx.db"

    # JWT Security
    JWT_SECRET_KEY: str = "dev-only-change-in-production-super-secret-key-64chars"
    JWT_REFRESH_SECRET_KEY: str = "dev-only-change-in-production-refresh-secret-key-64chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24h for mobile UX; refresh token rotates it
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    # CORS
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,capacitor://localhost,http://localhost,https://localhost"

    # File Uploads
    UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_MB: int = 25

    # Rate limiting (requests per minute per IP)
    RATE_LIMIT_PER_MINUTE: int = 120

    # WebRTC STUN / TURN
    STUN_SERVERS: str = "stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302"
    TURN_SERVER_URL: str = ""
    TURN_USERNAME: str = ""
    TURN_CREDENTIAL: str = ""

    # Firebase Cloud Messaging (optional; required for remote push when app is killed)
    FCM_SERVER_KEY: str = ""

    # Admin bootstrap (optional)
    FIRST_ADMIN_EMAIL: str = "admin@connectx.chat"
    FIRST_ADMIN_PASSWORD: str = "Admin@ConnectX2026!"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def cors_origins_list(self) -> List[str]:
        if self.CORS_ORIGINS.strip() == "*":
            return ["*"]
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache()
def get_settings() -> Settings:
    return Settings()
