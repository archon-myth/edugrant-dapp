import json
import os
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional

from cryptography.fernet import Fernet

BASE_DIR = Path(__file__).resolve().parent
STORAGE_DIR = BASE_DIR / "storage"
UPLOADS_DIR = STORAGE_DIR / "uploads"
SLIPS_DIR = STORAGE_DIR / "slips"
QR_DIR = STORAGE_DIR / "payout_qrs"
DB_PATH = STORAGE_DIR / "edugrant.db"
KEY_PATH = STORAGE_DIR / ".secret.key"

for _d in (STORAGE_DIR, UPLOADS_DIR, SLIPS_DIR, QR_DIR):
    _d.mkdir(parents=True, exist_ok=True)


def _load_or_create_fernet() -> Fernet:
    env_key = os.getenv("OFFCHAIN_ENCRYPTION_KEY", "").strip()
    if env_key:
        return Fernet(env_key.encode("utf-8"))
    if KEY_PATH.exists():
        key = KEY_PATH.read_bytes().strip()
        return Fernet(key)
    key = Fernet.generate_key()
    KEY_PATH.write_bytes(key)
    return Fernet(key)


_FERNET = _load_or_create_fernet()


def encrypt_bytes(data: bytes) -> bytes:
    return _FERNET.encrypt(data)


def decrypt_bytes(token: bytes) -> bytes:
    return _FERNET.decrypt(token)


def encrypt_text(text: str) -> str:
    return _FERNET.encrypt(text.encode("utf-8")).decode("utf-8")


def decrypt_text(token: str) -> str:
    return _FERNET.decrypt(token.encode("utf-8")).decode("utf-8")


def _get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _ensure_column(conn: sqlite3.Connection, table: str, col: str, ddl: str) -> None:
    cols = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}
    if col not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}")


def init_db() -> None:
    with _get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS applications (
                anonymized_id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                encrypted_file_path TEXT NOT NULL,
                document_hash TEXT NOT NULL,
                verification_status TEXT NOT NULL,
                gpa REAL NOT NULL,
                award_level TEXT NOT NULL,
                project_count INTEGER NOT NULL,
                github_url TEXT,
                gpa_score INTEGER NOT NULL,
                award_score INTEGER NOT NULL,
                project_score INTEGER NOT NULL,
                ai_reason_hash TEXT NOT NULL,
                report_encrypted TEXT NOT NULL,
                evaluated_at TEXT NOT NULL
            )
            """
        )
        # Safe migrations for existing edugrant.db
        _ensure_column(conn, "applications", "profile_encrypted", "TEXT DEFAULT ''")
        _ensure_column(conn, "applications", "talent_pool_consent", "INTEGER DEFAULT 0")
        _ensure_column(conn, "applications", "files_meta_json", "TEXT DEFAULT '[]'")
        _ensure_column(conn, "applications", "profile_hash", "TEXT DEFAULT ''")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS appeals (
                anonymized_id TEXT PRIMARY KEY,
                category TEXT NOT NULL,
                explanation_encrypted TEXT NOT NULL,
                appeal_request_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS edonation_receipts (
                receipt_id TEXT PRIMARY KEY,
                donor_name TEXT NOT NULL,
                tax_id TEXT NOT NULL,
                anonymized_id TEXT NOT NULL,
                amount_thb INTEGER NOT NULL,
                transfer_slip_hash TEXT NOT NULL,
                receipt_verification_hash TEXT NOT NULL,
                issued_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS transfer_slips (
                anonymized_id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                encrypted_file_path TEXT NOT NULL,
                slip_hash TEXT NOT NULL,
                extracted_encrypted TEXT NOT NULL,
                uploaded_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS donor_orgs (
                wallet TEXT PRIMARY KEY,
                org_name TEXT NOT NULL,
                business_type TEXT DEFAULT '',
                website TEXT DEFAULT '',
                tax_id_encrypted TEXT NOT NULL,
                contact_email_encrypted TEXT NOT NULL,
                tax_id_hash TEXT NOT NULL,
                status TEXT DEFAULT 'Pending',
                created_at TEXT NOT NULL
            )
            """
        )
        _ensure_column(conn, "donor_orgs", "profile_hash", "TEXT DEFAULT ''")
        _ensure_column(conn, "donor_orgs", "updated_at", "TEXT DEFAULT ''")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS committee_profiles (
                wallet TEXT PRIMARY KEY,
                full_name TEXT NOT NULL,
                department TEXT DEFAULT '',
                email_encrypted TEXT NOT NULL,
                profile_hash TEXT NOT NULL,
                status TEXT DEFAULT 'Pending',
                created_at TEXT NOT NULL
            )
            """
        )
        _ensure_column(conn, "committee_profiles", "updated_at", "TEXT DEFAULT ''")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS pending_payout_changes (
                anonymized_id TEXT PRIMARY KEY,
                bank_name_encrypted TEXT NOT NULL,
                account_no_encrypted TEXT NOT NULL,
                account_name_encrypted TEXT NOT NULL,
                promptpay_encrypted TEXT DEFAULT '',
                qr_encrypted_path TEXT DEFAULT '',
                qr_filename TEXT DEFAULT '',
                qr_mime_type TEXT DEFAULT '',
                qr_sha256 TEXT DEFAULT '',
                new_payout_info_hash TEXT NOT NULL,
                reason TEXT DEFAULT '',
                requested_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS payout_accounts (
                anonymized_id TEXT PRIMARY KEY,
                bank_name_encrypted TEXT NOT NULL,
                account_no_encrypted TEXT NOT NULL,
                account_name_encrypted TEXT NOT NULL,
                promptpay_encrypted TEXT DEFAULT '',
                qr_encrypted_path TEXT DEFAULT '',
                qr_filename TEXT DEFAULT '',
                qr_mime_type TEXT DEFAULT '',
                qr_sha256 TEXT DEFAULT '',
                payout_info_hash TEXT NOT NULL,
                change_history_json TEXT DEFAULT '[]',
                receipt_confirmed INTEGER DEFAULT 0,
                confirmed_at TEXT DEFAULT '',
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS wallet_registry (
                wallet TEXT PRIMARY KEY,
                role TEXT NOT NULL,
                display_name TEXT DEFAULT '',
                anonymized_id TEXT DEFAULT '',
                status TEXT DEFAULT 'Active',
                created_at TEXT NOT NULL
            )
            """
        )
        _ensure_column(conn, "wallet_registry", "profile_encrypted", "TEXT DEFAULT ''")
        _ensure_column(conn, "wallet_registry", "talent_pool_consent", "INTEGER DEFAULT 1")
        _ensure_column(conn, "wallet_registry", "profile_hash", "TEXT DEFAULT ''")
        _ensure_column(conn, "wallet_registry", "updated_at", "TEXT DEFAULT ''")


