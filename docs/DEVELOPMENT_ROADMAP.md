# แผนและลำดับการพัฒนา (Development Roadmap)

เอกสารนี้แบ่งลำดับการพัฒนา **EduGrant DApp** ออกเป็น 6 ระยะ (Phases) เพื่อให้ทีมพัฒนาสามารถสร้างและทดสอบทีละส่วนได้อย่างเป็นระบบ

---

## Phase 0: เตรียมความพร้อมและโครงสร้างโปรเจกต์ (Setup & Architecture)
* **เป้าหมาย:** เตรียม Git workflow, โครงสร้างโฟลเดอร์ และออกแบบ Data Schema
* **งานที่ต้องทำ:**
  * ตั้งค่า Git Repository (`main`, `dev`, `feat/*`) และ `.gitignore`
  * สรุปโครงสร้างข้อมูล On-chain Structs (`Scholarship`, `Applicant`, `Verification`, `Score`, `Appeal`, `Disbursement`)
  * สรุป API Contract ระหว่าง Frontend ↔ Backend ↔ AI Service ↔ Blockchain
* **ผลลัพธ์:** เอกสารออกแบบระบบ, โครงสร้างโฟลเดอร์หลัก, และ Spec ของ Smart Contract

---

## Phase 1: พัฒนา Smart Contracts (Core Blockchain Layer)
* **โฟลเดอร์:** `contracts/` (แนะนำ Hardhat หรือ Foundry บน EVM / Testnet)
* **งานที่ต้องทำ:**
  1. **ScholarshipRegistry & Criteria:** ฟังก์ชันตั้งค่าทุน ค่าน้ำหนัก (GPA / Awards / Projects) และล็อกเกณฑ์ก่อนเปิดรับสมัคร
  2. **Submission & Hash Lock:** ฟังก์ชันบันทึก `Anonymized ID`, `Document_Hash` และ `Timestamp`
  3. **Verification & Merit Scoring:** ฟังก์ชันอัปเดต `Verification_Status` (`Verified` / `Flagged`), `AI_Scores` และ `AI_Reason_Hash` (จำกัดสิทธิ์เฉพาะ Oracle / Authorized AI Signer)
  4. **Appeal & Score Override:** ฟังก์ชันยื่นอุทธรณ์ (`Appeal_Request_Hash`), บันทึก `Appeal Rejected` และ `Score_Override_Log` แบบ Append-only (ไม่ลบคะแนนเดิม) พร้อม Role-based Access Control สำหรับกรรมการ
  5. **Finalization & Disbursement:** ฟังก์ชันล็อกผลขั้นสุดท้ายหลังหมดเวลาอุทธรณ์ และบันทึก `Transfer_Slip_Hash`
* **การทดสอบ:** เขียน Unit Tests ครอบคลุมทุก State Transition และสิทธิ์การเข้าถึง (Access Control)

---

## Phase 2: พัฒนา Off-chain Storage & Backend API
* **โฟลเดอร์:** `backend/` (แนะนำ Node.js/TypeScript หรือ Python FastAPI)
* **งานที่ต้องทำ:**
  1. ระบบจัดการตัวตนและการสร้าง `Anonymized ID` (แยก PII ออกจากข้อมูล On-chain)
  2. ระบบอัปโหลดไฟล์ (Transcript, เกียรติบัตร, พอร์ตโฟลิโอ), คำนวณ **SHA-256 Hash** และจัดเก็บบน Encrypted DB / IPFS
  3. Bridge / Relayer สำหรับส่ง Transaction หรือสร้าง Payload ให้ผู้ใช้/ระบบเซ็นขึ้น Smart Contract
  4. Mock/Prototype ระบบออกใบรับรองการบริจาคอิเล็กทรอนิกส์ (e-Donation / Smart Receipt) จาก `Transfer_Slip_Hash`

---

## Phase 3: พัฒนา AI Service (Fraud Detection & Merit Scoring)
* **โฟลเดอร์:** `ai-service/` (Python)
* **งานที่ต้องทำ:**
  1. **โมดูลตรวจจับเอกสารปลอม (Fraud Detection):**
     * ตรวจสอบ Image Forensics (เช่น Error Level Analysis / Metadata check บนไฟล์ภาพและ PDF)
     * ตรวจสอบ QR Code / เลขที่อ้างอิงเทียบกับ Mock University/Organizer Database
     * คืนค่าสถานะ `Verified` หรือ `Flagged` พร้อมหลักฐาน
  2. **โมดูลประเมินคะแนนความสามารถ (Merit Scoring & Explainable AI):**
     * สกัดข้อมูลจาก Transcript, เกียรติบัตร, ลิงก์ผลงาน
     * คำนวณคะแนนย่อยตามค่าน้ำหนักที่ดึงมาจาก Smart Contract
     * สร้าง `Explainable AI Report` (JSON/PDF) และคำนวณ `AI_Reason_Hash`

---

## Phase 4: พัฒนา Frontend DApp & Node Dashboards
* **โฟลเดอร์:** `frontend/` (แนะนำ Next.js / React + Ethers.js หรือ Wagmi)
* **งานที่ต้องทำแยกตามบทบาทผู้ใช้ (Role-based Views):**
  1. **Student Portal:** อัปโหลดเอกสาร, ดูสถานะตรวจเอกสาร, ดูคะแนนย่อย + เหตุผลจาก AI, กดยื่นอุทธรณ์
  2. **University / Committee Dashboard:** ตั้งค่ากติกาทุน, ตรวจสอบเคส `Flagged`, พิจารณาอุทธรณ์และเซ็น `Score_Override_Log`
  3. **Donor / Company Dashboard:** ดูความคืบหน้าทุน, บันทึก `Transfer_Slip_Hash`, ดาวน์โหลด Smart Receipt ลดหย่อนภาษี, ดู Talent Pool ของผู้ได้ทุน
  4. **Student Council Audit View:** หน้ารวม Log บน Blockchain สำหรับตรวจสอบความโปร่งใสของคะแนนและการแก้ไขทั้งหมดแบบ Real-time

---

## Phase 5: Integration, End-to-End Testing & Demo Deployment
* **งานที่ต้องทำ:**
  1. ทดสอบ End-to-End ครบทั้ง 7 ขั้นตอน (ตั้งเกณฑ์ → ส่งเอกสารจริง/เอกสารปลอม → AI ตรวจ → ประกาศผล → อุทธรณ์ → ปรับคะแนน → โอนทุน & ออกใบลดหย่อนภาษี)
  2. Deploy Smart Contract บน Testnet (เช่น Sepolia / Polygon Amoy) หรือ Local Node สำหรับนำเสนอ
  3. จัดทำคู่มือการใช้งานและสคริปต์ Demo สำหรับส่งงานรายวิชา `ENG23 3055`

---

## แนวทางการใช้ Git ระหว่างพัฒนา
* แตก Branch จาก `dev` สำหรับแต่ละฟีเจอร์ เช่น `feat/contracts-core`, `feat/ai-fraud-check`, `feat/frontend-appeal`
* ใช้ Commit Message ที่สื่อความหมายชัดเจน เช่น:
  * `docs: add workflow and development roadmap`
  * `feat(contracts): implement appeal and score override log`
  * `feat(ai): add PDF metadata check for certificate verification`
