# การจำแนกข้อมูล On-chain vs Off-chain และระดับความปลอดภัย (EduGrant V4)

เอกสารนี้สรุปว่า **ข้อมูลทุกชิ้นในระบบอยู่ที่ไหน**, **ต้องเข้ารหัสหรือไม่**, **แก้ไขได้หรือไม่**, และ **ใครมีสิทธิ์อ่านบ้าง** ตามหลักความโปร่งใส (Blockchain Auditability) และความเป็นส่วนตัว (PDPA)

> อัปเดตล่าสุดสำหรับ **`contracts/EduGrantV4.sol`** — รองรับการแก้ไขโปรไฟล์ของตัวเองครบทั้ง 3 บทบาทโดยไม่รีเซ็ตสถานะ Approved และไม่เปิดเผย PII ของนักศึกษาบน Blockchain

---

## 1. ตารางจำแนกข้อมูลทั้งหมด

| ข้อมูล | ที่จัดเก็บ | รูปแบบ / การเข้ารหัส | แก้ไขได้ไหม? | ใครอ่านได้บ้าง? |
| :--- | :--- | :--- | :--- | :--- |
| รหัสมหาวิทยาลัย, ชื่อทุน, ยอดทุน | **On-chain** (`EduGrantV4.sol`) | ค่าจริง (Plaintext) | ห้ามแก้หลังสร้าง | ทุกคน (Public Audit) |
| ค่าน้ำหนักเกณฑ์ (GPA/Award/Project), `maxRecipients`, `maxDonors`, `pledgedSlots` | **On-chain** | ค่าจริง (Plaintext) | ห้ามแก้หลังเปิดรับ | ทุกคน |
| `Anonymized ID`, เวลาส่ง | **On-chain** | ค่าจริง (ไม่ระบุตัวตน) | ห้ามแก้ | ทุกคน |
| `Document_Hash` (SHA-256 รวม Transcript/เกียรติบัตร/Portfolio) | **On-chain** | **Hash (`bytes32`)** | ห้ามแก้ | ทุกคน |
| **`payoutInfoHash`** (SHA-256 ของธนาคาร+เลขบัญชี+PromptPay+QR) | **On-chain** | **Hash (`bytes32`)** | แก้ได้เฉพาะผ่าน `PayoutChangeLog` + Admin อนุมัติ | ทุกคน (ใช้เทียบจับโกง) |
| `Verification_Status`, `AI_Scores`, `totalScore` | **On-chain** | ค่าจริง | ห้ามลบ (ปรับได้ผ่าน `ScoreOverrideLog` + โหวตกรรมการ) | ทุกคน |
| `AI_Reason_Hash`, `Appeal_Request_Hash`, `Transfer_Slip_Hash` | **On-chain** | **Hash (`bytes32`)** | ห้ามแก้ | ทุกคน |
| `AppealVote[]` (โหวตกรรมการแต่ละคน) & `ScoreOverrideLog[]` | **On-chain** | ค่าจริง (Append-only) | ห้ามลบ/ทับ | ทุกคน (สภานักศึกษาตรวจสอบ) |
| `assignedDonor`, `isWinner`, `disbursed`, `receiptConfirmed` | **On-chain** | ค่าจริง | ปรับตามลำดับสถานะเท่านั้น | ทุกคน |
| `DonorOrg.orgName`, `taxIdHash`, `profileHash`, `status`, `updatedAt` | **On-chain** (`EduGrantV4.sol`) | ชื่อองค์กร (Plain) + Tax ID/Profile (**Hash**) | **ผู้ให้ทุนแก้ได้เอง** ผ่าน `updateDonorProfile()` *(ไม่รีเซ็ต Approved!)* / Admin อนุมัติหรือปฏิเสธ | ทุกคน |
| `CommitteeMember.fullName`, `profileHash`, `status`, `updatedAt` | **On-chain** (`EduGrantV4.sol`) | ชื่อ-ตำแหน่ง (Plain) + Profile (**Hash**) | **กรรมการแก้ได้เอง** ผ่าน `updateCommitteeProfile()` *(ไม่รีเซ็ต Approved!)* / Admin อนุมัติหรือปฏิเสธ | ทุกคน |
| **`Application.profileHash`, `profileUpdatedAt`** | **On-chain** (`EduGrantV4.sol`) | **Hash (`bytes32`) เท่านั้น (Zero PII)** | **นักศึกษาแก้ได้เอง** ผ่าน `updateApplicantProfileHash()` *(ไม่กระทบ `documentHash` หรือคะแนน)* | ทุกคน (ใช้ตรวจว่า DB ไม่ถูกแอบแก้) |
| **ชื่อ-สกุลจริง, รหัสนักศึกษา, คณะ/สาขา, อีเมล, เบอร์โทร** | **Off-chain** (`edugrant.db`: `applications`, `wallet_registry`) | **เข้ารหัส Fernet AES** | นักศึกษาแก้ได้ตลอด (Sync `profileHash` ขึ้น Chain ได้) | นักศึกษา, กรรมการ, **ผู้บริจาค (เฉพาะผู้ได้ทุน + Consent)** |
| **ไฟล์ Transcript, เกียรติบัตร, Portfolio** | **Off-chain** (`storage/uploads/*.enc`) | **เข้ารหัส Fernet AES** | ล็อกตาม `Document_Hash` | นักศึกษา, กรรมการ, ผู้บริจาค (เฉพาะ Consent) |
| **เลขบัญชีธนาคาร, PromptPay, รูป QR Code** | **Off-chain** (`edugrant.db` + `storage/payout_qrs/*.enc`) | **เข้ารหัส Fernet AES** | ต้องส่งคำร้อง + บันทึก `PayoutChangeLog` | นักศึกษา, **ผู้บริจาคที่ถูกจับคู่** *(ผ่าน Hash Check ก่อนแสดง!)* |
| **เลขผู้เสียภาษี (Tax ID), อีเมล HR ของผู้บริจาค** | **Off-chain** (`edugrant.db`) | **เข้ารหัส Fernet AES** | ผู้บริจาคแก้ได้ | Admin (KYB Verification) |
| **ไฟล์สลิปโอนเงินจริง & ข้อมูลที่ AI อ่านได้** | **Off-chain** (`storage/slips/*.enc`) | **เข้ารหัส Fernet AES** | ล็อกตาม `Transfer_Slip_Hash` | ผู้บริจาค, นักศึกษาเจ้าของทุน, Admin |
| **รายงาน AI ฉบับเต็ม & คำชี้แจงอุทธรณ์** | **Off-chain** (`edugrant.db`) | **เข้ารหัส Fernet AES** | ล็อกตาม `AI_Reason_Hash` / `Appeal_Request_Hash` | นักศึกษา, กรรมการ, ผู้บริจาค (เฉพาะ Consent) |
| **Talent Pool Consent (PDPA)** | **Off-chain** (`edugrant.db`) | Boolean (`0/1`) | นักศึกษาถอน/เปิดได้ตลอด | ระบบใช้กรองสิทธิ์แสดงผล |

