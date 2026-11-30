from datetime import datetime, timezone
from typing import List, Optional
from sqlalchemy.orm import Session
from app.models.db_models import PackagingLine
from app.models.line import PackagingLineCreate
from app.repositories.audit_log_repository import AuditLogRepository

class LineRepository:
    @staticmethod
    def get_by_id(db: Session, line_id: str) -> Optional[PackagingLine]:
        line = db.query(PackagingLine).filter(PackagingLine.line_id == line_id).first()
        if not line and db.query(PackagingLine).count() == 0:
            LineRepository.list_all(db)
            line = db.query(PackagingLine).filter(PackagingLine.line_id == line_id).first()
        return line

    @staticmethod
    def list_all(db: Session) -> List[PackagingLine]:
        lines = db.query(PackagingLine).filter(PackagingLine.is_active == True).all()
        if not lines:
            default_lines = [
                PackagingLine(
                    line_id="LINE-01",
                    name="Blister Line 1",
                    plant="TESTPLANT",
                    io_protocol="DIRECT_API",
                    api_endpoint="http://127.0.0.1:8000/api/v1/l2/mock-controller/line-01",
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
            db.commit()
            lines = db.query(PackagingLine).filter(PackagingLine.is_active == True).all()
        return lines

    @staticmethod
    def serialize_line(line: PackagingLine) -> dict:
        return {
            "line_id": line.line_id,
            "name": line.name,
            "plant": line.plant,
            "description": getattr(line, "description", None),
            "l2_system_name": getattr(line, "l2_system_name", None),
            "io_protocol": line.io_protocol,
            "connection_status": getattr(line, "connection_status", "UNKNOWN"),
            "config_status": getattr(line, "config_status", "UNCONFIGURED"),
            "last_comm_time": getattr(line, "last_comm_time", None),
            "last_transfer_time": getattr(line, "last_transfer_time", None),
            "last_recon_status": getattr(line, "last_recon_status", None),
            "shared_folder_path": line.shared_folder_path,
            "inbound_folder_path": getattr(line, "inbound_folder_path", None),
            "processed_folder_path": getattr(line, "processed_folder_path", None),
            "error_folder_path": getattr(line, "error_folder_path", None),
            "sftp_host": line.sftp_host,
            "sftp_port": line.sftp_port,
            "sftp_user": line.sftp_user,
            "sftp_auth_method": getattr(line, "sftp_auth_method", "PASSWORD"),
            "sftp_drop_folder": line.sftp_drop_folder,
            "sftp_inbound_folder": line.sftp_inbound_folder,
            "sftp_processed_folder": getattr(line, "sftp_processed_folder", None),
            "sftp_error_folder": getattr(line, "sftp_error_folder", None),
            "sftp_host_key_check": getattr(line, "sftp_host_key_check", True),
            "api_base_url": getattr(line, "api_base_url", None),
            "api_endpoint": line.api_endpoint,
            "api_method": getattr(line, "api_method", "POST"),
            "api_auth_type": getattr(line, "api_auth_type", "NONE"),
            "api_username": getattr(line, "api_username", None),
            "connection_timeout": getattr(line, "connection_timeout", 10),
            "request_timeout": getattr(line, "request_timeout", 30),
            "retry_count": getattr(line, "retry_count", 3),
            "polling_interval": getattr(line, "polling_interval", 60),
            "is_active": line.is_active,
            "created_at": line.created_at
        }

    @staticmethod
    def create(db: Session, line: PackagingLineCreate) -> PackagingLine:
        data = line.model_dump()
        db_line = PackagingLine(
            line_id=data.get("line_id"),
            name=data.get("name"),
            plant=data.get("plant"),
            description=data.get("description"),
            l2_system_name=data.get("l2_system_name"),
            io_protocol=data.get("io_protocol") or "DIRECT_API",
            connection_status=data.get("connection_status") or "UNKNOWN",
            config_status=data.get("config_status") or "CONFIGURED",
            shared_folder_path=data.get("shared_folder_path"),
            inbound_folder_path=data.get("inbound_folder_path"),
            processed_folder_path=data.get("processed_folder_path"),
            error_folder_path=data.get("error_folder_path"),
            sftp_host=data.get("sftp_host"),
            sftp_port=data.get("sftp_port") or 22,
            sftp_user=data.get("sftp_user"),
            sftp_password=data.get("sftp_password"),
            sftp_key=data.get("sftp_key"),
            sftp_auth_method=data.get("sftp_auth_method") or "PASSWORD",
            sftp_drop_folder=data.get("sftp_drop_folder"),
            sftp_inbound_folder=data.get("sftp_inbound_folder"),
            sftp_processed_folder=data.get("sftp_processed_folder"),
            sftp_error_folder=data.get("sftp_error_folder"),
            sftp_host_key_check=data.get("sftp_host_key_check", True),
            api_base_url=data.get("api_base_url"),
            api_endpoint=data.get("api_endpoint"),
            api_method=data.get("api_method") or "POST",
            api_auth_type=data.get("api_auth_type") or "NONE",
            api_username=data.get("api_username"),
            api_token=data.get("api_token"),
            connection_timeout=data.get("connection_timeout") or 10,
            request_timeout=data.get("request_timeout") or 30,
            retry_count=data.get("retry_count") if data.get("retry_count") is not None else 3,
            polling_interval=data.get("polling_interval") if data.get("polling_interval") is not None else 60,
            is_active=data.get("is_active", True),
            created_at=datetime.now(timezone.utc).isoformat()
        )
        db.add(db_line)
        db.commit()
        db.refresh(db_line)

        AuditLogRepository.log(
            db,
            event_type="CREATE_LINE",
            table_name="packaging_lines",
            record_id=db_line.line_id,
            previous_value=None,
            updated_value=LineRepository.serialize_line(db_line)
        )
        db.commit()
        return db_line

    @staticmethod
    def update(db: Session, line_id: str, update_data: dict) -> Optional[PackagingLine]:
        db_line = LineRepository.get_by_id(db, line_id)
        if not db_line:
            return None

        previous_data = LineRepository.serialize_line(db_line)

        for key, value in update_data.items():
            if hasattr(db_line, key) and value is not None:
                setattr(db_line, key, value)

        db.commit()
        db.refresh(db_line)

        AuditLogRepository.log(
            db,
            event_type="UPDATE_LINE",
            table_name="packaging_lines",
            record_id=db_line.line_id,
            previous_value=previous_data,
            updated_value=LineRepository.serialize_line(db_line)
        )
        db.commit()
        return db_line

