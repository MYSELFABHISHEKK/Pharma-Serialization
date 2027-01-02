from sqlalchemy import Column, String, Integer, Boolean, ForeignKey, JSON, DateTime, UniqueConstraint, Float, Text
from app.core.database import Base

class Product(Base):
    __tablename__ = "products"

    product_id = Column(String, primary_key=True, index=True)
    name = Column(String, nullable=False) # Maps to Product Name 1
    gtin = Column(String(14), unique=True, index=True, nullable=False)
    status = Column(String, default="ACTIVE")
    
    # Flat columns for serialization profile settings
    profile_len = Column(Integer, default=20)
    profile_alphabet = Column(String, default="23456789ABCDEFGHJKMNPQRSTVWXYZ")
    profile_require_alpha = Column(Boolean, default=True)
    profile_require_numeric = Column(Boolean, default=True)
    profile_allow_duplicate_chars = Column(Boolean, default=True)
    created_at = Column(String, nullable=False)

    # Added columns for Product Master
    regulatory_authority = Column(String, nullable=True)
    code_provider = Column(String, nullable=True)
    manufacturer = Column(String, nullable=True)
    plant = Column(String, nullable=True)
    marketing_level = Column(String, nullable=True)
    product_code = Column(String, nullable=True)
    product_name_2 = Column(String, nullable=True)
    product_name_3 = Column(String, nullable=True)
    stk = Column(String, nullable=True)
    manufactured_by = Column(String, nullable=True)
    distributed_by = Column(String, nullable=True)
    storage_condition = Column(String, nullable=True)
    license = Column(String, nullable=True)
    generic_name = Column(String, nullable=True)
    composition = Column(String, nullable=True)
    usage_dose = Column(String, nullable=True)
    remark = Column(String, nullable=True)
    product_image = Column(String, nullable=True) # base64 string
    unit_price = Column(String, nullable=True)
    ndc = Column(String, nullable=True)
    ndc_type = Column(String, nullable=True)
    country_drug_code_type = Column(String, nullable=True)
    country_drug_code = Column(String, nullable=True)
    internal_material_number = Column(String, nullable=True)
    nnhrn = Column(String, nullable=True)
    nhrn_ai_type = Column(String, nullable=True)
    item_code_type = Column(String, nullable=True)
    item_code = Column(String, nullable=True)
    is_active = Column(Boolean, default=True)
    additional_field_1 = Column(String, nullable=True)
    additional_field_2 = Column(String, nullable=True)

    @property
    def profile(self):
        return {
            "length": self.profile_len,
            "alphabet": self.profile_alphabet,
            "require_alpha": self.profile_require_alpha,
            "require_numeric": self.profile_require_numeric,
            "allow_duplicate_characters": self.profile_allow_duplicate_chars
        }

class Batch(Base):
    __tablename__ = "batches"

    batch_id = Column(String, primary_key=True, index=True)
    product_id = Column(String, ForeignKey("products.product_id"), nullable=False)
    requested_quantity = Column(Integer, nullable=False)
    generated_quantity = Column(Integer, default=0)
    start_sequence = Column(Integer, nullable=False)
    end_sequence = Column(Integer, nullable=False)
    batch_lot = Column(String, nullable=False) # Mapped to Batch Number
    expiry_date = Column(String(6), nullable=False) # YYMMDD
    status = Column(String, default="PROCESSING")
    created_at = Column(String, nullable=False)

    # Added columns for Batch Master
    manufacturer = Column(String, nullable=True)
    plant = Column(String, nullable=True)
    packaging_level = Column(String, nullable=True)
    packaging_size = Column(String, nullable=True)
    work_order_no = Column(String, nullable=True)
    mfg_date = Column(String, nullable=True) # YYMMDD or DD/MM/YYYY
    is_enabled = Column(Boolean, default=True)
    package_aggregation = Column(Boolean, default=False)
    parent_code_required = Column(Boolean, default=False)
    aggregated_batch = Column(Boolean, default=False)
    line_id = Column(String, nullable=True)
    secondary_ratio = Column(Integer, default=1, nullable=True)
    tertiary_ratio = Column(Integer, default=1, nullable=True)
    primary_quantity = Column(Integer, default=0, nullable=True)
    secondary_quantity = Column(Integer, default=0, nullable=True)
    tertiary_quantity = Column(Integer, default=0, nullable=True)
    reconciled_good_count = Column(Integer, default=0, nullable=True)
    reconciled_rejected_count = Column(Integer, default=0, nullable=True)
    reconciled_unused_count = Column(Integer, default=0, nullable=True)
    yield_percentage = Column(Float, default=0.0, nullable=True)
    is_locked = Column(Boolean, default=False, nullable=True)
    io_channel = Column(String, default="DIRECT_API", nullable=True)

