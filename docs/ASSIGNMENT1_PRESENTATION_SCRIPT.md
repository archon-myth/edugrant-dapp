# สคริปต์นำเสนอ Assignment 1 + คำถาม-คำตอบ (Q&A) — EduGrant V4

**รายวิชา:** `ENG23 3055 INTRODUCTION TO BLOCKCHAIN TECHNOLOGY (02/2569)`  
**ผู้นำเสนอ (2 คน):**
* **คนพูด A:** นายจักรพล แสนสี (`B6706845`) — เปิดเรื่อง, ปัญหา & ความสำคัญ Blockchain, Live Demo Smart Contract / UI
* **คนพูด B:** นายฤกษ์ วรรธนะวงษา (`B6729875`) — สถาปัตยกรรม Hybrid AI+Blockchain, Consensus & 51% Attack & Incentive, Live Demo Assignment 1 Chain

**เวลานำเสนอแนะนำ:** **6–8 นาที** (แบ่งเวลาให้ตรงน้ำหนักคะแนนในเกณฑ์ประเมิน)

| หัวข้อ | คะแนนตามเกณฑ์ | เวลาแนะนำ |
| :--- | :---: | :---: |
| 1. ความสำคัญในการนำ Blockchain มาใช้ (Problem + Why Blockchain) | **3 คะแนน** | 2.0 นาที |
| 2. สถาปัตยกรรมรวม (AI + Encrypted Off-chain + On-chain Hash) | — | 1.0 นาที |
| 3. Consensus, การป้องกัน 51% Attack และ Incentive | **2 คะแนน** | 2.0 นาที |
| 4. Live Demo (Custom Chain 6 Blocks, Reject 2/3, Tamper Detection, Stats) | **3 คะแนน** | 2.0–3.0 นาที |

---

## บทพูดนำเสนอทีละช่วง

### ช่วงที่ 1: เปิดเรื่อง + ทำไมต้องใช้ Blockchain (คนพูด A — 2 นาที | **3 คะแนน**)
> "สวัสดีครับอาจารย์และเพื่อนๆ พวกเรากลุ่ม EduGrant ขอนำเสนอระบบคัดกรองและจัดสรรทุนการศึกษาสำหรับ **นักศึกษาเรียนดีและมีผลงานโดดเด่น (Merit-Based Scholarship)** ที่ผสาน **AI และ Blockchain** ครับ
>
> ลองนึกภาพระบบทุนการศึกษาแบบเดิมที่เก็บข้อมูลไว้ใน **ฐานข้อมูลรวมศูนย์ (Centralized Database)** มักเจอปัญหาความน่าเชื่อถือ 4 เรื่องใหญ่ๆ:
> 1. **เด็กเส้น / ล็อกผลทุน** — ผู้สมัครกับผู้บริจาคไม่รู้เลยว่าหลังบ้านแอบแก้คะแนนหรือเปล่า
> 2. **เอกสารปลอม** — ใบเกรดหรือเกียรติบัตรถูกตัดต่อด้วย Photoshop/GIMP ได้ง่าย
> 3. **แอบสลับเลขบัญชีรับเงิน** — ถ้ามีใครแก้เลขบัญชีใน DB ก่อนผู้ให้ทุนโอน เงินทุนก็ไปผิดคน
> 4. **อุทธรณ์เงียบ** — นักศึกษายื่นทบทวนคะแนนแล้วอาจถูกปัดตกโดยไม่มีหลักฐาน
>
> พวกเราเลยเลือกใช้ **Blockchain** เพื่อให้ได้คุณสมบัติครบทั้ง 3 ข้อครับ:
> - **Immutability:** ล็อกเกณฑ์ทุน, Hash เอกสาร, Hash เลขบัญชี (`payoutInfoHash`), คะแนน AI และประวัติอุทธรณ์ เชื่อมกันเป็นสายโซ่ SHA-256
> - **Verifiability:** ทุกฝ่ายตรวจสอบประวัติการแก้ไขคะแนน (`ScoreOverrideLog`) และผลโหวตกรรมการได้ตลอดเวลา
> - **Trust & Privacy (PDPA):** เราไม่เอาชื่อ-สกุลจริงหรือไฟล์เกียรติบัตรขึ้น Chain เพราะเป็นข้อมูลส่วนบุคคล แต่เข้ารหัสไว้ใน **Encrypted Off-chain DB (Fernet AES)** แล้วส่งเฉพาะ `Anonymized ID` กับค่า **SHA-256 Hash** ขึ้น Blockchain ครับ"

---

