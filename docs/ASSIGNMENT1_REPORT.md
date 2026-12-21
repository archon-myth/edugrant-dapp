# รายงาน Assignment 1: EduGrant V2 — ระบบคัดกรองและจัดสรรทุนการศึกษาสำหรับนักศึกษาที่มีผลการเรียนดีและผลงานโดดเด่นด้วย AI และ Blockchain

**รายวิชา:** `ENG23 3055 INTRODUCTION TO BLOCKCHAIN TECHNOLOGY (02/2569)`  
**สมาชิกกลุ่ม:**
1. นายจักรพล แสนสี รหัส `B6706845`
2. นายฤกษ์ วรรธนะวงษา รหัส `B6729875`

**Repository:** `https://github.com/archon-myth/edugrant-dapp`  
**Smart Contract (EduGrant V2):** `0x59a2a0f8f32cd6BAE80d9A9d60d681157b81FB06` (Ethereum Hoodi Testnet `560048`, Optimizer `200`)  
*(เวอร์ชัน V1 เดิม: `0x4a165395C92F71587FDb7DFb14d91Fa8e0D5Ff07`)*

---

## 1. ทำไมถึงเลือกใช้ Blockchain ให้กับระบบคัดกรองและจัดสรรทุนการศึกษา?

การจัดสรรทุนการศึกษาแบบ **Merit-Based Scholarship** (ทุนเรียนดีและผลงานโดดเด่น — ตัดข้อมูลการเงินออกทั้งหมด) บนฐานข้อมูลแบบรวมศูนย์ (Centralized Database) มักประสบปัญหาหลัก 4 ด้าน:
1. **ความโปร่งใสและความน่าเชื่อถือ (Trust & Auditability):** ผู้สมัคร ผู้ให้ทุน และสภานักศึกษาไม่สามารถตรวจสอบย้อนหลังได้ว่าคะแนนหรือรายชื่อผู้ได้ทุนถูกแก้ไขแทรกแซง ("เด็กเส้น") หรือไม่
2. **การปลอมแปลงเอกสาร (Document Fraud):** ใบแสดงผลการเรียน (Transcript) และเกียรติบัตรสามารถถูกตัดต่อด้วยโปรแกรมแต่งภาพหรือแก้ไข Metadata ของไฟล์ PDF ได้ หากไม่มีระบบตรวจสอบและลายนิ้วมือข้อมูล (Hash)
3. **การแอบเปลี่ยนเลขบัญชีรับเงิน (Payout Tampering):** หากเก็บเลขบัญชีธนาคารและ PromptPay QR ไว้ในฐานข้อมูลรวมศูนย์อย่างเดียว อาจมีผู้ไม่หวังดีแอบสลับเลขบัญชีปลายทางก่อนผู้ให้ทุนโอนเงินจริง
4. **การจัดการคำร้องอุทธรณ์ (Appeal Transparency):** คำร้องขอทบทวนคะแนนอาจถูกปัดตกเงียบๆ หรือถูกกรรมการคนเดียวล็อกคะแนนได้โดยไม่มีหลักฐานการลงมติ

การนำ **Blockchain** มาใช้ร่วมกับ **AI** ช่วยตอบโจทย์คุณสมบัติหลักทั้ง 3 ด้าน:
* **ทนทานต่อการแก้ไข (Immutability):** เกณฑ์ทุน, ค่า SHA-256 Hash ของเอกสาร, `payoutInfoHash`, คะแนนจาก AI, คำร้องอุทธรณ์, ผลโหวตกรรมการ และหลักฐานการโอนเงิน ถูกเชื่อมโยงด้วย `Previous Hash -> Block Hash`
* **ตรวจสอบได้ (Verifiability):** ทุกฝ่าย (มหาวิทยาลัย, ผู้บริจาค, สภานักศึกษา) สามารถตรวจสอบประวัติคะแนน, `ScoreOverrideLog`, `AppealVote[]` และ `PayoutChangeLog` ได้ตลอดเวลา
* **ข้อมูลน่าเชื่อถือและรักษาความเป็นส่วนตัว (Trust & Privacy / PDPA):** เก็บข้อมูลส่วนบุคคลและไฟล์จริงไว้ใน **Encrypted Off-chain DB** (เข้ารหัสด้วย Fernet AES) และนำเฉพาะ `Anonymized ID` กับค่า SHA-256 Hash ขึ้น Blockchain

