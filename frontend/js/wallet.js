// Wallet connection, On-chain + Off-chain identity detection, Auto Role-Based Router & Onboarding

function identityLabelTH() {
  const map = {
    guest: "ยังไม่เชื่อมต่อ",
    new: "กระเป๋าใหม่ (รอลงทะเบียน)",
    pending_donor: "⏳ องค์กรผู้ให้ทุน (รออนุมัติ)",
    pending_committee: "⏳ กรรมการ (รออนุมัติ)",
    student: "🎓 นักศึกษา",
    donor: "💼 องค์กรผู้ให้ทุน",
    committee: "🏛️ กรรมการ",
    council: "🔍 สภานักศึกษา",
    admin: "🏛️ Admin (ทุกบทบาท)",
  };
  return map[state.identity] || state.identity;
}

function updateTopRoleBadge() {
  $("roleTopBadge").textContent = identityLabelTH();
  $("roleTopBadge").className =
    state.identity === "guest" || state.identity === "new"
      ? "pill-status warn"
      : "pill-status role-active";
}

function updateAccessWarnings() {
  const r = state.roles;
  const studentNotice = $("studentSoloNotice");
  if (studentNotice) {
    if (r.isAdmin) {
      studentNotice.className = "alert info";
      studentNotice.style.display = "block";
      studentNotice.textContent =
        "โหมด Admin Demo: คุณสามารถทดสอบสมัครในมุมมองนักศึกษาได้ — ระบบยังแยกสิทธิ์ตาม Smart Contract เหมือนเดิม";
    } else if (state.identity === "new") {
      studentNotice.className = "alert warning";
      studentNotice.style.display = "block";
      studentNotice.innerHTML =
        `กระเป๋านี้ยังไม่ได้ลงทะเบียนบทบาท — แนะนำกดแท็บ <strong>✨ ลงทะเบียนสิทธิ์</strong> ด้านบนก่อนส่งใบสมัคร เพื่อให้ระบบจดจำกระเป๋าของคุณ`;
    } else if (state.identity !== "student" && state.identity !== "guest") {
      studentNotice.className = "alert warning";
      studentNotice.style.display = "block";
      studentNotice.textContent =
        `กระเป๋านี้มีบทบาทเป็น "${identityLabelTH()}" — สามารถดูฟอร์มมุมมองนักศึกษาได้ (หากจะทดสอบสมัคร แนะนำใช้กระเป๋านักศึกษาแยก)`;
    } else {
      studentNotice.style.display = "none";
    }
  }

  const canUni = r.isAdmin || r.isCommittee || r.isOracle;
  if ($("uniAccessWarning")) {
    $("uniAccessWarning").style.display = canUni ? "none" : "block";
    $("uniAccessWarning").textContent =
      "🔒 กระเป๋านี้ยังไม่มีสิทธิ์เป็น Admin หรือกรรมการ — ดูข้อมูลได้เท่านั้น (Smart Contract จะปฏิเสธ Transaction แก้ไข)";
  }

  const canDonor = r.isAdmin || r.isDonor;
  if ($("donorAccessWarning")) {
    $("donorAccessWarning").style.display = canDonor ? "none" : "block";
    $("donorAccessWarning").textContent =
      "🔒 กระเป๋านี้ยังไม่ได้รับอนุมัติเป็นองค์กรผู้ให้ทุน — กรุณาลงทะเบียน KYB ด้านล่าง (หรือที่แท็บ ✨ ลงทะเบียนสิทธิ์) และรอ Admin อนุมัติ";
  }

  // Always keep donorKybCard visible so Approved donors (including auto-approved) can fill/edit org profile!
  if ($("donorKybCard")) {
    $("donorKybCard").style.display = "block";
  }
}

