# คู่มือทดสอบจริง End-to-End บน Ethereum Hoodi (`560048`) — EduGrant V4 + เช็กลิสต์แคปภาพหน้าจอ

**Smart Contract:** [EduGrantV4.sol](../contracts/EduGrantV4.sol) *(Deploy ใน Remix IDE ด้วย `Solidity 0.8.20+`, Enable Optimization `200`, บน Ethereum Hoodi `560048`)*  
**URL Frontend:** `http://127.0.0.1:5500/` *(กด `Ctrl + Shift + R` เพื่อโหลด `?v=22`)*  
**URL Backend API:** `http://127.0.0.1:8000/health` *(รัน `uvicorn main:app --reload --port 8000` ใน `ai-service/`)*  
**ฟีเจอร์ใหม่ใน V4:**
- ทั้ง 3 บทบาท (**นักศึกษา / กรรมการ / ผู้ให้ทุน**) **แก้ไขข้อมูลส่วนตัวและ Sync ขึ้น Chain ได้เองโดยไม่รีเซ็ตสิทธิ์ `Approved`**
- **Payout Change Request** เก็บคำขอแยกไว้ที่ตาราง `pending_payout_changes` + ปุ่ม **อนุมัติ / ปฏิเสธ** สำหรับ Admin (ไม่กระทบ Hash ของบัญชีเดิมระหว่างรอ)
- **Blind Fraud Gate** — นักศึกษาจะไม่เห็นผลตรวจปลอม/คะแนน AI ก่อนกรรมการบันทึกขึ้น Chain (กันการโกง/หลบเลี่ยงระบบตรวจ)
- แสดง **ชื่อองค์กรผู้ให้ทุนจริง** คู่กับ Address ทั่วทั้งเว็บ + ดึงชื่อบริษัท/Tax ID ลง Modal ออกใบ **e-Donation** อัตโนมัติ
- หน้า **Audit Log** ตรวจเพิ่ม **`Profile_Hash`** (Zero PII บน Chain) รวม **6 SHA-256 Hashes**

---

## 0. เตรียมกระเป๋า MetaMask และฐานข้อมูลก่อนเริ่ม

> ทุกบัญชีที่ใช้เซ็น Transaction **ต้องมีเหรียญ Hoodi ETH** เล็กน้อยสำหรับค่า Gas