---

## 2. การทำงานรวมของระบบ (System Overview — EduGrant V2)

ระบบแบ่งการทำงานออกเป็น **3 ชั้นหลัก** ที่เชื่อมโยงกันครบวงจร:

1. **Off-chain AI & Encrypted Storage (`ai-service/` — Python FastAPI):**
   * **Encrypted Off-chain DB (`storage_db.py`):** เข้ารหัสข้อมูลส่วนบุคคล (PII), เลขบัญชีธนาคาร/PromptPay, Tax ID ผู้ให้ทุน และไฟล์อัปโหลดทั้งหมด (`.enc`) ด้วย **Fernet AES** ใน SQLite (`edugrant.db`)
   * **AI Fraud Detection & Blind Fraud Gate (`verifier.py`):** ตรวจสอบ PDF Metadata, Image EXIF (`Photoshop`, `GIMP`, `Canva` ฯลฯ), ลายนิ้วมือไฟล์ และรหัสอ้างอิง QR Code ก่อนส่งให้ **Gemini Multimodal AI (`gemini-3.5-flash-lite`)** ตรวจเนื้อหาและให้คะแนน พร้อมระบบ **Rule-based Fallback** อัตโนมัติหากเชื่อมต่อ AI ภายนอกไม่ได้
   * **AI Merit Scoring & Slip OCR:** ประเมินคะแนน 3 ด้าน (GPA, Award, Project) พร้อมเหตุผลแบบ **Explainable AI** และสร้าง `AI_Reason_Hash` รวมถึงอ่านข้อมูลสลิปโอนเงิน (`Bank`, `Reference No.`, `Amount`) เพื่อยืนยันยอดโอนและออกใบรับรอง **e-Donation**
   * **Payout Integrity Guard (`payoutInfoHash`):** คำนวณ SHA-256 ของข้อมูลบัญชีและ QR ใหม่เทียบกับ Hash ที่ล็อกไว้บน Blockchain ทุกครั้งก่อนแสดงให้ผู้บริจาคโอนตรง (Direct P2P Payout) — หากมีการแอบแก้ไขแม้แต่ตัวอักษรเดียว ระบบจะบล็อกการโอนและแจ้งเตือนสีแดงทันที
2. **Blockchain Layer (`blockchain_engine.py` + `contracts/EduGrantV2.sol`):**
   * **Custom Blockchain Prototype (`blockchain_engine.py`):** โครงสร้าง Block ครบองค์ประกอบ (`index`, `timestamp`, `previous_hash`, `data`, `consensus_votes`, `block_hash`) เชื่อมโยงด้วย **SHA-256** รองรับ Multi-Party Consensus `3-of-3`, ฟังก์ชัน `Add Block`, `Verify Chain`, `Simulate Tamper` และสถิติรายมหาวิทยาลัย
   * **Ethereum Hoodi Smart Contract (`EduGrantV2.sol`):** รองรับ Role-based Access Control, KYB ผู้บริจาค (`registerDonor` / `approveDonor`), สิทธิ์กรรมการ (`requestCommittee` / `approveCommittee`), กองทุนแบบ Multi-Donor Pool (`pledgeScholarship`), `committeeQuorum` สำหรับโหวตอุทธรณ์ (`voteAppealResolution`), `finalizeScholarship` (จับคู่ผู้ได้ทุน ↔ ผู้ให้ทุนอัตโนมัติ) และ `confirmReceipt`
3. **Frontend Modular DApp (`frontend/`):**
   * พัฒนาแบบ Modular (`config.js`, `wallet.js`, `views-student.js`, `views-admin.js`, `views-donor.js`, `views-audit.js`) พร้อมระบบ **Auto Role-Based Routing** ตามสิทธิ์กระเป๋า MetaMask และหน้า **Assignment 1 Blockchain & Consensus Explorer**

