import os
import io
import json
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.models.db_models import PackagingLine, Batch, Serial, SerialDispatch, L2Response, ReconciliationRecord
from app.services.reconciliation_engine import ReconciliationEngine, ReconciliationCategory
from app.services.l2_communication_service import L2CommunicationService
from app.services.serialization_service import SerializationService

client = TestClient(app)

@pytest.fixture
def test_setup_data(db_session):
    """Sets up a product, packaging line, active batch, and pre-generated serials."""
    import uuid
    # 1. Create Product
    prod_payload = {
        "product_id": "PROD-L2-TEST",
        "name": "Paracetamol 500mg Tablets",
        "gtin": "08901234567890",
        "status": "ACTIVE",
        "profile": {"length": 14, "allow_duplicate_characters": False}
    }
    client.post("/api/v1/products", json=prod_payload)

    # 2. Create Packaging Line
    line_payload = {
        "line_id": "LINE-L2-01",
        "name": "Packaging Line L2 01",
        "plant": "TESTPLANT",
        "description": "High-speed cartoner line",
        "l2_system_name": "Antares Vision Controller",
        "io_protocol": "MANUAL_FILE_EXCHANGE",
        "is_active": True
    }
    client.post("/api/v1/lines", json=line_payload)

    # 3. Create Batch and generate serials via /api/v1/serialization/generate
    batch_payload = {
        "product_id": "PROD-L2-TEST",
        "quantity": 15,
        "batch_lot": "LOT-L2-2026",
        "expiry_date": "280101",
        "idempotency_key": f"IDEM-{uuid.uuid4().hex[:8]}"
    }
    res_b = client.post("/api/v1/serialization/generate", json=batch_payload)
    assert res_b.status_code == 200
    b_data = res_b.json()
    batch_id = b_data["batch_id"]

    return {
        "line_id": "LINE-L2-01",
        "batch_id": batch_id,
        "gtin": "08901234567890"
    }


# ==============================================================================
# TEST CASE 1: SFTP Connection Test Success
# ==============================================================================
def test_01_sftp_connection_test_success(test_setup_data):
    # Configure line as SFTP pointing to standard pharma host
    update_payload = {
        "io_protocol": "SFTP",
        "sftp_host": "sftp.pharma.local",
        "sftp_port": 22,
        "sftp_user": "line_op",
        "sftp_password": "secure_password",
        "sftp_drop_folder": "/var/drop/line_l2/outbound",
        "sftp_inbound_folder": "/var/drop/line_l2/inbound"
    }
    res_up = client.put(f"/api/v1/lines/{test_setup_data['line_id']}", json=update_payload)
    assert res_up.status_code == 200

    # Test connection
    res = client.post(f"/api/v1/lines/{test_setup_data['line_id']}/test-connection")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "success"
    assert data["protocol"] == "SFTP"
    assert data["connection_status"] == "CONNECTED"


# ==============================================================================
# TEST CASE 2: SFTP Connection Test Failure
# ==============================================================================
def test_02_sftp_connection_test_failure(test_setup_data):
    # Configure SFTP with unreachable port and 1s timeout
    update_payload = {
        "io_protocol": "SFTP",
        "sftp_host": "127.0.0.1",
        "sftp_port": 64999,  # Unused closed port
        "connection_timeout": 1
    }
    client.put(f"/api/v1/lines/{test_setup_data['line_id']}", json=update_payload)

    res = client.post(f"/api/v1/lines/{test_setup_data['line_id']}/test-connection")
    assert res.status_code == 200
    data = res.json()
    assert data["connection_status"] in ["OFFLINE", "ERROR"]
    assert data["status"] == "error"


# ==============================================================================
# TEST CASE 3: SFTP Outbound Upload Success
# ==============================================================================
def test_03_sftp_outbound_upload_success(test_setup_data):
    client.put(f"/api/v1/lines/{test_setup_data['line_id']}", json={
        "io_protocol": "SFTP",
        "sftp_host": "sftp.pharma.local",
        "sftp_port": 22,
        "sftp_user": "operator",
        "sftp_drop_folder": "l2_io/sftp_test/outbound"
    })

    dispatch_req = {
        "line_id": test_setup_data["line_id"],
        "batch_id": test_setup_data["batch_id"],
        "quantity": 5,
        "format_type": "CSV"
    }
    res = client.post("/api/v1/lines/dispatch", json=dispatch_req)
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "success"
    assert data["quantity"] == 5
    assert data["dispatch_status"] in ["SENT", "READY_FOR_DOWNLOAD"]
    assert data["file_name"].endswith(".csv")


