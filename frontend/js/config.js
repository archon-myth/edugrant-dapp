// Shared configuration, constants, state, and UI utilities for EduGrant V4

window.VERIFICATION_TH = ["รอ AI ตรวจสอบ", "ผ่านการตรวจ (Verified)", "พบพิรุธ (Flagged)"];
window.APPEAL_TH = ["ไม่มีคำร้อง", "รอพิจารณา", "ยืนยันเดิม (Rejected)", "ปรับคะแนนแล้ว (Override)"];

window.ROLE_META = {
  onboarding: { title: "✨ ยินดีต้อนรับ / ลงทะเบียน", hint: "เลือกบทบาทสำหรับกระเป๋า MetaMask ใหม่ของคุณ" },
  pending: { title: "⏳ รอการอนุมัติสิทธิ์", hint: "ส่งคำขอเรียบร้อยแล้ว กรุณารอ University Admin อนุมัติ" },
  student: { title: "🎓 นักศึกษา (ผู้ขอรับทุน)", hint: "อัปโหลดเอกสาร กรอกบัญชีรับเงิน ดูคะแนนจาก AI และยื่นอุทธรณ์" },
  university: { title: "🏛️ มหาวิทยาลัย / คณะกรรมการ", hint: "สร้างกองทุน อนุมัติผู้ให้ทุนและกรรมการ ตรวจผล AI โหวตอุทธรณ์ และ Finalize" },
  donor: { title: "💼 ผู้บริจาค / บริษัทเอกชน", hint: "ร่วมสนับสนุนกองทุน ดู Talent Pool ตรวจเลขบัญชี/QR โอนตรง และออก e-Donation" },
  audit: { title: "🔍 ตรวจสอบ & Log (สภานักศึกษา & สาธารณะ)", hint: "ทุกคนตรวจสอบได้ ไฮไลต์สีเข้มรายการของตัวเอง และจับการแอบแก้ข้อมูลใน DB เทียบกับ Hash บน Blockchain" },
  chain: { title: "🧪 จำลอง Chain (Assignment 1 Lab)", hint: "Sandbox แยกจาก Ethereum Hoodi — เปิดดูกลไกเบื้องหลังของ 7 ขั้นตอน (SHA-256 / Consensus 3-of-3 / Tamper)" },
};

window.OLD_V1_CONTRACT = "0x4a165395c92f71587fdb7dfb14d91fa8e0d5ff07";
window.OLD_V2_CONTRACT = "0x59a2a0f8f32cd6bae80d9a9d60d681157b81fb06";
window.OLD_V3_CONTRACT = "0xd419e46b474aab60422e4bfea9704ed92b4b1fe4";

window.state = {
  provider: null,
  signer: null,
  account: null,
  chainId: null,
  // Resolved identity: "guest" | "new" | "pending_donor" | "pending_committee" | "student" | "donor" | "committee" | "admin" | "council"
  identity: "guest",
  identityProfile: null,
  onchainDonor: null,
  onchainCommittee: null,
  offchainDonor: null,
  offchainCommittee: null,
  offchainStudent: null,
  donorDirectory: {}, // { [walletLower]: { org_name, status, hasOffchain } }
  roles: {
    isAdmin: false,
    isOracle: false,
    isCommittee: false,
    isDonor: false,
    isCouncil: false,
    adminAddr: "",
    oracleAddr: "",
    councilAddr: "",
    committeeQuorum: 1,
  },
  scholarship: null,
  applicants: [],
  lastAiResult: null,
  lastUploadedSlip: null,
  selectedApplicant: null,
};