async function detectIdentityAndRoles() {
  const contract = getContract(false);
  const me = state.account.toLowerCase();

  // 1) Read On-chain roles & profiles
  try {
    const [adminAddr, oracleAddr, councilAddr, isComm, isDon, quorum, onDonor, onComm] = await Promise.all([
      contract.universityAdmin(),
      contract.aiOracle(),
      contract.studentCouncil(),
      contract.isCommittee(state.account),
      contract.isDonor(state.account),
      contract.committeeQuorum().catch(() => 1n),
      contract.getDonorOrg(state.account).catch(() => null),
      contract.getCommitteeMember(state.account).catch(() => null),
    ]);
    state.roles = {
      adminAddr,
      oracleAddr,
      councilAddr,
      isAdmin: adminAddr.toLowerCase() === me,
      isOracle: oracleAddr.toLowerCase() === me,
      isCouncil: councilAddr.toLowerCase() === me,
      isCommittee: Boolean(isComm),
      isDonor: Boolean(isDon),
      committeeQuorum: Number(quorum || 1),
    };
    state.onchainDonor = onDonor && Number(onDonor.registeredAt || 0) > 0
      ? {
          wallet: onDonor.wallet,
          orgName: onDonor.orgName,
          taxIdHash: onDonor.taxIdHash,
          profileHash: onDonor.profileHash,
          status: Number(onDonor.status),
          registeredAt: Number(onDonor.registeredAt),
          updatedAt: Number(onDonor.updatedAt || onDonor.registeredAt),
        }
      : null;
    state.onchainCommittee = onComm && Number(onComm.registeredAt || 0) > 0
      ? {
          wallet: onComm.wallet,
          fullName: onComm.fullName,
          profileHash: onComm.profileHash,
          status: Number(onComm.status),
          registeredAt: Number(onComm.registeredAt),
          updatedAt: Number(onComm.updatedAt || onComm.registeredAt),
        }
      : null;
  } catch (err) {
    toast(`อ่านสิทธิ์จากสัญญาไม่สำเร็จ: ${err.message}`, "warning");
  }

  // 2) Read Off-chain persistent wallet profile
  let offchain = null;
  try {
    const res = await fetch(`${getConfig().aiServiceUrl}/api/auth/whoami/${state.account}`);
    if (res.ok) offchain = await res.json();
  } catch {
    offchain = null;
  }
  state.identityProfile = offchain;

  // 3) Resolve single primary identity for auto-routing
  const r = state.roles;
  if (r.isAdmin) {
    state.identity = "admin";
  } else if (r.isCommittee) {
    state.identity = "committee";
  } else if (r.isDonor) {
    state.identity = "donor";
  } else if (r.isCouncil) {
    state.identity = "council";
  } else if (offchain && offchain.registered) {
    if (offchain.role === "donor") {
      state.identity = offchain.status === "Approved" ? "donor" : "pending_donor";
    } else if (offchain.role === "committee") {
      state.identity = offchain.status === "Approved" ? "committee" : "pending_committee";
    } else if (offchain.role === "student") {
      state.identity = "student";
      if (offchain.anonymized_id && $("stuAnonId")) $("stuAnonId").value = offchain.anonymized_id;
      if (offchain.display_name && $("stuFullName")) $("stuFullName").value = offchain.display_name;
    } else {
      state.identity = "new";
    }
  } else {
    state.identity = "new";
  }

  updateTopRoleBadge();
  updateAccessWarnings();
  updateNavForIdentity();
  if (typeof loadStudentSelfProfileForm === "function") loadStudentSelfProfileForm();
  if (typeof loadCommitteeSelfProfileForm === "function") loadCommitteeSelfProfileForm();
  if (typeof loadDonorSelfProfileForm === "function") loadDonorSelfProfileForm();
}

function renderPendingScreen() {
  const p = state.identityProfile || {};
  const isDonor = state.identity === "pending_donor";
  $("pendingTitle").textContent = isDonor
    ? "⏳ คำขอลงทะเบียนองค์กรผู้ให้ทุนอยู่ระหว่างรอการอนุมัติ"
    : "⏳ คำขอสิทธิ์กรรมการอยู่ระหว่างรอการอนุมัติ";
  $("pendingDetail").innerHTML = `
    <strong>Wallet:</strong> <code>${escapeHtml(state.account)}</code><br>
    <strong>ชื่อที่ลงทะเบียน:</strong> ${escapeHtml(p.display_name || "-")}<br>
    <strong>สถานะปัจจุบัน:</strong> <span class="badge badge-pending">${escapeHtml(p.status || "Pending")}</span><br><br>
    เมื่อ <strong>University Admin</strong> กดอนุมัติแล้ว ให้กดปุ่ม <strong>"ตรวจสอบสิทธิ์อีกครั้ง"</strong> ระบบจะพาเข้าสู่หน้าทำงานของคุณโดยอัตโนมัติ
  `;
}

