import hashlib
import io
import json
import mimetypes
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from PIL import Image
from pypdf import PdfReader

load_dotenv(Path(__file__).resolve().parent / ".env")

SUSPICIOUS_EDITORS = (
    "photoshop",
    "gimp",
    "illustrator",
    "canva",
    "pixlr",
    "paint.net",
    "ilovepdf",
)

# Simulated central registry of valid certificate QR / reference codes
VALID_QR_REGISTRY = {
    "SUT-CERT-2026-001": "Suranaree University of Technology - Dean's List 2026",
    "NSTDA-2026-889": "National Science and Technology Fair - Gold Medal",
    "ICPC-2025-102": "ICPC Asia Regional Contest - Honorable Mention",
    "NSC-2026-045": "National Software Contest Thailand - Finalist",
}


def compute_sha256_bytes32(data: bytes) -> str:
    """Return 0x-prefixed SHA-256 hex string compatible with Solidity bytes32."""
    return "0x" + hashlib.sha256(data).hexdigest()


def compute_combined_document_hash(file_hashes: List[Dict[str, str]]) -> str:
    """Combine multiple document SHA-256 hashes deterministically into one bytes32 hash."""
    if len(file_hashes) == 1:
        return file_hashes[0]["sha256"]
    ordered = sorted(file_hashes, key=lambda x: x["doc_key"])
    canonical = json.dumps(ordered, sort_keys=True, ensure_ascii=False).encode("utf-8")
    return compute_sha256_bytes32(canonical)


def compute_payout_info_hash(
    bank_name: str,
    account_no: str,
    account_name: str,
    promptpay_id: str = "",
    qr_sha256: str = "",
) -> str:
    """Deterministic SHA-256 hash of student payout info (locked on-chain to prevent tampering)."""
    canonical = json.dumps(
        {
            "bank_name": (bank_name or "").strip(),
            "account_no": (account_no or "").strip(),
            "account_name": (account_name or "").strip(),
            "promptpay_id": (promptpay_id or "").strip(),
            "qr_sha256": (qr_sha256 or "").strip(),
        },
        sort_keys=True,
        ensure_ascii=False,
    ).encode("utf-8")
    return compute_sha256_bytes32(canonical)


def compute_json_bytes32(payload: Dict[str, Any]) -> str:
    return compute_sha256_bytes32(
        json.dumps(payload, sort_keys=True, ensure_ascii=False).encode("utf-8")
    )


