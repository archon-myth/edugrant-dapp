# รายงาน Assignment 1: EduGrant — ระบบคัดกรองและจัดสรรทุนการศึกษาสำหรับนักศึกษาที่มีผลการเรียนดีและผลงานโดดเด่นด้วย AI และ Blockchain

**รายวิชา:** `ENG23 3055 INTRODUCTION TO BLOCKCHAIN TECHNOLOGY (02/2569)`  
**สมาชิกกลุ่ม:**
1. นายจักรพล แสนสี รหัส `B6706845`
2. นายฤกษ์ วรรธนะวงษา รหัส `B6729875`

---

## 1. ทำไมถึงเลือกใช้ Blockchain ให้กับระบบคัดกรองและจัดสรรทุนการศึกษา?

การจัดสรรทุนการศึกษาแบบ **Merit-Based Scholarship** (ทุนเรียนดีและผลงานโดดเด่น) บนฐานข้อมูลแบบรวมศูนย์ (Centralized Database) มักประสบปัญหา 3 ด้าน:
1. **ความโปร่งใสและความน่าเชื่อถือ (Trust & Auditability):** ผู้สมัครและผู้บริจาคไม่สามารถตรวจสอบย้อนหลังได้ว่าคะแนนหรือรายชื่อผู้ได้ทุนถูกแก้ไขแทรกแซง ("เด็กเส้น") หรือไม่
2. **การปลอมแปลงเอกสาร (Document Fraud):** ใบเกรด (Transcript) และเกียรติบัตรสามารถถูกตัดต่อแก้ไขได้ หากไม่มีลายนิ้วมือข้อมูล (Hash) และระบบตรวจสอบ
3. **การจัดการคำร้องอุทธรณ์ (Appeal Transparency):** คำร้องขอทบทวนคะแนนอาจถูกปัดตกเงียบๆ โดยไม่มีหลักฐานการพิจารณา

การนำ **Blockchain** มาใช้ร่วมกับ **AI** ช่วยให้:
* **ทนทานต่อการแก้ไข (Immutability):** เกณฑ์ทุน, ค่า SHA-256 Hash ของเอกสาร, คะแนนจาก AI, คำร้องอุทธรณ์ และหลักฐานการโอนเงิน ถูกเชื่อมโยงด้วย `Previous Hash -> Block Hash`
* **ตรวจสอบได้ (Verifiability):** ทุกฝ่าย (มหาวิทยาลัย, ผู้บริจาค, สภานักศึกษา) สามารถตรวจสอบประวัติคะแนนและการปรับแก้ (`Score_Override_Log`) ได้ตลอดเวลา
* **รักษาความเป็นส่วนตัว (Privacy):** เก็บไฟล์จริงและข้อมูลส่วนบุคคลไว้แบบ **Encrypted Off-chain DB** (เข้ารหัสด้วย Fernet AES) และนำเฉพาะ `Anonymized ID` กับค่า Hash ขึ้น Blockchain

---

## 2. การทำงานรวมของระบบ (System Overview)

ระบบแบ่งการทำงานเป็น 2 ชั้นหลัก:
1. **Off-chain AI & Encrypted Storage (`ai-service/`):**
   * รับไฟล์ Transcript / เกียรติบัตร → เข้ารหัสไฟล์ (`.enc`) เก็บใน `storage/uploads/` และบันทึกข้อมูลลง Encrypted SQLite (`edugrant.db`)
   * **AI Fraud Detection:** ตรวจ PDF Metadata, Image EXIF, รหัสอ้างอิง QR Code และตรวจสอบเนื้อหาด้วย Gemini Multimodal AI → คืนสถานะ `Verified` หรือ `Flagged`
   * **AI Merit Scoring:** คำนวณคะแนนย่อย 3 ด้าน (GPA, Award, Project) พร้อมเหตุผล (`Explainable AI Report`) และแปลงเป็น `AI_Reason_Hash`
2. **Blockchain Layer (`blockchain_engine.py` + `EduGrant.sol`):**
   * เก็บโครงสร้าง Block (`Block Index`, `Time`, `Previous Hash`, `Data / Transactions`, `Consensus Votes`, `Block Hash`) ด้วย **SHA-256**
   * รองรับทั้ง Custom Blockchain Prototype (แสดงผล 5+ Blocks, Consensus, Data Verification และสถิติรายสถาบันใน UI) และ Smart Contract บน `Ethereum Hoodi`

---

## 3. อธิบาย Consensus, การป้องกัน 51% Attack และ Incentive