function routeUserByIdentity() {
  const id = state.identity;
  if (id === "admin" || id === "committee") {
    navigateTo("university");
  } else if (id === "donor") {
    navigateTo("donor");
  } else if (id === "student") {
    navigateTo("student");
  } else if (id === "council") {
    navigateTo("audit");
  } else if (id === "pending_donor" || id === "pending_committee") {
    renderPendingScreen();
    navigateTo("pending");
  } else if (id === "new") {
    if ($("onboardWalletDisplay")) $("onboardWalletDisplay").textContent = state.account;
    navigateTo("onboarding");
  } else {
    navigateTo("home");
  }
}

async function connectWallet() {
  if (!window.ethereum) {
    toast("ไม่พบ MetaMask กรุณาติดตั้ง Extension ก่อนครับ", "error");
    return;
  }
  try {
    state.provider = new ethers.BrowserProvider(window.ethereum);
    await state.provider.send("eth_requestAccounts", []);
    state.signer = await state.provider.getSigner();
    state.account = await state.signer.getAddress();
    const net = await state.provider.getNetwork();
    state.chainId = Number(net.chainId);

    const netLabel = state.chainId === 560048 ? "Ethereum Hoodi (560048)" : `Chain ID: ${state.chainId}`;
    $("networkBadge").textContent = netLabel;
    $("networkBadge").className = state.chainId === 560048 ? "pill-status ok" : "pill-status warn";

    $("accountBadge").textContent = shortAddr(state.account);
    $("accountBadge").className = "pill-status ok";
    $("connectWalletBtn").textContent = "เชื่อมต่อแล้ว";

    await detectIdentityAndRoles();
    await refreshAllOnChain();
    routeUserByIdentity();
    toast(`เข้าสู่ระบบเป็น: ${identityLabelTH()}`, "success");
  } catch (err) {
    toast(`เชื่อมต่อไม่สำเร็จ: ${err.message}`, "error");
  }
}

// --- Load On-chain State ---
async function loadAllScholarships(contract, preferredId) {
  const found = [];
  let maxId = 0;
  try {
    const nextId = Number(await contract.nextScholarshipId());
    maxId = Math.max(0, nextId - 1);
  } catch {
    maxId = 15;
  }
  for (let i = 1; i <= maxId; i++) {
    try {
      const item = await contract.scholarships(i);
      const id = Number(item.id);
      if (id === 0) {
        if (maxId === 15) break;
        continue;
      }
      found.push({
        id,
        universityCode: item.universityCode,
        title: item.title,
        grantAmountTHB: Number(item.grantAmountTHB),
        finalized: Boolean(item.finalized),
      });
    } catch {
      if (maxId === 15) break;
    }
  }

  const sel = $("scholarshipSelect");
  if (found.length === 0) {
    sel.innerHTML = `<option value="1">ยังไม่มีทุนบน Blockchain</option>`;
    return preferredId || 1;
  }
  const targetId = found.some((f) => f.id === Number(preferredId))
    ? Number(preferredId)
    : found[found.length - 1].id;
  sel.innerHTML = found
    .map((f) => {
      const st = f.finalized ? "🔒 Finalized" : "🟢 เปิดอยู่";
      return `<option value="${f.id}" ${f.id === targetId ? "selected" : ""}>#${f.id} — ${escapeHtml(f.title)} (${escapeHtml(f.universityCode)}, ${f.grantAmountTHB.toLocaleString()} บาท) [${st}]</option>`;
    })
    .join("");
  $("activeScholarshipId").value = targetId;
  localStorage.setItem("edugrant_scholarship_id", String(targetId));
  return targetId;
}