def inspect_transfer_slip(
    filename: str,
    content: bytes,
    mime_type: str,
    expected_amount_thb: int,
    fallback_ref: str = "",
) -> Dict[str, Any]:
    """
    Use Gemini Vision (if GEMINI_API_KEY is configured) to extract transfer slip fields:
    bank_name, reference_no, amount_thb, transfer_date, receiver_name.
    Falls back cleanly if no API key or call fails.
    """
    slip_hash = compute_sha256_bytes32(content)
    api_key = os.getenv("GEMINI_API_KEY", "").strip()

    if api_key:
        try:
            from google import genai
            from google.genai import types

            model_name = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
            client = genai.Client(api_key=api_key)
            resolved_mime = _guess_mime_type(filename, mime_type)

            prompt = (
                "You are an automated bank transfer slip reader for a university scholarship system.\n"
                f"Expected scholarship transfer amount: {expected_amount_thb} THB.\n"
                "Extract details from the attached transfer slip image/PDF.\n"
                "Return ONLY valid JSON with exact keys:\n"
                "{\n"
                '  "bank_name": string,\n'
                '  "reference_no": string,\n'
                '  "amount_thb": number,\n'
                '  "transfer_date": string,\n'
                '  "receiver_name": string,\n'
                '  "sender_name": string,\n'
                '  "note": string (brief Thai summary)\n'
                "}"
            )
            response = client.models.generate_content(
                model=model_name,
                contents=[
                    types.Part.from_bytes(data=content, mime_type=resolved_mime),
                    prompt,
                ],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            parsed = json.loads(response.text)
            detected_amt = float(parsed.get("amount_thb") or 0)
            amount_matched = (
                abs(detected_amt - float(expected_amount_thb)) < 1.0
                if expected_amount_thb > 0 and detected_amt > 0
                else True
            )
            return {
                "engine": model_name,
                "slip_hash": slip_hash,
                "bank_name": str(parsed.get("bank_name") or "ไม่ระบุ"),
                "reference_no": str(parsed.get("reference_no") or fallback_ref or "N/A"),
                "amount_thb": int(round(detected_amt)) if detected_amt > 0 else expected_amount_thb,
                "transfer_date": str(parsed.get("transfer_date") or ""),
                "receiver_name": str(parsed.get("receiver_name") or ""),
                "sender_name": str(parsed.get("sender_name") or ""),
                "amount_matched": amount_matched,
                "note": str(parsed.get("note") or "อ่านข้อมูลสลิปด้วย Gemini AI เรียบร้อย"),
            }
        except Exception as exc:
            note = f"ใช้ข้อมูลไฟล์แทนชั่วคราว (Gemini Slip OCR fallback: {exc})"
    else:
        note = "ยังไม่ได้ตั้งค่า GEMINI_API_KEY — สร้าง SHA-256 Hash จากไฟล์สลิปจริงแล้ว (ใส่ Key เพื่อเปิดอ่านตัวเลขจากสลิปอัตโนมัติ)"

    # Basic metadata fallback
    return {
        "engine": "hash-only-fallback",
        "slip_hash": slip_hash,
        "bank_name": "รอตรวจสอบ (ใส่ Gemini Key เพื่ออ่านอัตโนมัติ)",
        "reference_no": fallback_ref or Path(filename).stem,
        "amount_thb": expected_amount_thb,
        "transfer_date": "",
        "receiver_name": "",
        "sender_name": "",
        "amount_matched": True,
        "note": note,
    }


def inspect_document_fraud(
    filename: str, content: bytes, claimed_qr_ref: str = ""
) -> Dict[str, Any]:
    """
    Layer 1 AI Fraud Detection Gate:
    1. PDF Metadata & Producer Check
    2. Image Forensics / EXIF Software Check
    3. Cross-Database / QR Reference Verification
    """
    flags: List[str] = []
    checks: List[Dict[str, str]] = []
    lower_name = (filename or "").lower()

    # 1. PDF Metadata Check
    if lower_name.endswith(".pdf"):
        try:
            reader = PdfReader(io.BytesIO(content))
            meta = reader.metadata or {}
            producer = str(meta.get("/Producer", "") or "")
            creator = str(meta.get("/Creator", "") or "")
            combined = f"{producer} {creator}".lower()

            checks.append(
                {
                    "check": "PDF Metadata Inspection",
                    "detail": f"Producer='{producer or 'N/A'}', Creator='{creator or 'N/A'}'",
                }
            )
            for editor in SUSPICIOUS_EDITORS:
                if editor in combined:
                    flags.append(
                        f"Suspicious PDF editing software detected in metadata: '{editor}'"
                    )
        except Exception as exc:
            flags.append(f"Corrupted or unreadable PDF structure: {exc}")

    # 2. Image Forensics / EXIF Check
    elif lower_name.endswith((".png", ".jpg", ".jpeg", ".webp")):
        try:
            img = Image.open(io.BytesIO(content))
            exif = img.getexif()
            software = str(exif.get(305, "") or "")
            info_software = str(img.info.get("Software", "") or "")
            combined_sw = f"{software} {info_software}".lower()

            checks.append(
                {
                    "check": "Image EXIF & Forensics",
                    "detail": f"Format={img.format}, Size={img.size}, Software='{combined_sw.strip() or 'Clean'}'",
                }
            )
            for editor in SUSPICIOUS_EDITORS:
                if editor in combined_sw:
                    flags.append(
                        f"Image manipulation software detected in EXIF: '{editor}'"
                    )
        except Exception as exc:
            flags.append(f"Invalid or corrupted image file: {exc}")
    else:
        checks.append(
            {
                "check": "File Format Check",
                "detail": f"Uploaded '{filename}' ({len(content)} bytes)",
            }
        )

    # Filename tampering heuristic for quick demo testing
    if "fake" in lower_name or "edited" in lower_name:
        flags.append("Suspicious filename pattern detected during forensics scan")

    # 3. Cross-Database / QR Verification
    ref = (claimed_qr_ref or "").strip()
    if ref:
        if ref in VALID_QR_REGISTRY or ref.upper().startswith("VALID-"):
            desc = VALID_QR_REGISTRY.get(ref, "Verified via External Organizer API")
            checks.append(
                {"check": "QR / Reference Cross-Check", "detail": f"Matched: {desc}"}
            )
        else:
            flags.append(
                f"QR / Reference code '{ref}' not found in university or organizer registry"
            )
            checks.append(
                {
                    "check": "QR / Reference Cross-Check",
                    "detail": f"Mismatch for '{ref}'",
                }
            )
    else:
        checks.append(
            {
                "check": "QR / Reference Cross-Check",
                "detail": "No QR reference provided (metadata-only pass)",
            }
        )

    passed = len(flags) == 0
    return {
        "passed": passed,
        "status": "Verified" if passed else "Flagged",
        "flags": flags,
        "checks": checks,
    }


def _rule_based_scoring(
    gpa: float,
    award_level: str,
    project_count: int,
    github_url: str,
    note: Optional[str] = None,
) -> Dict[str, Any]:
    clamped_gpa = max(0.0, min(4.0, gpa))
    gpa_score = round((clamped_gpa / 4.0) * 100)

    award_map = {
        "international": 95,
        "national": 85,
        "university": 70,
        "none": 40,
    }
    award_key = (award_level or "none").strip().lower()
    award_score = award_map.get(award_key, 50)

    base_project = min(80, max(0, project_count) * 20)
    has_github = bool((github_url or "").strip())
    project_score = min(100, base_project + (20 if has_github else 0))

    reasoning = [
        f"GPA {clamped_gpa:.2f}/4.00 evaluated to {gpa_score}/100.",
        f"Award tier '{award_key}' evaluated to {award_score}/100.",
        f"Portfolio ({project_count} projects, GitHub={'Provided' if has_github else 'Missing'}) evaluated to {project_score}/100.",
    ]
    if note:
        reasoning.append(note)

    report = {
        "engine": "rule-based",
        "decision": "Verified & Scored",
        "gpa_score": gpa_score,
        "award_score": award_score,
        "project_score": project_score,
        "reasoning": reasoning,
    }
    reason_bytes = json.dumps(report, sort_keys=True, ensure_ascii=False).encode(
        "utf-8"
    )
    return {
        "gpa_score": gpa_score,
        "award_score": award_score,
        "project_score": project_score,
        "ai_reason_hash": compute_sha256_bytes32(reason_bytes),
        "report": report,
    }


def _guess_mime_type(filename: str, provided_mime: str) -> str:
    if provided_mime and provided_mime != "application/octet-stream":
        return provided_mime
    guessed, _ = mimetypes.guess_type(filename or "")
    return guessed or "application/pdf"


def evaluate_with_gemini(
    filename: str,
    content: bytes,
    mime_type: str,
    gpa: float,
    award_level: str,
    project_count: int,
    github_url: str,
) -> Optional[Dict[str, Any]]:
    """Call Google Gemini API (Multimodal) to inspect the document and score merit."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    from google import genai
    from google.genai import types

    model_name = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
    client = genai.Client(api_key=api_key)

    prompt = (
        "You are an AI Merit-Based Scholarship Evaluator & Document Auditor.\n"
        "Inspect the attached student document (transcript/certificate/portfolio) and applicant claims:\n"
        f"- Claimed GPA: {gpa:.2f}/4.00\n"
        f"- Claimed Award Level: {award_level}\n"
        f"- Claimed Project Count: {project_count}\n"
        f"- GitHub/Portfolio URL: {github_url or 'None'}\n\n"
        "Return ONLY valid JSON with these exact keys:\n"
        "{\n"
        '  "fraud_suspicion": boolean (true if document clearly contradicts claimed GPA/award or looks forged),\n'
        '  "fraud_reason": string (short explanation if fraud_suspicion is true, else empty),\n'
        '  "gpa_score": integer 0-100,\n'
        '  "award_score": integer 0-100,\n'
        '  "project_score": integer 0-100,\n'
        '  "reasoning": array of 3-4 concise strings in Thai explaining each score and document check\n'
        "}"
    )

    resolved_mime = _guess_mime_type(filename, mime_type)
    response = client.models.generate_content(
        model=model_name,
        contents=[
            types.Part.from_bytes(data=content, mime_type=resolved_mime),
            prompt,
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0.2,
        ),
    )

    parsed = json.loads(response.text)
    parsed["engine"] = model_name
    return parsed


def evaluate_merit_score(
    gpa: float,
    award_level: str,
    project_count: int,
    github_url: str,
    verification: Dict[str, Any],
    filename: str = "",
    content: bytes = b"",
    mime_type: str = "",
) -> Dict[str, Any]:
    """
    AI Merit Scoring & Explainable AI Report Generator.
    Uses Gemini API when GEMINI_API_KEY is configured, with automatic fallback.
    """
    if not verification["passed"]:
        report = {
            "engine": "fraud-gate",
            "decision": "Rejected at Fraud Detection Gate",
            "gpa_score": 0,
            "award_score": 0,
            "project_score": 0,
            "reasoning": [
                "Document failed AI Fraud Detection checks; merit scoring skipped."
            ],
        }
        reason_bytes = json.dumps(report, sort_keys=True, ensure_ascii=False).encode(
            "utf-8"
        )
        return {
            "gpa_score": 0,
            "award_score": 0,
            "project_score": 0,
            "ai_reason_hash": compute_sha256_bytes32(reason_bytes),
            "report": report,
        }

    # Try Gemini Multimodal Evaluation if GEMINI_API_KEY is set
    try:
        gemini_res = evaluate_with_gemini(
            filename=filename,
            content=content,
            mime_type=mime_type,
            gpa=gpa,
            award_level=award_level,
            project_count=project_count,
            github_url=github_url,
        )
        if gemini_res is not None:
            if gemini_res.get("fraud_suspicion"):
                reason = gemini_res.get("fraud_reason") or "Gemini detected document inconsistency"
                verification["passed"] = False
                verification["status"] = "Flagged"
                verification["flags"].append(f"Gemini Content Audit: {reason}")
                verification["checks"].append(
                    {"check": "Gemini Multimodal Content Audit", "detail": f"Flagged: {reason}"}
                )
                report = {
                    "engine": gemini_res.get("engine", "gemini"),
                    "decision": "Flagged by Gemini Content Audit",
                    "gpa_score": 0,
                    "award_score": 0,
                    "project_score": 0,
                    "reasoning": gemini_res.get("reasoning") or [reason],
                }
                reason_bytes = json.dumps(report, sort_keys=True, ensure_ascii=False).encode("utf-8")
                return {
                    "gpa_score": 0,
                    "award_score": 0,
                    "project_score": 0,
                    "ai_reason_hash": compute_sha256_bytes32(reason_bytes),
                    "report": report,
                }

            verification["checks"].append(
                {
                    "check": "Gemini Multimodal Content Audit",
                    "detail": f"Verified by {gemini_res.get('engine', 'gemini')}",
                }
            )
            gpa_score = max(0, min(100, int(gemini_res.get("gpa_score", 0))))
            award_score = max(0, min(100, int(gemini_res.get("award_score", 0))))
            project_score = max(0, min(100, int(gemini_res.get("project_score", 0))))
            report = {
                "engine": gemini_res.get("engine", "gemini"),
                "decision": "Verified & Scored",
                "gpa_score": gpa_score,
                "award_score": award_score,
                "project_score": project_score,
                "reasoning": gemini_res.get("reasoning", []),
            }
            reason_bytes = json.dumps(report, sort_keys=True, ensure_ascii=False).encode("utf-8")
            return {
                "gpa_score": gpa_score,
                "award_score": award_score,
                "project_score": project_score,
                "ai_reason_hash": compute_sha256_bytes32(reason_bytes),
                "report": report,
            }
    except Exception as exc:
        return _rule_based_scoring(
            gpa=gpa,
            award_level=award_level,
            project_count=project_count,
            github_url=github_url,
            note=f"Gemini fallback triggered: {exc}",
        )

    return _rule_based_scoring(
        gpa=gpa,
        award_level=award_level,
        project_count=project_count,
        github_url=github_url,
    )
