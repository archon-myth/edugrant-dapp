import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from blockchain_engine import chain_instance
from storage_db import (
    confirm_payout_receipt_offchain,
    get_appeal_record,
    get_application_profile,
    get_application_report,
    get_decrypted_application_file,
    get_decrypted_qr_file,
    get_decrypted_transfer_slip_file,
    get_payout_account,
    get_public_stats,
    get_transfer_slip_info,
    get_wallet_identity,
    list_committee_profiles,
    list_donor_orgs,
    save_appeal_record,
    save_application_record,
    save_committee_profile,
    save_donor_org,
    save_edonation_receipt,
    save_encrypted_qr,
    save_encrypted_slip,
    save_encrypted_upload,
    save_payout_account,
    save_transfer_slip,
    tamper_payout_account_for_demo,
    update_committee_status,
    update_donor_status,
    upsert_wallet_identity,
)
from verifier import (
    compute_combined_document_hash,
    compute_json_bytes32,
    compute_payout_info_hash,
    compute_sha256_bytes32,
    evaluate_merit_score,
    inspect_document_fraud,
    inspect_transfer_slip,
)

app = FastAPI(
    title="EduGrant AI & Encrypted Off-Chain Service",
    description="AI Fraud Detection, Merit Scoring, Slip OCR, Encrypted Off-Chain DB & e-Donation API",
    version="1.2.0",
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


class AddBlockRequest(BaseModel):
    action: str
    university_code: str = "SUT"
    anonymized_id: str
    details: str
    score: int = 0
    university_node: bool = True
    donor_node: bool = True
    student_council_node: bool = True


class TamperBlockRequest(BaseModel):
    block_index: int
    tampered_note: str = "TAMPERED: Score secretly changed to 100"


class DonorRegisterRequest(BaseModel):
    wallet: str
    org_name: str
    business_type: str = ""
    website: str = ""
    tax_id: str
    contact_email: str


class CommitteeRegisterRequest(BaseModel):
    wallet: str
    full_name: str
    department: str = ""
    email: str


class StatusUpdateRequest(BaseModel):
    status: str


class TamperPayoutRequest(BaseModel):
    fake_account_no: str = "999-9-99999-9"


class StudentRegisterRequest(BaseModel):
    wallet: str
    full_name: str
    anonymized_id: str = ""


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "edugrant-ai-service", "encrypted_db": True}


@app.get("/api/stats")
def public_stats():
    """Public non-sensitive aggregate statistics from off-chain DB."""
    return get_public_stats()