async function refreshAllOnChain(skipListReload = false) {
  try {
    const contract = getContract(false);
    let { scholarshipId } = getConfig();
    if (!skipListReload) {
      scholarshipId = await loadAllScholarships(contract, scholarshipId);
    }
    const s = await contract.scholarships(scholarshipId);

    if (Number(s.id) === 0) {
      state.scholarship = null;
      state.applicants = [];
      $("scholarshipQuickMeta").textContent = "ยังไม่มีทุน — Admin สร้างทุนได้ที่หน้า 🏛️ กรรมการ";
    } else {
      state.scholarship = {
        id: Number(s.id),
        universityCode: s.universityCode,
        title: s.title,
        grantAmountTHB: Number(s.grantAmountTHB),
        gpaWeight: Number(s.gpaWeight),
        awardWeight: Number(s.awardWeight),
        projectWeight: Number(s.projectWeight),
        maxRecipients: Number(s.maxRecipients),
        maxDonors: Number(s.maxDonors),
        pledgedSlots: Number(s.pledgedSlots),
        appealDeadline: Number(s.appealDeadline),
        finalized: Boolean(s.finalized),
        allowOpenPledge: Boolean(s.allowOpenPledge),
      };
      const modeLabel = s.allowOpenPledge ? "🟢 เปิดจองเอง" : "🔒 เฉพาะผู้ให้ทุนที่ระบุ";
      $("scholarshipQuickMeta").textContent =
        `เกณฑ์: GPA ${s.gpaWeight}% | รางวัล ${s.awardWeight}% | โครงงาน ${s.projectWeight}% | ` +
        `ผู้ให้ทุน: ${s.pledgedSlots}/${s.maxRecipients} ที่นั่ง (${modeLabel}) | ` +
        (s.finalized ? "🔒 Finalized" : `ปิดอุทธรณ์: ${formatThaiDate(s.appealDeadline)}`);

      const addrs = await contract.getApplicants(scholarshipId);
      const list = [];
      for (const addr of addrs) {
        const app = await contract.getApplication(scholarshipId, addr);
        const [overrides, votes, payoutLogs] = await Promise.all([
          contract.getScoreOverrides(scholarshipId, addr),
          contract.getAppealVotes(scholarshipId, addr).catch(() => []),
          contract.getPayoutChanges(scholarshipId, addr).catch(() => []),
        ]);
        list.push({
          anonymizedId: app.anonymizedId,
          applicant: app.applicant,
          documentHash: app.documentHash,
          payoutInfoHash: app.payoutInfoHash,
          profileHash: app.profileHash || ethers.ZeroHash,
          submittedAt: Number(app.submittedAt),
          profileUpdatedAt: Number(app.profileUpdatedAt || app.submittedAt || 0),
          verificationStatus: Number(app.verificationStatus),
          gpaScore: Number(app.gpaScore),
          awardScore: Number(app.awardScore),
          projectScore: Number(app.projectScore),
          totalScore: Number(app.totalScore),
          aiReasonHash: app.aiReasonHash,
          appealStatus: Number(app.appealStatus),
          appealRequestHash: app.appealRequestHash,
          appealedAt: Number(app.appealedAt),
          isWinner: Boolean(app.isWinner),
          assignedDonor: app.assignedDonor,
          disbursed: Boolean(app.disbursed),
          transferSlipHash: app.transferSlipHash,
          receiptConfirmed: Boolean(app.receiptConfirmed),
          confirmedAt: Number(app.confirmedAt),
          exists: Boolean(app.exists),
          overrides: overrides.map((o) => ({
            timestamp: Number(o.timestamp),
            reviewer: o.reviewer,
            previousTotalScore: Number(o.previousTotalScore),
            newGpaScore: Number(o.newGpaScore),
            newAwardScore: Number(o.newAwardScore),
            newProjectScore: Number(o.newProjectScore),
            newTotalScore: Number(o.newTotalScore),
            approveVotes: Number(o.approveVotes || 0),
            reason: o.reason,
          })),
          appealVotes: votes.map((v) => ({
            reviewer: v.reviewer,
            approveOverride: Boolean(v.approveOverride),
            proposedGpa: Number(v.proposedGpa || 0),
            proposedAward: Number(v.proposedAward || 0),
            proposedProject: Number(v.proposedProject || 0),
            reason: v.reason,
            votedAt: Number(v.votedAt || 0),
          })),
          payoutChanges: payoutLogs.map((p) => ({
            timestamp: Number(p.timestamp),
            previousHash: p.previousHash,
            newHash: p.newHash,
            approvedBy: p.approvedBy,
            reason: p.reason,
          })),
        });
      }
      state.applicants = list;
      if (typeof renderPoolPledgePanel === "function") renderPoolPledgePanel(contract, scholarshipId);
      if (typeof renderAdminFundingPanel === "function") renderAdminFundingPanel(contract, scholarshipId);
    }

    updateStepper();
    if (typeof renderMyApplication === "function") renderMyApplication();
    if (typeof renderUniversityQueue === "function") renderUniversityQueue();
    if (typeof renderRolesSummary === "function") renderRolesSummary();
    if (typeof loadApprovalQueues === "function") await loadApprovalQueues();
    if (typeof renderPoolPledgePanel === "function" && state.scholarship) renderPoolPledgePanel(contract, scholarshipId);
    if (typeof renderAdminFundingPanel === "function" && state.scholarship) renderAdminFundingPanel(contract, scholarshipId);
    if (typeof renderAdminPayoutRequests === "function") renderAdminPayoutRequests(contract, scholarshipId);
    if (typeof renderDonorWinners === "function") renderDonorWinners();
    if (typeof renderAuditView === "function") renderAuditView();
  } catch (err) {
    toast(`โหลดข้อมูล Blockchain ไม่สำเร็จ: ${err.message}`, "error");
  }
}