![หน้าแรกของระบบ EduGrant V2 แยกตามบทบาทและแสดงสถิติสาธารณะ](assets/01_home_overview.png)

### ตัวอย่างหน้าจอฝั่งนักศึกษา (Multi-file Upload, Payout Hash Lock & Blind Fraud Gate)

![หน้า Student Portal รองรับการแนบหลายไฟล์และกรอกบัญชีรับเงินพร้อมล็อก payoutInfoHash](assets/05_student_portal.png)

---

## 3. อธิบาย Consensus, การป้องกัน 51% Attack และ Incentive

### 3.1 รูปแบบ Consensus ที่เลือกใช้: Multi-Party Stakeholder Consensus (`3-of-3 Quorum`)
* **จุดประสงค์ของ Consensus:** เพื่อให้ทุกฝ่ายที่มีส่วนได้ส่วนเสียในระบบทุนเห็นพ้องต้องกันก่อนนำ Block ใหม่เข้าสู่ Blockchain (ยืนยันว่าเกณฑ์ทุน, `Document_Hash`, คะแนนจาก AI, การปรับคะแนนอุทธรณ์ และหลักฐานการโอนทุน ถูกต้องตรงกัน)
* **สิ่งที่นำมาใช้ในระบบ (Role-Weighted Governance):** แทนที่จะใช้แค่กำลังประมวลผล (PoW) ระบบใช้สิทธิ์การลงคะแนนของ **3 กลุ่ม Node หลัก** ที่เป็นเจ้าของบทบาทจริงในกระบวนการจัดสรรทุน:
  1. `University Node` (มหาวิทยาลัย / ฝ่ายวิชาการ)
  2. `Donor Node` (มูลนิธิ / บริษัทเอกชนผู้ให้ทุน)
  3. `Student Council Node` (สภานักศึกษา / ตัวแทนนักศึกษา)
* นอกจากนี้ในระดับ Smart Contract **`EduGrantV2.sol`** ยังใช้ **`committeeQuorum`** เพื่อบังคับให้การแก้ไขคะแนนอุทธรณ์ต้องผ่านการโหวตจากกรรมการหลายคน ไม่ให้คนใดคนหนึ่งแก้คะแนนได้โดยพลการ

### 3.2 การป้องกัน 51% Attack
* หากใช้การนับจำนวน Node แบบธรรมดา ฝ่ายใดฝ่ายหนึ่งอาจสร้าง Node จำลองจำนวนมาก (**Sybil Attack**) เพื่อให้ได้เสียงเกิน 51% แล้วแก้ไขคะแนนหรือล็อกผลผู้ได้ทุนตามใจชอบ
* ระบบจึงออกแบบให้ **แยกสิทธิ์การโหวตตามบทบาท (Role-Separated Quorum `3-of-3`)**: แม้ฝ่ายใดฝ่ายหนึ่งจะเพิ่ม Node เป็น 100 เครื่อง ก็ยังถูกนับเป็นเพียง 1 กลุ่มบทบาท หากขาดเสียงเห็นชอบจากฝ่ายใดฝ่ายหนึ่ง (เช่น ขาดเสียงจาก `Student Council Node`) ระบบจะ **ปฏิเสธการเพิ่ม Block ทันที (`400 Consensus failed`)**

### 3.3 Incentive ในระบบ (ผลประโยชน์ของแต่ละ Node)

| ฝ่ายที่เข้าร่วม (Node) | แรงจูงใจและผลประโยชน์ที่ได้รับ |
| :--- | :--- |
| **ผู้บริจาค / บริษัทเอกชน (`Donor Node`)** | 1. ได้รับใบรับรองลดหย่อนภาษีอิเล็กทรอนิกส์ (**e-Donation Smart Receipt**) จาก `Transfer_Slip_Hash` อัตโนมัติ<br>2. ได้สิทธิ์เข้าถึง **Talent Pool** ของผู้ได้ทุน (ที่ยินยอมตาม PDPA) เพื่อชวนฝึกงานหรือรับเข้าทำงาน |
| **มหาวิทยาลัย (`University Node`)** | 1. ลดต้นทุนและภาระงานเจ้าหน้าที่ในการคัดกรองเอกสารปลอมด้วย AI<br>2. ได้หลักฐานธรรมาภิบาลที่ตรวจสอบได้จริงสำหรับรายงาน KPI ต่อกระทรวง อว. และหน่วยงานจัดอันดับ |
| **สภานักศึกษา (`Student Council Node`)** | ได้ **อำนาจตรวจสอบถ่วงดุล (Audit Power)** สามารถดูคะแนน สถิติ โหวตกรรมการ และประวัติการแก้ไขคะแนนย้อนหลังได้ทั้งหมด ป้องกันการล็อกผลทุน |