### ช่วงที่ 2: ภาพรวมสถาปัตยกรรม EduGrant V4 (คนพูด B — 1 นาที)
> "ระบบของเรามี 3 ชั้นครับ
> - **ชั้นแรก Backend (`ai-service/` — Python FastAPI):** รับเอกสารมาเข้ารหัส `.enc` ด้วย Fernet AES แล้วผ่านด่าน **Blind Fraud Gate** ตรวจ Metadata PDF, EXIF ภาพ, QR Code และใช้ **Gemini Multimodal AI (`gemini-3.5-flash-lite`)** ตรวจเนื้อหาและให้คะแนนพร้อมเหตุผล (มี Rule-based Fallback อัตโนมัติหาก AI ล่ม) รวมถึง OCR สลิปโอนเงิน
> - **ชั้นที่สอง Blockchain:** มีทั้ง **Custom Blockchain Prototype (`blockchain_engine.py`)** สำหรับ Assignment 1 ที่แสดงครบ 6 Blocks, SHA-256, Consensus 3 ฝ่าย และการจับ Tamper และ **Smart Contract จริง (`EduGrantV4.sol`)** บน Ethereum Hoodi (`560048`) ที่จัดการ KYB ผู้ให้ทุน, Multi-Donor Pool, แก้โปรไฟล์ทั้ง 3 บทบาทโดยไม่เสียสิทธิ์ Approved และ `committeeQuorum` สำหรับโหวตอุทธรณ์
> - **ชั้นที่สาม Frontend Web UI:** แยกหน้าตาตามบทบาทของกระเป๋า MetaMask อัตโนมัติ มีครบ 3 บทบาทหลัก คือ **นักศึกษา**, **สถาบัน/กรรมการ**, และ **ผู้ให้ทุน** พร้อมหน้า **ตรวจสอบ & Log** และแท็บ **จำลอง Chain (Assignment 1)** ครับ"

---

### ช่วงที่ 3: Consensus, การป้องกัน 51% Attack และ Incentive (คนพูด B — 2 นาที | **2 คะแนน**)
> "จุดสำคัญที่สุดของ Assignment 1 คือ **ทำไมต้องเชื่อ Consensus ที่เราออกแบบ?**
>
> ในระบบทุนการศึกษา เราไม่ต้องการให้ใครเอาการ์ดจอมาขุดแข่งกัน (PoW) เพราะเปลืองพลังงานและไม่เกี่ยวกับความถูกต้องของทุน สิ่งสำคัญจริง ๆ ของบริการนี้คือ **'อำนาจของ 3 กลุ่มผู้มีส่วนได้ส่วนเสีย'** เราจึงเลือก **Multi-Party Stakeholder Consensus (3-of-3 Quorum)** ครับ:
> 1. **`University Node`** — สถาบัน / กรรมการ
> 2. **`Donor Node`** — มูลนิธิ / บริษัทผู้ให้ทุน
> 3. **`Student Node`** — นักศึกษา (ผู้สมัคร)
>
> **ป้องกัน 51% Attack อย่างไร?**  
> ถ้าเราใช้วิธีนับจำนวนเครื่องเฉยๆ ฝ่ายใดฝ่ายหนึ่งอาจทำ Sybil Attack เปิด Node ปลอม 100 เครื่องให้เสียงเกิน 51% แล้วแก้คะแนนเองได้ แต่การออกแบบของเรา **แยกสิทธิ์โหวตตามบทบาท (Role-Separated Quorum)** ต่อให้สถาบันเปิด Node 100 เครื่อง ก็ยังนับเป็นแค่ 1 เสียง! ถ้าขาดเสียงเห็นชอบจาก **`Student Node`** แม้เพียงฝ่ายเดียว **Block ใหม่จะถูกปฏิเสธทันที**
>
> **แล้วทำไมทั้ง 3 ฝ่ายถึงยอมเข้าร่วมและดูแล Node? (Incentive)**
> - **ผู้ให้ทุน:** ได้ใบเสร็จลดหย่อนภาษี **e-Donation** อัตโนมัติจาก `Transfer_Slip_Hash` และได้เข้าถึง **Talent Pool** ผู้ได้ทุนที่ยินยอม (PDPA) เพื่อชวนฝึกงาน/รับเข้าทำงาน
> - **สถาบัน / กรรมการ:** ลดภาระงานคัดกรองเอกสารปลอมด้วย AI และได้หลักฐานความโปร่งใสสำหรับรายงาน KPI ต่อ อว.
> - **นักศึกษา:** มั่นใจได้ว่าการคัดเลือกโปร่งใส ไม่มีเด็กเส้น ตรวจสอบคะแนน ยื่นอุทธรณ์ และยืนยันการรับเงินทุนบน Chain ได้ตลอดครับ"

---

### ช่วงที่ 4: ลำดับการ Demo สดบนหน้าเว็บ (คนพูด A + B — 2–3 นาที | **3 คะแนน**)
*(เปิด `http://127.0.0.1:5500/` และมั่นใจว่า `uvicorn` รันที่พอร์ต `8000` แล้ว)*

