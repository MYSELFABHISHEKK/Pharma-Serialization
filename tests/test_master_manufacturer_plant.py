import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.models.db_models import AuditLog, Product, User
from app.repositories.master_repository import MasterRepository
from app.services.auth_service import AuthService

client = TestClient(app)


def test_seed_defaults_and_legacy_product_discovery(db_session):
    db_session.add(
        Product(
            product_id="LEG-001",
            name="Legacy Tablet 10mg",
            gtin="08909991234561",
            manufacturer="Sun Pharma",
            plant="Goa Unit 1",
            created_at="2026-01-01T00:00:00Z",
        )
    )
    db_session.commit()

    MasterRepository.seed_defaults(db_session)

    res_mfg = client.get("/api/v1/manufacturers")
    assert res_mfg.status_code == 200
    mfgs = res_mfg.json()
    names = {m["name"] for m in mfgs}
    assert "TEST PHARMA" in names
    assert "TEST PHARMA DGFT" in names
    assert "Sun Pharma" in names

    res_plants = client.get("/api/v1/plants")
    assert res_plants.status_code == 200
    plants = res_plants.json()
    plant_ids = {p["plant_id"] for p in plants}
    assert "TESTPLANT" in plant_ids
    assert "TESTPLANT_DGFT" in plant_ids
    assert "Goa Unit 1" in plant_ids


def test_manufacturer_and_plant_crud_and_product_integration(db_session):
    # 1. Invalid prefix rejected
    bad_res = client.post(
        "/api/v1/manufacturers",
        json={
            "manufacturer_id": "MFG-BAD",
            "name": "Bad Prefix Pharma",
            "company_prefix": "ABC123",
            "is_active": True,
        },
    )
    assert bad_res.status_code == 422

    # 2. Create enabled manufacturer
    mfg_res = client.post(
        "/api/v1/manufacturers",
        json={
            "manufacturer_id": "MFG-CIPLA-01",
            "name": "Cipla Pharmaceuticals",
            "company_prefix": "0890111",
            "is_active": True,
        },
    )
    assert mfg_res.status_code == 200
    mfg_data = mfg_res.json()
    assert mfg_data["manufacturer_id"] == "MFG-CIPLA-01"
    assert mfg_data["company_prefix"] == "0890111"
    assert mfg_data["is_active"] is True

    # 3. Duplicate ID blocked
    dup_res = client.post(
        "/api/v1/manufacturers",
        json={
            "manufacturer_id": "MFG-CIPLA-01",
            "name": "Another Name",
            "company_prefix": "0890112",
            "is_active": True,
        },
    )
    assert dup_res.status_code == 400

    # 4. Create plant under new manufacturer
    plant_res = client.post(
        "/api/v1/plants",
        json={
            "manufacturer_id": "MFG-CIPLA-01",
            "plant_id": "PLANT-PUNE-01",
            "plant_name": "Pune Solid Oral Block",
            "address": "Plot 45, Hinjewadi Phase II, Pune, MH 411057",
            "is_active": True,
        },
    )
    assert plant_res.status_code == 200
    plant_data = plant_res.json()
    assert plant_data["manufacturer_name"] == "Cipla Pharmaceuticals"
    assert plant_data["plant_id"] == "PLANT-PUNE-01"

    # 5. Filter plants by manufacturer context
    filt_res = client.get("/api/v1/plants", params={"manufacturer_name": "Cipla Pharmaceuticals", "active_only": True})
    assert filt_res.status_code == 200
    assert [p["plant_id"] for p in filt_res.json()] == ["PLANT-PUNE-01"]

    # 6. Register product in context of newly created manufacturer & plant
    prod_res = client.post(
        "/api/v1/products",
        json={
            "product_id": "CIP-500",
            "name": "Ciprofloxacin 500mg Tablets",
            "gtin": "08901110005012",
            "regulatory_authority": "DGFT",
            "code_provider": "GS1",
            "manufacturer": "Cipla Pharmaceuticals",
            "plant": "PLANT-PUNE-01",
            "marketing_level": "Domestic",
            "product_code": "CIP-500",
            "item_code_type": "GTIN",
            "item_code": "08901110005012",
            "product_image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
            "is_active": True,
        },
    )
    assert prod_res.status_code == 200
    assert prod_res.json()["manufacturer"] == "Cipla Pharmaceuticals"
    assert prod_res.json()["plant"] == "PLANT-PUNE-01"

    # 7. Updating manufacturer name syncs child plant and disables cleanly
    upd_res = client.put(
        "/api/v1/manufacturers/MFG-CIPLA-01",
        json={
            "name": "Cipla MedTech Ltd",
            "company_prefix": "0890111",
            "is_active": False,
        },
    )
    assert upd_res.status_code == 200
    assert upd_res.json()["is_active"] is False

    # Child plant synced manufacturer_name
    refreshed_plants = client.get("/api/v1/plants").json()
    p_pune = next(p for p in refreshed_plants if p["plant_id"] == "PLANT-PUNE-01")
    assert p_pune["manufacturer_name"] == "Cipla MedTech Ltd"

    # Disabled manufacturer rejects new plant creation
    blocked_plant = client.post(
        "/api/v1/plants",
        json={
            "manufacturer_id": "MFG-CIPLA-01",
            "plant_id": "PLANT-PUNE-02",
            "address": "Plot 46, Pune",
            "is_active": True,
        },
    )
    assert blocked_plant.status_code == 400

    # Audit logs recorded for CREATE & UPDATE
    mfg_logs = db_session.query(AuditLog).filter(AuditLog.table_name == "manufacturers").all()
    assert len(mfg_logs) >= 2


def test_rbac_blocks_operator_from_creating_masters(db_session):
    op = db_session.query(User).filter(User.username == "operator").first()
    app.dependency_overrides.pop(
        __import__("app.api.deps", fromlist=["get_current_user"]).get_current_user,
        None,
    )
    token, _ = AuthService.create_session(db_session, op)
    headers = {"Authorization": f"Bearer {token}"}

    # Operator CAN read manufacturers/plants for Product/Batch lookups
    assert client.get("/api/v1/manufacturers", headers=headers).status_code == 200
    assert client.get("/api/v1/plants", headers=headers).status_code == 200

    # Operator CANNOT create Manufacturer or Plant
    res_m = client.post(
        "/api/v1/manufacturers",
        json={"manufacturer_id": "MFG-OP", "name": "Op Pharma", "company_prefix": "0890123", "is_active": True},
        headers=headers,
    )
    assert res_m.status_code == 403

    res_p = client.post(
        "/api/v1/plants",
        json={"manufacturer_id": "MFG-TEST-01", "plant_id": "PLANT-OP", "address": "123 Plant Rd", "is_active": True},
        headers=headers,
    )
    assert res_p.status_code == 403