---

## 4. ผลการทำงานของตัวอย่างจาก Code (6 Blocks, Consensus & Tamper Detection)

### 4.1 โครงสร้าง Block ที่เชื่อมต่อกัน (6 Blocks: `#0` ถึง `#5`)
จากการรันแท็บ **Blockchain & Consensus (Assignment 1)** และกด **สร้างตัวอย่าง 6 Blocks (Seed Demo)** ระบบสร้าง Block เชื่อมต่อกันด้วย `SHA-256` ดังนี้ *(ค่าตัวอย่างจริงจากรอบบันทึกภาพหน้าจอ `assets/02_assignment1_chain_valid.png` — เมื่อกด Seed ใหม่ทุกครั้ง Timestamp และ Hash จะถูกคำนวณใหม่)*:

| Block | Action (`data.action`) | Timestamp (UTC) | Previous Hash (ย่อ) | Block Hash (SHA-256) |
| :---: | :--- | :--- | :--- | :--- |
| **#0** | `GENESIS_BLOCK` | `2026-12-20T12:53:33.692721` | `00000000...00000000` | `3c81b4ae7c6a4a901749aa1d6cb0855e66af92aaf3637f91ec3d71cc9c661c11` |
| **#1** | `CRITERIA_LOCKED` (GPA 40%, Award 40%, Project 20%) | `2026-12-20T12:53:33.693998` | `3c81b4ae...c9c661c11` | `6bb7da27776d4c4e1e4f5c1857af43393f8465d3008999c0c7f907b9d4b6440c` |
| **#2** | `DOCUMENT_SUBMITTED` (`STU-2026-001` SHA-256) | `2026-12-20T12:53:33.694456` | `6bb7da27...d4b6440c` | `67c25f5bbaf04370170b6e9e831d08eacb4d7fdc6ac28f984dd768dc16e98f60` |
| **#3** | `AI_FRAUD_AND_MERIT_SCORED` (`Verified`, Score `89`) | `2026-12-20T12:53:33.694886` | `67c25f5b...16e98f60` | `295ea38a5f714b597f10c127bdb1bdde993dd01967fb9f48971ef0433e9ce629` |
| **#4** | `APPEAL_AND_OVERRIDE_LOG` (`89 -> 93`) | `2026-12-20T12:53:33.696521` | `295ea38a...3e9ce629` | `e63d73ac2da819e6b4de518c772483b9cc4879b05d0c0fa46781dc1733c3f293` |
| **#5** | `DISBURSEMENT_AND_EDONATION` (โอนทุน & e-Donation) | `2026-12-20T12:53:33.697494` | `e63d73ac...733c3f293` | `fdcde0b10d960c2520d9b1dab2bf9a996050fdb1f8a81cb78e628aa7035358e5` |

![ผลลัพธ์ Custom Blockchain 6 Blocks สถานะ CHAIN VALID และสถิติรายมหาวิทยาลัย](assets/02_assignment1_chain_valid.png)

### 4.2 การทดสอบปฏิเสธ Consensus (ป้องกัน 51% Attack)
เมื่อทดลองเพิ่ม Block `UNAUTHORIZED_OVERRIDE` โดยติ๊กให้เฉพาะ `University Node` และ `Donor Node` เห็นชอบ (เอา `Student Council Node` ออก → ได้เสียงเพียง `2/3`): ระบบปฏิเสธทันทีพร้อมข้อความ **`Consensus Rejected: Consensus failed (2/3 roles approved). All 3 stakeholder nodes must agree to prevent unilateral 51% control.`**

