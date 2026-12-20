# รายงานระบบและคู่มือการใช้งาน EduGrant DApp

เอกสารนี้สรุป **สิ่งที่สร้างขึ้นทั้งหมด**, **ความหมายและหน้าที่ของแต่ละส่วน (อะไรคืออะไร)**, และ **ขั้นตอนการติดตั้ง/รัน/ทดสอบระบบแบบละเอียด** สำหรับทำคนเดียวบนเครือข่าย **Ethereum Hoodi**

---

## 1. อะไรคืออะไร? (อธิบายส่วนประกอบทั้งหมด)

| ส่วนประกอบ / ไฟล์ | คืออะไร? | ทำหน้าที่อะไรในระบบ? |
| :--- | :--- | :--- |
| **`contracts/EduGrant.sol`** | Smart Contract (ภาษา Solidity) | เป็น "สมุดบัญชีและกติกากลาง" บน Blockchain `Ethereum Hoodi` เก็บเกณฑ์ทุน, `Document_Hash`, สถานะ `Verified`/`Flagged`, `AI_Scores`, `AI_Reason_Hash`, คำร้องอุทธรณ์, `ScoreOverrideLog` (ไม่ลบคะแนนเดิม) และ `Transfer_Slip_Hash` |
| **`ai-service/verifier.py`** | โมดูล AI & Hashing (Python) | 1. แปลงไฟล์เอกสารเป็น `SHA-256` (`bytes32`)<br>2. ตรวจเอกสารปลอม (Fraud Detection) จาก Metadata ของ PDF/รูปภาพ และรหัสอ้างอิง QR Code<br>3. คำนวณคะแนน Merit (GPA, Award, Project) และสร้าง `Explainable AI Report` + `ai_reason_hash` |
| **`ai-service/main.py`** | Off-chain API Server (FastAPI) | เปิด REST API ให้หน้าเว็บส่งไฟล์มาตรวจ, เก็บไฟล์จริงแบบ Off-chain ใน `ai-service/storage/`, สร้าง `appeal_request_hash`, และออกใบรับรองลดหย่อนภาษีจำลอง (`e-Donation Smart Receipt`) |
| **`frontend/index.html` & `app.js`** | หน้าเว็บ Web DApp | หน้าจอ UI สำหรับ 4 บทบาท (นักศึกษา, มหาวิทยาลัย/กรรมการ, ผู้บริจาค, สภานักศึกษา) เชื่อมต่อกับ MetaMask และ AI Service |
| **`frontend/abi.js`** | Contract ABI | แผนผังฟังก์ชันของ `EduGrant.sol` เพื่อให้ `ethers.js` บนหน้าเว็บคุยกับ Smart Contract บน `Ethereum Hoodi` ได้ถูกต้อง |
| **Remix IDE** | เครื่องมือเขียน/Deploy บนเว็บ | ใช้ Compile `EduGrant.sol` และกด Deploy ผ่าน MetaMask โดยใช้ Hoodi ETH จ่ายค่า Gas (ไม่ต้องตั้งค่า Hardhat/Private Key ในเครื่อง) |
| **Ethereum Hoodi** | Ethereum Testnet | เครือข่ายบล็อกเชนจำลองที่อาจารย์ให้ขุด/รับ ETH มาใช้ทดสอบจริง โดยไม่เสียเงินจริง |

---

## 2. สรุปสิ่งที่ทำไปแล้ว (What Was Built)