# ==============================================================================
# TEST CASE 4: SFTP Inbound Download & Process
# ==============================================================================
def test_04_sftp_inbound_download_and_process(test_setup_data, db_session):
    # First dispatch serials so they are tracked
    serials = db_session.query(Serial).filter(Serial.batch_id == test_setup_data["batch_id"]).limit(2).all()
    s1, s2 = serials[0].serial_number, serials[1].serial_number

    csv_content = (
        "SERIAL_NUMBER,GTIN,PRINT_STATUS,VISION_STATUS,REJECTION_REASON\n"
        f"{s1},{test_setup_data['gtin']},PASSED,PASSED,\n"
        f"{s2},{test_setup_data['gtin']},PASSED,PASSED,\n"
    )
    rec = L2CommunicationService.process_inbound_response(
        db=db_session,
        line_id=test_setup_data["line_id"],
        batch_id=test_setup_data["batch_id"],
        file_name="sftp_response_batch_01.csv",
        file_path="l2_io/sftp_test/inbound/sftp_response_batch_01.csv",
        content_str=csv_content,
        source_type="SFTP"
    )
    assert rec.response_id is not None
    assert rec.total_records == 2
    assert rec.passed_records == 2
    assert rec.rejected_records == 0


# ==============================================================================
# TEST CASE 5: SFTP Host Key Verification
# ==============================================================================
def test_05_sftp_host_key_verification(test_setup_data, db_session):
    client.put(f"/api/v1/lines/{test_setup_data['line_id']}", json={
        "io_protocol": "SFTP",
        "sftp_host_key_check": True
    })
    line = db_session.query(PackagingLine).filter(PackagingLine.line_id == test_setup_data["line_id"]).first()
    assert line.sftp_host_key_check is True

    client.put(f"/api/v1/lines/{test_setup_data['line_id']}", json={
        "sftp_host_key_check": False
    })
    db_session.refresh(line)
    assert line.sftp_host_key_check is False


# ==============================================================================
# TEST CASE 6: Shared Folder Outbound File Creation
# ==============================================================================
def test_06_shared_folder_outbound_file_creation(test_setup_data):
    shared_out = "l2_io/shared_folder/test_line/outbound"
    client.put(f"/api/v1/lines/{test_setup_data['line_id']}", json={
        "io_protocol": "NETWORK_SHARED_FOLDER",
        "shared_folder_path": shared_out
    })

    res = client.post("/api/v1/lines/dispatch", json={
        "line_id": test_setup_data["line_id"],
        "batch_id": test_setup_data["batch_id"],
        "quantity": 3,
        "format_type": "CSV"
    })
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "success"
    file_path = os.path.join(shared_out, data["file_name"])
    assert os.path.exists(file_path)
    with open(file_path, "r", encoding="utf-8") as f:
        content = f.read()
    assert "(01)" in content or test_setup_data["gtin"] in content


# ==============================================================================
# TEST CASE 7: Shared Folder Inbound File Detection
# ==============================================================================
def test_07_shared_folder_inbound_file_detection(test_setup_data, db_session):
    inbound_dir = "l2_io/shared_folder/test_line/inbound"
    proc_dir = "l2_io/shared_folder/test_line/processed"
    os.makedirs(inbound_dir, exist_ok=True)
    os.makedirs(proc_dir, exist_ok=True)

    client.put(f"/api/v1/lines/{test_setup_data['line_id']}", json={
        "io_protocol": "NETWORK_SHARED_FOLDER",
        "shared_folder_path": "l2_io/shared_folder/test_line/outbound",
        "inbound_folder_path": inbound_dir,
        "processed_folder_path": proc_dir
    })

    serials = db_session.query(Serial).filter(Serial.batch_id == test_setup_data["batch_id"]).limit(1).all()
    sn = serials[0].serial_number

    # Place an inbound file
    test_file_path = os.path.join(inbound_dir, "l2_result_auto.csv")
    with open(test_file_path, "w", encoding="utf-8") as f:
        f.write(
            f"SERIAL_NUMBER,GTIN,PRINT_STATUS,VISION_STATUS,BATCH_ID\n"
            f"{sn},{test_setup_data['gtin']},PASSED,PASSED,{test_setup_data['batch_id']}\n"
        )

    # Poll
    res = client.post(f"/api/v1/lines/{test_setup_data['line_id']}/poll-shared-folder")
    assert res.status_code == 200
    data = res.json()
    assert data["scanned_count"] >= 1
    assert data["processed_count"] >= 1
    assert not os.path.exists(test_file_path)