### 3.1 รูปแบบ Consensus ที่เลือกใช้: Multi-Party Stakeholder Consensus (3-of-3 Quorum)
* **จุดประสงค์ของ Consensus:** เพื่อให้ทุกฝ่ายที่มีส่วนได้ส่วนเสียเห็นพ้องตรงกันก่อนนำ Block ใหม่เข้าสู่ Blockchain (ยืนยันว่ากติกาทุน, คะแนนจาก AI, การปรับคะแนนอุทธรณ์ และหลักฐานการโอนทุน ถูกต้องตรงกัน)
* **สิ่งที่นำมาใช้ในระบบ:** ใช้สิทธิ์การลงคะแนนของ **3 กลุ่ม Node หลัก** ที่เกี่ยวข้องโดยตรงกับระบบทุน:
  1. `University Node` (ฝ่ายวิชาการ / กิจการนักศึกษา)
  2. `Donor Node` (มูลนิธิ / บริษัทเอกชนผู้ให้ทุน)
  3. `Student Council Node` (สภานักศึกษา / ตัวแทนนักศึกษา)

### 3.2 การป้องกัน 51% Attack
* หากใช้การนับจำนวน Node แบบธรรมดา ฝ่ายใดฝ่ายหนึ่งอาจสร้าง Node จำลองจำนวนมาก (Sybil Attack) เพื่อให้ได้เสียงเกิน 51% แล้วแก้ไขคะแนนตามใจชอบ
* ระบบจึงออกแบบให้ **แยกสิทธิ์การโหวตตามบทบาท (Role-Separated Quorum 3-of-3)** แม้ฝ่ายใดฝ่ายหนึ่งจะเปิด Node เพิ่มเป็น 100 เครื่อง ก็ยังนับเป็นเพียง 1 กลุ่มบทบาท หากขาดความเห็นพ้องจากอีก 2 ฝ่าย (เช่น ขาดเสียงของ `Student Council Node`) Block ใหม่จะถูกปฏิเสธทันที

### 3.3 Incentive ในระบบ (ผลประโยชน์ของแต่ละ Node)
* **ผู้บริจาค / บริษัทเอกชน:** ได้รับ **e-Donation Smart Receipt** จาก `Transfer_Slip_Hash` เพื่อลดหย่อนภาษีอัตโนมัติ และได้สิทธิ์เข้าถึง **Talent Pool** ของผู้ได้ทุนเพื่อชวนฝึกงาน/ทำงาน
* **มหาวิทยาลัย:** ลดต้นทุนและภาระงานคัดกรองเอกสารปลอมด้วย AI และได้ข้อมูลธรรมาภิบาลที่ตรวจสอบได้จริงสำหรับรายงาน KPI ต่อกระทรวง อว.
* **สภานักศึกษา:** ได้ **อำนาจตรวจสอบถ่วงดุล (Audit Power)** เห็นคะแนนและประวัติการแก้ไขย้อนหลังทั้งหมด ป้องกันการล็อกผลทุน

---

## 4. ผลการทำงานของตัวอย่างจาก Code (อย่างน้อย 5 Blocks)

จากการรันระบบผ่านแท็บ **5. Blockchain & Consensus (Assignment 1)** และกด **Seed Demo** ระบบสร้าง Block เชื่อมต่อกัน 6 Blocks (`#0` ถึง `#5`) ดังนี้:

| Block Index | Action / Data | Previous Hash | Block Hash (SHA-256) |
| :--- | :--- | :--- | :--- |
| **#0** | `GENESIS_BLOCK` (เริ่มต้นระบบ EduGrant) | `0000...0000` | `Hash(0)` |
| **#1** | `CRITERIA_LOCKED` (ล็อกเกณฑ์ GPA 40%, Award 40%, Project 20%) | `Hash(0)` | `Hash(1)` |
| **#2** | `DOCUMENT_SUBMITTED` (`STU-2026-001` ส่ง Hash เอกสาร) | `Hash(1)` | `Hash(2)` |
| **#3** | `AI_FRAUD_AND_MERIT_SCORED` (`Verified`, คะแนนรวม `89/100`) | `Hash(2)` | `Hash(3)` |
| **#4** | `APPEAL_AND_OVERRIDE_LOG` (กรรมการปรับคะแนน `89 -> 93`) | `Hash(3)` | `Hash(4)` |
| **#5** | `DISBURSEMENT_AND_EDONATION` (โอนทุน & ออก e-Donation) | `Hash(4)` | `Hash(5)` |

### การทดสอบ Data Verification
* **กรณีปกติ:** กด `Verify Chain` → ระบบคำนวณ SHA-256 ใหม่ทุก Block และเทียบ `previous_hash` → แสดงผล **`CHAIN VALID`**
* **กรณีจำลองการแก้ไขข้อมูล (Tamper):** กด `Simulate Tamper` เพื่อแอบแก้ข้อมูลใน Block `#2` แล้วกด `Verify Chain` → ระบบตรวจพบทันทีว่า `Block Hash mismatch` ที่ Block `#2` และแจ้งเตือน **`TAMPER DETECTED!`**

*(หมายเหตุ: นำภาพหน้าจอจากแท็บ 5 ของหน้าเว็บมาแนบประกอบในส่วนนี้ก่อนส่ง)*
