from contextlib import asynccontextmanager
import logging
from logging.handlers import RotatingFileHandler
import os
from fastapi import FastAPI, Request, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import text
from app.core.config import settings

# Anchor working directory when launched as a Windows Service (e.g. from System32)
if not os.path.isdir("app/static") and os.path.isdir(str(settings.base_dir / "app" / "static")):
    os.chdir(str(settings.base_dir))

# Configure persistent console + rotating file logs
_log_dir = settings.resolve_path(settings.LOG_DIR)
os.makedirs(_log_dir, exist_ok=True)
_log_format = logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("bt_sn_portal")
_log_file = str(_log_dir / "bharattraq.log")
if not any(isinstance(h, RotatingFileHandler) and getattr(h, "baseFilename", None) == os.path.abspath(_log_file) for h in logger.handlers):
    _file_handler = RotatingFileHandler(_log_file, maxBytes=10 * 1024 * 1024, backupCount=10, encoding="utf-8")
    _file_handler.setLevel(logging.INFO)
    _file_handler.setFormatter(_log_format)
    logger.addHandler(_file_handler)

from app.api.endpoints import router as api_router
from app.core.database import Base, engine, SessionLocal
from app.core.security import (
    RequestTracingMiddleware,
    SecurityHeadersMiddleware,
    AuthRateLimitMiddleware,
    get_current_request_id
)
from app.models import db_models

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info(f"Starting BharatTraq (APP_ENV={settings.APP_ENV}, HOST={settings.HOST}, PORT={settings.PORT}, BASE_DIR={settings.base_dir})")
    try:
        # Auto-create all relational database tables (DDL)
        logger.info("Initializing database tables...")
        Base.metadata.create_all(bind=engine)
    except Exception as exc:
        logger.error(f"Database connection failed during startup: {type(exc).__name__}. Check PostgreSQL Windows service and DATABASE_URL in .env.")
        raise
    with engine.begin() as conn:
        conn.execute(text('''
            ALTER TABLE products ADD COLUMN IF NOT EXISTS regulatory_authority VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS code_provider VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS manufacturer VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS plant VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS marketing_level VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS product_code VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS product_name_2 VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS product_name_3 VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS stk VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS manufactured_by VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS distributed_by VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS storage_condition VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS license VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS generic_name VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS composition VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS usage_dose VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS remark VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS product_image TEXT;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS unit_price VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS ndc VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS ndc_type VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS country_drug_code_type VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS country_drug_code VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS internal_material_number VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS nnhrn VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS nhrn_ai_type VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS item_code_type VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS item_code VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS additional_field_1 VARCHAR;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS additional_field_2 VARCHAR;

            ALTER TABLE batches ADD COLUMN IF NOT EXISTS manufacturer VARCHAR;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS plant VARCHAR;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS packaging_level VARCHAR;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS packaging_size VARCHAR;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS work_order_no VARCHAR;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS mfg_date VARCHAR;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS is_enabled BOOLEAN DEFAULT TRUE;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS package_aggregation BOOLEAN DEFAULT FALSE;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS parent_code_required BOOLEAN DEFAULT FALSE;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS aggregated_batch BOOLEAN DEFAULT FALSE;

            ALTER TABLE gtin_store ADD COLUMN IF NOT EXISTS serial_no_type VARCHAR DEFAULT 'SGTIN';
            ALTER TABLE gtin_store ADD COLUMN IF NOT EXISTS packaging_category VARCHAR DEFAULT 'Primary';

            ALTER TABLE batches ADD COLUMN IF NOT EXISTS line_id VARCHAR;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS secondary_ratio INTEGER DEFAULT 1;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS tertiary_ratio INTEGER DEFAULT 1;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS primary_quantity INTEGER DEFAULT 0;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS secondary_quantity INTEGER DEFAULT 0;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS tertiary_quantity INTEGER DEFAULT 0;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS reconciled_good_count INTEGER DEFAULT 0;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS reconciled_rejected_count INTEGER DEFAULT 0;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS reconciled_unused_count INTEGER DEFAULT 0;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS yield_percentage FLOAT DEFAULT 0.0;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT FALSE;
            ALTER TABLE batches ADD COLUMN IF NOT EXISTS io_channel VARCHAR DEFAULT 'DIRECT_API';

            ALTER TABLE serials ADD COLUMN IF NOT EXISTS packaging_tier VARCHAR DEFAULT 'Primary';

            ALTER TABLE users ADD COLUMN IF NOT EXISTS role_id INTEGER;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS require_password_change BOOLEAN DEFAULT FALSE;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER DEFAULT 0;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until VARCHAR;

            ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS last_activity_at VARCHAR;
            ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS is_revoked BOOLEAN DEFAULT FALSE;

            ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS client_ip VARCHAR;
            ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS request_id VARCHAR;

            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS description VARCHAR;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS l2_system_name VARCHAR DEFAULT 'Generic L2';
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS connection_status VARCHAR DEFAULT 'DISCONNECTED';
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS config_status VARCHAR DEFAULT 'CONFIGURED';
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS last_comm_time VARCHAR;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS last_transfer_time VARCHAR;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS last_recon_status VARCHAR;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS inbound_folder_path VARCHAR;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS processed_folder_path VARCHAR;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS error_folder_path VARCHAR;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS sftp_key TEXT;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS sftp_auth_method VARCHAR DEFAULT 'PASSWORD';
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS sftp_processed_folder VARCHAR;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS sftp_error_folder VARCHAR;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS sftp_host_key_check BOOLEAN DEFAULT TRUE;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS api_base_url VARCHAR;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS api_method VARCHAR DEFAULT 'POST';
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS api_auth_type VARCHAR DEFAULT 'NONE';
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS api_username VARCHAR;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS api_token VARCHAR;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS connection_timeout INTEGER DEFAULT 10;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS request_timeout INTEGER DEFAULT 30;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS retry_count INTEGER DEFAULT 3;
            ALTER TABLE packaging_lines ADD COLUMN IF NOT EXISTS polling_interval INTEGER DEFAULT 60;

            ALTER TABLE serial_dispatches ADD COLUMN IF NOT EXISTS file_format VARCHAR DEFAULT 'CSV';
            ALTER TABLE serial_dispatches ADD COLUMN IF NOT EXISTS format_type VARCHAR DEFAULT 'CSV';
        '''))

    # Seed default lines if none exist
    from app.models.db_models import PackagingLine
    db = SessionLocal()
    try:
        line_count = db.query(PackagingLine).count()
        if line_count == 0:
            default_lines = [
                PackagingLine(
                    line_id="LINE-01",
                    name="Blister Line 1",
                    plant="TESTPLANT",
                    io_protocol="DIRECT_API",
                    api_endpoint=f"http://127.0.0.1:{settings.PORT}/api/v1/l2/mock-controller/line-01",
                    shared_folder_path="l2_io/shared_folder/line_01",
                    sftp_host="sftp.pharma.local",
                    sftp_port=22,
                    sftp_user="line01_op",
                    sftp_drop_folder="/var/drop/line_01/outbound",
                    sftp_inbound_folder="/var/drop/line_01/inbound",
                    is_active=True,
                    created_at="2026-01-01T00:00:00Z"
                ),
                PackagingLine(
                    line_id="LINE-02",
                    name="Bottle Line 2",
                    plant="TESTPLANT",
                    io_protocol="SHARED_FOLDER",
                    shared_folder_path="l2_io/shared_folder/line_02",
                    sftp_host="sftp.pharma.local",
                    sftp_port=22,
                    sftp_user="line02_op",
                    sftp_drop_folder="/var/drop/line_02/outbound",
                    sftp_inbound_folder="/var/drop/line_02/inbound",
                    is_active=True,
                    created_at="2026-01-01T00:00:00Z"
                ),
                PackagingLine(
                    line_id="LINE-03",
                    name="Packaging Line 01",
                    plant="TESTPLANT_DGFT",
                    io_protocol="SFTP",
                    shared_folder_path="l2_io/shared_folder/line_03",
                    sftp_host="sftp.pharma.local",
                    sftp_port=22,
                    sftp_user="line03_op",
                    sftp_drop_folder="/var/drop/line_03/outbound",
                    sftp_inbound_folder="/var/drop/line_03/inbound",
                    is_active=True,
                    created_at="2026-01-01T00:00:00Z"
                )
            ]
            db.add_all(default_lines)
        # Seed default users if none exist
        from app.services.auth_service import AuthService
        AuthService.seed_default_users(db)

        # Seed default & existing manufacturers/plants if master tables are empty
        from app.repositories.master_repository import MasterRepository
        MasterRepository.seed_defaults(db)
    finally:
        db.close()
    logger.info("Database tables initialized.")
    yield
    logger.info("Shutting down BharatTraq cleanly.")

