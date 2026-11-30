import os
import csv
import logging
import uuid
from enum import Enum
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any, Set
from sqlalchemy.orm import Session

from app.models.db_models import (
    Batch, Product, Serial, PackagingLine,
    SerialDispatch, SerialDispatchItem,
    L2Response, L2ResponseItem,
    ReconciliationRecord, ReconciliationItem,
    CodePool
)
from app.repositories.batch_repository import BatchRepository
from app.repositories.code_pool_repository import CodePoolRepository
from app.repositories.audit_log_repository import AuditLogRepository

logger = logging.getLogger("bt_sn_portal")

class ReconciliationCategory(str, Enum):
    SUCCESSFULLY_PRINTED = "Successfully Printed"
    SUCCESSFULLY_VERIFIED = "Successfully Verified"
    PRINTING_FAILED = "Printing Failed"
    VERIFICATION_FAILED = "Verification Failed"
    REJECTED = "Rejected"
    NOT_PROCESSED = "Not Processed"
    MISSING_IN_L2_RESPONSE = "Missing in L2 Response"
    UNEXPECTED_SERIAL = "Unexpected Serial"
    DUPLICATE_RESPONSE = "Duplicate Response"
    BATCH_MISMATCH = "Batch Mismatch"
    GTIN_MISMATCH = "GTIN Mismatch"
    LINE_MISMATCH = "Line Mismatch"