class Serial(Base):
    __tablename__ = "serials"

    serial_number = Column(String(30), primary_key=True, index=True)
    sequence_number = Column(Integer, nullable=False)
    product_id = Column(String, ForeignKey("products.product_id"), nullable=False)
    batch_id = Column(String, ForeignKey("batches.batch_id"), nullable=False)
    batch_lot = Column(String, nullable=False)
    expiry_date = Column(String(6), nullable=False)
    status = Column(String, default="GENERATED")
    packaging_tier = Column(String, default="Primary", nullable=True) # Primary, Secondary, Tertiary
    created_at = Column(String, nullable=False)
    history = Column(JSON, default=list)

    __table_args__ = (
        UniqueConstraint('product_id', 'sequence_number', name='_product_sequence_uc'),
    )

class PackagingLine(Base):
    __tablename__ = "packaging_lines"

    line_id = Column(String, primary_key=True, index=True)
    name = Column(String, nullable=False) # e.g. "Blister Line 1"
    plant = Column(String, nullable=False)
    description = Column(String, nullable=True) # Production line description
    io_protocol = Column(String, default="DIRECT_API") # SFTP, NETWORK_SHARED_FOLDER, MANUAL_FILE_EXCHANGE, DIRECT_API
    l2_system_name = Column(String, nullable=True, default="Generic L2") # e.g. "Optel LineMaster", "Systech Guardian", "Antares"
    connection_status = Column(String, default="DISCONNECTED") # CONNECTED, DISCONNECTED, ERROR, AWAITING_RESPONSE
    config_status = Column(String, default="CONFIGURED") # CONFIGURED, DRAFT, PENDING_TEST
    last_comm_time = Column(String, nullable=True)
    last_transfer_time = Column(String, nullable=True)
    last_recon_status = Column(String, nullable=True)

    # Shared Folder Configuration
    shared_folder_path = Column(String, nullable=True) # Outbound folder path
    inbound_folder_path = Column(String, nullable=True) # Inbound folder path
    processed_folder_path = Column(String, nullable=True) # Processed archive path
    error_folder_path = Column(String, nullable=True) # Error archive path

    # SFTP Configuration
    sftp_host = Column(String, nullable=True)
    sftp_port = Column(Integer, default=22)
    sftp_user = Column(String, nullable=True)
    sftp_password = Column(String, nullable=True)
    sftp_key = Column(Text, nullable=True) # Private key content or path
    sftp_auth_method = Column(String, default="PASSWORD") # PASSWORD or KEY
    sftp_drop_folder = Column(String, nullable=True) # Remote Outbound Directory
    sftp_inbound_folder = Column(String, nullable=True) # Remote Inbound Directory
    sftp_processed_folder = Column(String, nullable=True)
    sftp_error_folder = Column(String, nullable=True)
    sftp_host_key_check = Column(Boolean, default=True)

    # Direct API Configuration
    api_base_url = Column(String, nullable=True)
    api_endpoint = Column(String, nullable=True)
    api_method = Column(String, default="POST")
    api_auth_type = Column(String, default="NONE") # NONE, BEARER, BASIC, API_KEY
    api_username = Column(String, nullable=True)
    api_token = Column(String, nullable=True)
    connection_timeout = Column(Integer, default=10)
    request_timeout = Column(Integer, default=30)
    retry_count = Column(Integer, default=3)
    polling_interval = Column(Integer, default=60) # Inbound polling in seconds

    is_active = Column(Boolean, default=True)
    created_at = Column(String, nullable=False)