app = FastAPI(
    title="BT SN Portal - Track & Trace",
    description="Product Serialization and Track-and-Trace API and Management Console",
    version="1.0",
    lifespan=lifespan
)

# 1. Request Tracing & Correlation Middleware (X-Request-ID)
app.add_middleware(RequestTracingMiddleware)

# 2. OWASP Security Headers Middleware (CSP, X-Frame-Options, HSTS, etc.)
app.add_middleware(SecurityHeadersMiddleware)

# 3. Authentication Rate Limiting Middleware (Brute-force / Credential-Stuffing Defense)
app.add_middleware(AuthRateLimitMiddleware, login_limit_per_minute=25)

# 4. CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Centralized Structured Exception Handlers
@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    req_id = get_current_request_id()
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "detail": exc.detail,
            "request_id": req_id
        },
        headers={"X-Request-ID": req_id}
    )

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    req_id = get_current_request_id()
    return JSONResponse(
        status_code=422,
        content={
            "detail": exc.errors(),
            "request_id": req_id
        },
        headers={"X-Request-ID": req_id}
    )

@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    req_id = get_current_request_id()
    logger.error(f"Unhandled system error [Trace: {req_id}] on {request.method} {request.url.path}: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={
            "detail": f"An unexpected system error occurred. Reference ID: {req_id}",
            "request_id": req_id
        },
        headers={"X-Request-ID": req_id}
    )

# Route to serve main UI HTML on root /
@app.get("/")
def get_portal():
    return FileResponse(
        "app/static/index.html",
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Pragma": "no-cache",
            "Expires": "0"
        }
    )

# Route to serve standalone Solutions page
@app.get("/solutions")
@app.get("/solutions.html")
def get_solutions_page():
    return FileResponse("app/static/solutions.html")

# Route to serve standalone FAQ's & Technical Specifications page
@app.get("/faq")
@app.get("/faq.html")
def get_faq_page():
    return FileResponse("app/static/faq.html")

# Route to serve favicon or static folder assets
app.mount("/static", StaticFiles(directory="app/static"), name="static")

# Register API Router
app.include_router(api_router)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=settings.HOST, port=settings.PORT, proxy_headers=True)
