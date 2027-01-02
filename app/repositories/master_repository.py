from datetime import datetime, timezone
import re
from typing import List, Optional
from sqlalchemy.orm import Session

from app.models.db_models import Manufacturer, Plant, Product, GTINStore, PackagingLine, User
from app.models.master import ManufacturerCreate, ManufacturerUpdate, PlantCreate, PlantUpdate
from app.repositories.audit_log_repository import AuditLogRepository


class MasterRepository:
    @staticmethod
    def _serialize_manufacturer(m: Manufacturer) -> dict:
        return {
            "id": m.id,
            "manufacturer_id": m.manufacturer_id,
            "name": m.name,
            "company_prefix": m.company_prefix,
            "is_active": m.is_active,
        }

    @staticmethod
    def _serialize_plant(p: Plant) -> dict:
        return {
            "id": p.id,
            "plant_id": p.plant_id,
            "plant_name": p.plant_name,
            "manufacturer_id": p.manufacturer_id,
            "manufacturer_name": p.manufacturer_name,
            "address": p.address,
            "is_active": p.is_active,
        }

    @staticmethod
    def list_manufacturers(db: Session, active_only: bool = False) -> List[Manufacturer]:
        q = db.query(Manufacturer)
        if active_only:
            q = q.filter(Manufacturer.is_active == True)
        return q.order_by(Manufacturer.name.asc()).all()

    @staticmethod
    def get_manufacturer(db: Session, identifier: str) -> Optional[Manufacturer]:
        if not identifier:
            return None
        ident = identifier.strip()
        mfg = db.query(Manufacturer).filter(Manufacturer.manufacturer_id == ident).first()
        if not mfg:
            mfg = db.query(Manufacturer).filter(Manufacturer.name.ilike(ident)).first()
        return mfg

    @staticmethod
    def create_manufacturer(db: Session, req: ManufacturerCreate, performed_by: str = "system") -> Manufacturer:
        if db.query(Manufacturer).filter(Manufacturer.manufacturer_id.ilike(req.manufacturer_id)).first():
            raise ValueError(f"Manufacturer ID '{req.manufacturer_id}' already exists.")
        if db.query(Manufacturer).filter(Manufacturer.name.ilike(req.name)).first():
            raise ValueError(f"Manufacturer Name '{req.name}' already exists.")

        now_str = datetime.now(timezone.utc).isoformat()
        mfg = Manufacturer(
            manufacturer_id=req.manufacturer_id,
            name=req.name,
            company_prefix=req.company_prefix,
            is_active=req.is_active,
            created_at=now_str,
            updated_at=now_str,
        )
        db.add(mfg)
        db.flush()
        AuditLogRepository.log(
            db=db,
            event_type="CREATE",
            table_name="manufacturers",
            record_id=mfg.manufacturer_id,
            previous_value=None,
            updated_value=MasterRepository._serialize_manufacturer(mfg),
            performed_by=performed_by,
        )
        db.commit()
        db.refresh(mfg)
        return mfg

    @staticmethod
    def update_manufacturer(
        db: Session, mfg_id: str, req: ManufacturerUpdate, performed_by: str = "system"
    ) -> Optional[Manufacturer]:
        mfg = db.query(Manufacturer).filter(Manufacturer.manufacturer_id == mfg_id).first()
        if not mfg:
            return None

        duplicate_name = (
            db.query(Manufacturer)
            .filter(Manufacturer.name.ilike(req.name), Manufacturer.manufacturer_id != mfg.manufacturer_id)
            .first()
        )
        if duplicate_name:
            raise ValueError(f"Manufacturer Name '{req.name}' is already assigned to '{duplicate_name.manufacturer_id}'.")

        prev_snapshot = MasterRepository._serialize_manufacturer(mfg)
        old_name = mfg.name

        mfg.name = req.name
        mfg.company_prefix = req.company_prefix
        mfg.is_active = req.is_active
        mfg.updated_at = datetime.now(timezone.utc).isoformat()

        if old_name != req.name:
            child_plants = db.query(Plant).filter(Plant.manufacturer_id == mfg.manufacturer_id).all()
            for p in child_plants:
                p.manufacturer_name = req.name
                p.updated_at = mfg.updated_at

        AuditLogRepository.log(
            db=db,
            event_type="UPDATE",
            table_name="manufacturers",
            record_id=mfg.manufacturer_id,
            previous_value=prev_snapshot,
            updated_value=MasterRepository._serialize_manufacturer(mfg),
            performed_by=performed_by,
        )
        db.commit()
        db.refresh(mfg)
        return mfg

    @staticmethod
    def list_plants(
        db: Session,
        manufacturer_id: Optional[str] = None,
        manufacturer_name: Optional[str] = None,
        active_only: bool = False,
    ) -> List[Plant]:
        q = db.query(Plant)
        if active_only:
            q = q.filter(Plant.is_active == True)
        if manufacturer_id:
            q = q.filter(Plant.manufacturer_id == manufacturer_id.strip())
        if manufacturer_name:
            q = q.filter(Plant.manufacturer_name.ilike(manufacturer_name.strip()))
        return q.order_by(Plant.plant_id.asc()).all()

    @staticmethod
    def get_plant(db: Session, plant_id: str) -> Optional[Plant]:
        if not plant_id:
            return None
        return db.query(Plant).filter(Plant.plant_id == plant_id.strip()).first()

    @staticmethod
    def create_plant(db: Session, req: PlantCreate, performed_by: str = "system") -> Plant:
        mfg = MasterRepository.get_manufacturer(db, req.manufacturer_id)
        if not mfg:
            raise ValueError(f"Selected Manufacturer '{req.manufacturer_id}' does not exist.")
        if not mfg.is_active:
            raise ValueError(f"Selected Manufacturer '{mfg.name}' is Disabled. Enable it first before adding a plant.")
        if db.query(Plant).filter(Plant.plant_id.ilike(req.plant_id)).first():
            raise ValueError(f"Plant ID '{req.plant_id}' already exists.")

        now_str = datetime.now(timezone.utc).isoformat()
        plant = Plant(
            plant_id=req.plant_id,
            plant_name=req.plant_name or req.plant_id,
            manufacturer_id=mfg.manufacturer_id,
            manufacturer_name=mfg.name,
            address=req.address,
            is_active=req.is_active,
            created_at=now_str,
            updated_at=now_str,
        )
        db.add(plant)
        db.flush()
        AuditLogRepository.log(
            db=db,
            event_type="CREATE",
            table_name="plants",
            record_id=plant.plant_id,
            previous_value=None,
            updated_value=MasterRepository._serialize_plant(plant),
            performed_by=performed_by,
        )
        db.commit()
        db.refresh(plant)
        return plant

    @staticmethod
    def update_plant(
        db: Session, plant_id: str, req: PlantUpdate, performed_by: str = "system"
    ) -> Optional[Plant]:
        plant = db.query(Plant).filter(Plant.plant_id == plant_id).first()
        if not plant:
            return None

        mfg = MasterRepository.get_manufacturer(db, req.manufacturer_id)
        if not mfg:
            raise ValueError(f"Selected Manufacturer '{req.manufacturer_id}' does not exist.")

        prev_snapshot = MasterRepository._serialize_plant(plant)
        plant.manufacturer_id = mfg.manufacturer_id
        plant.manufacturer_name = mfg.name
        plant.plant_name = req.plant_name or plant.plant_id
        plant.address = req.address
        plant.is_active = req.is_active
        plant.updated_at = datetime.now(timezone.utc).isoformat()

        AuditLogRepository.log(
            db=db,
            event_type="UPDATE",
            table_name="plants",
            record_id=plant.plant_id,
            previous_value=prev_snapshot,
            updated_value=MasterRepository._serialize_plant(plant),
            performed_by=performed_by,
        )
        db.commit()
        db.refresh(plant)
        return plant

    @staticmethod
    def _slug_id(prefix: str, raw_name: str) -> str:
        cleaned = re.sub(r"[^A-Z0-9]+", "-", (raw_name or "").upper()).strip("-")
        return f"{prefix}-{cleaned}"[:64] if cleaned else f"{prefix}-DEFAULT"

    @staticmethod
    def seed_defaults(db: Session):
        """
        Seeds baseline pharmaceutical manufacturers and plants, plus any distinct
        manufacturers/plants already referenced in products, GTINs, lines, or users
        when the master tables are initially empty. Never overwrites admin edits.
        """
        now_str = datetime.now(timezone.utc).isoformat()

        if db.query(Manufacturer).count() == 0:
            baseline_mfgs = [
                ("MFG-TEST-01", "TEST PHARMA", "0890123"),
                ("MFG-TEST-DGFT", "TEST PHARMA DGFT", "0890440"),
            ]
            for mfg_id, name, prefix in baseline_mfgs:
                if not db.query(Manufacturer).filter(Manufacturer.name.ilike(name)).first():
                    db.add(Manufacturer(
                        manufacturer_id=mfg_id,
                        name=name,
                        company_prefix=prefix,
                        is_active=True,
                        created_at=now_str,
                        updated_at=now_str,
                    ))
            db.flush()

            # Discover existing manufacturers from Products & GTIN Store so legacy records stay selectable
            existing_names = set()
            prefix_by_name = {}
            for prod_mfg, prod_gtin in db.query(Product.manufacturer, Product.gtin).all():
                if prod_mfg and prod_mfg.strip():
                    key = prod_mfg.strip()
                    existing_names.add(key)
                    if prod_gtin and len(prod_gtin) >= 7 and key not in prefix_by_name:
                        prefix_by_name[key] = prod_gtin[:7]
            for gtin_mfg, gtin_val in db.query(GTINStore.manufacturer, GTINStore.gtin).all():
                if gtin_mfg and gtin_mfg.strip():
                    key = gtin_mfg.strip()
                    existing_names.add(key)
                    if gtin_val and len(gtin_val) >= 7 and key not in prefix_by_name:
                        prefix_by_name[key] = gtin_val[:7]

            for m_name in sorted(existing_names):
                if not db.query(Manufacturer).filter(Manufacturer.name.ilike(m_name)).first():
                    cand_id = MasterRepository._slug_id("MFG", m_name)
                    if db.query(Manufacturer).filter(Manufacturer.manufacturer_id == cand_id).first():
                        cand_id = f"{cand_id[:58]}-{db.query(Manufacturer).count() + 1}"
                    cand_prefix = prefix_by_name.get(m_name, "0890000")
                    if not re.match(r"^\d{4,12}$", cand_prefix):
                        cand_prefix = "0890000"
                    db.add(Manufacturer(
                        manufacturer_id=cand_id,
                        name=m_name,
                        company_prefix=cand_prefix,
                        is_active=True,
                        created_at=now_str,
                        updated_at=now_str,
                    ))
            db.commit()

        if db.query(Plant).count() == 0:
            default_mfg = db.query(Manufacturer).filter(Manufacturer.name == "TEST PHARMA").first() or db.query(Manufacturer).first()
            dgft_mfg = db.query(Manufacturer).filter(Manufacturer.name == "TEST PHARMA DGFT").first() or default_mfg

            baseline_plants = []
            if default_mfg:
                baseline_plants.extend([
                    ("TESTPLANT", "Main Solid Orals Facility", default_mfg, "Plot 14, Pharma SEZ Phase I, Industrial Manufacturing Zone"),
                    ("PLANT-HYDERABAD-01", "Biologics Facility", default_mfg, "Genome Valley Biotech Park, Unit 01, Hyderabad"),
                    ("PLANT-GOA-02", "Sterile Injectables Facility", default_mfg, "Verna Pharmaceutical Industrial Estate, Phase II, Goa"),
                ])
            if dgft_mfg:
                baseline_plants.append(
                    ("TESTPLANT_DGFT", "Export & High-Speed Parenterals", dgft_mfg, "Plot 28, Export Formulation Campus, DGFT Compliance Block")
                )

            for plant_id, plant_name, mfg_obj, addr in baseline_plants:
                if mfg_obj and not db.query(Plant).filter(Plant.plant_id.ilike(plant_id)).first():
                    db.add(Plant(
                        plant_id=plant_id,
                        plant_name=plant_name,
                        manufacturer_id=mfg_obj.manufacturer_id,
                        manufacturer_name=mfg_obj.name,
                        address=addr,
                        is_active=True,
                        created_at=now_str,
                        updated_at=now_str,
                    ))
            db.flush()

            # Discover existing (manufacturer, plant) links from Products, GTIN Store, Lines, and Users
            plant_to_mfg = {}
            for prod_mfg, prod_plant in db.query(Product.manufacturer, Product.plant).all():
                if prod_plant and prod_plant.strip():
                    plant_to_mfg[prod_plant.strip()] = prod_mfg.strip() if prod_mfg else None
            for gtin_mfg, gtin_plant in db.query(GTINStore.manufacturer, GTINStore.plant).all():
                if gtin_plant and gtin_plant.strip() and gtin_plant.strip() not in plant_to_mfg:
                    plant_to_mfg[gtin_plant.strip()] = gtin_mfg.strip() if gtin_mfg else None
            for (line_plant,) in db.query(PackagingLine.plant).all():
                if line_plant and line_plant.strip() and line_plant.strip() not in plant_to_mfg:
                    plant_to_mfg[line_plant.strip()] = None
            for (user_plant,) in db.query(User.plant).all():
                if user_plant and user_plant.strip() and user_plant.strip() not in plant_to_mfg:
                    plant_to_mfg[user_plant.strip()] = None

            for p_id, m_name in sorted(plant_to_mfg.items()):
                if not db.query(Plant).filter(Plant.plant_id.ilike(p_id)).first():
                    linked_mfg = MasterRepository.get_manufacturer(db, m_name) if m_name else None
                    linked_mfg = linked_mfg or default_mfg
                    if linked_mfg:
                        db.add(Plant(
                            plant_id=p_id,
                            plant_name=p_id,
                            manufacturer_id=linked_mfg.manufacturer_id,
                            manufacturer_name=linked_mfg.name,
                            address=f"{p_id} Manufacturing Facility",
                            is_active=True,
                            created_at=now_str,
                            updated_at=now_str,
                        ))
            db.commit()
