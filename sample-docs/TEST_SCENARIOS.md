# คู่มือไฟล์และข้อมูลทดสอบทั้งหมด (EduGrant V2 Sample Data)

โฟลเดอร์นี้รวมเอกสารและข้อมูลตัวอย่างครบทั้ง **การสมัครเรียนดี (`Verified`)**, **เอกสารปลอม (`Flagged`)**, **บัญชี PromptPay QR (สำหรับทดสอบโอนตรง & จับแอบแก้เลขบัญชี)**, **Portfolio**, และ **สลิปโอนเงินจริง**

---

## 1. รายการไฟล์ทดสอบในโฟลเดอร์ `sample-docs/`

| โฟลเดอร์ / ไฟล์ | ประเภท | ใช้ทดสอบเคส | ผลที่คาดหวัง |
| :--- | :--- | :--- | :--- |
| `STU-2026-001_Jakkapol/01_transcript_valid_STU001.pdf` | Transcript PDF | `STU-2026-001` (QR: `SUT-CERT-2026-001`) | ✅ `Verified` |
| `STU-2026-001_Jakkapol/08_portfolio_valid_STU001.pdf` | Portfolio PDF | แนบช่องที่ 3 (Portfolio) คู่กับ Transcript | ✅ รวมเป็น `Document_Hash` เดียว |
| `STU-2026-001_Jakkapol/06_promptpay_qr_STU001.png` | PromptPay QR PNG | นักศึกษา `STU-2026-001` แนบคู่เลขบัญชี `123-4-56789-0` | ✅ แสดงในหน้าผู้ให้ทุน + ตรวจ `payoutInfoHash` |
| `STU-2026-002_Natthida/02_certificate_valid_STU002.png` | Certificate PNG | `STU-2026-002` (QR: `ICPC-2025-102`) | ✅ `Verified` |
| `STU-2026-002_Natthida/07_promptpay_qr_STU002.png` | PromptPay QR PNG | นักศึกษา `STU-2026-002` แนบคู่เลขบัญชี `456-7-89012-3` | ✅ แสดงในหน้าผู้ให้ทุน + ตรวจ `payoutInfoHash` |
| `STU-2026-003_Fake_PDF/03_certificate_edited_FAKE.pdf` | Fake PDF (`Photoshop`) | `STU-2026-003` (QR: `FAKE-999`) | 🚨 `Flagged` |
| `STU-2026-004_Fake_PNG/04_certificate_edited_FAKE.png` | Fake PNG (`GIMP`) | `STU-2026-004` | 🚨 `Flagged` |
| `Donor_Transfer_Slip/05_transfer_slip_sample.png` | Transfer Slip PNG | ผู้ให้ทุนอัปโหลดหลังโอนตรง (`50,000 THB`) | ✅ ได้ `Transfer_Slip_Hash` + AI อ่านยอดเงิน/เลขอ้างอิง |

---

## 2. ข้อมูลทดสอบนักศึกษา (แท็บ 🎓 นักศึกษา)

| รายการ | นักศึกษาคนที่ 1 (`Verified`) | นักศึกษาคนที่ 2 (`Verified` + ยินยอม) | นักศึกษาคนที่ 3 (`Flagged` ปลอม) |
| :--- | :--- | :--- | :--- |
| ชื่อ-สกุล | นายจักรพล แสนสี | น.ส.ณัฐธิดา เดโม่ | นายทดสอบ ปลอมแปลง |
| รหัสนักศึกษา | `B6706845` | `B6729875` | `B6799999` |
| คณะ/สาขา | วิศวกรรมศาสตร์ / คอมพิวเตอร์ | วิศวกรรมศาสตร์ / คอมพิวเตอร์ | วิทยาศาสตร์ / วิทยาการคอมพิวเตอร์ |
| อีเมล / เบอร์ | `b6706845@g.sut.ac.th` / `081-234-5678` | `b6729875@g.sut.ac.th` / `089-999-0002` | `fake@test.com` / `080-000-0000` |
| Anonymized ID | `STU-2026-001` | `STU-2026-002` | `STU-2026-003` |
| GPA / รางวัล / โครงงาน | `3.85` / `National` / `3` | `3.92` / `International` / `4` | `4.00` / `National` / `5` |
| รหัส QR เกียรติบัตร | `SUT-CERT-2026-001` | `ICPC-2025-102` | `FAKE-999` |
| ธนาคาร / เลขบัญชี | `KBANK` / `123-4-56789-0` | `SCB` / `456-7-89012-3` | `BBL` / `111-1-11111-1` |
| PromptPay QR | `STU-2026-001_Jakkapol/06_promptpay_qr_STU001.png` | `STU-2026-002_Natthida/07_promptpay_qr_STU002.png` | *(ไม่ต้องแนบ)* |
| ไฟล์ Transcript / Cert | `STU-2026-001_Jakkapol/01_transcript_valid_STU001.pdf` | `STU-2026-002_Natthida/02_certificate_valid_STU002.png` | `STU-2026-003_Fake_PDF/03_certificate_edited_FAKE.pdf` |
| ไฟล์ Portfolio | `STU-2026-001_Jakkapol/08_portfolio_valid_STU001.pdf` | *(เว้นว่างได้)* | *(เว้นว่างได้)* |