function $(id) {
  return document.getElementById(id);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function shortAddr(addr) {
  if (!addr || addr === ethers.ZeroAddress) return "-";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function formatThaiDate(unixSec) {
  if (!unixSec) return "-";
  return new Date(Number(unixSec) * 1000).toLocaleString("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function toast(msg, type = "info") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  $("toastContainer").appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function getConfig() {
  return {
    contractAddress: $("contractAddress").value.trim(),
    aiServiceUrl: $("aiServiceUrl").value.trim().replace(/\/$/, ""),
    scholarshipId: Number($("activeScholarshipId").value || 1),
  };
}

function loadSavedConfig() {
  const rawSaved = localStorage.getItem("edugrant_v4_contract_address") || "";
  const lower = rawSaved.toLowerCase();
  const savedAddr =
    rawSaved &&
    lower !== window.OLD_V1_CONTRACT &&
    lower !== window.OLD_V2_CONTRACT &&
    lower !== window.OLD_V3_CONTRACT
      ? rawSaved
      : window.EDUGRANT_DEFAULT_CONTRACT || "";
  localStorage.removeItem("edugrant_contract_address");
  localStorage.removeItem("edugrant_v2_contract_address");
  localStorage.removeItem("edugrant_v3_contract_address");
  const savedAi = localStorage.getItem("edugrant_ai_url") || "http://127.0.0.1:8000";
  const savedId = localStorage.getItem("edugrant_scholarship_id") || "1";
  $("contractAddress").value = savedAddr;
  $("aiServiceUrl").value = savedAi;
  $("activeScholarshipId").value = savedId;
}

function saveConfig() {
  const { contractAddress, aiServiceUrl, scholarshipId } = getConfig();
  localStorage.setItem("edugrant_v4_contract_address", contractAddress);
  localStorage.setItem("edugrant_ai_url", aiServiceUrl);
  localStorage.setItem("edugrant_scholarship_id", String(scholarshipId));
  $("settingsStatusBox").className = "alert success";
  $("settingsStatusBox").textContent = "บันทึกการตั้งค่าเรียบร้อยแล้ว";
  toast("บันทึกการตั้งค่าแล้ว", "success");
  if (state.account) refreshAllOnChain();
}

function donorDisplayLabel(addr) {
  if (!addr || addr === ethers.ZeroAddress) return "-";
  const info = (state.donorDirectory || {})[addr.toLowerCase()];
  if (info && info.org_name && info.org_name !== "Assigned Sponsor") {
    return `${info.org_name} (${shortAddr(addr)})`;
  }
  return shortAddr(addr);
}

function getContract(withSigner = true) {
  const { contractAddress } = getConfig();
  if (!contractAddress || !ethers.isAddress(contractAddress)) {
    throw new Error("กรุณาตั้งค่า Smart Contract Address ที่ถูกต้องในปุ่ม ⚙️ ตั้งค่า");
  }
  if (!state.provider) {
    throw new Error("กรุณากด 'เชื่อมต่อ MetaMask' ก่อนใช้งาน");
  }
  return new ethers.Contract(
    contractAddress,
    window.EDUGRANT_ABI,
    withSigner ? state.signer : state.provider
  );
}

function openModal(id) { $(id).classList.add("open"); }
function closeModal(id) { $(id).classList.remove("open"); }

function renderScoreBars(gpa, award, project) {
  return `
    <div class="score-grid">
      <div class="score-bar-card">
        <div class="score-bar-top"><span>ผลการเรียน (GPA)</span><span>${gpa}/100</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, gpa)}%"></div></div>
      </div>
      <div class="score-bar-card">
        <div class="score-bar-top"><span>รางวัลและเกียรติบัตร</span><span>${award}/100</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, award)}%"></div></div>
      </div>
      <div class="score-bar-card">
        <div class="score-bar-top"><span>โครงงานและผลงานเด่น</span><span>${project}/100</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, project)}%"></div></div>
      </div>
    </div>`;
}

function vBadgeHtml(statusNum) {
  const cls = statusNum === 1 ? "badge-verified" : statusNum === 2 ? "badge-flagged" : "badge-pending";
  return `<span class="badge ${cls}">${window.VERIFICATION_TH[statusNum] || "ไม่ทราบ"}</span>`;
}

function getAllowedViewsForIdentity() {
  const id = state.identity;
  if (id === "admin") return ["home", "student", "university", "donor", "audit", "chain"];
  if (id === "committee") return ["home", "university", "audit", "chain"];
  if (id === "donor") return ["home", "donor", "audit", "chain"];
  if (id === "student") return ["home", "student", "audit", "chain"];
  if (id === "council") return ["home", "audit", "chain"];
  if (id === "pending_donor" || id === "pending_committee") return ["home", "pending", "audit", "chain"];
  if (id === "new") return ["home", "onboarding", "audit", "chain"];
  return ["home", "audit", "chain"];
}

function updateNavForIdentity() {
  const allowed = new Set(getAllowedViewsForIdentity());
  const id = state.identity;
  const isAdmin = id === "admin";

  // Dynamic special tabs for new / pending wallets
  const obTab = $("navTabOnboarding");
  const pdTab = $("navTabPending");
  if (obTab) {
    obTab.style.display = id === "new" ? "inline-flex" : "none";
    obTab.classList.toggle("tab-highlight", id === "new");
  }
  if (pdTab) {
    const isPending = id === "pending_donor" || id === "pending_committee";
    pdTab.style.display = isPending ? "inline-flex" : "none";
    pdTab.classList.toggle("tab-highlight", isPending);
  }

  // Always show main tabs like a real web app, soft-lock tabs outside current role
  document.querySelectorAll(".nav-tab[data-go]").forEach((btn) => {
    const target = btn.dataset.go;
    if (target === "onboarding" || target === "pending") return;
    const isAllowed = allowed.has(target) || target === "home" || target === "audit" || target === "chain";
    btn.classList.toggle("tab-locked", !isAllowed);
    if (!isAllowed) {
      btn.title = "กดเพื่อดูข้อมูลได้ — แต่สิทธิ์สั่งงานจำกัดเฉพาะบทบาทที่ได้รับอนุมัติ";
    } else {
      btn.title = "";
    }
  });

  const switcherNote = $("adminSwitcherTag");
  if (switcherNote) switcherNote.style.display = isAdmin ? "inline-flex" : "none";
}

function navigateTo(view) {
  document.querySelectorAll(".view-panel").forEach((p) => p.classList.remove("active"));
  const target = $(`view-${view}`);
  if (target) target.classList.add("active");

  document.body.dataset.role =
    view === "home" || view === "onboarding" || view === "pending" ? "student" : view;

  const showBanner = view !== "home";
  $("roleBanner").style.display = showBanner ? "flex" : "none";
  $("stepperCard").style.display = view === "home" || view === "onboarding" || view === "pending" || view === "chain" ? "none" : "block";

  if (showBanner && window.ROLE_META[view]) {
    $("roleBannerTitle").textContent = window.ROLE_META[view].title;
    $("roleBannerHint").textContent = window.ROLE_META[view].hint;
    const pill = $("roleBannerAccess");
    if (pill) {
      const allowed = new Set(getAllowedViewsForIdentity());
      if (view === "audit" || view === "chain" || view === "onboarding" || view === "pending") {
        pill.className = "role-access-pill unlocked";
        pill.textContent = view === "audit" ? "👁️ อ่านสาธารณะ (Public)" : view === "chain" ? "🧪 โหมดทดลอง (Prototype)" : "✨ จัดการสิทธิ์กระเป๋า";
      } else if (allowed.has(view)) {
        pill.className = "role-access-pill unlocked";
        pill.textContent = "✅ กระเป๋านี้มีสิทธิ์ใช้งาน";
      } else {
        pill.className = "role-access-pill locked";
        pill.textContent = "🔒 ดูได้อย่างเดียว (ยังไม่มีสิทธิ์)";
      }
    }
  }

  document.querySelectorAll(".nav-tab, .role-pill-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.go === view);
  });
  updateNavForIdentity();
  window.scrollTo({ top: 0, behavior: "smooth" });

  if (view === "chain" && typeof fetchChain === "function") fetchChain().catch(() => {});
  if (view === "student") {
    if (typeof renderMyApplication === "function") renderMyApplication();
    if (typeof loadStudentSelfProfileForm === "function") loadStudentSelfProfileForm();
  }
  if (view === "university") {
    if (typeof renderRolesSummary === "function") renderRolesSummary();
    if (typeof loadCommitteeSelfProfileForm === "function") loadCommitteeSelfProfileForm();
    if (typeof loadApprovalQueues === "function") loadApprovalQueues();
    if (typeof renderUniversityQueue === "function") renderUniversityQueue();
  }
  if (view === "donor") {
    if (typeof loadDonorSelfProfileForm === "function") loadDonorSelfProfileForm();
    if (typeof renderDonorWinners === "function") renderDonorWinners();
  }
  if (view === "audit" && typeof renderAuditView === "function") renderAuditView();
}