class SerialDispatch(Base):
    __tablename__ = "serial_dispatches"

    dispatch_id = Column(String(50), primary_key=True, index=True) # e.g. DSP-20261130-123456
    message_id = Column(String(100), unique=True, index=True, nullable=False)
    line_id = Column(String, ForeignKey("packaging_lines.line_id"), index=True, nullable=False)
    product_id = Column(String, ForeignKey("products.product_id"), nullable=False)
    gtin = Column(String(14), nullable=False)
    batch_id = Column(String, ForeignKey("batches.batch_id"), index=True, nullable=False)
    batch_lot = Column(String, nullable=False)
    quantity_requested = Column(Integer, nullable=False)
    quantity_dispatched = Column(Integer, nullable=False)
    communication_method = Column(String, nullable=False) # SFTP, NETWORK_SHARED_FOLDER, MANUAL_FILE_EXCHANGE, DIRECT_API
    outbound_file_name = Column(String, nullable=True)
    file_path = Column(String, nullable=True)
    api_reference = Column(String, nullable=True)
    dispatch_timestamp = Column(String, nullable=False)
    dispatch_status = Column(String, default="Sent", index=True) # Draft, Ready, Sent, Acknowledged, Failed, Partially Acknowledged, Cancelled
    file_format = Column(String, default="CSV")
    format_type = Column(String, default="CSV")
    acknowledgement_status = Column(String, default="PENDING") # PENDING, ACKNOWLEDGED, NACK, TIMEOUT
    acknowledgement_timestamp = Column(String, nullable=True)
    initiated_by = Column(String, nullable=True)
    error_message = Column(Text, nullable=True)
    created_at = Column(String, nullable=False)

    @property
    def status(self):
        return self.dispatch_status

    @status.setter
    def status(self, val):
        self.dispatch_status = val

    @property
    def file_name(self):
        return self.outbound_file_name

    @property
    def quantity(self):
        return self.quantity_dispatched

    @property
    def dispatched_at(self):
        return self.dispatch_timestamp

class SerialDispatchItem(Base):
    __tablename__ = "serial_dispatch_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    dispatch_id = Column(String(50), ForeignKey("serial_dispatches.dispatch_id"), index=True, nullable=False)
    serial_number = Column(String(30), index=True, nullable=False)
    sequence_number = Column(Integer, nullable=True)
    gtin = Column(String(14), nullable=False)
    packaging_tier = Column(String, default="Primary")
    status = Column(String, default="DISPATCHED") # DISPATCHED, ACKNOWLEDGED, FAILED

class L2Response(Base):
    __tablename__ = "l2_responses"

    response_id = Column(String(50), primary_key=True, index=True) # RSP-20261130-123456
    line_id = Column(String, ForeignKey("packaging_lines.line_id"), index=True, nullable=False)
    batch_id = Column(String, nullable=True, index=True)
    original_dispatch_id = Column(String(50), nullable=True, index=True)
    response_file_name = Column(String, nullable=True)
    communication_method = Column(String, nullable=False) # SFTP, NETWORK_SHARED_FOLDER, MANUAL_FILE_EXCHANGE, DIRECT_API
    total_records_received = Column(Integer, default=0)
    successful_records = Column(Integer, default=0)
    failed_records = Column(Integer, default=0)
    rejected_records = Column(Integer, default=0)
    unrecognized_records = Column(Integer, default=0)
    duplicate_records = Column(Integer, default=0)
    processing_timestamp = Column(String, nullable=False)
    import_status = Column(String, default="SUCCESS", index=True) # SUCCESS, PARTIAL, FAILED, DUPLICATE_IGNORED
    raw_content = Column(Text, nullable=True)
    error_log = Column(Text, nullable=True)
    processed_by = Column(String, nullable=True)
    created_at = Column(String, nullable=False)

    @property
    def file_name(self):
        return self.response_file_name

    @file_name.setter
    def file_name(self, value):
        self.response_file_name = value

    @property
    def total_records(self):
        return self.total_records_received

    @total_records.setter
    def total_records(self, value):
        self.total_records_received = value

    @property
    def passed_records(self):
        return self.successful_records

    @passed_records.setter
    def passed_records(self, value):
        self.successful_records = value

    @property
    def source_type(self):
        return self.communication_method

    @property
    def reconciliation_status(self):
        return self.import_status

    @property
    def error_message(self):
        return self.error_log