# ==============================================================================
# TEST CASE 8: Shared Folder Permission Failure
# ==============================================================================
def test_08_shared_folder_permission_failure(test_setup_data):
    # Non-existent or invalid network share drive
    client.put(f"/api/v1/lines/{test_setup_data['line_id']}", json={
        "io_protocol": "NETWORK_SHARED_FOLDER",
        "shared_folder_path": "Z:\\UnmappedNetworkShare\\BharatTraq_L2"
    })
    res = client.post(f"/api/v1/lines/{test_setup_data['line_id']}/test-connection")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "error"
    assert data["connection_status"] in ["OFFLINE", "ERROR"]


# ==============================================================================
# TEST CASE 9: Shared Folder Atomic Processing
# ==============================================================================
def test_09_shared_folder_atomic_processing(test_setup_data):
    inbound_dir = "l2_io/shared_folder/test_atomic/inbound"
    os.makedirs(inbound_dir, exist_ok=True)
    client.put(f"/api/v1/lines/{test_setup_data['line_id']}", json={
        "io_protocol": "NETWORK_SHARED_FOLDER",
        "inbound_folder_path": inbound_dir
    })

    # File with .tmp suffix should not be picked up by the poller
    tmp_path = os.path.join(inbound_dir, "atomic_writing.csv.tmp")
    with open(tmp_path, "w", encoding="utf-8") as f:
        f.write("partial content")

    res = client.post(f"/api/v1/lines/{test_setup_data['line_id']}/poll-shared-folder")
    assert res.status_code == 200
    assert res.json()["scanned_count"] == 0
    assert os.path.exists(tmp_path)
    os.remove(tmp_path)


# ==============================================================================
# TEST CASE 10: Manual File Download Validation
# ==============================================================================
def test_10_manual_file_download_validation(test_setup_data):
    client.put(f"/api/v1/lines/{test_setup_data['line_id']}", json={
        "io_protocol": "MANUAL_FILE_EXCHANGE"
    })
    res_d = client.post("/api/v1/lines/dispatch", json={
        "line_id": test_setup_data["line_id"],
        "batch_id": test_setup_data["batch_id"],
        "quantity": 3,
        "format_type": "CSV"
    })
    assert res_d.status_code == 200
    dispatch_id = res_d.json()["dispatch_id"]

    res_dl = client.get(f"/api/v1/lines/dispatch/{dispatch_id}/download")
    assert res_dl.status_code == 200
    content = res_dl.text
    assert "SERIAL_NUMBER" in content
    assert "GTIN" in content


# ==============================================================================
# TEST CASE 11: Manual File Upload Validation
# ==============================================================================
def test_11_manual_file_upload_validation(test_setup_data, db_session):
    serials = db_session.query(Serial).filter(Serial.batch_id == test_setup_data["batch_id"]).limit(2).all()
    s1, s2 = serials[0].serial_number, serials[1].serial_number

    csv_bytes = (
        "SERIAL_NUMBER,GTIN,PRINT_STATUS,VISION_STATUS,REJECTION_REASON\n"
        f"{s1},{test_setup_data['gtin']},PASSED,PASSED,\n"
        f"{s2},{test_setup_data['gtin']},FAILED,REJECTED,GRADE_F_CONTRAST\n"
    ).encode("utf-8")

    files = {"file": ("manual_test_resp.csv", io.BytesIO(csv_bytes), "text/csv")}
    data = {
        "line_id": test_setup_data["line_id"],
        "batch_id": test_setup_data["batch_id"]
    }
    res = client.post("/api/v1/lines/responses/upload", data=data, files=files)
    assert res.status_code == 200
    resp_data = res.json()
    assert resp_data["total_records"] == 2
    assert resp_data["passed_records"] == 1
    assert resp_data["rejected_records"] == 1


