// Shared configuration, constants, state, and UI utilities for EduGrant V2

window.VERIFICATION_TH = ["รอ AI ตรวจสอบ", "ผ่านการตรวจ (Verified)", "พบพิรุธ (Flagged)"];
window.APPEAL_TH = ["ไม่มีคำร้อง", "รอพิจารณา", "ยืนยันเดิม (Rejected)", "ปรับคะแนนแล้ว (Override)"];

window.ROLE_META = {
  onboarding: { title: "✨ ยินดีต้อนรับ / ลงทะเบียน", hint: "เลือกบทบาทสำหรับกระเป๋า MetaMask ใหม่ของคุณ" },
  pending: { title: "⏳ รอการอนุมัติสิทธิ์", hint: "ส่งคำขอเรียบร้อยแล้ว กรุณารอ University Admin อนุมัติ" },
  student: { title: "🎓 นักศึกษา (ผู้ขอรับทุน)", hint: "อัปโหลดเอกสาร กรอกบัญชีรับเงิน ดูคะแนนจาก AI และยื่นอุทธรณ์" },
  university: { title: "🏛️ มหาวิทยาลัย / คณะกรรมการ", hint: "สร้างกองทุน อนุมัติผู้ให้ทุนและกรรมการ ตรวจผล AI โหวตอุทธรณ์ และ Finalize" },
  donor: { title: "💼 ผู้บริจาค / บริษัทเอกชน", hint: "ร่วมสนับสนุนกองทุน ดู Talent Pool ตรวจเลขบัญชี/QR โอนตรง และออก e-Donation" },
  audit: { title: "🔍 สภานักศึกษา (ตรวจสอบ)", hint: "โหมดอ่านอย่างเดียว ตรวจสอบคะแนน โหวตกรรมการ และประวัติการแก้ไขทั้งหมด" },
  chain: { title: "⛓️ Blockchain & Consensus (Assignment 1)", hint: "ทดลอง Custom Chain 6 Blocks, Multi-Party Consensus 3-of-3 และจับการแก้ไข" },
};

window.OLD_V1_CONTRACT = "0x4a165395c92f71587fdb7dfb14d91fa8e0d5ff07";

window.state = {
  provider: null,
  signer: null,
  account: null,
  chainId: null,
  // Resolved identity: "guest" | "new" | "pending_donor" | "pending_committee" | "student" | "donor" | "committee" | "admin" | "council"
  identity: "guest",
  identityProfile: null,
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
  const rawSaved = localStorage.getItem("edugrant_v2_contract_address") || "";
  const savedAddr =
    rawSaved && rawSaved.toLowerCase() !== window.OLD_V1_CONTRACT
      ? rawSaved
      : window.EDUGRANT_DEFAULT_CONTRACT || "";
  localStorage.removeItem("edugrant_contract_address");
  const savedAi = localStorage.getItem("edugrant_ai_url") || "http://127.0.0.1:8000";
  const savedId = localStorage.getItem("edugrant_scholarship_id") || "1";
  $("contractAddress").value = savedAddr;
  $("aiServiceUrl").value = savedAi;
  $("activeScholarshipId").value = savedId;
}

function saveConfig() {
  const { contractAddress, aiServiceUrl, scholarshipId } = getConfig();
  localStorage.setItem("edugrant_v2_contract_address", contractAddress);
  localStorage.setItem("edugrant_ai_url", aiServiceUrl);
  localStorage.setItem("edugrant_scholarship_id", String(scholarshipId));
  $("settingsStatusBox").className = "alert success";
  $("settingsStatusBox").textContent = "บันทึกการตั้งค่าเรียบร้อยแล้ว";
  toast("บันทึกการตั้งค่าแล้ว", "success");
  if (state.account) refreshAllOnChain();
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
  if (id === "admin") return ["student", "university", "donor", "audit", "chain"];
  if (id === "committee") return ["university", "audit", "chain"];
  if (id === "donor") return ["donor", "audit", "chain"];
  if (id === "student") return ["student", "audit", "chain"];
  if (id === "council") return ["audit", "chain"];
  if (id === "pending_donor" || id === "pending_committee") return ["pending", "audit", "chain"];
  if (id === "new") return ["onboarding", "audit", "chain"];
  return ["home", "audit", "chain"];
}

function updateNavForIdentity() {
  const allowed = new Set(getAllowedViewsForIdentity());
  const isAdmin = state.identity === "admin";
  document.querySelectorAll(".role-pill-btn[data-go]").forEach((btn) => {
    const target = btn.dataset.go;
    if (target === "home") {
      btn.style.display = isAdmin || state.identity === "guest" ? "inline-flex" : "none";
      return;
    }
    btn.style.display = allowed.has(target) ? "inline-flex" : "none";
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
  }

  document.querySelectorAll(".role-pill-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.go === view);
  });
  updateNavForIdentity();

  if (view === "chain" && typeof fetchChain === "function") fetchChain().catch(() => {});
  if (view === "student" && typeof renderMyApplication === "function") renderMyApplication();
  if (view === "university") {
    if (typeof renderRolesSummary === "function") renderRolesSummary();
    if (typeof loadApprovalQueues === "function") loadApprovalQueues();
    if (typeof renderUniversityQueue === "function") renderUniversityQueue();
  }
  if (view === "donor" && typeof renderDonorWinners === "function") renderDonorWinners();
  if (view === "audit" && typeof renderAuditView === "function") renderAuditView();
}