def save_encrypted_upload(anonymized_id: str, doc_key: str, filename: str, content: bytes) -> str:
    safe_base = Path(filename or "document.bin").name
    safe_name = f"{anonymized_id}_{doc_key}_{safe_base}.enc"
    dest = UPLOADS_DIR / safe_name
    dest.write_bytes(encrypt_bytes(content))
    return str(dest)


def save_encrypted_slip(anonymized_id: str, filename: str, content: bytes) -> str:
    safe_base = Path(filename or "slip.png").name
    safe_name = f"{anonymized_id}_slip_{safe_base}.enc"
    dest = SLIPS_DIR / safe_name
    dest.write_bytes(encrypt_bytes(content))
    return str(dest)


def save_application_record(
    *,
    anonymized_id: str,
    filename: str,
    encrypted_file_path: str,
    document_hash: str,
    verification_status: str,
    gpa: float,
    award_level: str,
    project_count: int,
    github_url: str,
    gpa_score: int,
    award_score: int,
    project_score: int,
    ai_reason_hash: str,
    full_record: Dict[str, Any],
    evaluated_at: str,
    profile_data: Optional[Dict[str, Any]] = None,
    talent_pool_consent: bool = False,
    files_meta: Optional[List[Dict[str, Any]]] = None,
    profile_hash: str = "",
) -> None:
    report_enc = encrypt_text(json.dumps(full_record, ensure_ascii=False))
    profile_enc = encrypt_text(json.dumps(profile_data or {}, ensure_ascii=False))
    files_json = json.dumps(files_meta or [], ensure_ascii=False)
    with _get_conn() as conn:
        conn.execute(
            """
            INSERT INTO applications (
                anonymized_id, filename, encrypted_file_path, document_hash,
                verification_status, gpa, award_level, project_count, github_url,
                gpa_score, award_score, project_score, ai_reason_hash,
                report_encrypted, evaluated_at,
                profile_encrypted, talent_pool_consent, files_meta_json, profile_hash
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(anonymized_id) DO UPDATE SET
                filename=excluded.filename,
                encrypted_file_path=excluded.encrypted_file_path,
                document_hash=excluded.document_hash,
                verification_status=excluded.verification_status,
                gpa=excluded.gpa,
                award_level=excluded.award_level,
                project_count=excluded.project_count,
                github_url=excluded.github_url,
                gpa_score=excluded.gpa_score,
                award_score=excluded.award_score,
                project_score=excluded.project_score,
                ai_reason_hash=excluded.ai_reason_hash,
                report_encrypted=excluded.report_encrypted,
                evaluated_at=excluded.evaluated_at,
                profile_encrypted=excluded.profile_encrypted,
                talent_pool_consent=excluded.talent_pool_consent,
                files_meta_json=excluded.files_meta_json,
                profile_hash=excluded.profile_hash
            """,
            (
                anonymized_id,
                filename,
                encrypted_file_path,
                document_hash,
                verification_status,
                gpa,
                award_level,
                project_count,
                github_url,
                gpa_score,
                award_score,
                project_score,
                ai_reason_hash,
                report_enc,
                evaluated_at,
                profile_enc,
                1 if talent_pool_consent else 0,
                files_json,
                profile_hash,
            ),
        )