class L2ResponseItem(Base):
    __tablename__ = "l2_response_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    response_id = Column(String(50), ForeignKey("l2_responses.response_id"), index=True, nullable=False)
    message_id = Column(String(100), nullable=True)
    line_id = Column(String, nullable=True)
    batch_lot = Column(String, nullable=True)
    gtin = Column(String(14), nullable=True)
    serial_number = Column(String(30), index=True, nullable=False)
    sgtin = Column(String(50), nullable=True)
    printing_status = Column(String, default="PASS") # PASS, FAIL, NOT_PRINTED
    inspection_status = Column(String, default="VERIFIED") # VERIFIED, FAILED, NOT_INSPECTED
    rejection_status = Column(String, default="GOOD") # GOOD, REJECTED, SAMPLE
    processing_timestamp = Column(String, nullable=True)
    error_code = Column(String, nullable=True)
    error_description = Column(String, nullable=True)

    @property
    def print_status(self):
        return self.printing_status

    @property
    def vision_status(self):
        return self.inspection_status

    @property
    def rejection_reason(self):
        return self.error_description or self.error_code or (self.rejection_status if self.rejection_status != "GOOD" else None)

    @property
    def scanned_at(self):
        return self.processing_timestamp

class ReconciliationRecord(Base):
    __tablename__ = "reconciliation_records"

    reconciliation_id = Column(String(50), primary_key=True, index=True) # REC-20261130-123456
    line_id = Column(String, ForeignKey("packaging_lines.line_id"), index=True, nullable=False)
    batch_id = Column(String, ForeignKey("batches.batch_id"), index=True, nullable=False)
    dispatch_id = Column(String(50), nullable=True, index=True)
    response_id = Column(String(50), nullable=True, index=True)
    total_dispatched = Column(Integer, default=0)
    total_reported = Column(Integer, default=0)
    successfully_printed = Column(Integer, default=0)
    successfully_verified = Column(Integer, default=0)
    printing_failed = Column(Integer, default=0)
    verification_failed = Column(Integer, default=0)
    rejected = Column(Integer, default=0)
    not_processed = Column(Integer, default=0)
    missing_in_response = Column(Integer, default=0)
    unexpected_serial = Column(Integer, default=0)
    duplicate_response = Column(Integer, default=0)
    batch_mismatch = Column(Integer, default=0)
    gtin_mismatch = Column(Integer, default=0)
    line_mismatch = Column(Integer, default=0)
    reconciliation_status = Column(String, default="COMPLETE", index=True) # COMPLETE, PARTIAL, MISMATCH, PENDING_APPROVAL
    yield_percentage = Column(Float, default=0.0)
    initiated_by = Column(String, nullable=True)
    approved_by = Column(String, nullable=True)
    created_at = Column(String, nullable=False)

    @property
    def status(self):
        return self.reconciliation_status

    @status.setter
    def status(self, val):
        self.reconciliation_status = val

    @property
    def unexpected_count(self):
        return self.unexpected_serial

    @unexpected_count.setter
    def unexpected_count(self, val):
        self.unexpected_serial = val

    @property
    def total_received(self):
        return self.total_reported

    @property
    def good_count(self):
        return self.successfully_verified

    @property
    def rejected_count(self):
        return self.rejected

    @property
    def missing_count(self):
        return self.missing_in_response

