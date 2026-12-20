# EduGrant DApp

**ระบบคัดกรองและจัดสรรทุนการศึกษาสำหรับนักศึกษาที่มีผลการเรียนดีและผลงานโดดเด่นด้วย AI และ Blockchain (Merit-Based Scholarship System)**

> รายวิชา: `ENG23 3055 Introduction to Blockchain Technology`  
> สมาชิกกลุ่ม:
> 1. นายจักรพล แสนสี (รหัส `B6706845`)
> 2. นายฤกษ์ วรรธนะวงษา (รหัส `B6729875`)

---

## แนวคิดหลัก (Core Concept)

EduGrant DApp มุ่งเน้นทุนการศึกษาประเภท **Merit-Based Scholarship** (ทุนเรียนดีและมีผลงานโดดเด่น) โดยตัดข้อมูลทางการเงินส่วนบุคคลออกทั้งหมด และใช้ **AI** ร่วมกับ **Blockchain** เพื่อแก้ปัญหา 3 ด้านหลัก:
1. **ป้องกันการปลอมแปลงเอกสาร (AI Fraud Detection):** ตรวจสอบใบเกรด เกียรติบัตร และพอร์ตโฟลิโอก่อนเข้าสู่ขั้นตอนให้คะแนน
2. **ความโปร่งใสและตรวจสอบได้ (Blockchain Auditability):** ล็อกเกณฑ์การให้คะแนน ค่า Hash ของเอกสาร คะแนนจาก AI และประวัติการอุทธรณ์ไว้บน On-chain
3. **กลไกแรงจูงใจที่เป็นรูปธรรม (Node Incentives):** ผู้บริจาคได้หลักฐานลดหย่อนภาษีอัตโนมัติ (e-Donation) และสิทธิ์เข้าถึง Talent Pool, มหาวิทยาลัยลดภาระตรวจเอกสารและได้ตัวชี้วัดธรรมาภิบาล, สภานักศึกษาถือ Node เพื่อตรวจสอบถ่วงดุล

---

## เอกสารในโปรเจกต์

* [รายงานระบบและคู่มือการใช้งาน (Project Report & Guide)](docs/PROJECT_REPORT_AND_GUIDE.md)
* [เอกสารสถาปัตยกรรมและลำดับการทำงาน (Workflow & Architecture)](docs/WORKFLOW_AND_ARCHITECTURE.md)
* [แผนและลำดับการพัฒนา (Development Roadmap)](docs/DEVELOPMENT_ROADMAP.md)
* [เอกสารแนวคิดตั้งต้น (Activity 4 PDF)](Activity_4_EduGrant_Final.pdf)

---

## โครงสร้างโปรเจกต์ที่วางแผนไว้

```text
edugrant-dapp/
├── contracts/       # Smart Contracts (เกณฑ์ทุน, ล็อก Hash, คะแนน AI, อุทธรณ์, โอนทุน)
├── ai-service/      # AI ตรวจจับเอกสารปลอม (Forensics/QR) และ AI Merit Scoring
├── backend/         # API เชื่อม Off-chain Storage (Encrypted DB / IPFS) และ e-Donation
├── frontend/        # Web DApp สำหรับนักศึกษา, มหาวิทยาลัย, ผู้ให้ทุน, สภานักศึกษา
└── docs/            # เอกสารออกแบบระบบและแผนการพัฒนา
```