---

## 2. กลไกป้องกันข้อมูลสำคัญถูกแอบแก้

1. **ป้องกันการแอบแก้เลขบัญชี/QR โอนเงิน (`payoutInfoHash` Check):**
   * ก่อนแสดงเลขบัญชีให้นักลงทุน/ผู้บริจาคโอนตรง ระบบคำนวณ SHA-256 ของข้อมูลบัญชีใน DB ใหม่เทียบกับ `payoutInfoHash` บน **`EduGrantV4.sol`**
   * คำขอเปลี่ยนบัญชีใหม่ถูกเก็บแยกไว้ที่ตาราง `pending_payout_changes` จนกว่า Admin จะกดอนุมัติ (`approvePayoutChange`) หรือปฏิเสธ (`rejectPayoutChange`) — จึงไม่รบกวน Hash ของบัญชีเดิม!
   * ถ้ามีใครแอบแก้แม้แต่ 1 ตัวเลขใน DB → **ระบบบล็อกการแสดงเลขบัญชีและขึ้นแจ้งเตือนสีแดงทันที**
2. **ป้องกันกรรมการคนเดียวล็อกคะแนน (`committeeQuorum`):**
   * การแก้คะแนนอุทธรณ์ (`voteAppealResolution`) ต้องใช้เสียงกรรมการถึง `committeeQuorum` (เช่น **2 ใน 3 คน**), ตรวจคะแนนไม่เกิน `100`, และบันทึกทุกโหวตลง Blockchain
3. **ป้องกันมิจฉาชีพแอบดูข้อมูลนักศึกษา (Donor KYB + PDPA Consent):**
   * บริษัทต้องลงทะเบียนองค์กรและได้รับอนุมัติจาก Admin ก่อน
   * เห็นตัวตน/อีเมล/ผลงาน **เฉพาะผู้ได้ทุนที่กดยินยอม (`talent_pool_consent = true`)** เท่านั้น
4. **ป้องกันการแอบยกระดับสิทธิ์หรือรีเซ็ตสถานะโดยไม่ตั้งใจ (V4):**
   * Backend `/api/donors/update-profile` และ `/api/committees/update-profile` คง `status` เดิมใน DB เสมอ (ห้าม self-approve เอง!) และยึดสถานะ On-chain บน `EduGrantV4.sol` เป็นหลัก
   * On-chain `registerDonor()` / `requestCommittee()` ป้องกันไม่ให้คนที่ `Approved` แล้วเผลอกดรีเซ็ตสถานะกลับเป็น `Pending` (ให้ใช้ `updateDonorProfile()` / `updateCommitteeProfile()` แทน)