class ReconciliationItem(Base):
    __tablename__ = "reconciliation_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    reconciliation_id = Column(String(50), ForeignKey("reconciliation_records.reconciliation_id"), index=True, nullable=False)
    serial_number = Column(String(30), index=True, nullable=False)
    gtin = Column(String(14), nullable=True)
    batch_id = Column(String, nullable=True)
    line_id = Column(String, nullable=True)
    category = Column(String, nullable=False, index=True)
    # Categories: Successfully Printed, Successfully Verified, Printing Failed,
    # Verification Failed, Rejected, Not Processed, Missing in L2 Response,
    # Unexpected Serial, Duplicate Response, Batch Mismatch, GTIN Mismatch, Line Mismatch
    printing_status = Column(String, nullable=True)
    inspection_status = Column(String, nullable=True)
    rejection_status = Column(String, nullable=True)
    final_status = Column(String, default="COMMITTED") # COMMITTED, REJECTED, AVAILABLE, INVESTIGATION
    notes = Column(String, nullable=True)

    @property
    def is_good(self):
        return (self.final_status == "COMMITTED") or (self.rejection_status == "GOOD" and self.inspection_status == "VERIFIED")

    @property
    def is_rejected(self):
        return (self.final_status == "REJECTED") or (self.rejection_status in ["REJECTED", "FAIL", "FAILED"])

    @property
    def rejection_reason(self):
        return self.notes

    @property
    def l2_timestamp(self):
        return None

class FileTransferLog(Base):
    __tablename__ = "file_transfer_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    line_id = Column(String, nullable=True, index=True)
    direction = Column(String, nullable=False) # OUTBOUND, INBOUND
    protocol = Column(String, nullable=False) # SFTP, NETWORK_SHARED_FOLDER, MANUAL_FILE_EXCHANGE, DIRECT_API
    file_name = Column(String, nullable=True)
    file_size = Column(Integer, nullable=True)
    status = Column(String, nullable=False) # SUCCESS, FAILED, RETRYING
    error_message = Column(Text, nullable=True)
    retry_attempt = Column(Integer, default=0)
    timestamp = Column(String, nullable=False)

    @property
    def created_at(self):
        return self.timestamp


class CodePool(Base):
    __tablename__ = "code_pool"

    id = Column(Integer, primary_key=True, autoincrement=True)
    gtin = Column(String(14), index=True, nullable=False)
    serial_number = Column(String(30), unique=True, index=True, nullable=False)
    packaging_tier = Column(String, default="Primary", nullable=False) # Primary, Secondary, Tertiary
    status = Column(String, default="AVAILABLE", index=True, nullable=False) # AVAILABLE, RESERVED, COMMITTED, REJECTED
    batch_id = Column(String, nullable=True, index=True)
    imported_at = Column(String, nullable=False)

class ProductSequence(Base):
    __tablename__ = "product_sequences"

    product_id = Column(String, primary_key=True)
    next_sequence = Column(Integer, default=1, nullable=False)

class SGTINCode(Base):
    __tablename__ = "sgtin_codes"

    id = Column(Integer, primary_key=True, autoincrement=True)
    sequence = Column(Integer, nullable=False)
    gtin = Column(String(14), nullable=False)
    serial_number = Column(String(20), unique=True, index=True, nullable=False)
    sgtin = Column(String(34), nullable=False)
    created_at = Column(String, nullable=False)

class Idempotency(Base):
    __tablename__ = "idempotency"

    idempotency_key = Column(String, primary_key=True, index=True)
    batch_id = Column(String, nullable=False)
    created_at = Column(DateTime, nullable=False)

class GTINStore(Base):
    __tablename__ = "gtin_store"

    id = Column(Integer, primary_key=True, autoincrement=True)
    manufacturer = Column(String, nullable=False)
    plant = Column(String, nullable=False)
    packaging_level = Column(String, nullable=False)
    product_id = Column(String, ForeignKey("products.product_id"), nullable=False)
    product_code = Column(String, nullable=False)
    packing_size = Column(String, nullable=False)
    gtin = Column(String(14), unique=True, index=True, nullable=False)
    enable_gtin = Column(Boolean, default=True)
    case_quantity = Column(Integer, nullable=True)
    limit = Column(Integer, nullable=False)
    code_length = Column(Integer, nullable=False)
    serial_no_type = Column(String, default="SGTIN", nullable=True)
    packaging_category = Column(String, default="Primary", nullable=True)
    created_at = Column(String, nullable=False)

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    event_type = Column(String, nullable=False)
    table_name = Column(String, nullable=False)
    record_id = Column(String, nullable=False)
    previous_value = Column(String, nullable=True) # JSON String
    updated_value = Column(String, nullable=True) # JSON String
    performed_by = Column(String, default="system")
    client_ip = Column(String(45), nullable=True)
    request_id = Column(String(64), nullable=True)
    timestamp = Column(String, nullable=False)

