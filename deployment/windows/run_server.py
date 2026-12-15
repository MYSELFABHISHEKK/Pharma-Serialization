"""
BharatTraq Native Windows Server 2022 Launcher
- Anchors working directory to the repository root (safe under Windows Services)
- Ensures persistent local directories exist
- Verifies single-instance port availability and PostgreSQL connectivity
- Starts Uvicorn bound to configured HOST and PORT
"""

import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import socket
import sys

REPO_ROOT = Path(__file__).resolve().parents[2]
os.chdir(REPO_ROOT)
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from sqlalchemy import text
import uvicorn
from app.core.config import settings
from app.core.database import engine


def setup_runner_logger() -> logging.Logger:
    log_dir = settings.resolve_path(settings.LOG_DIR)
    log_dir.mkdir(parents=True, exist_ok=True)
    log_path = log_dir / "bharattraq-service.log"

    runner_logger = logging.getLogger("bharattraq.runner")
    runner_logger.setLevel(logging.INFO)
    if not runner_logger.handlers:
        fmt = logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")
        fh = RotatingFileHandler(str(log_path), maxBytes=10 * 1024 * 1024, backupCount=10, encoding="utf-8")
        fh.setFormatter(fmt)
        sh = logging.StreamHandler(sys.stdout)
        sh.setFormatter(fmt)
        runner_logger.addHandler(fh)
        runner_logger.addHandler(sh)
    return runner_logger


def ensure_persistent_directories() -> None:
    dirs = [
        settings.resolve_path(settings.LOG_DIR),
        settings.resolve_path(settings.BACKUP_DIR),
        settings.resolve_path(settings.OUTPUT_DIR),
        settings.resolve_path(settings.L2_IO_DIR) / "shared_folder",
        settings.resolve_path(settings.L2_IO_DIR) / "outbound",
        settings.resolve_path(settings.L2_IO_DIR) / "manual" / "outbound",
        settings.resolve_path(settings.L2_IO_DIR) / "manual" / "inbound",
        settings.resolve_path(settings.L2_IO_DIR) / "manual_uploads",
        settings.resolve_path(settings.L2_IO_DIR) / "sftp_drop",
        settings.resolve_path(settings.L2_IO_DIR) / "direct_api" / "outbound",
        settings.resolve_path(settings.L2_IO_DIR) / "callbacks",
    ]
    for d in dirs:
        d.mkdir(parents=True, exist_ok=True)


def check_port_available(host: str, port: int, runner_logger: logging.Logger) -> bool:
    probe_host = "127.0.0.1" if host in ("0.0.0.0", "::", "") else host
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if s.connect_ex((probe_host, port)) == 0:
            runner_logger.error(
                f"Port conflict detected: {probe_host}:{port} is already accepting connections. "
                "Stop the existing BharatTraq process or change PORT in .env."
            )
            return False
    return True


def check_database_ready(runner_logger: logging.Logger) -> bool:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        runner_logger.info("PostgreSQL connectivity pre-check succeeded.")
        return True
    except Exception as exc:
        runner_logger.error(
            f"PostgreSQL connectivity pre-check failed ({type(exc).__name__}). "
            "Verify PostgreSQL Windows Service is running and DATABASE_URL in .env is valid."
        )
        return False


def main() -> int:
    runner_logger = setup_runner_logger()
    ensure_persistent_directories()

    runner_logger.info(
        f"Preparing BharatTraq Windows service startup on {settings.HOST}:{settings.PORT} "
        f"(APP_ENV={settings.APP_ENV}, ROOT={REPO_ROOT})"
    )

    if not check_port_available(settings.HOST, settings.PORT, runner_logger):
        return 1

    if not check_database_ready(runner_logger):
        return 1

    try:
        uvicorn.run(
            "app.main:app",
            host=settings.HOST,
            port=settings.PORT,
            proxy_headers=True,
            forwarded_allow_ips="*",
            log_level="info",
        )
    except OSError as exc:
        runner_logger.error(f"Failed to bind {settings.HOST}:{settings.PORT}: {exc}")
        return 1
    except Exception as exc:
        runner_logger.error(f"Unexpected server exit: {type(exc).__name__}: {exc}", exc_info=True)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