function updateStepper() {
  const s = state.scholarship;
  const apps = state.applicants;
  const doneMap = {
    1: Boolean(s),
    2: apps.length > 0,
    3: apps.some((a) => a.verificationStatus !== 0),
    4: apps.some((a) => a.verificationStatus !== 0),
    5: apps.some((a) => a.verificationStatus !== 0),
    6: apps.some((a) => a.appealStatus !== 0) || Boolean(s && s.finalized),
    7: apps.some((a) => a.disbursed),
  };
  let foundCurrent = false;
  document.querySelectorAll("#workflowStepper .step-item").forEach((el) => {
    const n = Number(el.dataset.step);
    el.classList.remove("done", "current");
    if (doneMap[n]) el.classList.add("done");
    else if (!foundCurrent) {
      el.classList.add("current");
      foundCurrent = true;
    }
  });
}

async function loadPublicStats() {
  try {
    const res = await fetch(`${getConfig().aiServiceUrl}/api/stats`);
    if (!res.ok) return;
    const d = await res.json();
    $("statTotalApps").textContent = d.total_applications ?? 0;
    $("statVerified").textContent = d.verified_count ?? 0;
    $("statFlagged").textContent = d.flagged_count ?? 0;
    $("statAvgGpa").textContent = Number(d.avg_gpa ?? 0).toFixed(2);
    $("statMaxScore").textContent = d.max_weighted_score ?? 0;
    $("statAvgScore").textContent = d.avg_weighted_score ?? 0;
  } catch {
    // AI service offline
  }
}