from sqlalchemy import event

@event.listens_for(AuditLog, "before_update")
def audit_log_immutable_update(mapper, connection, target):
    raise ValueError("21 CFR Part 11 Compliance: Audit trail records are permanently immutable and cannot be updated.")

@event.listens_for(AuditLog, "before_delete")
def audit_log_immutable_delete(mapper, connection, target):
    raise ValueError("21 CFR Part 11 Compliance: Audit trail records are permanently immutable and cannot be deleted.")

class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, autoincrement=True)
    role_name = Column(String(50), unique=True, index=True, nullable=False)
    description = Column(String(255), nullable=True)
    is_system_role = Column(Boolean, default=False, nullable=False)
    created_at = Column(String, nullable=False)

class RolePermission(Base):
    __tablename__ = "role_permissions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=False)
    module_key = Column(String(50), nullable=False)
    action_key = Column(String(50), nullable=False)
    is_allowed = Column(Boolean, default=True, nullable=False)

    __table_args__ = (
        UniqueConstraint('role_id', 'module_key', 'action_key', name='_role_module_action_uc'),
    )

class UserPermissionOverride(Base):
    __tablename__ = "user_permission_overrides"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    module_key = Column(String(50), nullable=False)
    action_key = Column(String(50), nullable=False)
    is_allowed = Column(Boolean, nullable=False)

    __table_args__ = (
        UniqueConstraint('user_id', 'module_key', 'action_key', name='_user_module_action_override_uc'),
    )

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String(50), unique=True, index=True, nullable=False) # Administrator-assigned User ID
    email = Column(String(100), unique=True, index=True, nullable=False)
    full_name = Column(String(100), nullable=False)
    role = Column(String(50), default="Packaging Line Supervisor", nullable=False)
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=True)
    plant = Column(String(50), default="TESTPLANT", nullable=True)
    password_hash = Column(String(255), nullable=False)
    salt = Column(String(64), nullable=False)
    is_active = Column(Boolean, default=True)
    require_password_change = Column(Boolean, default=False)
    failed_login_attempts = Column(Integer, default=0)
    locked_until = Column(String, nullable=True)
    created_at = Column(String, nullable=False)
    last_login = Column(String, nullable=True)

class UserSession(Base):
    __tablename__ = "user_sessions"

    token = Column(String(128), primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(String, nullable=False)
    last_activity_at = Column(String, nullable=True)
    expires_at = Column(String, nullable=False)
    is_revoked = Column(Boolean, default=False)

class Manufacturer(Base):
    __tablename__ = "manufacturers"

    id = Column(Integer, primary_key=True, autoincrement=True)
    manufacturer_id = Column(String(64), unique=True, index=True, nullable=False)
    name = Column(String(150), unique=True, index=True, nullable=False)
    company_prefix = Column(String(20), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(String, nullable=False)
    updated_at = Column(String, nullable=True)

class Plant(Base):
    __tablename__ = "plants"

    id = Column(Integer, primary_key=True, autoincrement=True)
    plant_id = Column(String(64), unique=True, index=True, nullable=False)
    plant_name = Column(String(150), nullable=True)
    manufacturer_id = Column(String(64), ForeignKey("manufacturers.manufacturer_id"), nullable=False, index=True)
    manufacturer_name = Column(String(150), nullable=False, index=True)
    address = Column(Text, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(String, nullable=False)
    updated_at = Column(String, nullable=True)

