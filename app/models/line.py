from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, List, Dict, Any

class PackagingLineBase(BaseModel):
    line_id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    plant: str = Field(..., min_length=1)
    description: Optional[str] = None
    io_protocol: str = Field(default="DIRECT_API") # SFTP, NETWORK_SHARED_FOLDER, MANUAL_FILE_EXCHANGE, DIRECT_API
    l2_system_name: Optional[str] = "Generic L2"
    connection_status: Optional[str] = "DISCONNECTED"
    config_status: Optional[str] = "CONFIGURED"
    last_comm_time: Optional[str] = None
    last_transfer_time: Optional[str] = None
    last_recon_status: Optional[str] = None

    # Shared Folder Config
    shared_folder_path: Optional[str] = None
    inbound_folder_path: Optional[str] = None
    processed_folder_path: Optional[str] = None
    error_folder_path: Optional[str] = None

    # SFTP Config
    sftp_host: Optional[str] = None
    sftp_port: Optional[int] = 22
    sftp_user: Optional[str] = None
    sftp_password: Optional[str] = None
    sftp_key: Optional[str] = None
    sftp_auth_method: Optional[str] = "PASSWORD"
    sftp_drop_folder: Optional[str] = None
    sftp_inbound_folder: Optional[str] = None
    sftp_processed_folder: Optional[str] = None
    sftp_error_folder: Optional[str] = None
    sftp_host_key_check: Optional[bool] = True

    # Direct API Config
    api_base_url: Optional[str] = None
    api_endpoint: Optional[str] = None
    api_method: Optional[str] = "POST"
    api_auth_type: Optional[str] = "NONE"
    api_username: Optional[str] = None
    api_token: Optional[str] = None
    connection_timeout: Optional[int] = 10
    request_timeout: Optional[int] = 30
    retry_count: Optional[int] = 3
    polling_interval: Optional[int] = 60

    is_active: bool = True

class PackagingLineCreate(PackagingLineBase):
    pass

class PackagingLineUpdate(BaseModel):
    name: Optional[str] = None
    plant: Optional[str] = None
    description: Optional[str] = None
    io_protocol: Optional[str] = None
    l2_system_name: Optional[str] = None
    connection_status: Optional[str] = None
    config_status: Optional[str] = None
    shared_folder_path: Optional[str] = None
    inbound_folder_path: Optional[str] = None
    processed_folder_path: Optional[str] = None
    error_folder_path: Optional[str] = None
    sftp_host: Optional[str] = None
    sftp_port: Optional[int] = None
    sftp_user: Optional[str] = None
    sftp_password: Optional[str] = None
    sftp_key: Optional[str] = None
    sftp_auth_method: Optional[str] = None
    sftp_drop_folder: Optional[str] = None
    sftp_inbound_folder: Optional[str] = None
    sftp_processed_folder: Optional[str] = None
    sftp_error_folder: Optional[str] = None
    sftp_host_key_check: Optional[bool] = None
    api_base_url: Optional[str] = None
    api_endpoint: Optional[str] = None
    api_method: Optional[str] = None
    api_auth_type: Optional[str] = None
    api_username: Optional[str] = None
    api_token: Optional[str] = None
    connection_timeout: Optional[int] = None
    request_timeout: Optional[int] = None
    retry_count: Optional[int] = None
    polling_interval: Optional[int] = None
    is_active: Optional[bool] = None

class PackagingLineResponse(PackagingLineBase):
    created_at: str
    model_config = ConfigDict(from_attributes=True)

class SerialDispatchRequest(BaseModel):
    line_id: str
    batch_id: str
    quantity: Optional[int] = None # None means all generated for batch
    file_format: Optional[str] = "CSV" # CSV or TXT
    format_type: Optional[str] = "CSV"

class SerialDispatchResponse(BaseModel):
    dispatch_id: str
    message_id: str
    line_id: str
    batch_id: str
    batch_lot: str
    gtin: str
    quantity_dispatched: int
    communication_method: str
    outbound_file_name: Optional[str] = None
    dispatch_timestamp: str
    dispatch_status: str
    acknowledgement_status: str
    download_url: Optional[str] = None
    details: Optional[Dict[str, Any]] = None

class L2ResponseRecordModel(BaseModel):
    serial_number: str
    gtin: Optional[str] = None
    batch_lot: Optional[str] = None
    batch_id: Optional[str] = None
    print_status: Optional[str] = None
    printing_status: Optional[str] = "PASS" # PASS, FAIL
    vision_status: Optional[str] = None
    inspection_status: Optional[str] = "VERIFIED" # VERIFIED, FAILED
    rejection_status: Optional[str] = "GOOD" # GOOD, REJECTED, SAMPLE
    rejection_reason: Optional[str] = None
    error_code: Optional[str] = None
    error_description: Optional[str] = None

class L2DirectCallbackPayload(BaseModel):
    line_id: str
    message_id: Optional[str] = None
    batch_lot: Optional[str] = None
    batch_id: Optional[str] = None
    gtin: Optional[str] = None
    records: List[L2ResponseRecordModel] = []