@app.post("/api/evaluate")
async def evaluate_application(
    anonymized_id: str = Form(...),
    gpa: float = Form(...),
    award_level: str = Form("national"),
    project_count: int = Form(2),
    github_url: str = Form(""),
    claimed_qr_ref: str = Form(""),
    # Optional wallet address to bind student identity automatically
    wallet: str = Form(""),
    # Off-chain Encrypted PII fields (never placed on-chain)
    full_name: str = Form(""),
    student_id: str = Form(""),
    faculty: str = Form(""),
    major: str = Form(""),
    email: str = Form(""),
    phone: str = Form(""),
    talent_pool_consent: str = Form("false"),
    # Step 1c: Optional inline payout account save + payout_info_hash
    bank_name: str = Form(""),
    account_no: str = Form(""),
    account_name: str = Form(""),
    promptpay_id: str = Form(""),
    qr_file: Optional[UploadFile] = File(None),
    # Multi-file upload slots (plus backward-compatible `file`)
    file: Optional[UploadFile] = File(None),
    transcript_file: Optional[UploadFile] = File(None),
    certificate_file: Optional[UploadFile] = File(None),
    portfolio_file: Optional[UploadFile] = File(None),
):
    uploads: List[Dict[str, Any]] = []
    slot_specs = [
        ("transcript", "ใบแสดงผลการเรียน (Transcript)", transcript_file or file),
        ("certificate", "เกียรติบัตร / รางวัล", certificate_file),
        ("portfolio", "แฟ้มสะสมผลงาน (Portfolio)", portfolio_file),
    ]

    for doc_key, label, up in slot_specs:
        if up is not None and up.filename:
            data = await up.read()
            if data:
                uploads.append(
                    {
                        "doc_key": doc_key,
                        "label": label,
                        "filename": up.filename,
                        "mime_type": up.content_type or "application/octet-stream",
                        "content": data,
                        "sha256": compute_sha256_bytes32(data),
                    }
                )

    if not uploads:
        raise HTTPException(status_code=400, detail="กรุณาแนบไฟล์เอกสารอย่างน้อย 1 ไฟล์ (เช่น Transcript หรือเกียรติบัตร)")

    # Encrypt and store all uploaded files off-chain
    files_meta: List[Dict[str, Any]] = []
    for item in uploads:
        enc_path = save_encrypted_upload(
            anonymized_id=anonymized_id,
            doc_key=item["doc_key"],
            filename=item["filename"],
            content=item["content"],
        )
        files_meta.append(
            {
                "doc_key": item["doc_key"],
                "label": item["label"],
                "filename": item["filename"],
                "mime_type": item["mime_type"],
                "sha256": item["sha256"],
                "encrypted_file_path": enc_path,
            }
        )

    document_hash = compute_combined_document_hash(
        [{"doc_key": f["doc_key"], "sha256": f["sha256"]} for f in files_meta]
    )

    # Step 3: AI Fraud Detection across every uploaded file
    combined_flags: List[str] = []
    combined_checks: List[Dict[str, str]] = []
    for idx, item in enumerate(uploads):
        res = inspect_document_fraud(
            filename=item["filename"],
            content=item["content"],
            claimed_qr_ref=claimed_qr_ref if idx == 0 or item["doc_key"] == "certificate" else "",
        )
        for fl in res["flags"]:
            combined_flags.append(f"[{item['label']}] {fl}")
        for ch in res["checks"]:
            combined_checks.append(
                {"check": f"{item['label']} — {ch['check']}", "detail": ch["detail"]}
            )

    verification = {
        "passed": len(combined_flags) == 0,
        "status": "Verified" if len(combined_flags) == 0 else "Flagged",
        "flags": combined_flags,
        "checks": combined_checks,
    }

    # Step 4: AI Merit Scoring (uses primary doc bytes for Gemini Multimodal)
    primary = uploads[0]
    scoring = evaluate_merit_score(
        gpa=gpa,
        award_level=award_level,
        project_count=project_count,
        github_url=github_url,
        verification=verification,
        filename=primary["filename"],
        content=primary["content"],
        mime_type=primary["mime_type"],
    )

    consent_bool = str(talent_pool_consent).strip().lower() in ("true", "1", "yes", "on")
    profile_data = {
        "full_name": full_name.strip(),
        "student_id": student_id.strip(),
        "faculty": faculty.strip(),
        "major": major.strip(),
        "email": email.strip(),
        "phone": phone.strip(),
        "github_url": github_url.strip(),
    }

    evaluated_at = datetime.now(timezone.utc).isoformat()
    payout_info_hash = ""
    if bank_name.strip() or account_no.strip() or promptpay_id.strip():
        qr_path = ""
        qr_fname = ""
        qr_mime = ""
        qr_hash = ""
        if qr_file is not None and qr_file.filename:
            qr_bytes = await qr_file.read()
            if qr_bytes:
                qr_fname = qr_file.filename
                qr_mime = qr_file.content_type or "image/png"
                qr_hash = compute_sha256_bytes32(qr_bytes)
                qr_path = save_encrypted_qr(anonymized_id, qr_fname, qr_bytes)
        payout_info_hash = compute_payout_info_hash(
            bank_name=bank_name,
            account_no=account_no,
            account_name=account_name or full_name,
            promptpay_id=promptpay_id,
            qr_sha256=qr_hash,
        )
        save_payout_account(
            anonymized_id=anonymized_id,
            bank_name=bank_name.strip(),
            account_no=account_no.strip(),
            account_name=(account_name or full_name).strip(),
            promptpay_id=promptpay_id.strip(),
            qr_encrypted_path=qr_path,
            qr_filename=qr_fname,
            qr_mime_type=qr_mime,
            qr_sha256=qr_hash,
            payout_info_hash=payout_info_hash,
            reason="Initial application submission",
            updated_at=evaluated_at,
        )

    full_record = {
        "anonymized_id": anonymized_id,
        "filename": primary["filename"],
        "files_count": len(files_meta),
        "files": [
            {
                "doc_key": f["doc_key"],
                "label": f["label"],
                "filename": f["filename"],
                "sha256": f["sha256"],
            }
            for f in files_meta
        ],
        "encrypted_storage": files_meta[0]["encrypted_file_path"],
        "document_hash": document_hash,
        "payout_info_hash": payout_info_hash,
        "talent_pool_consent": consent_bool,
        "verification": verification,
        "scoring": scoring,
        "evaluated_at": evaluated_at,
    }

    save_application_record(
        anonymized_id=anonymized_id,
        filename=primary["filename"],
        encrypted_file_path=files_meta[0]["encrypted_file_path"],
        document_hash=document_hash,
        verification_status=verification["status"],
        gpa=gpa,
        award_level=award_level,
        project_count=project_count,
        github_url=github_url,
        gpa_score=scoring["gpa_score"],
        award_score=scoring["award_score"],
        project_score=scoring["project_score"],
        ai_reason_hash=scoring["ai_reason_hash"],
        full_record=full_record,
        evaluated_at=evaluated_at,
        profile_data=profile_data,
        talent_pool_consent=consent_bool,
        files_meta=files_meta,
    )
    if wallet.strip():
        upsert_wallet_identity(
            wallet=wallet.strip(),
            role="student",
            display_name=full_name.strip() or anonymized_id,
            anonymized_id=anonymized_id,
            status="Active",
            created_at=evaluated_at,
        )

    return full_record