class ReconciliationEngine:

    CATEGORIES = [c.value for c in ReconciliationCategory]

    @staticmethod
    def reconcile(
        db: Session,
        response_id: str,
        line_id: Optional[str] = None,
        batch_id: Optional[str] = None,
        initiated_by: str = "System"
    ) -> Dict[str, Any]:
        """
        Executes granular 12-category reconciliation comparing BharatTraq serials
        against L2 feedback response records.
        """
        l2_resp = db.query(L2Response).filter(L2Response.response_id == response_id).first()
        if not l2_resp:
            raise ValueError(f"L2 Response '{response_id}' not found.")

        target_line_id = line_id or l2_resp.line_id
        target_batch_id = batch_id or l2_resp.batch_id

        # Retrieve response items
        resp_items = db.query(L2ResponseItem).filter(L2ResponseItem.response_id == response_id).all()
        if not resp_items:
            raise ValueError(f"No response items found in response '{response_id}'.")

        # Find batch
        batch = None
        if target_batch_id:
            batch = db.query(Batch).filter(Batch.batch_id == target_batch_id).first()

        # If batch not found yet, infer from serials in response
        if not batch:
            for item in resp_items:
                s_rec = db.query(Serial).filter(Serial.serial_number == item.serial_number).first()
                if s_rec and s_rec.batch_id:
                    batch = db.query(Batch).filter(Batch.batch_id == s_rec.batch_id).first()
                    target_batch_id = batch.batch_id if batch else None
                    break

        if not batch:
            raise ValueError(f"Could not resolve valid production batch for response '{response_id}'.")

        product = db.query(Product).filter(Product.product_id == batch.product_id).first() if batch else None
        batch_gtin = getattr(batch, "gtin", None) or (product.gtin if product else None)

        # Find dispatches for this batch and line
        dispatches = db.query(SerialDispatch).filter(
            SerialDispatch.batch_id == target_batch_id,
            SerialDispatch.line_id == target_line_id
        ).all()
        dispatch_ids = [d.dispatch_id for d in dispatches]

        # Retrieve all dispatched serial numbers
        dispatched_items = db.query(SerialDispatchItem).filter(
            SerialDispatchItem.dispatch_id.in_(dispatch_ids)
        ).all() if dispatch_ids else []

        dispatched_serials_map: Dict[str, SerialDispatchItem] = {
            item.serial_number: item for item in dispatched_items
        }

        # Also get all serials generated in DB for this batch
        db_serials = db.query(Serial).filter(Serial.batch_id == target_batch_id).all()
        db_serials_map: Dict[str, Serial] = {s.serial_number: s for s in db_serials}

        total_dispatched_count = len(dispatched_serials_map) or len(db_serials_map)

        now_str = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
        now_iso = datetime.now(timezone.utc).isoformat()
        recon_id = f"REC-{now_str}-{uuid.uuid4().hex[:6].upper()}"

        counts = {cat: 0 for cat in ReconciliationEngine.CATEGORIES}
        classified_items = []
        seen_response_serials: Set[str] = set()
        good_serials_to_commit: Set[str] = set()
        rejected_serials_to_mark: Set[str] = set()

        for r_item in resp_items:
            sn = r_item.serial_number
            p_stat = (r_item.printing_status or "PASS").upper()
            i_stat = (r_item.inspection_status or "VERIFIED").upper()
            r_stat = (r_item.rejection_status or "GOOD").upper()
            r_gtin = r_item.gtin
            r_lot = r_item.batch_lot
            r_line = r_item.line_id

            # 1. Duplicate check
            if sn in seen_response_serials:
                category = "Duplicate Response"
                final_status = "INVESTIGATION"
                notes = "Duplicate entry for same serial number in response file"
                counts["Duplicate Response"] += 1
            else:
                seen_response_serials.add(sn)

                # Check if serial exists in BharatTraq database
                s_rec = db.query(Serial).filter(Serial.serial_number == sn).first()

                if not s_rec:
                    # 2. Unexpected Serial
                    category = "Unexpected Serial"
                    final_status = "INVESTIGATION"
                    notes = "Serial reported by L2 does not exist in BharatTraq system"
                    counts["Unexpected Serial"] += 1

                elif (r_lot and r_lot != target_batch_id and r_lot != getattr(batch, "batch_lot", None)) or (s_rec.batch_id != target_batch_id):
                    # 3. Batch Mismatch
                    category = "Batch Mismatch"
                    final_status = "INVESTIGATION"
                    notes = f"Serial reported batch '{r_lot or s_rec.batch_id}' does not match target batch '{target_batch_id}'"
                    counts["Batch Mismatch"] += 1

                elif r_gtin and batch_gtin and r_gtin != batch_gtin:
                    # 4. GTIN Mismatch
                    category = "GTIN Mismatch"
                    final_status = "INVESTIGATION"
                    notes = f"Reported GTIN '{r_gtin}' does not match batch GTIN '{batch_gtin}'"
                    counts["GTIN Mismatch"] += 1

                elif r_line and r_line != target_line_id:
                    # 5. Line Mismatch
                    category = "Line Mismatch"
                    final_status = "INVESTIGATION"
                    notes = f"Reported line '{r_line}' does not match execution line '{target_line_id}'"
                    counts["Line Mismatch"] += 1

                elif p_stat == "FAIL":
                    # 6. Printing Failed
                    category = "Printing Failed"
                    final_status = "REJECTED"
                    notes = f"Printing failed at L2: {r_item.error_code or 'Print Head Failure'}"
                    counts["Printing Failed"] += 1
                    rejected_serials_to_mark.add(sn)

                elif i_stat == "FAILED":
                    # 7. Verification Failed
                    category = "Verification Failed"
                    final_status = "REJECTED"
                    notes = f"Camera optical inspection failed: {r_item.error_code or 'Grading Below ISO 15415'}"
                    counts["Verification Failed"] += 1
                    rejected_serials_to_mark.add(sn)

                elif r_stat in ["REJECTED", "SAMPLE"]:
                    # 8. Rejected package
                    category = "Rejected"
                    final_status = "REJECTED"
                    notes = f"Package rejected at line station: {r_item.error_code or 'Physical Defect'}"
                    counts["Rejected"] += 1
                    rejected_serials_to_mark.add(sn)

                elif p_stat == "PASS" and i_stat == "VERIFIED" and r_stat == "GOOD":
                    # 9. Successfully Printed & Verified
                    category = "Successfully Verified"
                    final_status = "COMMITTED"
                    notes = "Print Grade A verified by inspection camera. Ready for release."
                    counts["Successfully Verified"] += 1
                    counts["Successfully Printed"] += 1
                    good_serials_to_commit.add(sn)

                else:
                    category = "Successfully Printed"
                    final_status = "COMMITTED"
                    notes = "Printed without explicit verification error"
                    counts["Successfully Printed"] += 1
                    good_serials_to_commit.add(sn)

            classified_items.append({
                "serial_number": sn,
                "gtin": r_gtin or batch_gtin,
                "batch_id": target_batch_id,
                "line_id": target_line_id,
                "category": category,
                "printing_status": p_stat,
                "inspection_status": i_stat,
                "rejection_status": r_stat,
                "final_status": final_status,
                "notes": notes
            })

        # 10. Check for Missing in L2 Response (Serials dispatched/generated that L2 did not report)
        expected_serials = set(dispatched_serials_map.keys()) if dispatched_serials_map else set(db_serials_map.keys())
        missing_serials = expected_serials - seen_response_serials

        for m_sn in missing_serials:
            counts["Missing in L2 Response"] += 1
            counts["Not Processed"] += 1
            classified_items.append({
                "serial_number": m_sn,
                "gtin": batch_gtin,
                "batch_id": target_batch_id,
                "line_id": target_line_id,
                "category": "Missing in L2 Response",
                "printing_status": "NOT_PRINTED",
                "inspection_status": "NOT_INSPECTED",
                "rejection_status": "NOT_PROCESSED",
                "final_status": "AVAILABLE",
                "notes": "Serial was dispatched but absent in L2 response file"
            })

        # Calculate yield
        total_reported = len(resp_items)
        good_cnt = len(good_serials_to_commit)
        rej_cnt = len(rejected_serials_to_mark)
        yield_pct = round((good_cnt / max(good_cnt + rej_cnt, 1)) * 100.0, 2) if (good_cnt + rej_cnt) > 0 else 0.0

        recon_status = "COMPLETE"
        if counts["Batch Mismatch"] > 0 or counts["GTIN Mismatch"] > 0 or counts["Line Mismatch"] > 0 or counts["Unexpected Serial"] > 0 or counts["Duplicate Response"] > 0:
            recon_status = "DISCREPANCY"
        elif counts["Missing in L2 Response"] > 0 or counts["Printing Failed"] > 0 or counts["Verification Failed"] > 0 or counts["Rejected"] > 0:
            recon_status = "PARTIAL"

        # Create ReconciliationRecord
        recon_rec = ReconciliationRecord(
            reconciliation_id=recon_id,
            line_id=target_line_id,
            batch_id=target_batch_id,
            dispatch_id=dispatch_ids[0] if dispatch_ids else None,
            response_id=response_id,
            total_dispatched=total_dispatched_count,
            total_reported=total_reported,
            successfully_printed=counts["Successfully Printed"],
            successfully_verified=counts["Successfully Verified"],
            printing_failed=counts["Printing Failed"],
            verification_failed=counts["Verification Failed"],
            rejected=counts["Rejected"],
            not_processed=counts["Not Processed"],
            missing_in_response=counts["Missing in L2 Response"],
            unexpected_serial=counts["Unexpected Serial"],
            duplicate_response=counts["Duplicate Response"],
            batch_mismatch=counts["Batch Mismatch"],
            gtin_mismatch=counts["GTIN Mismatch"],
            line_mismatch=counts["Line Mismatch"],
            reconciliation_status=recon_status,
            yield_percentage=yield_pct,
            initiated_by=initiated_by,
            approved_by=None,
            created_at=now_iso
        )
        db.add(recon_rec)
        db.flush()

        # Create ReconciliationItem records
        for c in classified_items:
            item_rec = ReconciliationItem(
                reconciliation_id=recon_id,
                serial_number=c["serial_number"],
                gtin=c["gtin"],
                batch_id=c["batch_id"],
                line_id=c["line_id"],
                category=c["category"],
                printing_status=c["printing_status"],
                inspection_status=c["inspection_status"],
                rejection_status=c["rejection_status"],
                final_status=c["final_status"],
                notes=c["notes"]
            )
            db.add(item_rec)

        # Update Serial statuses in DB
        for s_num in good_serials_to_commit:
            if s_num in db_serials_map:
                s = db_serials_map[s_num]
                s.status = "COMMITTED"
                hist = list(s.history or [])
                hist.append({
                    "status": "COMMITTED",
                    "updated_by": "L2_RECONCILIATION",
                    "timestamp": now_iso,
                    "notes": f"Reconciliation {recon_id}: Good print verified"
                })
                s.history = hist

        for s_num in rejected_serials_to_mark:
            if s_num in db_serials_map:
                s = db_serials_map[s_num]
                s.status = "REJECTED"
                hist = list(s.history or [])
                hist.append({
                    "status": "REJECTED",
                    "updated_by": "L2_RECONCILIATION",
                    "timestamp": now_iso,
                    "notes": f"Reconciliation {recon_id}: Marked rejected / verification failed"
                })
                s.history = hist

        # Synchronize Code Pool status
        if good_serials_to_commit:
            db.query(CodePool).filter(
                CodePool.batch_id == target_batch_id,
                CodePool.serial_number.in_(list(good_serials_to_commit))
            ).update({"status": "COMMITTED"}, synchronize_session=False)

        if rejected_serials_to_mark:
            db.query(CodePool).filter(
                CodePool.batch_id == target_batch_id,
                CodePool.serial_number.in_(list(rejected_serials_to_mark))
            ).update({"status": "REJECTED"}, synchronize_session=False)

        # Update Batch counts
        batch.reconciled_good_count = good_cnt
        batch.reconciled_rejected_count = rej_cnt
        batch.reconciled_unused_count = len(missing_serials)
        batch.yield_percentage = yield_pct
        batch.status = "RECONCILED"

        # Update PackagingLine last reconciliation status
        line = db.query(PackagingLine).filter(PackagingLine.line_id == target_line_id).first()
        if line:
            line.last_recon_status = recon_status
            line.last_comm_time = now_iso

        # Audit Log
        AuditLogRepository.log(
            db,
            event_type="RECONCILIATION_RUN",
            table_name="reconciliation_records",
            record_id=recon_id,
            previous_value=None,
            updated_value={
                "line_id": target_line_id,
                "batch_id": target_batch_id,
                "response_id": response_id,
                "status": recon_status,
                "good_count": good_cnt,
                "rejected_count": rej_cnt,
                "yield_pct": yield_pct
            }
        )

        db.commit()

        return {
            "reconciliation_id": recon_id,
            "response_id": response_id,
            "line_id": target_line_id,
            "batch_id": target_batch_id,
            "reconciliation_status": recon_status,
            "total_dispatched": total_dispatched_count,
            "total_reported": total_reported,
            "good_count": good_cnt,
            "rejected_count": rej_cnt,
            "missing_count": len(missing_serials),
            "yield_percentage": yield_pct,
            "counts": counts,
            "classified_sample": classified_items[:20],
            "timestamp": now_iso
        }

    @staticmethod
    def export_reconciliation_csv(db: Session, reconciliation_id: str) -> str:
        """
        Generates CSV report of serial-level reconciliation records.
        """
        rec = db.query(ReconciliationRecord).filter(
            ReconciliationRecord.reconciliation_id == reconciliation_id
        ).first()
        if not rec:
            raise ValueError(f"Reconciliation record '{reconciliation_id}' not found.")

        items = db.query(ReconciliationItem).filter(
            ReconciliationItem.reconciliation_id == reconciliation_id
        ).order_by(ReconciliationItem.id.asc()).all()

        lines = [
            "ReconciliationID,LineID,BatchID,GTIN,SerialNumber,Category,PrintingStatus,InspectionStatus,RejectionStatus,FinalStatus,Notes"
        ]
        for it in items:
            clean_notes = (it.notes or "").replace(",", ";")
            row = f"{rec.reconciliation_id},{it.line_id},{it.batch_id},{it.gtin},{it.serial_number},{it.category},{it.printing_status},{it.inspection_status},{it.rejection_status},{it.final_status},{clean_notes}"
            lines.append(row)

        return "\n".join(lines) + "\n"
