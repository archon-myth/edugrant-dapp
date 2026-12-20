import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

STORAGE_DIR = Path(__file__).resolve().parent / "storage"
STORAGE_DIR.mkdir(parents=True, exist_ok=True)
CHAIN_FILE = STORAGE_DIR / "blockchain.json"


def _compute_block_hash(
    index: int,
    timestamp: str,
    previous_hash: str,
    data: Dict[str, Any],
    consensus_votes: Dict[str, bool],
) -> str:
    payload = {
        "index": index,
        "timestamp": timestamp,
        "previous_hash": previous_hash,
        "data": data,
        "consensus_votes": consensus_votes,
    }
    encoded = json.dumps(payload, sort_keys=True, ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


class EduGrantChain:
    """
    Custom Blockchain Prototype for Assignment 1 (ENG23 3055):
    - Block fields: index, timestamp, previous_hash, data, consensus_votes, block_hash
    - Multi-Party Stakeholder Consensus (University + Donor + Student Council)
    - 51% Attack Prevention: Role-separated 3/3 (or strict multi-party) quorum
      so no single party can forge consensus by spinning up Sybil nodes.
    """

    def __init__(self) -> None:
        self.chain: List[Dict[str, Any]] = []
        self._load_or_init()

    def _save(self) -> None:
        CHAIN_FILE.write_text(
            json.dumps(self.chain, indent=2, ensure_ascii=False), encoding="utf-8"
        )

    def _create_genesis_block(self) -> Dict[str, Any]:
        ts = datetime.now(timezone.utc).isoformat()
        data = {
            "action": "GENESIS_BLOCK",
            "university_code": "SUT",
            "anonymized_id": "SYSTEM",
            "details": "EduGrant Merit-Based Scholarship Blockchain Initialized",
            "score": 0,
        }
        votes = {
            "university_node": True,
            "donor_node": True,
            "student_council_node": True,
        }
        b_hash = _compute_block_hash(0, ts, "0" * 64, data, votes)
        return {
            "index": 0,
            "timestamp": ts,
            "previous_hash": "0" * 64,
            "data": data,
            "consensus_votes": votes,
            "block_hash": b_hash,
        }

    def _load_or_init(self) -> None:
        if CHAIN_FILE.exists():
            try:
                loaded = json.loads(CHAIN_FILE.read_text(encoding="utf-8"))
                if isinstance(loaded, list) and len(loaded) > 0:
                    self.chain = loaded
                    return
            except Exception:
                pass
        self.chain = [self._create_genesis_block()]
        self._save()

    def reset_chain(self) -> List[Dict[str, Any]]:
        self.chain = [self._create_genesis_block()]
        self._save()
        return self.chain

    @staticmethod
    def check_consensus(votes: Dict[str, bool]) -> Dict[str, Any]:
        """
        Multi-Party Stakeholder Consensus:
        Requires all 3 distinct stakeholder roles to agree (prevents 51% Sybil attack
        by a single group).
        """
        u = bool(votes.get("university_node", False))
        d = bool(votes.get("donor_node", False))
        s = bool(votes.get("student_council_node", False))
        approved_count = int(u) + int(d) + int(s)
        passed = u and d and s
        return {
            "passed": passed,
            "approved_roles": approved_count,
            "required_roles": 3,
            "rule": "3-of-3 Multi-Party Stakeholder Consensus (University + Donor + Student Council)",
        }

    def add_block(
        self,
        data: Dict[str, Any],
        votes: Optional[Dict[str, bool]] = None,
    ) -> Dict[str, Any]:
        if votes is None:
            votes = {
                "university_node": True,
                "donor_node": True,
                "student_council_node": True,
            }

        consensus = self.check_consensus(votes)
        if not consensus["passed"]:
            raise ValueError(
                f"Consensus failed ({consensus['approved_roles']}/3 roles approved). "
                "All 3 stakeholder nodes must agree to prevent unilateral 51% control."
            )

        prev = self.chain[-1]
        index = len(self.chain)
        ts = datetime.now(timezone.utc).isoformat()
        prev_hash = prev["block_hash"]
        b_hash = _compute_block_hash(index, ts, prev_hash, data, votes)

        block = {
            "index": index,
            "timestamp": ts,
            "previous_hash": prev_hash,
            "data": data,
            "consensus_votes": votes,
            "block_hash": b_hash,
        }
        self.chain.append(block)
        self._save()
        return block

    def verify_chain(self) -> Dict[str, Any]:
        errors: List[Dict[str, Any]] = []
        for i, block in enumerate(self.chain):
            recomputed = _compute_block_hash(
                block["index"],
                block["timestamp"],
                block["previous_hash"],
                block["data"],
                block["consensus_votes"],
            )
            if block["block_hash"] != recomputed:
                errors.append(
                    {
                        "index": block["index"],
                        "reason": "Block Hash mismatch (data inside this block was tampered with!)",
                    }
                )
            if i > 0:
                prev_block = self.chain[i - 1]
                if block["previous_hash"] != prev_block["block_hash"]:
                    errors.append(
                        {
                            "index": block["index"],
                            "reason": "Previous Hash link broken (chain linkage invalid!)",
                        }
                    )
        return {
            "valid": len(errors) == 0,
            "total_blocks": len(self.chain),
            "errors": errors,
        }

    def tamper_block(self, block_index: int, tampered_note: str) -> Dict[str, Any]:
        if block_index < 0 or block_index >= len(self.chain):
            raise IndexError(f"Block index {block_index} out of range")
        self.chain[block_index]["data"]["details"] = tampered_note
        self.chain[block_index]["data"]["tampered"] = True
        self._save()
        return self.chain[block_index]

    def seed_demo_blocks(self) -> List[Dict[str, Any]]:
        """Reset and create a 6-block chain (>= 5 blocks) for Assignment 1 demo."""
        self.reset_chain()
        demo_events = [
            {
                "action": "CRITERIA_LOCKED",
                "university_code": "SUT",
                "anonymized_id": "SCHOLARSHIP-01",
                "details": "Locked Weights: GPA 40%, Awards 40%, Projects 20% | Grant 50,000 THB",
                "score": 0,
            },
            {
                "action": "DOCUMENT_SUBMITTED",
                "university_code": "SUT",
                "anonymized_id": "STU-2026-001",
                "details": "Submitted Transcript + Certificate Hash (SHA-256)",
                "score": 0,
            },
            {
                "action": "AI_FRAUD_AND_MERIT_SCORED",
                "university_code": "SUT",
                "anonymized_id": "STU-2026-001",
                "details": "Verification: Verified | AI Weighted Score: 89/100",
                "score": 89,
            },
            {
                "action": "APPEAL_AND_OVERRIDE_LOG",
                "university_code": "SUT",
                "anonymized_id": "STU-2026-001",
                "details": "Committee reviewed appeal -> Score Override 89 -> 93 (verified intl award)",
                "score": 93,
            },
            {
                "action": "DISBURSEMENT_AND_EDONATION",
                "university_code": "SUT",
                "anonymized_id": "STU-2026-001",
                "details": "Winner Finalized | Transfer_Slip_Hash recorded | e-Donation Receipt Issued",
                "score": 93,
            },
        ]
        for ev in demo_events:
            self.add_block(ev)
        return self.chain

    def get_chain_stats(self) -> Dict[str, Any]:
        by_uni: Dict[str, Dict[str, Any]] = {}
        scores: List[int] = []

        for b in self.chain:
            d = b.get("data", {})
            uni = d.get("university_code", "UNKNOWN")
            if uni not in by_uni:
                by_uni[uni] = {"blocks": 0, "applicants": set(), "max_score": 0}
            by_uni[uni]["blocks"] += 1
            anon = d.get("anonymized_id", "")
            if anon and anon not in ("SYSTEM", "SCHOLARSHIP-01"):
                by_uni[uni]["applicants"].add(anon)
            sc = int(d.get("score", 0) or 0)
            if sc > 0:
                scores.append(sc)
                if sc > by_uni[uni]["max_score"]:
                    by_uni[uni]["max_score"] = sc

        uni_summary = {
            k: {
                "blocks": v["blocks"],
                "unique_applicants": len(v["applicants"]),
                "max_score": v["max_score"],
            }
            for k, v in by_uni.items()
        }
        return {
            "total_blocks": len(self.chain),
            "max_score": max(scores) if scores else 0,
            "avg_score": round(sum(scores) / len(scores), 2) if scores else 0.0,
            "by_university": uni_summary,
        }


chain_instance = EduGrantChain()