@app.get("/api/applicants/{anonymized_id}/profile")
def get_applicant_profile(
    anonymized_id: str,
    role: str = Query("committee", pattern="^(committee|donor|student|audit)$"),
):
    profile = get_application_profile(anonymized_id, role=role)
    if not profile:
        raise HTTPException(status_code=404, detail="Applicant off-chain record not found")
    return profile


@app.get("/api/applicants/{anonymized_id}/files/{doc_key}")
def download_applicant_file(anonymized_id: str, doc_key: str):
    file_rec = get_decrypted_application_file(anonymized_id, doc_key)
    if not file_rec:
        raise HTTPException(status_code=404, detail="Encrypted document not found")
    return Response(
        content=file_rec["content"],
        media_type=file_rec["mime_type"],
        headers={"Content-Disposition": f'inline; filename="{file_rec["filename"]}"'},
    )


@app.post("/api/appeal/hash")
def create_appeal_hash(payload: AppealRequest):
    canonical = json.dumps(
        payload.model_dump(), sort_keys=True, ensure_ascii=False
    ).encode("utf-8")
    appeal_hash = compute_sha256_bytes32(canonical)
    created_at = datetime.now(timezone.utc).isoformat()

    save_appeal_record(
        anonymized_id=payload.anonymized_id,
        category=payload.category,
        explanation=payload.explanation,
        appeal_request_hash=appeal_hash,
        created_at=created_at,
    )

    return {
        **payload.model_dump(),
        "appeal_request_hash": appeal_hash,
        "created_at": created_at,
    }


@app.get("/api/appeals/{anonymized_id}")
def get_appeal(anonymized_id: str):
    appeal = get_appeal_record(anonymized_id)
    if not appeal:
        raise HTTPException(status_code=404, detail="Off-chain appeal record not found")
    return appeal