def update_application_profile_only(
    *,
    anonymized_id: str,
    profile_data: Dict[str, Any],
    talent_pool_consent: bool,
    github_url: str = "",
    profile_hash: str = "",
) -> bool:
    """Update ONLY editable off-chain contact info & PDPA consent without touching locked hashes or AI report."""
    profile_enc = encrypt_text(json.dumps(profile_data, ensure_ascii=False))
    with _get_conn() as conn:
        cur = conn.execute(
            """
            UPDATE applications
            SET profile_encrypted = ?, talent_pool_consent = ?, github_url = ?, profile_hash = ?
            WHERE anonymized_id = ?
            """,
            (profile_enc, 1 if talent_pool_consent else 0, github_url, profile_hash, anonymized_id),
        )
        return cur.rowcount > 0


def get_application_report(anonymized_id: str) -> Optional[Dict[str, Any]]:
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT report_encrypted FROM applications WHERE anonymized_id = ?",
            (anonymized_id,),
        ).fetchone()
    if not row:
        return None
    return json.loads(decrypt_text(row["report_encrypted"]))


def get_application_profile(anonymized_id: str, role: str = "committee") -> Optional[Dict[str, Any]]:
    with _get_conn() as conn:
        row = conn.execute(
            """
            SELECT anonymized_id, filename, encrypted_file_path, document_hash,
                   verification_status, gpa, award_level, project_count, github_url,
                   gpa_score, award_score, project_score, ai_reason_hash,
                   report_encrypted, evaluated_at,
                   profile_encrypted, talent_pool_consent, files_meta_json, profile_hash
            FROM applications WHERE anonymized_id = ?
            """,
            (anonymized_id,),
        ).fetchone()
    if not row:
        return None

    consent = bool(row["talent_pool_consent"])
    report = json.loads(decrypt_text(row["report_encrypted"]))
    files_meta = json.loads(row["files_meta_json"] or "[]")
    if not files_meta and row["encrypted_file_path"]:
        files_meta = [
            {
                "doc_key": "transcript",
                "label": "เอกสารประกอบการสมัคร",
                "filename": row["filename"],
                "mime_type": "application/octet-stream",
            }
        ]

    # PDPA Access Control:
    # - committee & student can always view full decrypted PII and documents
    # - donor can view PII & portfolio ONLY if talent_pool_consent == True
    # - audit (student council) only sees anonymized metrics
    can_view_pii = role in ("committee", "student") or (role == "donor" and consent)

    profile: Dict[str, Any] = {}
    if can_view_pii and row["profile_encrypted"]:
        try:
            profile = json.loads(decrypt_text(row["profile_encrypted"]))
        except Exception:
            profile = {}

    return {
        "anonymized_id": row["anonymized_id"],
        "talent_pool_consent": consent,
        "pii_visible": can_view_pii,
        "profile": profile if can_view_pii else None,
        "gpa": row["gpa"],
        "award_level": row["award_level"],
        "project_count": row["project_count"],
        "github_url": row["github_url"] if can_view_pii else "",
        "verification_status": row["verification_status"],
        "gpa_score": row["gpa_score"],
        "award_score": row["award_score"],
        "project_score": row["project_score"],
        "document_hash": row["document_hash"],
        "ai_reason_hash": row["ai_reason_hash"],
        "profile_hash": row["profile_hash"] or "",
        "files": (
            [
                {
                    "doc_key": f["doc_key"],
                    "label": f.get("label", f["doc_key"]),
                    "filename": f["filename"],
                    "mime_type": f.get("mime_type", "application/octet-stream"),
                    "sha256": f.get("sha256", ""),
                }
                for f in files_meta
            ]
            if can_view_pii
            else []
        ),
        "report": report,
        "evaluated_at": row["evaluated_at"],
    }


def get_decrypted_application_file(anonymized_id: str, doc_key: str) -> Optional[Dict[str, Any]]:
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT filename, encrypted_file_path, files_meta_json FROM applications WHERE anonymized_id = ?",
            (anonymized_id,),
        ).fetchone()
    if not row:
        return None
    files_meta = json.loads(row["files_meta_json"] or "[]")
    target = None
    for f in files_meta:
        if f.get("doc_key") == doc_key:
            target = f
            break
    if not target:
        if doc_key in ("transcript", "file", "primary") and row["encrypted_file_path"]:
            target = {
                "filename": row["filename"],
                "encrypted_file_path": row["encrypted_file_path"],
                "mime_type": "application/octet-stream",
            }
        else:
            return None

    fpath = Path(target["encrypted_file_path"])
    if not fpath.exists():
        return None
    return {
        "filename": target["filename"],
        "mime_type": target.get("mime_type", "application/octet-stream"),
        "content": decrypt_bytes(fpath.read_bytes()),
    }


def save_appeal_record(
    anonymized_id: str,
    category: str,
    explanation: str,
    appeal_request_hash: str,
    created_at: str,
) -> None:
    exp_enc = encrypt_text(explanation)
    with _get_conn() as conn:
        conn.execute(
            """
            INSERT INTO appeals (
                anonymized_id, category, explanation_encrypted, appeal_request_hash, created_at
            ) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(anonymized_id) DO UPDATE SET
                category=excluded.category,
                explanation_encrypted=excluded.explanation_encrypted,
                appeal_request_hash=excluded.appeal_request_hash,
                created_at=excluded.created_at
            """,
            (anonymized_id, category, exp_enc, appeal_request_hash, created_at),
        )


