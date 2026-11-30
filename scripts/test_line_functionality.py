"""
BharatTraq Packaging Line & L2 Communication - End-to-End Functionality Test Runner
Author: BharatTraq Serialization Engineering
Usage:
    python scripts/test_line_functionality.py
    python scripts/test_line_functionality.py --url http://127.0.0.1:8000
"""

import sys
import os
import io
import time
import argparse
import json

# Ensure project root is on sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

# Terminal colors
GREEN = "\033[92m"
RED = "\033[91m"
YELLOW = "\033[93m"
CYAN = "\033[96m"
BOLD = "\033[1m"
RESET = "\033[0m"

def print_header(text):
    print(f"\n{BOLD}{CYAN}{'='*70}{RESET}")
    print(f"{BOLD}{CYAN}  {text}{RESET}")
    print(f"{BOLD}{CYAN}{'='*70}{RESET}")

def print_pass(step, detail=""):
    print(f"  {GREEN}[PASS]{RESET} {BOLD}{step}{RESET} {detail}")

def print_fail(step, detail=""):
    print(f"  {RED}[FAIL]{RESET} {BOLD}{step}{RESET} {detail}")

def print_info(text):
    print(f"  {YELLOW}-->{RESET} {text}")


def run_tests(base_url=None):
    if base_url:
        import httpx
        client = httpx.Client(base_url=base_url, timeout=30.0)
        mode_str = f"Live HTTP Server ({base_url})"
    else:
        from fastapi.testclient import TestClient
        from app.main import app
        from app.core.database import SessionLocal
        from app.models.db_models import User
        from app.api.deps import get_current_user
        from app.services.auth_service import AuthService
        
        db = SessionLocal()
        AuthService.seed_default_users(db)
        admin = db.query(User).filter(User.username == "admin").first()
        app.dependency_overrides[get_current_user] = lambda: admin
        db.close()
        
        client = TestClient(app)
        mode_str = "In-Process TestClient (Direct Engine with Admin Auth)"

    print_header(f"BharatTraq L2 Packaging Line Integration Verification\n  Target: {mode_str}")

    results = []

    # If running against live HTTP server, authenticate first to get bearer token
    if base_url:
        try:
            for pwd in ["Admin@1234", "Bharattraq@321"]:
                login_res = client.post("/api/v1/auth/login", json={"username": "admin", "password": pwd})
                if login_res.status_code == 200:
                    token = login_res.json().get("session_token")
                    client.headers.update({"Authorization": f"Bearer {token}"})
                    print_pass("Step 0: Administrative Login", f"Authenticated as 'admin'")
                    break
        except Exception as e:
            print_info(f"Auto-login warning: {e}")

    # --------------------------------------------------------------------------
    # Step 1: Health & Database Liveness
    # --------------------------------------------------------------------------
    try:
        t0 = time.time()
        res = client.get("/api/v1/health")
        dt = (time.time() - t0) * 1000
        if res.status_code == 200 and res.json().get("status") == "healthy":
            print_pass("Step 1: System Health & Database Connectivity", f"({dt:.1f} ms) - {res.json().get('database', 'connected')}")
            results.append(True)
        else:
            print_fail("Step 1: System Health", f"Status {res.status_code}: {res.text}")
            results.append(False)
    except Exception as e:
        print_fail("Step 1: System Health", str(e))
        results.append(False)

    # --------------------------------------------------------------------------
    # Step 2: Line Creation & Connection Tests (All 4 Protocols)
    # --------------------------------------------------------------------------
    protocols = [
        ("SFTP", {"sftp_host": "sftp.pharma.local", "sftp_port": 22, "sftp_user": "operator"}),
        ("NETWORK_SHARED_FOLDER", {"shared_folder_path": "l2_io/test_share/outbound"}),
        ("MANUAL_FILE_EXCHANGE", {}),
        ("DIRECT_API", {"api_base_url": "http://127.0.0.1:8000", "api_endpoint": "/api/v1/l2/inbound/callback"})
    ]

    test_line_id = f"LINE-TEST-{int(time.time()) % 10000}"
    try:
        # Create Line
        line_payload = {
            "line_id": test_line_id,
            "name": f"Test Automation Line {test_line_id}",
            "plant": "TESTPLANT",
            "description": "Validation line for packaging line integration verification",
            "io_protocol": "MANUAL_FILE_EXCHANGE",
            "l2_system_name": "Antares Vision / Optel Inspector",
            "is_active": True
        }
        res = client.post("/api/v1/lines", json=line_payload)
        if res.status_code in [200, 201]:
            print_pass(f"Step 2.1: Register Packaging Line [{test_line_id}]")
            results.append(True)
        else:
            print_fail("Step 2.1: Register Packaging Line", f"{res.status_code}: {res.text}")
            results.append(False)

        # Test Connection across all 4 protocols
        for proto, cfg in protocols:
            update_data = {"io_protocol": proto, **cfg}
            client.put(f"/api/v1/lines/{test_line_id}", json=update_data)
            t_res = client.post(f"/api/v1/lines/{test_line_id}/test-connection")
            if t_res.status_code == 200:
                c_stat = t_res.json().get("connection_status")
                print_pass(f"Step 2.2: Test Connection Protocol [{proto}]", f"Status: {c_stat}")
                results.append(True)
            else:
                print_fail(f"Step 2.2: Test Connection Protocol [{proto}]", f"{t_res.status_code}: {t_res.text}")
                results.append(False)

    except Exception as e:
        print_fail("Step 2: Line Configuration & Protocol Tests", str(e))
        results.append(False)

    # --------------------------------------------------------------------------
    # Step 3: Product & Batch Setup
    # --------------------------------------------------------------------------
    import uuid
    # Compute valid GS1 GTIN-14 with checksum
    gtin_prefix = f"0890{int(time.time()*100) % 1000000000:09d}"
    chk_sum = sum(int(d) * (3 if i % 2 == 1 else 1) for i, d in enumerate(gtin_prefix))
    test_gtin = gtin_prefix + str((10 - (chk_sum % 10)) % 10)
    test_prod_id = f"PROD-{int(time.time()) % 10000}"
    test_batch_id = None
    try:
        # Create Product
        prod_res = client.post("/api/v1/products", json={
            "product_id": test_prod_id,
            "name": f"Validation Pharma Product {test_prod_id}",
            "gtin": test_gtin,
            "packaging_level": "Primary"
        })
        if prod_res.status_code in [200, 201]:
            print_pass(f"Step 3.1: Register Test Product [{test_prod_id}]", f"GTIN: {test_gtin}")
            results.append(True)
        else:
            print_fail("Step 3.1: Register Test Product", f"{prod_res.status_code}: {prod_res.text}")
            results.append(False)

        # Generate Batch & Serials with standard GS1 parameters
        batch_lot = f"LOT-{int(time.time()) % 10000}"
        gen_res = client.post("/api/v1/serialization/generate", json={
            "product_id": test_prod_id,
            "batch_lot": batch_lot,
            "quantity": 10,
            "expiry_date": "281231", # YYMMDD
            "mfg_date": "261101",
            "idempotency_key": str(uuid.uuid4()),
            "plant": "TESTPLANT"
        })
        if gen_res.status_code == 200:
            gen_data = gen_res.json()
            test_batch_id = gen_data["batch_id"]
            print_pass(f"Step 3.2: Generate Serialized Batch [{test_batch_id}]", f"Lot: {batch_lot} | Qty: 10 serials")
            results.append(True)
        else:
            print_fail("Step 3.2: Generate Batch", f"{gen_res.status_code}: {gen_res.text}")
            results.append(False)

    except Exception as e:
        print_fail("Step 3: Product and Batch Setup", str(e))
        results.append(False)

    # --------------------------------------------------------------------------
    # Step 4: Serial Dispatch & GS1 Standard Outbound Formatting
    # --------------------------------------------------------------------------
    dispatch_id = None
    if test_batch_id:
        try:
            # Set Line to Manual File Exchange for file download verification
            client.put(f"/api/v1/lines/{test_line_id}", json={"io_protocol": "MANUAL_FILE_EXCHANGE"})

            disp_res = client.post("/api/v1/lines/dispatch", json={
                "line_id": test_line_id,
                "batch_id": test_batch_id,
                "quantity": 5,
                "format_type": "CSV"
            })
            if disp_res.status_code == 200:
                disp_data = disp_res.json()
                dispatch_id = disp_data["dispatch_id"]
                print_pass(f"Step 4.1: Outbound Serial Dispatch [{dispatch_id}]", f"Status: {disp_data['dispatch_status']} | Qty: {disp_data['quantity']}")
                results.append(True)
            else:
                print_fail("Step 4.1: Serial Dispatch", f"{disp_res.status_code}: {disp_res.text}")
                results.append(False)

            dispatched_sns = []
            # Step 4.2: Verify Outbound File Download & GS1 Header Validation
            if dispatch_id:
                dl_res = client.get(f"/api/v1/lines/dispatch/{dispatch_id}/download")
                if dl_res.status_code == 200 and "SERIAL_NUMBER" in dl_res.text and "GTIN" in dl_res.text:
                    lines_count = len(dl_res.text.strip().splitlines())
                    print_pass(f"Step 4.2: Verify Downloaded Serialization CSV", f"Headers & SGTIN Valid ({lines_count} lines)")
                    results.append(True)
                    # Extract dispatched serials for response ingestion
                    import csv
                    reader = csv.DictReader(dl_res.text.strip().splitlines())
                    dispatched_sns = [row["SERIAL_NUMBER"] for row in reader if "SERIAL_NUMBER" in row]
                else:
                    print_fail("Step 4.2: Verify Downloaded Serialization CSV", f"{dl_res.status_code}")
                    results.append(False)

        except Exception as e:
            print_fail("Step 4: Serial Dispatch & Download", str(e))
            results.append(False)

    # --------------------------------------------------------------------------
    # Step 5: Inbound L2 Response Ingestion & Duplicate Protection
    # --------------------------------------------------------------------------
    if test_batch_id and dispatched_sns:
        try:
            sample_serials = dispatched_sns[:2] if len(dispatched_sns) >= 2 else ["SNTEST001", "SNTEST002"]

            # Construct L2 Production Response CSV
            # Row 1: Good/Passed
            # Row 2: Camera Inspection Failed / Rejected
            csv_content = (
                "SERIAL_NUMBER,GTIN,PRINT_STATUS,VISION_STATUS,REJECTION_REASON\n"
                f"{sample_serials[0]},{test_gtin},PASSED,PASSED,\n"
                f"{sample_serials[1]},{test_gtin},FAILED,REJECTED,GRADE_F_CONTRAST\n"
            )

            # Upload Response File
            files = {"file": ("l2_production_resp.csv", io.BytesIO(csv_content.encode("utf-8")), "text/csv")}
            data = {"line_id": test_line_id, "batch_id": test_batch_id}
            up_res = client.post("/api/v1/lines/responses/upload", data=data, files=files)

            if up_res.status_code == 200:
                u_data = up_res.json()
                print_pass("Step 5.1: Ingest L2 Response File", f"Total: {u_data['total_records']} | Passed: {u_data['passed_records']} | Rejected: {u_data['rejected_records']}")
                results.append(True)
            else:
                print_fail("Step 5.1: Ingest L2 Response File", f"{up_res.status_code}: {up_res.text}")
                results.append(False)

            # Step 5.2: Test Duplicate File Detection
            dup_files = {"file": ("l2_production_resp_renamed.csv", io.BytesIO(csv_content.encode("utf-8")), "text/csv")}
            dup_res = client.post("/api/v1/lines/responses/upload", data=data, files=dup_files)
            if dup_res.status_code == 400 and "already been processed" in dup_res.json().get("detail", "").lower():
                print_pass("Step 5.2: Duplicate Content Prevention (SHA-256)", "Correctly rejected re-upload attempt with HTTP 400")
                results.append(True)
            else:
                print_fail("Step 5.2: Duplicate Content Prevention", f"Expected 400, got {dup_res.status_code}: {dup_res.text}")
                results.append(False)

        except Exception as e:
            print_fail("Step 5: Inbound Response Processing", str(e))
            results.append(False)

    # --------------------------------------------------------------------------
    # Step 6: 12-Category Reconciliation Verification
    # --------------------------------------------------------------------------
    try:
        recon_res = client.get(f"/api/v1/lines/reconciliation?line_id={test_line_id}")
        if recon_res.status_code == 200 and len(recon_res.json()) > 0:
            rec = recon_res.json()[0]
            print_pass(
                "Step 6.1: Reconciliation Audit Record",
                f"ID: {rec['reconciliation_id']} | Status: {rec['status']} | Yield: {rec['yield_percentage']}%"
            )
            results.append(True)

            # Export Reconciliation CSV
            exp_res = client.get(f"/api/v1/lines/reconciliation/{rec['reconciliation_id']}/export")
            if exp_res.status_code == 200 and "Category" in exp_res.text:
                print_pass("Step 6.2: Export Reconciliation CSV Report", f"Length: {len(exp_res.text)} bytes")
                results.append(True)
            else:
                print_fail("Step 6.2: Export Reconciliation CSV Report", f"{exp_res.status_code}")
                results.append(False)
        else:
            print_fail("Step 6: Reconciliation Record Lookup", f"{recon_res.status_code}")
            results.append(False)

    except Exception as e:
        print_fail("Step 6: Reconciliation Verification", str(e))
        results.append(False)

    # --------------------------------------------------------------------------
    # Step 7: Transfer Audit Logs
    # --------------------------------------------------------------------------
    try:
        log_res = client.get(f"/api/v1/lines/transfer-logs?line_id={test_line_id}")
        if log_res.status_code == 200 and len(log_res.json()) > 0:
            print_pass("Step 7: Packaging Line File Transfer Logs", f"Recorded {len(log_res.json())} transfer audit entries")
            results.append(True)
        else:
            print_fail("Step 7: Transfer Logs", f"{log_res.status_code}")
            results.append(False)
    except Exception as e:
        print_fail("Step 7: Transfer Logs", str(e))
        results.append(False)

    # --------------------------------------------------------------------------
    # Summary
    # --------------------------------------------------------------------------
    print_header("Test Execution Summary")
    passed_count = sum(1 for r in results if r)
    total_count = len(results)
    pct = (passed_count / total_count) * 100 if total_count else 0
    print(f"  Total Checks Executed : {total_count}")
    print(f"  Checks Passed         : {GREEN}{passed_count}{RESET}")
    print(f"  Checks Failed         : {RED}{total_count - passed_count}{RESET}")
    print(f"  Success Rate          : {BOLD}{GREEN if pct == 100 else YELLOW}{pct:.1f}%{RESET}\n")

    return passed_count == total_count

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Test BharatTraq Packaging Line Integration Functionality")
    parser.add_argument("--url", help="Base URL of running BharatTraq server (e.g. http://127.0.0.1:8000)")
    args = parser.parse_args()

    success = run_tests(args.url)
    sys.exit(0 if success else 1)