1. **เปิดหน้าแรก (`Home Overview`):** ชี้ให้ดู 5 การ์ดบทบาทและสถิติสาธารณะที่ดึงมาจาก Encrypted Off-chain DB
2. **กดเข้าแท็บ `Assignment 1` (`Blockchain & Consensus`):**
   * ชี้ให้ดู **6 Blocks (`#0`–`#5`)** ที่เชื่อมด้วย `Previous Hash -> Block Hash` (SHA-256)
   * ชี้ให้ดูสถานะ **`CHAIN VALID`** และ **สถิติรายมหาวิทยาลัย (`SUT: 6 Blocks / 1 ผู้สมัคร`)**
3. **โชว์ป้องกัน 51% Attack (Add Block Reject 2/3):**
   * พิมพ์ Action: `UNAUTHORIZED_OVERRIDE`, เอาติ๊กถูก **`Student Node`** ออก (เหลือแค่ University + Donor = 2/3)
   * กด **`+ โหวต Consensus & เพิ่ม Block`** → โชว์แถบแดง **`Consensus Rejected (2/3 roles approved)`**
4. **โชว์ Tamper Detection (Data Verification):**
   * ช่อง `Block Index` = `2`, กด **`ทดลองแอบแก้ Block (Simulate Tamper)`**
   * ชี้ให้ดูแถบแดง **`TAMPER DETECTED!`** และกรอบสีแดงที่ **Block `#2`** (Hash ไม่ตรงกับข้อมูลที่ถูกแก้!)
5. **กด `สร้างตัวอย่าง 6 Blocks (Seed Demo)`** เพื่อคืนค่า Chain กลับเป็น `CHAIN VALID` ให้เรียบร้อย

---

## รวมคำถามที่อาจารย์มักถาม (Q&A)

**Q1: ทำไมต้องมีทั้ง Custom Python Blockchain และ Smart Contract บน Ethereum Hoodi?**
> **A:** Custom Chain (`blockchain_engine.py`) สร้างขึ้นเพื่อสาธิตกลไกพื้นฐานตามโจทย์ Assignment 1 ให้เห็นชัดๆ ทั้งโครงสร้าง Block (`index`, `timestamp`, `previous_hash`, `data`, `consensus_votes`, `block_hash`), SHA-256, 3-of-3 Consensus และ Tamper Detection ส่วน **`EduGrantV4.sol`** บน Ethereum Hoodi (`560048`) คือชั้นใช้งานจริงแบบ Decentralized ที่บังคับสิทธิ์ด้วยกระเป๋า MetaMask, รองรับแก้ไขโปรไฟล์ 3 บทบาทโดยไม่เสียสิทธิ์ Approved, เก็บ Log แบบ Append-only และใช้งาน `committeeQuorum` บน Public Testnet

**Q2: ในระบบจริง ถ้า 2 ฝ่าย (เช่น มหาวิทยาลัยกับผู้บริจาค) สมรู้ร่วมคิดกัน (Collusion) จะเกิดอะไรขึ้น?**
> **A:** เพราะเราบังคับ **3-of-3 Quorum** ใน Custom Chain หากขาด `Student Node` ก็เพิ่ม Block ไม่ได้ครับ แต่ถ้ามองในมุม Availability (ถ้าฝ่ายใดฝ่ายหนึ่งล่มหรือดื้อไม่ยอมโหวต) ในระบบจริงระยะถัดไปสามารถขยายเป็น **Weighted Quorum + Timeout Escalation** หรือ **2-of-3 เฉพาะธุรกรรมทั่วไป แต่ 3-of-3 สำหรับการแก้คะแนน (`ScoreOverride`)** ได้ครับ

**Q3: ถ้ามีคนแอบแก้ไฟล์หรือแก้เลขบัญชีใน SQLite (`edugrant.db`) โดยตรง Blockchain ช่วยจับได้ไหม?**
> **A:** จับได้ทันทีครับ เพราะตอนนักศึกษาสมัคร เราคำนวณ SHA-256 ของทั้งเอกสาร (`documentHash`) และข้อมูลบัญชี+QR (`payoutInfoHash`) ส่งไปล็อกไว้บน Smart Contract ทุกครั้งที่ผู้ให้ทุนกดดูเลขบัญชี ระบบจะคำนวณ SHA-256 ใหม่เทียบกับ On-chain Hash — ถ้าต่างกันแม้แต่ตัวอักษรเดียว ระบบขึ้นแจ้งเตือนสีแดงและ **บล็อกไม่ให้แสดงเลขบัญชี** ทันที