@app.post("/api/disbursement/slip")
async def upload_and_read_slip(
    anonymized_id: str = Form(...),
    expected_amount_thb: int = Form(0),
    fallback_ref: str = Form(""),
    file: UploadFile = File(...),
):
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded slip file is empty")

    filename = file.filename or "slip.png"
    mime_type = file.content_type or "image/png"
    enc_path = save_encrypted_slip(anonymized_id, filename, content)

    extracted = inspect_transfer_slip(
        filename=filename,
        content=content,
        mime_type=mime_type,
        expected_amount_thb=expected_amount_thb,
        fallback_ref=fallback_ref,
    )
    uploaded_at = datetime.now(timezone.utc).isoformat()

    save_transfer_slip(
        anonymized_id=anonymized_id,
        filename=filename,
        mime_type=mime_type,
        encrypted_file_path=enc_path,
        slip_hash=extracted["slip_hash"],
        extracted_info=extracted,
        uploaded_at=uploaded_at,
    )
    return {
        "anonymized_id": anonymized_id,
        "filename": filename,
        "slip_hash": extracted["slip_hash"],
        "extracted": extracted,
        "uploaded_at": uploaded_at,
    }


@app.get("/api/disbursement/slip/{anonymized_id}")
def get_slip_info(anonymized_id: str):
    info = get_transfer_slip_info(anonymized_id)
    if not info:
        raise HTTPException(status_code=404, detail="Transfer slip not found")
    return info