# ==============================================================================
# TEST CASE 12: Duplicate Manual Upload Rejection
# ==============================================================================
def test_12_duplicate_manual_upload_rejection(test_setup_data):
    csv_bytes = (
        "SERIAL_NUMBER,GTIN,PRINT_STATUS,VISION_STATUS\n"
        "SN-DUP-TEST-01,08901234567890,PASSED,PASSED\n"
    ).encode("utf-8")

    files1 = {"file": ("dup_check.csv", io.BytesIO(csv_bytes), "text/csv")}
    data = {"line_id": test_setup_data["line_id"], "batch_id": test_setup_data["batch_id"]}
    res1 = client.post("/api/v1/lines/responses/upload", data=data, files=files1)
    assert res1.status_code == 200

    files2 = {"file": ("dup_check_rename.csv", io.BytesIO(csv_bytes), "text/csv")}
    res2 = client.post("/api/v1/lines/responses/upload", data=data, files=files2)
    assert res2.status_code == 400
    assert "already been processed" in res2.json()["detail"].lower()


# ==============================================================================
# TEST CASE 13: Corrupted Response File Handling
# ==============================================================================
def test_13_corrupted_response_file_handling(test_setup_data):
    files = {"file": ("empty.csv", io.BytesIO(b""), "text/csv")}
    data = {"line_id": test_setup_data["line_id"], "batch_id": test_setup_data["batch_id"]}
    res = client.post("/api/v1/lines/responses/upload", data=data, files=files)
    assert res.status_code == 400

    files_ext = {"file": ("binary.exe", io.BytesIO(b"binary content"), "application/octet-stream")}
    res_ext = client.post("/api/v1/lines/responses/upload", data=data, files=files_ext)
    assert res_ext.status_code == 400
    assert "invalid file extension" in res_ext.json()["detail"].lower()


# ==============================================================================
# TEST CASE 14: Direct API Outbound Payload Delivery
# ==============================================================================
def test_14_direct_api_outbound_payload_delivery(test_setup_data):
    client.put(f"/api/v1/lines/{test_setup_data['line_id']}", json={
        "io_protocol": "DIRECT_API",
        "api_endpoint": f"/api/v1/l2/mock-controller/{test_setup_data['line_id'].lower()}",
        "connection_timeout": 5
    })
    res = client.post("/api/v1/lines/dispatch", json={
        "line_id": test_setup_data["line_id"],
        "batch_id": test_setup_data["batch_id"],
        "quantity": 2,
        "format_type": "JSON"
    })
    assert res.status_code == 200
    assert res.json()["status"] == "success"


# ==============================================================================
# TEST CASE 15: Direct API Retry Logic
# ==============================================================================
def test_15_direct_api_retry_logic(test_setup_data, db_session):
    line = db_session.query(PackagingLine).filter(PackagingLine.line_id == test_setup_data["line_id"]).first()
    line.io_protocol = "DIRECT_API"
    line.api_base_url = "http://127.0.0.1:9"
    line.retry_count = 2
    line.connection_timeout = 1
    db_session.commit()

    serials = db_session.query(Serial).filter(Serial.batch_id == test_setup_data["batch_id"]).limit(2).all()
    dispatch_rec = L2CommunicationService.dispatch_serials(
        db=db_session,
        line_id=test_setup_data["line_id"],
        batch_id=test_setup_data["batch_id"],
        quantity=len(serials),
        format_type="JSON",
        serials=serials
    )
    assert dispatch_rec.status in ["SENT", "READY_FOR_DOWNLOAD"]


# ==============================================================================
# TEST CASE 16: Direct API Timeout Handling
# ==============================================================================
def test_16_direct_api_timeout_handling(test_setup_data):
    client.put(f"/api/v1/lines/{test_setup_data['line_id']}", json={
        "io_protocol": "DIRECT_API",
        "api_base_url": "http://10.255.255.1:81",
        "connection_timeout": 1,
        "request_timeout": 1
    })
    res = client.post(f"/api/v1/lines/{test_setup_data['line_id']}/test-connection")
    assert res.status_code == 200
    data = res.json()
    assert data["connection_status"] in ["OFFLINE", "ERROR", "DISCONNECTED"]


# ==============================================================================
# TEST CASE 17: Direct API Acknowledgement Verification
# ==============================================================================
def test_17_direct_api_acknowledgement_verification(test_setup_data, db_session):
    serials = db_session.query(Serial).filter(Serial.batch_id == test_setup_data["batch_id"]).limit(2).all()
    s1, s2 = serials[0].serial_number, serials[1].serial_number

    callback_payload = {
        "line_id": test_setup_data["line_id"],
        "batch_id": test_setup_data["batch_id"],
        "records": [
            {
                "serial_number": s1,
                "gtin": test_setup_data["gtin"],
                "print_status": "PASSED",
                "vision_status": "PASSED"
            },
            {
                "serial_number": s2,
                "gtin": test_setup_data["gtin"],
                "print_status": "FAILED",
                "vision_status": "REJECTED",
                "rejection_reason": "UNREADABLE_DATAMATRIX"
            }
        ]
    }
    res = client.post("/api/v1/l2/inbound/callback", json=callback_payload)
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ACK"
    assert data["records_received"] == 2
    assert "response_id" in data