// --- Onboarding Form Actions (New Wallet) ---
function bindWalletAndOnboardingEvents() {
  // Segmented role picker inside onboarding card
  document.querySelectorAll(".onboard-tab[data-ob-role]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const role = btn.dataset.obRole;
      document.querySelectorAll(".onboard-tab[data-ob-role]").forEach((b) => {
        const active = b.dataset.obRole === role;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll(".onboard-pane").forEach((p) => {
        p.classList.toggle("active", p.id === `ob-pane-${role}`);
      });
    });
  });

  $("connectWalletBtn").addEventListener("click", connectWallet);
  $("heroConnectBtn").addEventListener("click", connectWallet);
  $("heroRefreshBtn").addEventListener("click", () => {
    loadPublicStats();
    if (state.account) refreshAllOnChain();
    toast("รีเฟรชข้อมูลแล้ว", "info");
  });
  $("recheckRoleBtn").addEventListener("click", async () => {
    await detectIdentityAndRoles();
    routeUserByIdentity();
  });

  $("scholarshipSelect").addEventListener("change", () => {
    const chosenId = Number($("scholarshipSelect").value || 1);
    $("activeScholarshipId").value = chosenId;
    localStorage.setItem("edugrant_scholarship_id", String(chosenId));
    if (state.account) refreshAllOnChain(true);
  });
  $("refreshScholarshipsBtn").addEventListener("click", () => {
    if (!state.account) return toast("กรุณาเชื่อมต่อ MetaMask ก่อน", "warning");
    refreshAllOnChain(false);
  });

  // Register as Student (auto-routes to Student Portal forever for this wallet!)
  $("onboardStudentBtn").addEventListener("click", async () => {
    if (!state.account) return;
    const fullName = $("obStuName").value.trim();
    const anonId = $("obStuAnonId").value.trim();
    if (!fullName) return toast("กรุณากรอกชื่อ-นามสกุล", "warning");
    try {
      const res = await fetch(`${getConfig().aiServiceUrl}/api/auth/register-student`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet: state.account, full_name: fullName, anonymized_id: anonId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || "Register failed");
      $("stuFullName").value = d.display_name;
      $("stuAnonId").value = d.anonymized_id;
      await detectIdentityAndRoles();
      navigateTo("student");
      toast("ลงทะเบียนนักศึกษาสำเร็จ — ครั้งหน้าเชื่อมต่อกระเป๋านี้จะเข้าหน้านักศึกษาอัตโนมัติ!", "success");
    } catch (err) {
      toast(err.message, "error");
    }
  });

  // Register as Donor Org (KYB -> Pending until Admin approves)
  $("onboardDonorBtn").addEventListener("click", async () => {
    if (!state.account) return;
    const orgName = $("obDonorOrg").value.trim();
    const taxId = $("obDonorTax").value.trim();
    const email = $("obDonorEmail").value.trim();
    if (!orgName || !taxId) return toast("กรุณากรอกชื่อองค์กรและ Tax ID", "warning");
    try {
      const res = await fetch(`${getConfig().aiServiceUrl}/api/donors/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wallet: state.account,
          org_name: orgName,
          business_type: $("obDonorBiz").value.trim(),
          website: $("obDonorWeb").value.trim(),
          tax_id: taxId,
          contact_email: email,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || "Register donor failed");
      const tx = await getContract(true).registerDonor(d.org_name, d.tax_id_hash, d.profile_hash);
      await tx.wait();
      await detectIdentityAndRoles();
      renderPendingScreen();
      navigateTo("pending");
      toast("ส่งคำขอลงทะเบียนผู้ให้ทุนแล้ว รอ Admin อนุมัติ", "success");
    } catch (err) {
      toast(err.reason || err.message, "error");
    }
  });

  // Request Committee Role (Pending until Admin approves)
  $("onboardCommitteeBtn").addEventListener("click", async () => {
    if (!state.account) return;
    const fullName = $("obCommName").value.trim();
    const dept = $("obCommDept").value.trim();
    const email = $("obCommEmail").value.trim();
    if (!fullName || !email) return toast("กรุณากรอกชื่อและอีเมลมหาวิทยาลัย", "warning");
    try {
      const res = await fetch(`${getConfig().aiServiceUrl}/api/committees/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet: state.account, full_name: fullName, department: dept, email }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || "Request committee failed");
      const tx = await getContract(true).requestCommittee(d.full_name, d.profile_hash);
      await tx.wait();
      await detectIdentityAndRoles();
      renderPendingScreen();
      navigateTo("pending");
      toast("ส่งคำขอสิทธิ์กรรมการแล้ว รอ Admin อนุมัติ", "success");
    } catch (err) {
      toast(err.reason || err.message, "error");
    }
  });

  if (window.ethereum) {
    window.ethereum.on("accountsChanged", () => {
      if (state.provider) connectWallet();
    });
    window.ethereum.on("chainChanged", () => window.location.reload());
  }
}
