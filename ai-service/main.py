import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from verifier import (
    compute_sha256_bytes32,
    evaluate_merit_score,
    inspect_document_fraud,
)

BASE_DIR = Path(__file__).resolve().parent
STORAGE_DIR = BASE_DIR / "storage"
UPLOADS_DIR = STORAGE_DIR / "uploads"
REPORTS_DIR = STORAGE_DIR / "reports"
APPEALS_DIR = STORAGE_DIR / "appeals"

for d in (UPLOADS_DIR, REPORTS_DIR, APPEALS_DIR):
    d.mkdir(parents=True, exist_ok=True)

app = FastAPI(
    title="EduGrant AI & Off-Chain Service",
    description="AI Fraud Detection, Merit Scoring, Explainable AI Reports & e-Donation API",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AppealRequest(BaseModel):
    anonymized_id: str
    category: str
    explanation: str


class EDonationRequest(BaseModel):
    donor_name: str
    tax_id: str
    scholarship_title: str
    anonymized_id: str
    amount_thb: int
    transfer_slip_hash: str
    tx_hash: Optional[str] = ""


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "edugrant-ai-service"}


@app.post("/api/evaluate")
async def evaluate_application(
    anonymized_id: str = Form(...),
    gpa: float = Form(...),
    award_level: str = Form("national"),
    project_count: int = Form(2),
    github_url: str = Form(""),
    claimed_qr_ref: str = Form(""),
    file: UploadFile = File(...),
):
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    document_hash = compute_sha256_bytes32(content)

    # Save uploaded file off-chain
    safe_name = f"{anonymized_id}_{Path(file.filename or 'document.bin').name}"
    (UPLOADS_DIR / safe_name).write_bytes(content)

    # Step 3: AI Fraud Detection
    verification = inspect_document_fraud(
        filename=file.filename or "",
        content=content,
        claimed_qr_ref=claimed_qr_ref,
    )

    # Step 4: AI Merit Scoring
    scoring = evaluate_merit_score(
        gpa=gpa,
        award_level=award_level,
        project_count=project_count,
        github_url=github_url,
        passed_verification=verification["passed"],
    )

    full_record = {
        "anonymized_id": anonymized_id,
        "filename": file.filename,
        "document_hash": document_hash,
        "verification": verification,
        "scoring": scoring,
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
    }

    (REPORTS_DIR / f"{anonymized_id}.json").write_text(
        json.dumps(full_record, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return full_record


@app.post("/api/appeal/hash")
def create_appeal_hash(payload: AppealRequest):
    canonical = json.dumps(
        payload.model_dump(), sort_keys=True, ensure_ascii=False
    ).encode("utf-8")
    appeal_hash = compute_sha256_bytes32(canonical)

    record = {
        **payload.model_dump(),
        "appeal_request_hash": appeal_hash,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    (APPEALS_DIR / f"{payload.anonymized_id}.json").write_text(
        json.dumps(record, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return record


@app.post("/api/edonation/receipt")
def generate_edonation_receipt(payload: EDonationRequest):
    receipt_body = {
        "receipt_id": f"EDON-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}",
        "issued_by": "EduGrant Smart Receipt Authority (Prototype)",
        "donor_name": payload.donor_name,
        "tax_id": payload.tax_id,
        "scholarship_title": payload.scholarship_title,
        "recipient_anonymized_id": payload.anonymized_id,
        "amount_thb": payload.amount_thb,
        "transfer_slip_hash": payload.transfer_slip_hash,
        "blockchain_tx_hash": payload.tx_hash,
        "issued_at": datetime.now(timezone.utc).isoformat(),
        "tax_deductible": True,
    }
    receipt_hash = compute_sha256_bytes32(
        json.dumps(receipt_body, sort_keys=True, ensure_ascii=False).encode("utf-8")
    )
    receipt_body["receipt_verification_hash"] = receipt_hash
    return receipt_body


@app.get("/api/reports/{anonymized_id}")
def get_report(anonymized_id: str):
    report_path = REPORTS_DIR / f"{anonymized_id}.json"
    if not report_path.exists():
        raise HTTPException(status_code=404, detail="Off-chain report not found")
    return json.loads(report_path.read_text(encoding="utf-8"))