def get_appeal_record(anonymized_id: str) -> Optional[Dict[str, Any]]:
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT anonymized_id, category, explanation_encrypted, appeal_request_hash, created_at FROM appeals WHERE anonymized_id = ?",
            (anonymized_id,),
        ).fetchone()
    if not row:
        return None
    return {
        "anonymized_id": row["anonymized_id"],
        "category": row["category"],
        "explanation": decrypt_text(row["explanation_encrypted"]),
        "appeal_request_hash": row["appeal_request_hash"],
        "created_at": row["created_at"],
    }


def save_transfer_slip(
    *,
    anonymized_id: str,
    filename: str,
    mime_type: str,
    encrypted_file_path: str,
    slip_hash: str,
    extracted_info: Dict[str, Any],
    uploaded_at: str,
) -> None:
    enc = encrypt_text(json.dumps(extracted_info, ensure_ascii=False))
    with _get_conn() as conn:
        conn.execute(
            """
            INSERT INTO transfer_slips (
                anonymized_id, filename, mime_type, encrypted_file_path,
                slip_hash, extracted_encrypted, uploaded_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(anonymized_id) DO UPDATE SET
                filename=excluded.filename,
                mime_type=excluded.mime_type,
                encrypted_file_path=excluded.encrypted_file_path,
                slip_hash=excluded.slip_hash,
                extracted_encrypted=excluded.extracted_encrypted,
                uploaded_at=excluded.uploaded_at
            """,
            (anonymized_id, filename, mime_type, encrypted_file_path, slip_hash, enc, uploaded_at),
        )


def get_transfer_slip_info(anonymized_id: str) -> Optional[Dict[str, Any]]:
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT anonymized_id, filename, mime_type, slip_hash, extracted_encrypted, uploaded_at FROM transfer_slips WHERE anonymized_id = ?",
            (anonymized_id,),
        ).fetchone()
    if not row:
        return None
    return {
        "anonymized_id": row["anonymized_id"],
        "filename": row["filename"],
        "mime_type": row["mime_type"],
        "slip_hash": row["slip_hash"],
        "extracted": json.loads(decrypt_text(row["extracted_encrypted"])),
        "uploaded_at": row["uploaded_at"],
    }


def get_decrypted_transfer_slip_file(anonymized_id: str) -> Optional[Dict[str, Any]]:
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT filename, mime_type, encrypted_file_path FROM transfer_slips WHERE anonymized_id = ?",
            (anonymized_id,),
        ).fetchone()
    if not row:
        return None
    fpath = Path(row["encrypted_file_path"])
    if not fpath.exists():
        return None
    return {
        "filename": row["filename"],
        "mime_type": row["mime_type"],
        "content": decrypt_bytes(fpath.read_bytes()),
    }