1. Deploy [EduGrantV4.sol](../contracts/EduGrantV4.sol) ใน Remix IDE → คัดลอก Contract Address ใหม่ไปวางที่ [abi.js](../frontend/abi.js#L7) (หรือช่อง **`⚙️ ตั้งค่า`** บนหน้าเว็บ)
2. *(แนะนำเมื่อเริ่มทดสอบ V4 สะอาด 100%)* รีสตาร์ท Backend `uvicorn main:app --reload --port 8000` เพื่อให้ migration สร้างคอลัมน์/ตาราง V4 ครบ *(ถ้าต้องการล้างข้อมูลทดสอบเก่าใน `edugrant.db` ให้ลบไฟล์ `ai-service/storage/edugrant.db` แล้วรีสตาร์ท Backend เพื่อสร้างใหม่ว่างๆ)*
3. ตั้งชื่อกระเป๋า MetaMask ให้จำง่าย:

| บัญชี | ชื่อแนะนำใน MetaMask | บทบาท |
| :---: | :--- | :--- |
| **#1** | `EG-Admin` | Deployer / Admin จริงบนสัญญา (เป็น `aiOracle`, `studentCouncil`, และกรรมการเริ่มต้นอัตโนมัติ) |
| **#2** | `EG-Committee-1` | กรรมการคนที่ 1 *(สมัคร Onboarding → Admin อนุมัติ)* |
| **#3** | `EG-Council` | สภานักศึกษา *(Optional: ตั้งใน Remix ผ่าน `setSystemAddresses`)* |
| **#4** | `EG-Donor-1` | องค์กรผู้ให้ทุน #1 (`TechFuture Foundation Co., Ltd.`) |
| **#5** | `EG-Donor-2` | องค์กรผู้ให้ทุน #2 (`SUT Alumni Scholarship Fund`) |
| **#6** | `EG-Student-1` | นักศึกษา #1 — **เอกสารแท้ (`Verified`)** |
| **#7** | `EG-Student-2` | นักศึกษา #2 — **เอกสารปลอม (`Flagged`)** |

*(ถ้าไม่มี 7 บัญชีที่มี Gas ครบ ขั้นต่ำสุดที่ใช้โชว์ครบทุกฟีเจอร์คือ 5 บัญชี: Admin, Committee-1, Donor-1, Student-1, Student-2)*

---

## 1. ลำดับขั้นตอนการทดสอบ + จุดที่ต้องแคปหน้าจอ

### ขั้นที่ 1 — ตั้งค่า Quorum, โปรไฟล์ Admin & สร้างกองทุน (`#1 EG-Admin`)
1. สลับ MetaMask เป็น **`#1 EG-Admin`** → กด **`เชื่อมต่อ MetaMask`**
   - ต้องขึ้นป้าย **`Ethereum Hoodi (560048)`** และ **`Admin: ทุกสิทธิ์`** และพาเข้าหน้า **🏛️ กรรมการ** อัตโนมัติ
2. *(Optional — ถ้าต้องการแยกกระเป๋า `#3 EG-Council`)* ใน Remix IDE เรียก `setSystemAddresses(oracleAddr, councilAddr)` บนสัญญา `EduGrantV4` *(หากไม่เรียก `aiOracle` และ `studentCouncil` จะชี้ไปที่ `#1 EG-Admin`)*
3. ในการ์ด **`✏️ โปรไฟล์กรรมการของฉัน`** (ฟีเจอร์ใหม่ V4!):
   - กรอกชื่อ `อ.ดร.แอดมิน มทส.`, คณะ `วิศวกรรมศาสตร์`, อีเมล `admin@sut.ac.th`
   - กด **`💾 บันทึกโปรไฟล์กรรมการ & Sync บน Chain`** → Confirm MetaMask
   - ยืนยันว่าป้ายยังขึ้น **`✅ Approved (แก้ไขได้)`** *(ไม่เสียสิทธิ์ Admin/กรรมการ!)*
4. ตั้ง **`Committee Quorum` = `2`** → กด **`บันทึกค่า Quorum ลง Chain`**
5. สร้างกองทุน **`#1`**:
   - รหัสมหาวิทยาลัย: `SUT` | ชื่อทุน: `SUT Merit Excellence 2026` | ยอดทุน: `50000`
   - น้ำหนัก: GPA `40` / รางวัล `40` / โครงงาน `20`
   - `maxRecipients`: **`2`** | `maxDonors`: **`3`** | เปิดรับอุทธรณ์: `3` วัน
   - **Funding Mode:**
     - เลือก **`🟢 เปิดให้ผู้ให้ทุนมาเลือก/จองแข่งกันเอง (Open Pledge)`** *(แนะนำสำหรับทดสอบขั้นที่ 2–4 ครบทุกหน้าจอ)*
     - *(หากเลือก **`🔒 ปิดเฉพาะผู้ให้ทุนที่ Admin ระบุ`** หรือ **`🔀 ผสม (Hybrid)`** แล้วระบุกระเป๋า `#4 EG-Donor-1` ตอนสร้างทุน — ใน V4 กระเป๋า `#4` จะยังสามารถเข้ามากรอก/แก้ไข KYB ในหน้าผู้ให้ทุนเองได้ทีหลังโดยไม่เสียสิทธิ์ Approved!)*
   - กด **`สร้างทุนและล็อกเกณฑ์บน Blockchain`** → Confirm MetaMask

> 📸 **แคปภาพที่ 1 (`shot_01_admin_scholarship_created.png`):**  
> แคปหน้า **🏛️ กรรมการ** หลังสร้างทุน `#1` สำเร็จ (เห็นป้าย `Ethereum Hoodi (560048)`, ทุน `#1`, เกณฑ์ `40/40/20`, และ `Committee Quorum = 2`)

---

### ขั้นที่ 2 — สมัครบทบาทใหม่ผ่าน Onboarding (`#2 Committee-1`, `#4 Donor-1`, `#5 Donor-2`)
1. สลับเป็น **`#2 EG-Committee-1`** → ต่อ MetaMask → ระบบพาเข้าหน้า **✨ ลงทะเบียนสิทธิ์**
   - เลือกแท็บ **🏛️ กรรมการ** → กรอกชื่อ `ผศ.ดร.สมชาย ใจดี`, คณะ `วิศวกรรมคอมพิวเตอร์`, อีเมล `somchai@sut.ac.th` → กดส่ง + Confirm MetaMask (`requestCommittee(fullName, profileHash)`) → ไปหน้า **⏳ รออนุมัติ**
2. สลับเป็น **`#4 EG-Donor-1`** → ต่อ MetaMask → แท็บ **💼 ผู้ให้ทุน (KYB)**:
   - ชื่อองค์กร: `TechFuture Foundation Co., Ltd.` | Tax ID: `0105560012345` | ธุรกิจ: `Technology / AI` | อีเมล: `hr@techfuture.co.th` → กดส่ง + Confirm MetaMask (`registerDonor(orgName, taxIdHash, profileHash)`)
3. สลับเป็น **`#5 EG-Donor-2`** → ต่อ MetaMask → แท็บ **💼 ผู้ให้ทุน (KYB)**:
   - ชื่อองค์กร: `SUT Alumni Scholarship Fund` | Tax ID: `0993000123456` | ธุรกิจ: `Foundation / Education` | อีเมล: `fund@sut-alumni.org` → กดส่ง + Confirm MetaMask

> 📸 **แคปภาพที่ 2 (`shot_02_onboarding_new_wallet.png`):**  
> แคปหน้า **✨ ลงทะเบียนสิทธิ์** (เห็นป้าย `กระเป๋าใหม่ (รอลงทะเบียน)` และแท็บเลือก 3 บทบาท)  
> 📸 **แคปภาพที่ 3 (`shot_03_pending_approval.png`):**  
> แคปหน้า **⏳ รออนุมัติ** ของ Donor หรือ Committee

---

### ขั้นที่ 3 — Admin อนุมัติกรรมการและองค์กรผู้ให้ทุน (`#1 EG-Admin`)
1. สลับกลับเป็น **`#1 EG-Admin`** → หน้า **🏛️ กรรมการ** → คิวอนุมัติด้านล่าง
   - ใน V4 คิวจะรวม **ทั้งข้อมูลใน DB และรายชื่อ On-chain** (หากมีกระเป๋าที่ยังไม่กรอก KYB/โปรไฟล์ จะขึ้นป้าย **`ยังไม่กรอก KYB`** / **`ยังไม่กรอกโปรไฟล์`** ให้เห็นชัดและกดปฏิเสธ/อนุมัติได้!)
2. กด **`อนุมัติ`** ให้ **`#2 EG-Committee-1`**, **`#4 EG-Donor-1`**, **`#5 EG-Donor-2`** (Confirm MetaMask ทีละรายการ)

> 📸 **แคปภาพที่ 4 (`shot_04_admin_approvals_done.png`):**  
> แคปส่วนคิวอนุมัติที่เห็นสถานะ **`Approved`** ของผู้ให้ทุนและกรรมการ

---

### ขั้นที่ 4 — ผู้ให้ทุนจองที่นั่งใน Multi-Donor Pool + ทดสอบแก้โปรไฟล์ (`#4 Donor-1`, `#5 Donor-2`)
1. สลับเป็น **`#4 EG-Donor-1`** → ต่อ MetaMask *(ระบบพาเข้าหน้า **💼 ผู้ให้ทุน** อัตโนมัติ!)*
   - *(ทดสอบฟีเจอร์ V4!)* การ์ดด้านบนจะเปลี่ยนเป็น **`✏️ แก้ไขข้อมูลองค์กรผู้ให้ทุน (KYB Profile)`** พร้อมป้าย **`✅ Approved (แก้ไขได้)`**
   - ลองแก้เว็บไซต์หรืออีเมล HR แล้วกด **`💾 บันทึกแก้ไขข้อมูลองค์กร & Sync บน Chain (ไม่เสียสิทธิ์ Approved)`** → Confirm MetaMask → ยืนยันว่ายังขึ้น **`✅ Approved`** และใช้ Pledge ต่อได้ทันที!
   - *(ถ้า `#4` เคยถูกระบุตอนสร้างทุนแบบ Assigned Sponsor จะมีแบนเนอร์สีเหลืองแจ้งให้กรอก KYB ย้อนหลังตรงนี้เลย)*
2. กด **`🤝 ยืนยันร่วมสนับสนุนทุน (Pledge)`** `1` ที่นั่ง (+ Confirm MetaMask)
3. สลับเป็น **`#5 EG-Donor-2`** → ต่อ MetaMask → กด **`Pledge`** `1` ที่นั่ง (+ Confirm MetaMask)
   - ยอดรวมต้องแสดง **`2/2 ที่นั่ง`** และ **แสดงชื่อองค์กรจริง** (`TechFuture Foundation Co., Ltd.` และ `SUT Alumni Scholarship Fund`) คู่กับ Address!

> 📸 **แคปภาพที่ 5 (`shot_05_donor_pool_pledged.png`):**  
> แคปหน้า **💼 ผู้ให้ทุน** ที่เห็นชื่อองค์กรจริงทั้ง 2 แห่งและยอด **`2/2 ที่นั่ง`**

---

### ขั้นที่ 5 — นักศึกษาส่งเอกสารแท้ & เอกสารปลอม (`#6 Student-1`, `#7 Student-2`)
1. สลับเป็น **`#6 EG-Student-1`** → ลงทะเบียนนักศึกษาในหน้า Onboarding:
   - ชื่อ `นายจักรพล แสนสี`, Anonymized ID: `STU-2026-001` → เข้าหน้า **🎓 นักศึกษา**
   - กรอกข้อมูลตาม [TEST_SCENARIOS.md](../sample-docs/TEST_SCENARIOS.md):
     - รหัส `B6706845`, คณะ `วิศวกรรมศาสตร์`, สาขา `วิศวกรรมคอมพิวเตอร์`, อีเมล `b6706845@g.sut.ac.th`, เบอร์ `081-234-5678`
     - GPA `3.85`, รางวัล `National`, โครงงาน `3`, QR: `SUT-CERT-2026-001`
     - ธนาคาร `กสิกรไทย (KBANK)`, เลขบัญชี `123-4-56789-0`, ชื่อบัญชี `นายจักรพล แสนสี`, PromptPay `0812345678`
     - แนบ QR: `STU-2026-001_Jakkapol/06_promptpay_qr_STU001.png`
     - แนบ Transcript: `STU-2026-001_Jakkapol/01_transcript_valid_STU001.pdf`
     - แนบ Portfolio: `STU-2026-001_Jakkapol/08_portfolio_valid_STU001.pdf`
     - ติ๊กยินยอม **Talent Pool**
   - กด **`1) ให้ AI ตรวจเอกสารและคำนวณคะแนน`** *(ระบบจะขึ้นข้อความ **Blind Fraud Gate** ว่ารับเอกสารแล้ว พร้อม `Document_Hash` และ `Payout_Info_Hash` โดยยังไม่เปิดเผยผลตรวจปลอม/คะแนนแก่นักศึกษาก่อนบันทึกขึ้น Chain!)*
   - กด **`2) ยืนยันส่ง Hash ขึ้น Blockchain`** (+ Confirm MetaMask — ส่ง `documentHash`, `payoutInfoHash`, และ **`profileHash`** ขึ้น `EduGrantV4`!)
2. *(ทดสอบฟีเจอร์ V4 — นักศึกษาแก้โปรไฟล์ตัวเอง & Consent)* ในการ์ด **`✏️ แก้ไขข้อมูลส่วนตัว & PDPA Consent ของฉัน`**:
   - ลองแก้เบอร์โทรหรือ GitHub แล้วกด **`💾 บันทึกโปรไฟล์ (และ Sync Hash ถ้าสมัครแล้ว)`** → Confirm MetaMask (`updateApplicantProfileHash`) → ป้ายต้องขึ้น **`✅ Sync ตรงกับ Chain`** โดยไม่กระทบ `Document_Hash` หรือคะแนน!
3. สลับเป็น **`#7 EG-Student-2`** → ลงทะเบียนนักศึกษา `STU-2026-003` (`นายทดสอบ ปลอมแปลง`):
   - GPA `4.00`, รางวัล `National`, โครงงาน `5`, QR: `FAKE-999`
   - แนบไฟล์: `STU-2026-003_Fake_PDF/03_certificate_edited_FAKE.pdf`
   - กด **`1) ให้ AI ตรวจเอกสารและคำนวณคะแนน`** → กด **`2) ยืนยันส่ง Hash ขึ้น Blockchain`** (+ Confirm MetaMask)

---

### ขั้นที่ 6 — กรรมการเห็นผล Blind Fraud Gate, โหวตอุทธรณ์ Quorum & ทดสอบ Payout Change Request
1. สลับเป็น **`#1 EG-Admin`** → หน้า **🏛️ กรรมการ** → คิวผู้สมัคร
   - กด **`🤖 บันทึกผล AI`** ของ **`STU-2026-001`** *(เห็น **`✅ Verified`** + คะแนน + เหตุผลภาษาไทยจาก AI!)* → Confirm MetaMask
   - กด **`🤖 บันทึกผล AI`** ของ **`STU-2026-003`** *(เห็นแถบแดง **`🚨 Flagged`** จับ `photoshop` และ QR `FAKE-999`!)* → Confirm MetaMask

> 📸 **แคปภาพที่ 6 (`shot_06_student1_ai_verified.png`):** Modal กรรมการของ `STU-2026-001` ที่เห็น **`Verified`** + คะแนน AI + เหตุผล  
> 📸 **แคปภาพที่ 7 (`shot_07_student2_fraud_flagged.png`):** Modal กรรมการของ `STU-2026-003` ที่เห็นแถบแดง **`Flagged`** (จับ `photoshop` / `FAKE-999`)

2. สลับเป็น **`#6 EG-Student-1`** → หน้า **🎓 นักศึกษา**:
   - *(Optional — ทดสอบ V4 Payout Change Request)* กดปุ่ม **`💳 ขอเปลี่ยนบัญชีรับเงิน (Payout Change)`** → กรอกบัญชีใหม่ + เหตุผล → ส่งขึ้น Chain *(จะเก็บแยกที่ `pending_payout_changes` ไม่ทำให้ Hash บัญชีเดิมพัง!)* → Admin สามารถกด **อนุมัติ** หรือ **ปฏิเสธ** ได้ในหน้ากรรมการ
   - ส่วน **ขั้นตอนที่ 6: ยื่นอุทธรณ์** → ระบุหมวด & คำชี้แจง → กด **`ส่งคำร้องอุทธรณ์ขึ้น Blockchain`** (+ Confirm MetaMask)
3. **โหวตอุทธรณ์ให้ครบ Quorum (`2` เสียง):**
   - สลับเป็น **`#1 EG-Admin`** → กด **`⚖️ โหวตอุทธรณ์`** ของ `STU-2026-001` (ปรับคะแนน เช่น `96 / 100 / 80` พร้อมเหตุผล) — *สังเกตสถานะยัง `รอพิจารณา (1/2)`*
   - สลับเป็น **`#2 EG-Committee-1`** → โหวตอุทธรณ์ซ้ำให้ `STU-2026-001` → ครบ Quorum `2/2` → เกิด **`ScoreOverrideLog`** บน Blockchain!
4. สลับเป็น **`#1 EG-Admin`** → กด **`🔒 ล็อกผลผู้ได้ทุนขั้นสุดท้าย (Finalize)`** ปิดรอบและจับคู่ `STU-2026-001` ↔ Donor อัตโนมัติ!

> 📸 **แคปภาพที่ 8 (`shot_08_appeal_quorum_override.png`):**  
> แคปหน้ากรรมการหรือสภานักศึกษาที่เห็น **`AppealVote` ครบ 2 เสียง** และ **`ScoreOverrideLog`**

---

### ขั้นที่ 7 — Direct P2P Payout + จับแอบแก้เลขบัญชี + สลิป + e-Donation + ยืนยันรับเงิน
1. สลับเป็น **Donor ที่ถูกจับคู่กับ `STU-2026-001`** (`#4 EG-Donor-1` หรือ `#5 EG-Donor-2`) → แท็บ **💼 ผู้ให้ทุน**
2. กด **`💳 เลขบัญชี/QR`** → ยืนยันว่าขึ้น **`✅ ยืนยันเลขบัญชีแท้`** + แสดงรูป PromptPay QR
3. *(เดโมจับโกง)* กดปุ่มแดง **`🧪 ทดลองแอบแก้เลขบัญชีใน DB (Demo)`** → ระบบตรวจซ้ำทันทีและขึ้น **`🚨 ตรวจพบการแอบแก้เลขบัญชี!`** บล็อกการโอน!
   - *(📸 แคปทันทีก่อนแก้คืน!)*
4. กด **`💸 แนบสลิป & ออก e-Donation`**:
   - สังเกตว่าช่อง **ชื่อบริษัท** และ **Tax ID** **ถูกเติมให้อัตโนมัติ** จากโปรไฟล์ที่กรอกไว้!
   - อัปโหลด **`sample-docs/Donor_Transfer_Slip/05_transfer_slip_sample.png`** → กด **`🤖 ให้ AI อ่านข้อมูลสลิป & คำนวณ Hash`** (`KBANK`, `50,000 THB`) → กดยืนยันบันทึก `Transfer_Slip_Hash` ขึ้น Chain → ออกใบรับรอง **e-Donation**
5. สลับเป็น **`#6 EG-Student-1`** → กด **`✅ ยืนยันได้รับเงินทุนแล้ว`** (`confirmReceipt` ขึ้น Blockchain)

> 📸 **แคปภาพที่ 9 (`shot_09_payout_verified_qr.png`):** หน้าผู้ให้ทุนแสดง `✅ ยืนยันเลขบัญชีแท้` คู่รูป PromptPay QR  
> 📸 **แคปภาพที่ 10 (`shot_10_payout_tamper_blocked.png`):** หน้าผู้ให้ทุนขึ้นแจ้งเตือนสีแดงบล็อกการโอนเมื่อแอบแก้เลขบัญชี  
> 📸 **แคปภาพที่ 11 (`shot_11_edonation_receipt.png`):** ใบรับรองลดหย่อนภาษี e-Donation ที่ดึงชื่อบริษัทและ Tax ID จริงจากโปรไฟล์

---

### ขั้นที่ 8 — ตรวจสอบ & Log + ตรวจ DB เทียบ Chain (`#3 EG-Council` หรือบัญชีไหนก็ได้)
1. สลับเป็น **`#3 EG-Council`** (หรือกระเป๋าไหนก็ได้) → เปิดแท็บ **🔍 ตรวจสอบ & Log**
2. กด **`🔄 โหลดข้อมูลตรวจสอบ`** (ตรวจ DB เทียบ Chain ให้อัตโนมัติ — หรือกด **`🛡️ ตรวจ DB เทียบ Chain`** ซ้ำได้):
   - ยืนยันว่า **`STU-2026-001`** ขึ้น **`Verified` + `ScoreOverrideLog` + `Winner` + `Paid` + `Confirmed`** และแสดง **ชื่อองค์กรผู้ให้ทุนจริง**
   - ยืนยันว่า **`STU-2026-003`** ขึ้น **`Flagged`**
   - ระบบตรวจสอบทั้ง `Document_Hash`, `Payout_Info_Hash`, `AI_Reason_Hash`, และ **`Profile_Hash`** (หากเพิ่งเดโมแอบแก้เลขบัญชี แถว `STU-2026-001` จะขึ้นแถบแดง **`🚨 DB ถูกแก้!`**!)
   - กด **`🔎 ดู Log เต็ม`** เพื่อเปิดดู **`AppealVote[]`**, **`ScoreOverrideLog[]`**, **`PayoutChangeLog[]`**, ลิงก์ **Hoodi Etherscan**, และ **SHA-256 Hashes ทั้ง 6 ตัว**!
   - *(ลองสลับกลับเป็น `#6 Student` หรือ `#4 Donor` เปิดแท็บ `🔍 ตรวจสอบ & Log` → แถวของตัวเองจะถูก **ไฮไลต์สีเข้มอัตโนมัติ** พร้อมปุ่มกรอง `เฉพาะที่เกี่ยวกับฉัน`!)*

> 📸 **แคปภาพที่ 12 (`shot_12_audit_log_board.png`):**  
> แคปหน้า **🔍 ตรวจสอบ & Log** เต็มหน้า (รวมแถบ `DB ไม่ตรง Chain` / `DB INTEGRITY OK` + `🔎 ดู Log เต็ม`)

*(ส่วนแท็บ **🧪 จำลอง Chain** มีภาพพร้อมแล้วที่ [02_assignment1_chain_valid.png](assets/02_assignment1_chain_valid.png), [03_assignment1_tamper_detected.png](assets/03_assignment1_tamper_detected.png), [04_assignment1_consensus_rejected.png](assets/04_assignment1_consensus_rejected.png))*