**Q4: การนำข้อมูลขึ้น Blockchain ไม่ผิด PDPA เหรอ?**
> **A:** ไม่ผิดครับ เพราะไม่มี PII (ชื่อ-สกุล, รหัสนักศึกษา, อีเมล, เบอร์โทร, เลขบัญชี, ไฟล์เอกสาร) อยู่บน Blockchain เลย เราเก็บไว้ใน **Encrypted Off-chain DB** ที่เข้ารหัสด้วย **Fernet AES** ทั้งฐานข้อมูลและไฟล์ `.enc` บน Blockchain เก็บเฉพาะ `Anonymized ID` (เช่น `STU-2026-001`) และค่า SHA-256 Hash และฝั่ง Talent Pool ต้องมี `talent_pool_consent = true` จากนักศึกษาก่อนผู้บริจาคจะเห็นตัวตนครับ

**Q5: ถ้า Gemini AI ภายนอกล่มหรือ API Key หมดอายุ ระบบจะหยุดทำงานไหม?**
> **A:** ไม่หยุดครับ ใน `verifier.py` เรามี **Automatic Fallback** ถ้าเรียก Gemini (`gemini-3.5-flash-lite`) ไม่สำเร็จ ระบบจะสลับมาใช้ **Rule-based Scoring Engine** พร้อมบันทึกเหตุผลลงรายงาน AI เพื่อไม่ให้กระทบขั้นตอนการคัดกรอง และยังคงตรวจ PDF Metadata / EXIF / QR Code ได้ครบเหมือนเดิม

**Q6: นักศึกษาแก้เอกสารแล้วให้ AI ตรวจใหม่ได้เรื่อยๆ จนได้คะแนนดีไหม?**
> **A:** ไม่ได้ครับ เมื่อยื่น `submitApplication` ขึ้น Blockchain แล้ว `documentHash` จะถูกล็อกตาม `Timestamp` ของสัญญา และในระบบจริงสามารถตั้ง **Submission Deadline** และ **1 wallet = 1 application per scholarship** (`require(!applications[scholarshipId][msg.sender].exists)`) เพื่อป้องกันการยื่นซ้ำ

**Q7: ข้อมูลที่ AI ส่งเข้า Smart Contract น่าเชื่อถือแค่ไหน (Oracle Problem)?**
> **A:** ในเวอร์ชัน **V4** เฉพาะ Address ของ **`aiOracle`** หรือ Admin ที่กำหนดไว้เท่านั้นจึงเรียก `recordAIResult` ได้ (กรรมการทั่วไปกดจะโดน `Unauthorized`) และเรายังเก็บ `aiReasonHash` คู่กับรายงาน Explainable AI ฉบับเต็มไว้ตรวจสอบย้อนหลัง บวกกับมี **ขั้นตอนที่ 6: Transparent Appeal & `committeeQuorum`** เป็น Human-in-the-Loop คอยถ่วงดุลความผิดพลาดของ AI ครับ

---

## เช็กลิสต์ทดสอบมือบน Ethereum Hoodi (`560048`) — 3 บทบาทหลัก

*(ส่วนนี้ต้องกดเซ็น Transaction จริงด้วย Extension MetaMask ของผู้ใช้ — Backend API & UI ทดสอบอัตโนมัติเรียบร้อยแล้ว)*

- [ ] **สถาบัน / กรรมการ (`Admin` + `Committee #1`):** เชื่อมต่อ → สร้างกองทุน (`maxRecipients = 2`, `maxDonors = 3`) → ตั้ง `committeeQuorum = 2` → อนุมัติผู้ให้ทุนและกรรมการ
- [ ] **ผู้ให้ทุน (`Donor #1`, `Donor #2`):** ลงทะเบียน KYB → หลัง Admin อนุมัติ → กด `pledgeScholarship(id, 1)` (รวมครบ 2 ที่นั่ง!)
- [ ] **นักศึกษา (`Student #1` — `Verified`):** อัปโหลด `STU-2026-001_Jakkapol/` → AI ตรวจผ่าน → `submitApplication`
- [ ] **นักศึกษา (`Student #2` — `Flagged`):** อัปโหลด `STU-2026-003_Fake_PDF/` (QR: `FAKE-999`) → ยืนยันว่า Blind Fraud Gate แจ้ง `Flagged` ในฝั่งกรรมการ
- [ ] **ปิดลูป End-to-End:** ยื่นอุทธรณ์ (`Student #1`) → โหวตครบ Quorum (`Admin` + `Committee #1`) → `finalizeScholarship` → `Donor #1` กด **`💳 เลขบัญชี/QR`** (ลองกดปุ่มทดลองแอบแก้เลขบัญชีให้เห็นสีแดง แล้วทดสอบอัปโหลด `Donor_Transfer_Slip/05_transfer_slip_sample.png` + ออก e-Donation) → `Student #1` กด **`✅ ยืนยันได้รับเงินทุนแล้ว`** → เปิดหน้า **🔍 ตรวจสอบ & Log** ยืนยันทุก Hash!
