from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    APP_ENV: str = "development"
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    DATABASE_URL: str = "postgresql://postgres:YourSecurePassword123@localhost:5432/bt_sn_db"
    API_KEY: str = "BT_SN_PORTAL_SECRET_KEY_123"
    LOG_DIR: str = "logs"
    BACKUP_DIR: str = "backups"
    L2_IO_DIR: str = "l2_io"
    OUTPUT_DIR: str = "output"

    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore"
    )

    @property
    def base_dir(self) -> Path:
        return PROJECT_ROOT

    def resolve_path(self, path_value: str) -> Path:
        p = Path(path_value)
        return p if p.is_absolute() else (PROJECT_ROOT / p)


settings = Settings()