@app.get("/api/disbursement/slip/{anonymized_id}/file")
def get_slip_file(anonymized_id: str):
    rec = get_decrypted_transfer_slip_file(anonymized_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Encrypted slip file not found")
    return Response(
        content=rec["content"],
        media_type=rec["mime_type"],
        headers={"Content-Disposition": f'inline; filename="{rec["filename"]}"'},
    )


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
    save_edonation_receipt(receipt_body)
    return receipt_body


@app.get("/api/reports/{anonymized_id}")
def get_report(anonymized_id: str):
    report = get_application_report(anonymized_id)
    if not report:
        raise HTTPException(status_code=404, detail="Off-chain report not found")
    return report


# --- Custom Blockchain & Consensus Endpoints (Assignment 1) ---

@app.get("/api/chain")
def get_blockchain():
    return {
        "chain": chain_instance.chain,
        "verification": chain_instance.verify_chain(),
        "stats": chain_instance.get_chain_stats(),
    }


@app.post("/api/chain/add")
def add_custom_block(payload: AddBlockRequest):
    votes = {
        "university_node": payload.university_node,
        "donor_node": payload.donor_node,
        "student_council_node": payload.student_council_node,
    }
    data = {
        "action": payload.action,
        "university_code": payload.university_code,
        "anonymized_id": payload.anonymized_id,
        "details": payload.details,
        "score": payload.score,
    }
    try:
        block = chain_instance.add_block(data=data, votes=votes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {
        "block": block,
        "verification": chain_instance.verify_chain(),
        "stats": chain_instance.get_chain_stats(),
    }


@app.get("/api/chain/verify")
def verify_custom_chain():
    return chain_instance.verify_chain()


@app.post("/api/chain/tamper")
def tamper_custom_block(payload: TamperBlockRequest):
    try:
        block = chain_instance.tamper_block(
            block_index=payload.block_index, tampered_note=payload.tampered_note
        )
    except IndexError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    return {
        "tampered_block": block,
        "verification": chain_instance.verify_chain(),
    }


@app.post("/api/chain/seed")
def seed_custom_chain():
    chain = chain_instance.seed_demo_blocks()
    return {
        "chain": chain,
        "verification": chain_instance.verify_chain(),
        "stats": chain_instance.get_chain_stats(),
    }


@app.post("/api/chain/reset")
def reset_custom_chain():
    chain = chain_instance.reset_chain()
    return {
        "chain": chain,
        "verification": chain_instance.verify_chain(),
        "stats": chain_instance.get_chain_stats(),
    }


# --- V2: Donor KYB & Committee Onboarding ---

@app.post("/api/donors/register")
def register_donor_org(payload: DonorRegisterRequest):
    tax_hash = compute_sha256_bytes32(payload.tax_id.strip().encode("utf-8"))
    created_at = datetime.now(timezone.utc).isoformat()
    save_donor_org(
        wallet=payload.wallet,
        org_name=payload.org_name.strip(),
        business_type=payload.business_type.strip(),
        website=payload.website.strip(),
        tax_id=payload.tax_id.strip(),
        contact_email=payload.contact_email.strip(),
        tax_id_hash=tax_hash,
        status="Pending",
        created_at=created_at,
    )
    return {"wallet": payload.wallet.lower(), "org_name": payload.org_name, "tax_id_hash": tax_hash, "status": "Pending"}


@app.get("/api/donors")
def get_donors(include_sensitive: bool = Query(False)):
    return {"donors": list_donor_orgs(include_sensitive=include_sensitive)}


@app.post("/api/donors/{wallet}/status")
def set_donor_status(wallet: str, payload: StatusUpdateRequest):
    if payload.status not in ("Pending", "Approved", "Rejected"):
        raise HTTPException(status_code=400, detail="Invalid status")
    ok = update_donor_status(wallet, payload.status)
    if not ok:
        raise HTTPException(status_code=404, detail="Donor organization not found")
    return {"wallet": wallet.lower(), "status": payload.status}


@app.post("/api/committees/register")
def register_committee(payload: CommitteeRegisterRequest):
    prof_hash = compute_json_bytes32(payload.model_dump())
    created_at = datetime.now(timezone.utc).isoformat()
    save_committee_profile(
        wallet=payload.wallet,
        full_name=payload.full_name.strip(),
        department=payload.department.strip(),
        email=payload.email.strip(),
        profile_hash=prof_hash,
        status="Pending",
        created_at=created_at,
    )
    return {"wallet": payload.wallet.lower(), "full_name": payload.full_name, "profile_hash": prof_hash, "status": "Pending"}


@app.get("/api/committees")
def get_committees(include_sensitive: bool = Query(False)):
    return {"committees": list_committee_profiles(include_sensitive=include_sensitive)}


@app.post("/api/committees/{wallet}/status")
def set_committee_status(wallet: str, payload: StatusUpdateRequest):
    if payload.status not in ("Pending", "Approved", "Rejected"):
        raise HTTPException(status_code=400, detail="Invalid status")
    ok = update_committee_status(wallet, payload.status)
    if not ok:
        raise HTTPException(status_code=404, detail="Committee profile not found")
    return {"wallet": wallet.lower(), "status": payload.status}


# --- V2: Direct P2P Payout Account & PromptPay QR (Tamper-Evident) ---

@app.post("/api/payout/{anonymized_id}")
async def upsert_payout_account(
    anonymized_id: str,
    bank_name: str = Form(...),
    account_no: str = Form(...),
    account_name: str = Form(...),
    promptpay_id: str = Form(""),
    reason: str = Form("Updated payout account"),
    qr_file: Optional[UploadFile] = File(None),
):
    qr_path = ""
    qr_fname = ""
    qr_mime = ""
    qr_hash = ""
    if qr_file is not None and qr_file.filename:
        qr_bytes = await qr_file.read()
        if qr_bytes:
            qr_fname = qr_file.filename
            qr_mime = qr_file.content_type or "image/png"
            qr_hash = compute_sha256_bytes32(qr_bytes)
            qr_path = save_encrypted_qr(anonymized_id, qr_fname, qr_bytes)
    else:
        existing = get_payout_account(anonymized_id)
        if existing and existing.get("qr_sha256"):
            qr_hash = existing["qr_sha256"]

    payout_hash = compute_payout_info_hash(
        bank_name=bank_name,
        account_no=account_no,
        account_name=account_name,
        promptpay_id=promptpay_id,
        qr_sha256=qr_hash,
    )
    now = datetime.now(timezone.utc).isoformat()
    save_payout_account(
        anonymized_id=anonymized_id,
        bank_name=bank_name.strip(),
        account_no=account_no.strip(),
        account_name=account_name.strip(),
        promptpay_id=promptpay_id.strip(),
        qr_encrypted_path=qr_path,
        qr_filename=qr_fname,
        qr_mime_type=qr_mime,
        qr_sha256=qr_hash,
        payout_info_hash=payout_hash,
        reason=reason,
        updated_at=now,
    )
    return {
        "anonymized_id": anonymized_id,
        "payout_info_hash": payout_hash,
        "qr_sha256": qr_hash,
        "updated_at": now,
    }


@app.get("/api/payout/{anonymized_id}")
def read_payout_account_verified(anonymized_id: str, expected_hash: str = Query("")):
    rec = get_payout_account(anonymized_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Payout account not found")
    recomputed = compute_payout_info_hash(
        bank_name=rec["bank_name"],
        account_no=rec["account_no"],
        account_name=rec["account_name"],
        promptpay_id=rec["promptpay_id"],
        qr_sha256=rec["qr_sha256"],
    )
    target = expected_hash.strip() or rec["stored_payout_info_hash"]
    integrity_ok = recomputed.lower() == target.lower()
    return {
        **rec,
        "recomputed_hash": recomputed,
        "expected_hash": target,
        "integrity_verified": integrity_ok,
    }


@app.get("/api/payout/{anonymized_id}/qr")
def read_payout_qr(anonymized_id: str):
    rec = get_decrypted_qr_file(anonymized_id)
    if not rec:
        raise HTTPException(status_code=404, detail="PromptPay QR not found")
    return Response(
        content=rec["content"],
        media_type=rec["mime_type"],
        headers={"Content-Disposition": f'inline; filename="{rec["filename"]}"'},
    )


@app.post("/api/payout/{anonymized_id}/tamper-test")
def tamper_payout_demo(anonymized_id: str, payload: TamperPayoutRequest):
    ok = tamper_payout_account_for_demo(anonymized_id, payload.fake_account_no)
    if not ok:
        raise HTTPException(status_code=404, detail="Payout account not found")
    return {"tampered": True, "anonymized_id": anonymized_id, "fake_account_no": payload.fake_account_no}


@app.post("/api/disbursement/confirm/{anonymized_id}")
def confirm_receipt_offchain(anonymized_id: str):
    now = datetime.now(timezone.utc).isoformat()
    ok = confirm_payout_receipt_offchain(anonymized_id, now)
    return {"confirmed": ok, "anonymized_id": anonymized_id, "confirmed_at": now}


# --- Wallet Identity & Auto Role-Based Routing ---

@app.get("/api/auth/whoami/{wallet}")
def auth_whoami(wallet: str):
    rec = get_wallet_identity(wallet)
    if not rec:
        return {"registered": False, "wallet": wallet.lower(), "role": "guest", "status": "New"}
    return {"registered": True, **rec}


@app.post("/api/auth/register-student")
def auth_register_student(payload: StudentRegisterRequest):
    now = datetime.now(timezone.utc).isoformat()
    anon_id = payload.anonymized_id.strip() or f"STU-{datetime.now(timezone.utc).strftime('%Y')}-{payload.wallet[-4:].upper()}"
    upsert_wallet_identity(
        wallet=payload.wallet,
        role="student",
        display_name=payload.full_name.strip(),
        anonymized_id=anon_id,
        status="Active",
        created_at=now,
    )
    return {
        "registered": True,
        "wallet": payload.wallet.lower(),
        "role": "student",
        "display_name": payload.full_name.strip(),
        "anonymized_id": anon_id,
        "status": "Active",
    }