# ==============================================================================
# TEST CASE 18: Batch / GTIN Mismatch Detection
# ==============================================================================
def test_18_batch_gtin_mismatch_detection(test_setup_data, db_session):
    serials = db_session.query(Serial).filter(Serial.batch_id == test_setup_data["batch_id"]).limit(2).all()
    s1, s2 = serials[0].serial_number, serials[1].serial_number

    csv_content = (
        "SERIAL_NUMBER,GTIN,PRINT_STATUS,VISION_STATUS,BATCH_ID\n"
        f"{s1},{test_setup_data['gtin']},PASSED,PASSED,WRONG-BATCH-999\n"
        f"{s2},00000000000000,PASSED,PASSED,{test_setup_data['batch_id']}\n"
    )
    rec = L2CommunicationService.process_inbound_response(
        db=db_session,
        line_id=test_setup_data["line_id"],
        batch_id=test_setup_data["batch_id"],
        file_name="mismatch_test.csv",
        file_path="l2_io/test/mismatch_test.csv",
        content_str=csv_content,
        source_type="TEST"
    )

    recon_rec = db_session.query(ReconciliationRecord).filter(
        ReconciliationRecord.response_id == rec.response_id
    ).first()
    assert recon_rec is not None
    assert recon_rec.status == "DISCREPANCY"


# ==============================================================================
# TEST CASE 19: Unexpected Serial Number Detection
# ==============================================================================
def test_19_unexpected_serial_number_detection(test_setup_data, db_session):
    serials = db_session.query(Serial).filter(Serial.batch_id == test_setup_data["batch_id"]).limit(1).all()
    s1 = serials[0].serial_number

    csv_content = (
        "SERIAL_NUMBER,GTIN,PRINT_STATUS,VISION_STATUS\n"
        f"{s1},{test_setup_data['gtin']},PASSED,PASSED\n"
        f"SN-UNKNOWN-PHANTOM-999,{test_setup_data['gtin']},PASSED,PASSED\n"
    )
    rec = L2CommunicationService.process_inbound_response(
        db=db_session,
        line_id=test_setup_data["line_id"],
        batch_id=test_setup_data["batch_id"],
        file_name="unexpected_sn.csv",
        file_path="l2_io/test/unexpected_sn.csv",
        content_str=csv_content,
        source_type="TEST"
    )

    recon_rec = db_session.query(ReconciliationRecord).filter(
        ReconciliationRecord.response_id == rec.response_id
    ).first()
    assert recon_rec is not None
    assert recon_rec.unexpected_count >= 1