1. **Smart Contract Layer (`contracts/EduGrant.sol`):**
   * `createScholarship(...)` — ล็อกเกณฑ์และค่าน้ำหนัก (รวมต้องได้ 100%) และกำหนดเวลาอุทธรณ์
   * `submitApplication(...)` — นักศึกษาส่ง `Anonymized ID` และ `Document_Hash`
   * `recordAIResult(...)` — บันทึกสถานะ `Verified` หรือ `Flagged`, คะแนนย่อย 3 ด้าน, คะแนนรวมถ่วงน้ำหนัก และ `AI_Reason_Hash`
   * `submitAppeal(...)` — บันทึก `Appeal_Request_Hash` ลง Blockchain ภายในกำหนดเวลา
   * `resolveAppeal(...)` — กรรมการบันทึก `Appeal Rejected` หรือ `ApprovedOverride` โดยเพิ่มรายการต่อท้ายใน `ScoreOverrideLog[]` (ไม่ลบคะแนนเดิมของ AI)
   * `finalizeScholarship(...)` — คัดเลือกผู้ได้ทุนสูงสุดตามจำนวน `maxRecipients` เฉพาะคนที่ `Verified`
   * `recordDisbursement(...)` — บันทึก `Transfer_Slip_Hash` เพื่อใช้ออกหลักฐานลดหย่อนภาษี
   * `getApplicants`, `getApplication`, `getScoreOverrides` — ฟังก์ชันให้สภานักศึกษาและทุก Node ดึงข้อมูลไปตรวจสอบ
2. **AI & Off-chain Service (`ai-service/`):**
   * `POST /api/evaluate` — รับไฟล์ PDF/รูป, ตรวจ Fraud, คำนวณคะแนน, เก็บไฟล์ Off-chain
   * `POST /api/appeal/hash` — สร้าง `appeal_request_hash` และเก็บคำร้อง Off-chain
   * `POST /api/edonation/receipt` — ออกใบรับรองลดหย่อนภาษีอิเล็กทรอนิกส์ (e-Donation)
   * `GET /api/reports/{anonymized_id}` — เรียกดูรายงาน Explainable AI ฉบับเต็ม
3. **Frontend DApp (`frontend/`):**
   * ระบบ 4 แท็บตามบทบาทผู้ใช้ พร้อมตาราง Audit Real-time จาก Smart Contract

---

## 3. วิธีติดตั้งและใช้งานทีละขั้นตอน (Step-by-Step)