---

## 3. ข้อมูลทดสอบองค์กรผู้ให้ทุน (แท็บ 💼 ผู้ให้ทุน → ลงทะเบียน KYB)

1. **TechFuture Foundation Co., Ltd.** | Tax ID: `0105560012345` | ธุรกิจ: `Technology / AI` | อีเมล: `hr@techfuture.co.th`
2. **SUT Alumni Scholarship Fund** | Tax ID: `0993000123456` | ธุรกิจ: `Foundation / Education` | อีเมล: `fund@sut-alumni.org`
3. **CloudAI Corp Thailand** | Tax ID: `0105566099887` | ธุรกิจ: `Cloud & Software` | อีเมล: `talent@cloudai.co.th`

---

## 4. ขั้นตอนทดสอบครบวงจรบน `EduGrantV2.sol`
1. Deploy [EduGrantV2.sol](file:///A:/SUT-CPE29/BC/edugrant-dapp/contracts/EduGrantV2.sol) ใน Remix IDE (เลือก `Browser Extension` → `MetaMask` บน `Ethereum Hoodi`) → เอา Contract Address ใหม่มาใส่ใน [abi.js](file:///A:/SUT-CPE29/BC/edugrant-dapp/frontend/abi.js) (หรือช่อง `⚙️ ตั้งค่า`)
2. **แท็บ 🏛️ กรรมการ:** สร้างกองทุน (เช่น `maxRecipients = 2`, `maxDonors = 3` สำหรับ Multi-Donor Pool)
3. **แท็บ 💼 ผู้ให้ทุน:** กด **ลงทะเบียนองค์กรผู้ให้ทุน** → ไปอนุมัติในหน้ากรรมการ → กลับมาหน้าผู้ให้ทุนกด **Pledge** เข้าร่วมทุน (1 หรือ 2 ที่นั่ง)
4. **แท็บ 🎓 นักศึกษา:** กรอกข้อมูล + เลขบัญชี + แนบ QR + แนบ Transcript & Portfolio → ส่งให้ AI ตรวจ → กดส่งขึ้น Blockchain
5. **แท็บ 🏛️ กรรมการ:** กด `📄 ดูข้อมูล & ไฟล์` → `🤖 บันทึกผล AI` → (ลองให้นักศึกษายื่นอุทธรณ์ → โหวตอุทธรณ์) → กด `🔒 Finalize` *(จะจับคู่ผู้ได้ทุน ↔ ผู้ให้ทุนให้อัตโนมัติ!)*
6. **แท็บ 💼 ผู้ให้ทุน:** กด `💳 เลขบัญชี/QR` → เห็น **`✅ ยืนยันเลขบัญชีแท้`** (ลองกดปุ่มแดง **ทดลองแอบแก้เลขบัญชีใน DB** เพื่อโชว์ว่าระบบจับได้และบล็อกการโอนทันที!) → อัปโหลด `05_transfer_slip_sample.png` → ออกใบรับรอง **e-Donation**
7. **แท็บ 🎓 นักศึกษา:** กด **`✅ ยืนยันได้รับเงินทุนแล้ว`**!