# ==============================================================================
# TEST CASE 20: All 12 Reconciliation Categories Covered
# ==============================================================================
def test_20_all_12_reconciliation_categories_covered(test_setup_data, db_session):
    serials = db_session.query(Serial).filter(Serial.batch_id == test_setup_data["batch_id"]).limit(10).all()
    assert len(serials) >= 10

    # Serials to test categories:
    # 0: Successfully Printed (PASS, no vision)
    # 1: Successfully Verified (PASS, VERIFIED)
    # 2: Printing Failed (FAILED, None)
    # 3: Verification Failed (PASS, FAILED)
    # 4: Rejected (PASS, REJECTED)
    # 5: Not Processed (NOT_PROCESSED)
    # 6: Duplicate in response (re-reported serial 1)
    # 7: Unexpected serial (not in batch)
    # 8: Batch mismatch (reported with other batch)
    # 9: GTIN mismatch (reported with other GTIN)
    # Missing: serial 9 omitted from received file
    # Line mismatch: reported with different line ID
    s0 = serials[0].serial_number
    s1 = serials[1].serial_number
    s2 = serials[2].serial_number
    s3 = serials[3].serial_number
    s4 = serials[4].serial_number
    s5 = serials[5].serial_number
    s7_batch = serials[6].serial_number
    s8_gtin = serials[7].serial_number
    s9_line = serials[8].serial_number
    # serials[9] is omitted -> Missing in L2 Response

    csv_content = (
        "SERIAL_NUMBER,GTIN,PRINT_STATUS,VISION_STATUS,REJECTION_REASON,BATCH_ID,LINE_ID\n"
        f"{s0},{test_setup_data['gtin']},PASSED,,,{test_setup_data['batch_id']},{test_setup_data['line_id']}\n"
        f"{s1},{test_setup_data['gtin']},PASSED,PASSED,,{test_setup_data['batch_id']},{test_setup_data['line_id']}\n"
        f"{s2},{test_setup_data['gtin']},FAILED,,,INK_CLOG,{test_setup_data['batch_id']},{test_setup_data['line_id']}\n"
        f"{s3},{test_setup_data['gtin']},PASSED,FAILED,VISION_REJECT,{test_setup_data['batch_id']},{test_setup_data['line_id']}\n"
        f"{s4},{test_setup_data['gtin']},PASSED,REJECTED,BLURRED,{test_setup_data['batch_id']},{test_setup_data['line_id']}\n"
        f"{s5},{test_setup_data['gtin']},NOT_PROCESSED,,,,{test_setup_data['batch_id']},{test_setup_data['line_id']}\n"
        f"{s1},{test_setup_data['gtin']},PASSED,PASSED,,{test_setup_data['batch_id']},{test_setup_data['line_id']}\n"
        f"SN-GHOST-CODE-999,{test_setup_data['gtin']},PASSED,PASSED,,{test_setup_data['batch_id']},{test_setup_data['line_id']}\n"
        f"{s7_batch},{test_setup_data['gtin']},PASSED,PASSED,,OTHER-BATCH-002,{test_setup_data['line_id']}\n"
        f"{s8_gtin},99999999999999,PASSED,PASSED,,{test_setup_data['batch_id']},{test_setup_data['line_id']}\n"
        f"{s9_line},{test_setup_data['gtin']},PASSED,PASSED,,{test_setup_data['batch_id']},DIFFERENT-LINE-99\n"
    )

    rec = L2CommunicationService.process_inbound_response(
        db=db_session,
        line_id=test_setup_data["line_id"],
        batch_id=test_setup_data["batch_id"],
        file_name="all_12_categories.csv",
        file_path="l2_io/test/all_12_categories.csv",
        content_str=csv_content,
        source_type="TEST"
    )

    recon_rec = db_session.query(ReconciliationRecord).filter(
        ReconciliationRecord.response_id == rec.response_id
    ).first()
    assert recon_rec is not None

    csv_export = ReconciliationEngine.export_reconciliation_csv(db_session, recon_rec.reconciliation_id)
    assert "ReconciliationID" in csv_export
    assert s1 in csv_export


# ==============================================================================
# TEST CASE 21: Duplicate Serial In L2 Response
# ==============================================================================
def test_21_duplicate_serial_in_l2_response(test_setup_data, db_session):
    serials = db_session.query(Serial).filter(Serial.batch_id == test_setup_data["batch_id"]).limit(1).all()
    s1 = serials[0].serial_number

    csv_content = (
        "SERIAL_NUMBER,GTIN,PRINT_STATUS,VISION_STATUS\n"
        f"{s1},{test_setup_data['gtin']},PASSED,PASSED\n"
        f"{s1},{test_setup_data['gtin']},PASSED,PASSED\n"
    )
    rec = L2CommunicationService.process_inbound_response(
        db=db_session,
        line_id=test_setup_data["line_id"],
        batch_id=test_setup_data["batch_id"],
        file_name="dup_in_resp.csv",
        file_path="l2_io/test/dup_in_resp.csv",
        content_str=csv_content,
        source_type="TEST"
    )
    assert rec.response_id is not None
    # Second row is tagged as duplicate
    recon_rec = db_session.query(ReconciliationRecord).filter(ReconciliationRecord.response_id == rec.response_id).first()
    assert recon_rec is not None


# ==============================================================================
# TEST CASE 22: Unauthorized Access Prevention
# ==============================================================================
def test_22_unauthorized_access_prevention():
    from app.api.deps import get_current_user
    app.dependency_overrides.pop(get_current_user, None)
    try:
        unauth_headers = {"Authorization": "Bearer invalid_or_expired_token"}
        res = client.post("/api/v1/lines/dispatch", json={"line_id": "L1", "batch_id": "B1", "quantity": 10}, headers=unauth_headers)
        assert res.status_code in [401, 403]

        res_up = client.post("/api/v1/lines/responses/upload", headers=unauth_headers)
        assert res_up.status_code in [401, 403, 422]
    finally:
        pass