### ขั้นที่ 1: Deploy Smart Contract ด้วย Remix IDE
1. เปิดเว็บ [https://remix.ethereum.org](https://remix.ethereum.org)
2. สร้างไฟล์ใหม่ชื่อ `EduGrant.sol` แล้วคัดลอกโค้ดทั้งหมดจาก `contracts/EduGrant.sol` มาวาง
3. ไปที่แถบ **Solidity Compiler** (ไอคอนรูปตัว S ด้านซ้าย) → เลือก Compiler `0.8.20` (หรือใหม่กว่าในสาย 0.8.x) → กด **Compile EduGrant.sol**
4. ไปที่แถบ **Deploy & Run Transactions**:
   * ช่อง **ENVIRONMENT** เลือก **`Injected Provider - MetaMask`**
   * ตรวจสอบใน MetaMask ว่าเลือก Network เป็น **`Ethereum Hoodi`** และมี ETH เพียงพอ
   * กดปุ่มสีส้ม **Deploy** แล้วกด **Confirm** ใน MetaMask
5. เมื่อ Deploy สำเร็จ ให้คัดลอก **Contract Address** ที่แสดงด้านล่าง (เช่น `0x1234...abcd`) เก็บไว้

---

### ขั้นที่ 2: ติดตั้งและรัน Python AI Service
เปิด Terminal (PowerShell) ในโฟลเดอร์ `A:\SUT-CPE29\BC\edugrant-dapp\ai-service`:

```powershell
cd A:\SUT-CPE29\BC\edugrant-dapp\ai-service
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

* ถ้าขึ้นว่า `Uvicorn running on http://127.0.0.1:8000` แปลว่า AI Service พร้อมใช้งานแล้ว (สามารถเปิดดูเอกสาร API อัตโนมัติได้ที่ `http://127.0.0.1:8000/docs`)

---

### ขั้นที่ 3: เปิดหน้าเว็บ Frontend DApp
เปิด Terminal อีกหน้าต่างในโฟลเดอร์ `A:\SUT-CPE29\BC\edugrant-dapp\frontend`:

```powershell
cd A:\SUT-CPE29\BC\edugrant-dapp\frontend
python -m http.server 5500
```

จากนั้นเปิดเบราว์เซอร์ไปที่ `http://localhost:5500`

---

### ขั้นที่ 4: ตั้งค่าและทดสอบครบทั้ง 7 ขั้นตอน
1. **เชื่อมต่อระบบ:**
   * กดปุ่ม **"เชื่อมต่อ MetaMask"** มุมขวาบน (ให้แน่ใจว่า MetaMask อยู่บน `Ethereum Hoodi`)
   * นำ **Contract Address** ที่ได้จาก Remix มาวางในช่อง `Smart Contract Address` แล้วกด **"บันทึกการตั้งค่า"**
   * กด **"ทดสอบเชื่อมต่อ AI Service"** เพื่อเช็กว่าขึ้น `AI Service: ok`
2. **แท็บ 2 (มหาวิทยาลัย) — สร้างทุน:**
   * ตรวจสอบค่าน้ำหนัก `GPA 40% / Award 40% / Project 20%` แล้วกด **"สร้างทุน & ล็อกเกณฑ์บน Blockchain"** (ยืนยันใน MetaMask)
3. **แท็บ 1 (นักศึกษา) — ยื่นผลงาน & AI ตรวจ:**
   * เลือกไฟล์ PDF หรือรูปภาพเกียรติบัตร (ใส่รหัส QR `SUT-CERT-2026-001` สำหรับเคสผ่าน)
   * กด **"1) ส่งให้ AI ตรวจเอกสาร & คำนวณ Hash"** → ดูผล AI ด้านล่าง
   * กด **"2) ส่ง Document_Hash ขึ้น Blockchain"** → ยืนยันใน MetaMask
4. **แท็บ 2 (มหาวิทยาลัย) — บันทึกผล AI ลง Blockchain:**
   * ระบบจะดึงค่าจาก AI มาเติมให้อัตโนมัติ กด **"บันทึกผล AI ลง Smart Contract"**
5. **แท็บ 1 (นักศึกษา) — ยื่นอุทธรณ์:**
   * กรอกคำชี้แจงในกล่องอุทธรณ์ แล้วกด **"ส่งคำร้องอุทธรณ์ขึ้น Blockchain"**
6. **แท็บ 2 (กรรมการ) — พิจารณาอุทธรณ์ & Finalize:**
   * เลือก `อนุมัติปรับคะแนน (Score_Override_Log)` → กด **"บันทึกผลพิจารณาอุทธรณ์"**
   * กด **"ล็อกผลผู้ได้ทุนขั้นสุดท้าย (Finalize)"**
7. **แท็บ 3 (ผู้บริจาค) — โอนทุน & ออกใบลดหย่อนภาษี:**
   * กด **"1) บันทึก Transfer_Slip_Hash ลง Blockchain"**
   * กด **"2) ออกใบรับรองลดหย่อนภาษี (e-Donation)"**
8. **แท็บ 4 (สภานักศึกษา) — ตรวจสอบความโปร่งใส:**
   * กด **"โหลดข้อมูล Audit จาก Blockchain"** เพื่อดูตารางคะแนน, สถานะตรวจเอกสาร, และประวัติ `Score_Override_Log` ทั้งหมด

---

### ขั้นที่ 5: วิธีทดสอบเคส "เอกสารปลอม (Flagged)"
* ในแท็บนักศึกษา ลองเปลี่ยนรหัสอ้างอิง QR เป็น `FAKE-999` หรือใช้ไฟล์ที่ชื่อมีคำว่า `fake` / `edited` (หรือ PDF ที่สร้างจาก Canva/Photoshop)
* เมื่อกด **"1) ส่งให้ AI ตรวจเอกสาร & คำนวณ Hash"** ระบบจะตอบกลับสถานะ `"Flagged"` พร้อมเหตุผล และให้คะแนนเป็น `0` ทั้งหมด