![ผลทดสอบปฏิเสธการเพิ่ม Block เมื่อขาดเสียงจาก Student Council Node (2/3)](assets/04_assignment1_consensus_rejected.png)

### 4.3 การทดสอบ Data Verification & Tamper Detection
* **กรณีปกติ:** กด `Verify Chain` → คำนวณ SHA-256 ใหม่ทุก Block และตรวจความต่อเนื่องของ `previous_hash` → แสดง **`CHAIN VALID: ตรวจสอบ 6 Blocks แล้ว ไม่พบการแก้ไขข้อมูลย้อนหลัง`**
* **กรณีจำลองการแก้ไขข้อมูล (Tamper):** กด `Simulate Tamper` แก้ไขข้อมูลใน **Block `#2`** → ระบบตรวจพบทันทีว่า `Block Hash mismatch` ที่ Block `#2` แสดงแถบแจ้งเตือนสีแดง **`TAMPER DETECTED!`** และไฮไลต์กรอบแดงรอบ Block `#2`

![ผลทดสอบ Tamper Detection ตรวจพบการแก้ไขข้อมูลย้อนหลังที่ Block #2](assets/03_assignment1_tamper_detected.png)

---

## 5. สรุปผลการทดสอบ End-to-End (Backend API, AI และไฟล์ทดสอบทั้ง 8 ไฟล์)

| กรณีทดสอบ | ไฟล์ / Endpoint | ผลที่เกิดขึ้นจริง | สถานะ |
| :--- | :--- | :--- | :---: |
| เอกสารแท้ + Portfolio + QR (`STU-001`) | `01_transcript_valid_STU001.pdf`, `08_portfolio_valid_STU001.pdf`, `06_promptpay_qr_STU001.png` → `/api/evaluate` | `Verified`, รวม Hash 2 ไฟล์สำเร็จ, `gemini-3.5-flash-lite` ตรวจ PDF ตรงตามเกรดจริง (`96/100/60`), ถอดรหัสไฟล์ `.enc` ตรงต้นฉบับ 100% | ผ่าน |
| เกียรติบัตรแท้ + QR (`STU-002`) | `02_certificate_valid_STU002.png`, `07_promptpay_qr_STU002.png` → `/api/evaluate` | `Verified`, สร้าง `payoutInfoHash` สำเร็จ | ผ่าน |
| PDF ตัดต่อปลอม (`Photoshop` + `FAKE-999`) | `03_certificate_edited_FAKE.pdf` → `/api/evaluate` | `Flagged` (พบ Metadata `photoshop` + ชื่อไฟล์ต้องสงสัย + QR ไม่อยู่ในทะเบียน) | ผ่าน |
| PNG ตัดต่อปลอม (`GIMP`) | `04_certificate_edited_FAKE.png` → `/api/evaluate` | `Flagged` (พบ EXIF `gimp` + ชื่อไฟล์ต้องสงสัย) | ผ่าน |
| OCR สลิปโอนเงิน + ออก e-Donation | `05_transfer_slip_sample.png` → `/api/disbursement/slip`, `/api/edonation/receipt` | `gemini-3.5-flash-lite` อ่าน `KBANK`, ยอด `50,000 THB`, Ref `KB202612201820001`, `amount_matched: true`, ออกใบเสร็จ e-Donation สำเร็จ | ผ่าน |
| ตรวจแอบแก้เลขบัญชี (`payoutInfoHash`) | `/api/payout/{id}` + `/tamper-test` | ก่อนแก้: `integrity_verified: true` → หลังแอบแก้เป็น `999-9-99999-9`: `integrity_verified: false` (บล็อกการโอนทันที) | ผ่าน |
| Onboarding & KYB Flow | `/api/auth/register-student`, `/api/donors/register`, `/api/committees/register` | ลงทะเบียนและอนุมัติเปลี่ยนสถานะเป็น `Approved` / `Active` และ Route บทบาทอัตโนมัติ | ผ่าน |
| Smart Contract Deployment | Ethereum Hoodi `560048` (`0x59a2a0f8...81FB06`) | ยืนยัน Bytecode ออนไลน์จริง (`14,567 bytes`) | ผ่าน |