def save_edonation_receipt(receipt: Dict[str, Any]) -> None:
    with _get_conn() as conn:
        conn.execute(
            """
            INSERT INTO edonation_receipts (
                receipt_id, donor_name, tax_id, anonymized_id,
                amount_thb, transfer_slip_hash, receipt_verification_hash, issued_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                receipt["receipt_id"],
                receipt["donor_name"],
                receipt["tax_id"],
                receipt["recipient_anonymized_id"],
                receipt["amount_thb"],
                receipt["transfer_slip_hash"],
                receipt["receipt_verification_hash"],
                receipt["issued_at"],
            ),
        )


def get_public_stats() -> Dict[str, Any]:
    with _get_conn() as conn:
        row = conn.execute(
            """
            SELECT
                COUNT(*) AS total_applications,
                SUM(CASE WHEN verification_status = 'Verified' THEN 1 ELSE 0 END) AS verified_count,
                SUM(CASE WHEN verification_status = 'Flagged' THEN 1 ELSE 0 END) AS flagged_count,
                ROUND(AVG(gpa), 2) AS avg_gpa,
                MAX((gpa_score * 40 + award_score * 40 + project_score * 20) / 100.0) AS max_weighted_score,
                ROUND(AVG((gpa_score * 40 + award_score * 40 + project_score * 20) / 100.0), 2) AS avg_weighted_score
            FROM applications
            """
        ).fetchone()
        donor_count = conn.execute("SELECT COUNT(*) FROM donor_orgs WHERE status = 'Approved'").fetchone()[0]
        comm_count = conn.execute("SELECT COUNT(*) FROM committee_profiles WHERE status = 'Approved'").fetchone()[0]
    return {
        "total_applications": row["total_applications"] or 0,
        "verified_count": row["verified_count"] or 0,
        "flagged_count": row["flagged_count"] or 0,
        "avg_gpa": row["avg_gpa"] or 0.0,
        "max_weighted_score": row["max_weighted_score"] or 0.0,
        "avg_weighted_score": row["avg_weighted_score"] or 0.0,
        "approved_donors": donor_count or 0,
        "approved_committees": comm_count or 0,
    }


# --- V2/V4: Donor Organizations (KYB & Self-Editable Profile) ---

def save_donor_org(
    *,
    wallet: str,
    org_name: str,
    business_type: str,
    website: str,
    tax_id: str,
    contact_email: str,
    tax_id_hash: str,
    profile_hash: str = "",
    status: str = "Pending",
    created_at: str,
    preserve_status: bool = False,
) -> str:
    w = wallet.lower()
    with _get_conn() as conn:
        existing = conn.execute("SELECT status, created_at FROM donor_orgs WHERE wallet = ?", (w,)).fetchone()
        final_status = existing["status"] if (preserve_status and existing) else status
        final_created = existing["created_at"] if existing else created_at
        conn.execute(
            """
            INSERT INTO donor_orgs (
                wallet, org_name, business_type, website,
                tax_id_encrypted, contact_email_encrypted, tax_id_hash, profile_hash, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(wallet) DO UPDATE SET
                org_name=excluded.org_name,
                business_type=excluded.business_type,
                website=excluded.website,
                tax_id_encrypted=excluded.tax_id_encrypted,
                contact_email_encrypted=excluded.contact_email_encrypted,
                tax_id_hash=excluded.tax_id_hash,
                profile_hash=excluded.profile_hash,
                status=excluded.status,
                created_at=excluded.created_at,
                updated_at=excluded.updated_at
            """,
            (
                w,
                org_name,
                business_type,
                website,
                encrypt_text(tax_id),
                encrypt_text(contact_email),
                tax_id_hash,
                profile_hash,
                final_status,
                final_created,
                created_at,
            ),
        )
    return final_status


def _row_to_donor(r: sqlite3.Row, include_sensitive: bool = False) -> Dict[str, Any]:
    item = {
        "wallet": r["wallet"],
        "org_name": r["org_name"],
        "business_type": r["business_type"],
        "website": r["website"],
        "tax_id_hash": r["tax_id_hash"],
        "profile_hash": r["profile_hash"] if "profile_hash" in r.keys() else "",
        "status": r["status"],
        "created_at": r["created_at"],
        "updated_at": r["updated_at"] if "updated_at" in r.keys() else r["created_at"],
    }
    if include_sensitive:
        item["tax_id"] = decrypt_text(r["tax_id_encrypted"]) if r["tax_id_encrypted"] else ""
        item["contact_email"] = decrypt_text(r["contact_email_encrypted"]) if r["contact_email_encrypted"] else ""
    return item


def get_donor_org(wallet: str, include_sensitive: bool = False) -> Optional[Dict[str, Any]]:
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM donor_orgs WHERE wallet = ?", (wallet.lower(),)).fetchone()
    if not row:
        return None
    return _row_to_donor(row, include_sensitive=include_sensitive)


def list_donor_orgs(include_sensitive: bool = False) -> List[Dict[str, Any]]:
    with _get_conn() as conn:
        rows = conn.execute("SELECT * FROM donor_orgs ORDER BY created_at DESC").fetchall()
    return [_row_to_donor(r, include_sensitive=include_sensitive) for r in rows]


def update_donor_status(wallet: str, status: str) -> bool:
    with _get_conn() as conn:
        cur = conn.execute("UPDATE donor_orgs SET status = ? WHERE wallet = ?", (status, wallet.lower()))
        return cur.rowcount > 0


# --- V2/V4: Committee Profiles (Self-Editable) ---

def save_committee_profile(
    *,
    wallet: str,
    full_name: str,
    department: str,
    email: str,
    profile_hash: str,
    status: str = "Pending",
    created_at: str,
    preserve_status: bool = False,
) -> str:
    w = wallet.lower()
    with _get_conn() as conn:
        existing = conn.execute("SELECT status, created_at FROM committee_profiles WHERE wallet = ?", (w,)).fetchone()
        final_status = existing["status"] if (preserve_status and existing) else status
        final_created = existing["created_at"] if existing else created_at
        conn.execute(
            """
            INSERT INTO committee_profiles (
                wallet, full_name, department, email_encrypted, profile_hash, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(wallet) DO UPDATE SET
                full_name=excluded.full_name,
                department=excluded.department,
                email_encrypted=excluded.email_encrypted,
                profile_hash=excluded.profile_hash,
                status=excluded.status,
                created_at=excluded.created_at,
                updated_at=excluded.updated_at
            """,
            (w, full_name, department, encrypt_text(email), profile_hash, final_status, final_created, created_at),
        )
    return final_status


def _row_to_committee(r: sqlite3.Row, include_sensitive: bool = False) -> Dict[str, Any]:
    item = {
        "wallet": r["wallet"],
        "full_name": r["full_name"],
        "department": r["department"],
        "profile_hash": r["profile_hash"],
        "status": r["status"],
        "created_at": r["created_at"],
        "updated_at": r["updated_at"] if "updated_at" in r.keys() else r["created_at"],
    }
    if include_sensitive:
        item["email"] = decrypt_text(r["email_encrypted"]) if r["email_encrypted"] else ""
    return item


def get_committee_profile(wallet: str, include_sensitive: bool = False) -> Optional[Dict[str, Any]]:
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM committee_profiles WHERE wallet = ?", (wallet.lower(),)).fetchone()
    if not row:
        return None
    return _row_to_committee(row, include_sensitive=include_sensitive)


def list_committee_profiles(include_sensitive: bool = False) -> List[Dict[str, Any]]:
    with _get_conn() as conn:
        rows = conn.execute("SELECT * FROM committee_profiles ORDER BY created_at DESC").fetchall()
    return [_row_to_committee(r, include_sensitive=include_sensitive) for r in rows]


def update_committee_status(wallet: str, status: str) -> bool:
    with _get_conn() as conn:
        cur = conn.execute("UPDATE committee_profiles SET status = ? WHERE wallet = ?", (status, wallet.lower()))
        return cur.rowcount > 0


# --- V2: Encrypted Payout Accounts & PromptPay QR (Tamper-Evident) ---

def save_encrypted_qr(anonymized_id: str, filename: str, content: bytes) -> str:
    safe_base = Path(filename or "qr.png").name
    dest = QR_DIR / f"{anonymized_id}_qr_{safe_base}.enc"
    dest.write_bytes(encrypt_bytes(content))
    return str(dest)


def save_payout_account(
    *,
    anonymized_id: str,
    bank_name: str,
    account_no: str,
    account_name: str,
    promptpay_id: str,
    qr_encrypted_path: str,
    qr_filename: str,
    qr_mime_type: str,
    qr_sha256: str,
    payout_info_hash: str,
    reason: str = "Initial registration",
    updated_at: str,
) -> None:
    with _get_conn() as conn:
        old = conn.execute(
            "SELECT payout_info_hash, change_history_json, qr_encrypted_path, qr_filename, qr_mime_type, qr_sha256 FROM payout_accounts WHERE anonymized_id = ?",
            (anonymized_id,),
        ).fetchone()
        history: List[Dict[str, Any]] = []
        if old:
            history = json.loads(old["change_history_json"] or "[]")
            if old["payout_info_hash"] != payout_info_hash:
                history.append(
                    {
                        "previous_hash": old["payout_info_hash"],
                        "new_hash": payout_info_hash,
                        "reason": reason,
                        "updated_at": updated_at,
                    }
                )
            if not qr_encrypted_path:
                qr_encrypted_path = old["qr_encrypted_path"]
                qr_filename = old["qr_filename"]
                qr_mime_type = old["qr_mime_type"]
                qr_sha256 = old["qr_sha256"]

        conn.execute(
            """
            INSERT INTO payout_accounts (
                anonymized_id, bank_name_encrypted, account_no_encrypted, account_name_encrypted,
                promptpay_encrypted, qr_encrypted_path, qr_filename, qr_mime_type, qr_sha256,
                payout_info_hash, change_history_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(anonymized_id) DO UPDATE SET
                bank_name_encrypted=excluded.bank_name_encrypted,
                account_no_encrypted=excluded.account_no_encrypted,
                account_name_encrypted=excluded.account_name_encrypted,
                promptpay_encrypted=excluded.promptpay_encrypted,
                qr_encrypted_path=excluded.qr_encrypted_path,
                qr_filename=excluded.qr_filename,
                qr_mime_type=excluded.qr_mime_type,
                qr_sha256=excluded.qr_sha256,
                payout_info_hash=excluded.payout_info_hash,
                change_history_json=excluded.change_history_json,
                updated_at=excluded.updated_at
            """,
            (
                anonymized_id,
                encrypt_text(bank_name),
                encrypt_text(account_no),
                encrypt_text(account_name),
                encrypt_text(promptpay_id),
                qr_encrypted_path,
                qr_filename,
                qr_mime_type,
                qr_sha256,
                payout_info_hash,
                json.dumps(history, ensure_ascii=False),
                updated_at,
            ),
        )


def get_payout_account(anonymized_id: str) -> Optional[Dict[str, Any]]:
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM payout_accounts WHERE anonymized_id = ?", (anonymized_id,)).fetchone()
    if not row:
        return None
    return {
        "anonymized_id": row["anonymized_id"],
        "bank_name": decrypt_text(row["bank_name_encrypted"]),
        "account_no": decrypt_text(row["account_no_encrypted"]),
        "account_name": decrypt_text(row["account_name_encrypted"]),
        "promptpay_id": decrypt_text(row["promptpay_encrypted"]) if row["promptpay_encrypted"] else "",
        "has_qr": bool(row["qr_encrypted_path"]),
        "qr_filename": row["qr_filename"],
        "qr_sha256": row["qr_sha256"],
        "stored_payout_info_hash": row["payout_info_hash"],
        "change_history": json.loads(row["change_history_json"] or "[]"),
        "receipt_confirmed": bool(row["receipt_confirmed"]),
        "confirmed_at": row["confirmed_at"],
        "updated_at": row["updated_at"],
    }


def get_decrypted_qr_file(anonymized_id: str) -> Optional[Dict[str, Any]]:
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT qr_encrypted_path, qr_filename, qr_mime_type FROM payout_accounts WHERE anonymized_id = ?",
            (anonymized_id,),
        ).fetchone()
    if not row or not row["qr_encrypted_path"]:
        return None
    fpath = Path(row["qr_encrypted_path"])
    if not fpath.exists():
        return None
    return {
        "filename": row["qr_filename"],
        "mime_type": row["qr_mime_type"] or "image/png",
        "content": decrypt_bytes(fpath.read_bytes()),
    }


def tamper_payout_account_for_demo(anonymized_id: str, fake_account_no: str) -> bool:
    """Deliberately mutates off-chain account_no WITHOUT updating payout_info_hash to demonstrate tamper detection."""
    with _get_conn() as conn:
        cur = conn.execute(
            "UPDATE payout_accounts SET account_no_encrypted = ? WHERE anonymized_id = ?",
            (encrypt_text(fake_account_no), anonymized_id),
        )
        return cur.rowcount > 0


def confirm_payout_receipt_offchain(anonymized_id: str, confirmed_at: str) -> bool:
    with _get_conn() as conn:
        cur = conn.execute(
            "UPDATE payout_accounts SET receipt_confirmed = 1, confirmed_at = ? WHERE anonymized_id = ?",
            (confirmed_at, anonymized_id),
        )
        return cur.rowcount > 0


# --- V4: Pending Payout Change Requests (does not disturb active payout integrity check) ---

def save_pending_payout_change(
    *,
    anonymized_id: str,
    bank_name: str,
    account_no: str,
    account_name: str,
    promptpay_id: str,
    qr_encrypted_path: str,
    qr_filename: str,
    qr_mime_type: str,
    qr_sha256: str,
    new_payout_info_hash: str,
    reason: str,
    requested_at: str,
) -> None:
    with _get_conn() as conn:
        conn.execute(
            """
            INSERT INTO pending_payout_changes (
                anonymized_id, bank_name_encrypted, account_no_encrypted, account_name_encrypted,
                promptpay_encrypted, qr_encrypted_path, qr_filename, qr_mime_type, qr_sha256,
                new_payout_info_hash, reason, requested_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(anonymized_id) DO UPDATE SET
                bank_name_encrypted=excluded.bank_name_encrypted,
                account_no_encrypted=excluded.account_no_encrypted,
                account_name_encrypted=excluded.account_name_encrypted,
                promptpay_encrypted=excluded.promptpay_encrypted,
                qr_encrypted_path=excluded.qr_encrypted_path,
                qr_filename=excluded.qr_filename,
                qr_mime_type=excluded.qr_mime_type,
                qr_sha256=excluded.qr_sha256,
                new_payout_info_hash=excluded.new_payout_info_hash,
                reason=excluded.reason,
                requested_at=excluded.requested_at
            """,
            (
                anonymized_id,
                encrypt_text(bank_name),
                encrypt_text(account_no),
                encrypt_text(account_name),
                encrypt_text(promptpay_id),
                qr_encrypted_path,
                qr_filename,
                qr_mime_type,
                qr_sha256,
                new_payout_info_hash,
                reason,
                requested_at,
            ),
        )


def get_pending_payout_change(anonymized_id: str) -> Optional[Dict[str, Any]]:
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM pending_payout_changes WHERE anonymized_id = ?", (anonymized_id,)).fetchone()
    if not row:
        return None
    return {
        "anonymized_id": row["anonymized_id"],
        "bank_name": decrypt_text(row["bank_name_encrypted"]),
        "account_no": decrypt_text(row["account_no_encrypted"]),
        "account_name": decrypt_text(row["account_name_encrypted"]),
        "promptpay_id": decrypt_text(row["promptpay_encrypted"]) if row["promptpay_encrypted"] else "",
        "has_qr": bool(row["qr_encrypted_path"]),
        "qr_filename": row["qr_filename"],
        "qr_sha256": row["qr_sha256"],
        "new_payout_info_hash": row["new_payout_info_hash"],
        "reason": row["reason"],
        "requested_at": row["requested_at"],
    }


def apply_pending_payout_change(anonymized_id: str, applied_at: str) -> Optional[Dict[str, Any]]:
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM pending_payout_changes WHERE anonymized_id = ?", (anonymized_id,)).fetchone()
    if not row:
        return None
    bank_name = decrypt_text(row["bank_name_encrypted"])
    account_no = decrypt_text(row["account_no_encrypted"])
    account_name = decrypt_text(row["account_name_encrypted"])
    promptpay_id = decrypt_text(row["promptpay_encrypted"]) if row["promptpay_encrypted"] else ""
    save_payout_account(
        anonymized_id=anonymized_id,
        bank_name=bank_name,
        account_no=account_no,
        account_name=account_name,
        promptpay_id=promptpay_id,
        qr_encrypted_path=row["qr_encrypted_path"],
        qr_filename=row["qr_filename"],
        qr_mime_type=row["qr_mime_type"],
        qr_sha256=row["qr_sha256"],
        payout_info_hash=row["new_payout_info_hash"],
        reason=row["reason"] or "Approved payout change",
        updated_at=applied_at,
    )
    delete_pending_payout_change(anonymized_id)
    return get_payout_account(anonymized_id)


def delete_pending_payout_change(anonymized_id: str) -> bool:
    with _get_conn() as conn:
        cur = conn.execute("DELETE FROM pending_payout_changes WHERE anonymized_id = ?", (anonymized_id,))
        return cur.rowcount > 0


# --- Persistent Wallet Identity Registry (Auto Role Routing & Student Profile) ---

def upsert_wallet_identity(
    *,
    wallet: str,
    role: str,
    display_name: str = "",
    anonymized_id: str = "",
    status: str = "Active",
    created_at: str,
    profile_data: Optional[Dict[str, Any]] = None,
    talent_pool_consent: Optional[bool] = None,
    profile_hash: str = "",
) -> None:
    w = wallet.lower()
    prof_enc = encrypt_text(json.dumps(profile_data, ensure_ascii=False)) if profile_data is not None else None
    with _get_conn() as conn:
        existing = conn.execute("SELECT profile_encrypted, talent_pool_consent, profile_hash, created_at FROM wallet_registry WHERE wallet = ?", (w,)).fetchone()
        final_prof_enc = prof_enc if prof_enc is not None else (existing["profile_encrypted"] if existing else "")
        final_consent = (1 if talent_pool_consent else 0) if talent_pool_consent is not None else (existing["talent_pool_consent"] if existing else 1)
        final_hash = profile_hash or (existing["profile_hash"] if existing else "")
        final_created = existing["created_at"] if existing else created_at
        conn.execute(
            """
            INSERT INTO wallet_registry (
                wallet, role, display_name, anonymized_id, status, created_at,
                profile_encrypted, talent_pool_consent, profile_hash, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(wallet) DO UPDATE SET
                role=excluded.role,
                display_name=CASE WHEN excluded.display_name != '' THEN excluded.display_name ELSE wallet_registry.display_name END,
                anonymized_id=CASE WHEN excluded.anonymized_id != '' THEN excluded.anonymized_id ELSE wallet_registry.anonymized_id END,
                status=excluded.status,
                profile_encrypted=excluded.profile_encrypted,
                talent_pool_consent=excluded.talent_pool_consent,
                profile_hash=excluded.profile_hash,
                updated_at=excluded.updated_at
            """,
            (w, role, display_name, anonymized_id, status, final_created, final_prof_enc, final_consent, final_hash, created_at),
        )


def get_student_profile_by_wallet(wallet: str) -> Optional[Dict[str, Any]]:
    w = wallet.lower()
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM wallet_registry WHERE wallet = ?", (w,)).fetchone()
        app_row = None
        if row and row["anonymized_id"]:
            app_row = conn.execute(
                "SELECT anonymized_id, profile_encrypted, talent_pool_consent, github_url, profile_hash FROM applications WHERE anonymized_id = ?",
                (row["anonymized_id"],),
            ).fetchone()
    if not row:
        return None
    profile: Dict[str, Any] = {}
    consent = bool(row["talent_pool_consent"])
    p_hash = row["profile_hash"] or ""
    if app_row and app_row["profile_encrypted"]:
        try:
            profile = json.loads(decrypt_text(app_row["profile_encrypted"]))
            consent = bool(app_row["talent_pool_consent"])
            p_hash = app_row["profile_hash"] or p_hash
        except Exception:
            profile = {}
    elif row["profile_encrypted"]:
        try:
            profile = json.loads(decrypt_text(row["profile_encrypted"]))
        except Exception:
            profile = {}
    if not profile.get("full_name") and row["display_name"]:
        profile["full_name"] = row["display_name"]
    return {
        "wallet": w,
        "role": row["role"],
        "anonymized_id": row["anonymized_id"],
        "display_name": profile.get("full_name") or row["display_name"],
        "profile": profile,
        "talent_pool_consent": consent,
        "profile_hash": p_hash,
        "has_submitted_application": bool(app_row),
        "updated_at": row["updated_at"] or row["created_at"],
    }


def get_wallet_identity(wallet: str) -> Optional[Dict[str, Any]]:
    w = wallet.lower()
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM wallet_registry WHERE wallet = ?", (w,)).fetchone()
        donor_row = conn.execute("SELECT org_name, status, tax_id_hash, profile_hash FROM donor_orgs WHERE wallet = ?", (w,)).fetchone()
        comm_row = conn.execute("SELECT full_name, department, status, profile_hash FROM committee_profiles WHERE wallet = ?", (w,)).fetchone()

    if donor_row:
        return {
            "wallet": w,
            "role": "donor",
            "display_name": donor_row["org_name"],
            "anonymized_id": "",
            "status": donor_row["status"],
            "tax_id_hash": donor_row["tax_id_hash"],
            "profile_hash": donor_row["profile_hash"] or "",
            "has_offchain_profile": True,
        }
    if comm_row:
        return {
            "wallet": w,
            "role": "committee",
            "display_name": comm_row["full_name"],
            "department": comm_row["department"],
            "anonymized_id": "",
            "status": comm_row["status"],
            "profile_hash": comm_row["profile_hash"] or "",
            "has_offchain_profile": True,
        }
    if row:
        return {
            "wallet": row["wallet"],
            "role": row["role"],
            "display_name": row["display_name"],
            "anonymized_id": row["anonymized_id"],
            "status": row["status"],
            "profile_hash": row["profile_hash"] or "",
            "has_offchain_profile": True,
        }
    return None


init_db()
