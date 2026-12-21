// University Admin & Committee Portal

function renderRolesSummary() {
  if (!state.account || !$("currentRolesBox")) return;
  const r = state.roles;
  $("currentRolesBox").innerHTML = `
    <strong>สิทธิ์ปัจจุบันบน EduGrantV4:</strong><br>
    Admin: <code>${shortAddr(r.adminAddr)}</code> ·
    AI Oracle: <code>${shortAddr(r.oracleAddr)}</code> ·
    สภานักศึกษา: <code>${shortAddr(r.councilAddr)}</code> ·
    <strong>Committee Quorum: ${r.committeeQuorum || 1} เสียง</strong>`;
  if ($("quorumSelect")) $("quorumSelect").value = String(r.committeeQuorum || 1);
}

window.knownDonors = [];
window.assignedDonorSet = new Set();

function buildDonorOptionsHtml(selectedVal = "", excludeAssigned = false) {
  const donors = window.knownDonors || [];
  const opts = [`<option value="">-- เลือกองค์กรผู้ให้ทุน --</option>`];
  const seen = new Set();
  let addedCount = 0;
  for (const d of donors) {
    const w = d.wallet;
    if (!w || seen.has(w.toLowerCase())) continue;
    if (excludeAssigned && window.assignedDonorSet.has(w.toLowerCase())) continue;
    seen.add(w.toLowerCase());
    addedCount++;
    const sel = selectedVal && selectedVal.toLowerCase() === w.toLowerCase() ? "selected" : "";
    const statusIcon = d.status === "Approved" ? "✅" : d.status === "Rejected" ? "❌" : "⏳";
    opts.push(`<option value="${escapeHtml(w)}" ${sel}>${statusIcon} ${escapeHtml(d.org_name || "Donor")} (${escapeHtml(d.status || "-")}) — ${shortAddr(w)}</option>`);
  }
  if (addedCount === 0) {
    opts.push(`<option value="" disabled>${excludeAssigned ? "(ผู้ให้ทุนทั้งหมดอยู่ในกองทุนนี้แล้ว)" : "(ยังไม่มีผู้ให้ทุนลงทะเบียน KYB)"}</option>`);
  }
  const isCustom = selectedVal && selectedVal !== "__custom__" && !seen.has(selectedVal.toLowerCase());
  opts.push(`<option value="__custom__" ${selectedVal === "__custom__" || isCustom ? "selected" : ""}>✏️ พิมพ์ Wallet Address เอง...</option>`);
  return opts.join("");
}

function refreshDonorDropdowns() {
  const assignSel = $("assignDonorSelect");
  if (assignSel) {
    const prev = assignSel.value;
    assignSel.innerHTML = buildDonorOptionsHtml(prev, true);
  }
  document.querySelectorAll("#designatedDonorsRows .designated-donor-row").forEach((row) => {
    const sel = row.querySelector(".dd-select");
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = buildDonorOptionsHtml(prev, false);
  });
}

function addDesignatedDonorRow(defaultAddr = "", defaultSlots = 1) {
  const wrap = $("designatedDonorsRows");
  if (!wrap) return;
  const row = document.createElement("div");
  row.className = "designated-donor-row";
  row.style.cssText = "display:grid; grid-template-columns: 1fr 110px auto; gap:8px; align-items:start;";
  const inKnown = (window.knownDonors || []).some((d) => d.wallet.toLowerCase() === (defaultAddr || "").toLowerCase());
  const useCustom = Boolean(defaultAddr) && !inKnown;
  row.innerHTML = `
    <div>
      <select class="dd-select">${buildDonorOptionsHtml(useCustom ? "__custom__" : defaultAddr)}</select>
      <input class="dd-addr" placeholder="วาง Wallet Address ผู้ให้ทุน (0x...)" value="${escapeHtml(useCustom ? defaultAddr : "")}" style="display:${useCustom ? "block" : "none"}; margin-top:6px;" />
    </div>
    <input class="dd-slots" type="number" min="1" value="${Number(defaultSlots || 1)}" title="จำนวนที่นั่งทุน" />
    <button type="button" class="btn-danger btn-sm dd-remove">ลบ</button>`;
  const sel = row.querySelector(".dd-select");
  const inp = row.querySelector(".dd-addr");
  sel.addEventListener("change", () => {
    inp.style.display = sel.value === "__custom__" ? "block" : "none";
    if (sel.value !== "__custom__") inp.value = "";
  });
  row.querySelector(".dd-remove").addEventListener("click", () => row.remove());
  wrap.appendChild(row);
}

function collectDesignatedDonors() {
  const addrs = [];
  const slots = [];
  document.querySelectorAll("#designatedDonorsRows .designated-donor-row").forEach((row) => {
    const sel = row.querySelector(".dd-select");
    const inp = row.querySelector(".dd-addr");
    const addr = (sel && sel.value !== "__custom__" ? sel.value : inp.value).trim();
    const slot = Number(row.querySelector(".dd-slots").value || 0);
    if (!addr) return;
    if (!ethers.isAddress(addr)) throw new Error(`Wallet Address ผู้ให้ทุนไม่ถูกต้อง: ${addr}`);
    if (slot <= 0) throw new Error(`จำนวนที่นั่งต้องมากกว่า 0 สำหรับ ${shortAddr(addr)}`);
    addrs.push(addr);
    slots.push(slot);
  });
  return { addrs, slots };
}

async function renderAdminFundingPanel(contract, scholarshipId) {
  const meta = $("adminFundingMeta");
  const listWrap = $("adminAssignedDonorsList");
  const toggleBtn = $("toggleOpenPledgeBtn");
  const s = state.scholarship;
  if (!meta || !listWrap || !toggleBtn) return;

  if (!s) {
    meta.textContent = "ยังไม่มีทุนที่เลือก";
    listWrap.className = "empty-state";
    listWrap.textContent = "สร้างทุนใหม่ด้านบนก่อน";
    toggleBtn.disabled = true;
    return;
  }

  const modeBadge = s.allowOpenPledge
    ? "🟢 เปิดรับผู้ให้ทุนจองเอง (Open Pledge)"
    : "🔒 ปิดเฉพาะผู้ให้ทุนที่ Admin ระบุ";
  meta.innerHTML = `ทุน #${s.id}: <strong>${escapeHtml(s.title)}</strong> · จองแล้ว <strong>${s.pledgedSlots}/${s.maxRecipients}</strong> ที่นั่ง · สูงสุด ${s.maxDonors} องค์กร · ${modeBadge}`;
  toggleBtn.disabled = Boolean(s.finalized) || !state.roles.isAdmin;
  toggleBtn.textContent = s.allowOpenPledge ? "🔒 เปลี่ยนเป็นปิดรับจองเอง" : "🟢 เปิดให้ผู้ให้ทุนจองเอง";

  try {
    const donors = await contract.getScholarshipDonors(scholarshipId);
    window.assignedDonorSet = new Set(donors.map((addr) => addr.toLowerCase()));
    refreshDonorDropdowns();
    if (!donors.length) {
      listWrap.className = "empty-state";
      listWrap.textContent = "ยังไม่มีผู้ให้ทุนถูกผูกไว้ (สามารถมอบหมายด้านล่าง หรือเปิด Open Pledge ให้จองเองได้ — หากปล่อยว่างจน Finalize จะใช้กองทุนมหาวิทยาลัยอัตโนมัติ)";
      return;
    }
    const cards = [];
    for (const addr of donors) {
      const p = await contract.getDonorPledge(scholarshipId, addr);
      cards.push(`
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 12px; background:var(--surface-muted); border:1px solid var(--border); border-radius:8px; margin-bottom:6px;">
          <div><strong>${escapeHtml(donorDisplayLabel(addr))}</strong> <code style="font-size:0.75rem;color:var(--muted);">${addr}</code> · <span class="badge badge-verified">${Number(p.slotCount)} ที่นั่ง</span></div>
          ${!s.finalized && state.roles.isAdmin ? `<button type="button" class="btn-danger btn-sm" data-rm-donor="${addr}">ถอดออก</button>` : ""}
        </div>`);
    }
    listWrap.className = "";
    listWrap.innerHTML = cards.join("");
    listWrap.querySelectorAll("[data-rm-donor]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          const tx = await getContract(true).removeDonorAllocation(scholarshipId, btn.dataset.rmDonor);
          await tx.wait();
          toast("ถอดผู้ให้ทุนออกจากกองทุนแล้ว", "success");
          refreshAllOnChain(true);
        } catch (err) {
          toast(`ถอดผู้ให้ทุนไม่สำเร็จ: ${err.reason || err.message}`, "error");
        }
      });
    });
  } catch {
    listWrap.className = "empty-state";
    listWrap.textContent = "โหลดรายชื่อผู้ให้ทุนไม่สำเร็จ";
  }
}

async function loadApprovalQueues() {
  const { aiServiceUrl } = getConfig();
  const dWrap = $("donorApprovalList");
  const cWrap = $("committeeApprovalList");
  if (!dWrap || !cWrap) return;

  try {
    const [dRes, cRes] = await Promise.all([
      fetch(`${aiServiceUrl}/api/donors?include_sensitive=true`),
      fetch(`${aiServiceUrl}/api/committees?include_sensitive=true`),
    ]);
    const donors = (await dRes.json()).donors || [];
    const comms = (await cRes.json()).committees || [];

    // Merge off-chain KYB donors with on-chain registered donors (e.g. University Default Fund / Auto-approved Sponsor)
    const stNames = ["None", "Pending", "Approved", "Rejected"];
    const mergedMap = new Map();
    for (const d of donors) {
      mergedMap.set(d.wallet.toLowerCase(), {
        wallet: d.wallet,
        org_name: d.org_name,
        tax_id: d.tax_id || "",
        contact_email: d.contact_email || "",
        status: d.status,
        hasOffchain: true,
        taxIdHash: d.tax_id_hash || ethers.ZeroHash,
      });
    }
    if (state.account && state.provider) {
      try {
        const contract = getContract(false);
        const onChainList = await contract.getDonorList();
        for (const w of onChainList) {
          const info = await contract.getDonorOrg(w);
          const onStatus = stNames[Number(info.status)] || "Approved";
          const key = w.toLowerCase();
          if (mergedMap.has(key)) {
            // On-chain status is authoritative!
            const prev = mergedMap.get(key);
            prev.status = onStatus;
            if (!prev.org_name && info.orgName) prev.org_name = info.orgName;
            prev.onchainOrgName = info.orgName;
            prev.taxIdHash = info.taxIdHash;
          } else {
            mergedMap.set(key, {
              wallet: w,
              org_name: info.orgName || "On-chain Donor",
              onchainOrgName: info.orgName,
              tax_id: "",
              contact_email: "",
              status: onStatus,
              hasOffchain: false,
              taxIdHash: info.taxIdHash,
            });
          }
        }
      } catch {
        // ignore if contract not set yet
      }
    }
    const mergedDonors = Array.from(mergedMap.values());
    window.knownDonors = mergedDonors;
    state.donorDirectory = Object.fromEntries(mergedDonors.map((d) => [d.wallet.toLowerCase(), d]));
    refreshDonorDropdowns();

    // Merge off-chain committees with on-chain committeeList so Admin/auto-added committees are visible too
    const commMap = new Map();
    for (const c of comms) {
      commMap.set(c.wallet.toLowerCase(), { ...c, hasOffchain: true });
    }
    if (state.account && state.provider) {
      try {
        const contract = getContract(false);
        const onComms = await contract.getCommitteeList();
        for (const w of onComms) {
          const info = await contract.getCommitteeMember(w);
          const onStatus = stNames[Number(info.status)] || "Approved";
          const key = w.toLowerCase();
          if (commMap.has(key)) {
            commMap.get(key).status = onStatus;
          } else {
            commMap.set(key, {
              wallet: w,
              full_name: info.fullName || "On-chain Committee",
              department: "-",
              email: "",
              status: onStatus,
              hasOffchain: false,
            });
          }
        }
      } catch {
        // ignore
      }
    }
    const mergedComms = Array.from(commMap.values());

    if (mergedDonors.length === 0) {
      dWrap.className = "empty-state";
      dWrap.textContent = "ยังไม่มีคำขอลงทะเบียนองค์กรผู้ให้ทุน";
    } else {
      dWrap.className = "";
      dWrap.innerHTML = mergedDonors
        .map((d) => {
          const isAdminWallet = state.roles.adminAddr && d.wallet.toLowerCase() === state.roles.adminAddr.toLowerCase();
          const missingTag = !d.hasOffchain || d.onchainOrgName === "Assigned Sponsor"
            ? ` <span class="badge badge-pending" style="font-size:0.7rem;">ยังไม่กรอก KYB</span>`
            : "";
          const actions = isAdminWallet
            ? `<span class="badge badge-neutral" style="font-size:0.72rem;">🛡️ บัญชีหลัก Admin</span>`
            : d.status === "Approved"
            ? `<button class="btn-danger btn-sm" data-app-donor="${d.wallet}" data-ok="false">🚫 เพิกถอนสิทธิ์</button>`
            : d.status === "Rejected"
            ? `<button class="btn-donor btn-sm" data-app-donor="${d.wallet}" data-ok="true">✅ อนุมัติอีกครั้ง</button>`
            : `<button class="btn-donor btn-sm" data-app-donor="${d.wallet}" data-ok="true">✅ อนุมัติ</button>
               <button class="btn-danger btn-sm" data-app-donor="${d.wallet}" data-ok="false">❌ ปฏิเสธ</button>`;
          return `
          <div class="alert ${d.status === "Approved" ? "success" : d.status === "Rejected" ? "danger" : "warning"}" style="margin-top:6px;">
            <strong>${escapeHtml(d.org_name)}</strong> (${escapeHtml(d.status)})${missingTag}<br>
            <span style="font-size:0.78rem;">Wallet: ${shortAddr(d.wallet)} · Tax ID: ${escapeHtml(d.tax_id || "-")} · ${escapeHtml(d.contact_email || "-")}</span>
            <div class="row-actions" style="margin-top:6px;">${actions}</div>
          </div>`;
        })
        .join("");
      dWrap.querySelectorAll("[data-app-donor]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const w = btn.dataset.appDonor;
          const ok = btn.dataset.ok === "true";
          try {
            const tx = await getContract(true).approveDonor(w, ok);
            await tx.wait();
            await fetch(`${aiServiceUrl}/api/donors/${w}/status`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: ok ? "Approved" : "Rejected" }),
            }).catch(() => {});
            toast(ok ? "อนุมัติองค์กรผู้ให้ทุนแล้ว" : "ปฏิเสธคำขอแล้ว", "success");
            loadApprovalQueues();
          } catch (err) {
            toast(err.reason || err.message, "error");
          }
        });
      });
    }

    if (mergedComms.length === 0) {
      cWrap.className = "empty-state";
      cWrap.textContent = "ยังไม่มีคำขอเป็นกรรมการ";
    } else {
      cWrap.className = "";
      cWrap.innerHTML = mergedComms
        .map((c) => {
          const isAdminWallet = state.roles.adminAddr && c.wallet.toLowerCase() === state.roles.adminAddr.toLowerCase();
          const missingTag = !c.hasOffchain ? ` <span class="badge badge-pending" style="font-size:0.7rem;">ยังไม่กรอกโปรไฟล์</span>` : "";
          const actions = isAdminWallet
            ? `<span class="badge badge-neutral" style="font-size:0.72rem;">🛡️ บัญชีหลัก Admin</span>`
            : c.status === "Approved"
            ? `<button class="btn-danger btn-sm" data-app-comm="${c.wallet}" data-ok="false">🚫 เพิกถอนสิทธิ์</button>`
            : c.status === "Rejected"
            ? `<button class="btn-university btn-sm" data-app-comm="${c.wallet}" data-ok="true">✅ อนุมัติอีกครั้ง</button>`
            : `<button class="btn-university btn-sm" data-app-comm="${c.wallet}" data-ok="true">✅ อนุมัติ</button>
               <button class="btn-danger btn-sm" data-app-comm="${c.wallet}" data-ok="false">❌ ปฏิเสธ</button>`;
          return `
          <div class="alert ${c.status === "Approved" ? "success" : c.status === "Rejected" ? "danger" : "warning"}" style="margin-top:6px;">
            <strong>${escapeHtml(c.full_name)}</strong> — ${escapeHtml(c.department || "-")} (${escapeHtml(c.status)})${missingTag}<br>
            <span style="font-size:0.78rem;">Wallet: ${shortAddr(c.wallet)} · ${escapeHtml(c.email || "-")}</span>
            <div class="row-actions" style="margin-top:6px;">${actions}</div>
          </div>`;
        })
        .join("");
      cWrap.querySelectorAll("[data-app-comm]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const w = btn.dataset.appComm;
          const ok = btn.dataset.ok === "true";
          try {
            const tx = await getContract(true).approveCommittee(w, ok);
            await tx.wait();
            await fetch(`${aiServiceUrl}/api/committees/${w}/status`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: ok ? "Approved" : "Rejected" }),
            }).catch(() => {});
            toast(ok ? "อนุมัติกรรมการแล้ว" : "ปฏิเสธคำขอแล้ว", "success");
            loadApprovalQueues();
          } catch (err) {
            toast(err.reason || err.message, "error");
          }
        });
      });
    }
  } catch {
    // AI service offline
  }
}

function renderUniversityQueue() {
  const wrap = $("uniQueueWrap");
  if (!wrap) return;
  if (!state.account) {
    wrap.className = "empty-state";
    wrap.textContent = "กรุณาเชื่อมต่อ MetaMask เพื่อโหลดคิวผู้สมัคร";
    return;
  }
  if (state.applicants.length === 0) {
    wrap.className = "empty-state";
    wrap.textContent = "ยังไม่มีนักศึกษาส่งใบสมัครเข้ามาในทุนนี้";
    return;
  }

  wrap.className = "table-wrap";
  const canRecordAi = state.roles.isAdmin || state.roles.isOracle;
  const q = state.roles.committeeQuorum || 1;
  const rows = state.applicants
    .map((a, idx) => {
      const votes = a.appealVotes || [];
      const okVotes = votes.filter((v) => v.approveOverride).length;
      const noVotes = votes.filter((v) => !v.approveOverride).length;
      const isTie = a.appealStatus === 1 && votes.length >= q && okVotes < q && noVotes < q;
      const appealCell =
        a.appealStatus === 0
          ? "-"
          : a.appealStatus === 1
          ? `<span class="badge badge-pending">รอพิจารณา (✅${okVotes} / ❌${noVotes} · เป้า ${q})</span>${isTie ? `<br><span class="badge badge-flagged" style="font-size:0.7rem;margin-top:3px;">⚠️ เสียงยังไม่ครบมติ — รอกรรมการคนที่ 3</span>` : ""}`
          : `<span class="badge ${a.appealStatus === 3 ? "badge-verified" : "badge-neutral"}">${APPEAL_TH[a.appealStatus]} (✅${okVotes} / ❌${noVotes})</span>`;
      const myVoted = state.account && votes.some((v) => v.reviewer.toLowerCase() === state.account.toLowerCase());
      return `
      <tr>
        <td><strong>${escapeHtml(a.anonymizedId)}</strong><br><span style="color:var(--muted);font-size:0.75rem;">${shortAddr(a.applicant)}</span></td>
        <td>${vBadgeHtml(a.verificationStatus)}</td>
        <td>${a.verificationStatus === 0 ? "-" : `${a.gpaScore}/${a.awardScore}/${a.projectScore} = <strong>${a.totalScore}</strong>`}</td>
        <td>${appealCell}</td>
        <td>
          <div class="row-actions" style="margin-top:0; gap:6px;">
            <button class="btn-secondary btn-sm" data-view-profile="${idx}">📄 ดูข้อมูล &amp; ไฟล์</button>
            <button class="btn-secondary btn-sm" data-open-ai="${idx}" ${canRecordAi ? "" : `title="เฉพาะ Admin / AI Oracle เท่านั้นที่บันทึกผล AI ได้"`}>${canRecordAi ? "🤖 บันทึกผล AI" : "🔒 ดูผล AI"}</button>
            ${a.appealStatus === 1 ? `<button class="btn-warning btn-sm" data-open-appeal="${idx}" ${myVoted ? "disabled" : ""}>${myVoted ? "✓ โหวตแล้ว" : "⚖️ โหวตอุทธรณ์"}</button>` : ""}
          </div>
        </td>
      </tr>`;
    })
    .join("");
  wrap.innerHTML = `<table><thead><tr><th>ผู้สมัคร</th><th>สถานะเอกสาร</th><th>คะแนน</th><th>อุทธรณ์</th><th>จัดการ</th></tr></thead><tbody>${rows}</tbody></table>`;

  wrap.querySelectorAll("[data-view-profile]").forEach((btn) => {
    btn.addEventListener("click", () => openProfileModal(state.applicants[Number(btn.dataset.viewProfile)], "committee"));
  });
  wrap.querySelectorAll("[data-open-ai]").forEach((btn) => {
    btn.addEventListener("click", () => openRecordAiModal(state.applicants[Number(btn.dataset.openAi)]));
  });
  wrap.querySelectorAll("[data-open-appeal]").forEach((btn) => {
    btn.addEventListener("click", () => openResolveAppealModal(state.applicants[Number(btn.dataset.openAppeal)]));
  });
}

async function openRecordAiModal(app) {
  state.selectedApplicant = app;
  $("modalAiMeta").innerHTML = `ผู้สมัคร: <strong>${escapeHtml(app.anonymizedId)}</strong> (${shortAddr(app.applicant)})`;
  const preview = $("modalAiReportPreview");
  if (preview) preview.innerHTML = "";

  const showPreview = (report) => {
    if (!preview || !report) return;
    const passed = Boolean(report.verification?.passed);
    const flags = (report.verification?.flags || []).map((f) => `<li>${escapeHtml(f)}</li>`).join("");
    const reasons = (report.scoring?.report?.reasoning || []).map((r) => `<li>${escapeHtml(r)}</li>`).join("");
    preview.innerHTML = `
      <div class="alert ${passed ? "success" : "danger"}" style="margin-top:0;">
        <strong>${passed ? "✅ ผลตรวจจาก AI: ผ่านการตรวจเอกสาร (Verified)" : "🚨 แจ้งเตือนสำหรับกรรมการ: AI พบพิรุธเอกสารปลอม (Flagged)"}</strong>
        <span style="float:right; font-size:0.74rem;">${escapeHtml(report.scoring?.report?.engine || "AI")}</span>
        ${flags ? `<ul class="reason-list">${flags}</ul>` : ""}
        ${reasons ? `<div style="margin-top:6px;font-size:0.82rem;"><strong>เหตุผลการประเมิน:</strong><ul class="reason-list">${reasons}</ul></div>` : ""}
      </div>`;
  };

  try {
    const res = await fetch(`${getConfig().aiServiceUrl}/api/reports/${encodeURIComponent(app.anonymizedId)}`);
    if (res.ok) {
      const report = await res.json();
      $("evalPassed").value = String(report.verification.passed);
      $("evalGpaScore").value = report.scoring.gpa_score;
      $("evalAwardScore").value = report.scoring.award_score;
      $("evalProjectScore").value = report.scoring.project_score;
      $("evalReasonHash").value = report.scoring.ai_reason_hash;
      showPreview(report);
    }
  } catch {
    if (state.lastAiResult && state.lastAiResult.anonymized_id === app.anonymizedId) {
      $("evalPassed").value = String(state.lastAiResult.verification.passed);
      $("evalGpaScore").value = state.lastAiResult.scoring.gpa_score;
      $("evalAwardScore").value = state.lastAiResult.scoring.award_score;
      $("evalProjectScore").value = state.lastAiResult.scoring.project_score;
      $("evalReasonHash").value = state.lastAiResult.scoring.ai_reason_hash;
      showPreview(state.lastAiResult);
    }
  }
  const canRecordAi = state.roles.isAdmin || state.roles.isOracle;
  if ($("confirmRecordAiBtn")) {
    $("confirmRecordAiBtn").disabled = !canRecordAi;
    $("confirmRecordAiBtn").textContent = canRecordAi
      ? "ยืนยันบันทึกลง Blockchain"
      : "🔒 เฉพาะ Admin / AI Oracle เท่านั้นที่บันทึกได้";
  }
  openModal("recordAiModal");
}

function syncAppealScoreFields() {
  const isApprove = $("resApprove").value === "true";
  $("resScoresWrap").style.display = isApprove ? "grid" : "none";
}

async function openResolveAppealModal(app) {
  state.selectedApplicant = app;
  const vList = app.appealVotes || [];
  const okV = vList.filter((v) => v.approveOverride).length;
  const noV = vList.filter((v) => !v.approveOverride).length;
  const q = state.roles.committeeQuorum || 1;
  $("modalAppealMeta").innerHTML = `ผู้สมัคร: <strong>${escapeHtml(app.anonymizedId)}</strong> | คะแนนเดิม: <strong>${app.totalScore}/100</strong> | เสียงปัจจุบัน: <strong>เห็นชอบ ${okV} / คัดค้าน ${noV}</strong> (ต้องครบฝั่งใดฝั่งหนึ่ง <strong>${q} เสียง</strong>)`;
  $("resGpa").value = app.gpaScore;
  $("resAward").value = app.awardScore;
  $("resProject").value = app.projectScore;
  $("resReason").value = "";
  $("modalAppealStatus").innerHTML = "";
  $("resApprove").value = "true";
  syncAppealScoreFields();

  const textBox = $("modalAppealStudentText");
  textBox.style.display = "none";
  try {
    const res = await fetch(`${getConfig().aiServiceUrl}/api/appeals/${encodeURIComponent(app.anonymizedId)}`);
    if (res.ok) {
      const rec = await res.json();
      const catMap = { ai_scoring: "คะแนน AI ต่ำกว่าความเป็นจริง", fraud_false_positive: "เอกสารจริงแต่ถูก Flagged ผิดพลาด", other: "อื่นๆ" };
      textBox.innerHTML = `<strong>📩 คำชี้แจงจากนักศึกษา (${escapeHtml(catMap[rec.category] || rec.category)}):</strong><br>${escapeHtml(rec.explanation)}`;
      textBox.style.display = "block";
    }
  } catch {
    // optional
  }
  openModal("resolveAppealModal");
}

async function loadCommitteeSelfProfileForm() {
  if (!state.account || !$("committeeSelfProfileCard")) return;
  const badge = $("commProfileStatusBadge");
  const warnEl = $("commProfileMissingAlert");
  let off = null;
  try {
    const res = await fetch(`${getConfig().aiServiceUrl}/api/committees/${encodeURIComponent(state.account)}?include_sensitive=true`);
    if (res.ok) off = await res.json();
  } catch {
    off = null;
  }
  state.offchainCommittee = off;
  if (off) {
    $("profCommName").value = off.full_name || "";
    $("profCommDept").value = off.department || "";
    $("profCommEmail").value = off.email || "";
  } else if (state.onchainCommittee?.fullName) {
    $("profCommName").value = state.onchainCommittee.fullName;
  }

  const isApproved = state.roles.isCommittee || state.roles.isAdmin;
  if (badge) {
    badge.className = isApproved ? "badge badge-verified" : state.onchainCommittee?.status === 1 ? "badge badge-pending" : "badge badge-neutral";
    badge.textContent = isApproved ? "✅ Approved (แก้ไขได้)" : state.onchainCommittee?.status === 1 ? "⏳ Pending (แก้ไขได้)" : "ยังไม่มีสิทธิ์";
  }
  if (warnEl) {
    if (isApproved && !off) {
      warnEl.style.display = "block";
      warnEl.innerHTML = "⚠️ กระเป๋านี้มีสิทธิ์กรรมการ/Admin บน Chain แล้ว แต่ยังไม่ได้กรอกโปรไฟล์ใน Encrypted DB — กรอกข้อมูลด้านล่างและกดบันทึกได้เลยโดยไม่เสียสิทธิ์!";
    } else {
      warnEl.style.display = "none";
    }
  }
}

async function renderAdminPayoutRequests(contract, scholarshipId) {
  const wrap = $("adminPayoutRequestsList");
  if (!wrap) return;
  const apps = state.applicants || [];
  const { aiServiceUrl } = getConfig();
  if (!apps.length) {
    wrap.className = "empty-state";
    wrap.textContent = "ยังไม่มีคำขอเปลี่ยนบัญชีรับเงิน";
    return;
  }
  const items = [];
  for (const app of apps) {
    try {
      const req = await contract.getPendingPayoutChange(scholarshipId, app.applicant);
      if (req && req.active) {
        let off = null;
        try {
          const res = await fetch(`${aiServiceUrl}/api/payout/${encodeURIComponent(app.anonymizedId)}/pending-change`);
          if (res.ok) off = await res.json();
        } catch {
          off = null;
        }
        items.push({ app, req, off });
      }
    } catch {
      // ignore
    }
  }
  if (!items.length) {
    wrap.className = "empty-state";
    wrap.textContent = "ยังไม่มีคำขอเปลี่ยนบัญชีรับเงิน";
    return;
  }
  wrap.className = "";
  wrap.innerHTML = items
    .map(
      ({ app, req, off }, idx) => `
      <div class="alert warning" style="margin-top:6px;">
        <strong>${escapeHtml(app.anonymizedId)}</strong> (${shortAddr(app.applicant)}) — เหตุผล: ${escapeHtml(req.reason || "-")}<br>
        ${off ? `<span style="font-size:0.82rem;">บัญชีใหม่: <strong>${escapeHtml(off.bank_name)}</strong> · ${escapeHtml(off.account_no)} · ${escapeHtml(off.account_name)} (PromptPay: ${escapeHtml(off.promptpay_id || "-")})</span><br>` : ""}
        <code style="font-size:0.74rem;word-break:break-all;">New Hash: ${escapeHtml(req.newPayoutHash)}</code>
        <div class="row-actions" style="margin-top:6px;">
          <button type="button" class="btn-success btn-sm" data-payout-ok="${idx}">✅ อนุมัติเปลี่ยนบัญชี</button>
          <button type="button" class="btn-danger btn-sm" data-payout-no="${idx}">❌ ปฏิเสธ</button>
        </div>
      </div>`
    )
    .join("");
  wrap.querySelectorAll("[data-payout-ok]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const { app } = items[Number(btn.dataset.payoutOk)];
      try {
        const tx = await getContract(true).approvePayoutChange(scholarshipId, app.applicant);
        await tx.wait();
        await fetch(`${aiServiceUrl}/api/payout/${encodeURIComponent(app.anonymizedId)}/apply-change`, { method: "POST" }).catch(() => {});
        toast(`อนุมัติเปลี่ยนบัญชีของ ${app.anonymizedId} แล้ว!`, "success");
        setTimeout(() => refreshAllOnChain(true), 1200);
      } catch (err) {
        toast(err.reason || err.message, "error");
      }
    });
  });
  wrap.querySelectorAll("[data-payout-no]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const { app } = items[Number(btn.dataset.payoutNo)];
      try {
        const tx = await getContract(true).rejectPayoutChange(scholarshipId, app.applicant, "Rejected by University Admin");
        await tx.wait();
        await fetch(`${aiServiceUrl}/api/payout/${encodeURIComponent(app.anonymizedId)}/pending-change`, { method: "DELETE" }).catch(() => {});
        toast(`ปฏิเสธคำขอเปลี่ยนบัญชีของ ${app.anonymizedId} แล้ว`, "info");
        setTimeout(() => refreshAllOnChain(true), 1200);
      } catch (err) {
        toast(err.reason || err.message, "error");
      }
    });
  });
}

function bindAdminEvents() {
  if ($("saveCommitteeProfileBtn")) {
    $("saveCommitteeProfileBtn").addEventListener("click", async () => {
      if (!state.account) return toast("กรุณาเชื่อมต่อ MetaMask ก่อน", "warning");
      const fullName = $("profCommName").value.trim();
      const dept = $("profCommDept").value.trim();
      const email = $("profCommEmail").value.trim();
      const statusBox = $("commProfileStatusBox");
      if (!fullName) return toast("กรุณากรอกชื่อ-นามสกุลกรรมการ", "warning");
      try {
        const res = await fetch(`${getConfig().aiServiceUrl}/api/committees/update-profile`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ wallet: state.account, full_name: fullName, department: dept, email }),
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.detail || "Save committee profile failed");
        let msg = "บันทึกโปรไฟล์ใน Encrypted DB แล้ว";
        if (state.onchainCommittee && (state.onchainCommittee.status === 1 || state.onchainCommittee.status === 2)) {
          const tx = await getContract(true).updateCommitteeProfile(d.full_name, d.profile_hash);
          await tx.wait();
          msg = `บันทึกทั้ง DB และ Sync EduGrantV4 สำเร็จ (ไม่เสียสิทธิ์ Approved!) · Tx: ${shortAddr(tx.hash)}`;
        }
        const ts = new Date().toLocaleTimeString("th-TH");
        statusBox.innerHTML = `<div class="alert success">✅ ${escapeHtml(msg)} <span style="color:var(--muted);font-size:0.78rem;">(${ts})</span></div>`;
        toast(`บันทึกโปรไฟล์กรรมการแล้ว (${ts})`, "success");
        await detectIdentityAndRoles();
        loadApprovalQueues();
      } catch (err) {
        const msg = err.reason || err.shortMessage || err.message;
        statusBox.innerHTML = `<div class="alert danger">❌ อัปเดตไม่สำเร็จ: ${escapeHtml(msg)}</div>`;
        toast(msg, "error");
      }
    });
  }
  ["wGpa", "wAward", "wProject"].forEach((id) => {
    $(id).addEventListener("input", () => {
      const sum = Number($("wGpa").value || 0) + Number($("wAward").value || 0) + Number($("wProject").value || 0);
      $("weightSumBadge").textContent = `รวมน้ำหนัก: ${sum}%`;
      $("weightSumBadge").className = `badge ${sum === 100 ? "badge-verified" : "badge-flagged"}`;
    });
  });

  if ($("addDesignatedDonorRowBtn")) {
    $("addDesignatedDonorRowBtn").addEventListener("click", () => addDesignatedDonorRow());
  }
  if ($("fundingModeSelect")) {
    const syncMode = () => {
      const m = $("fundingModeSelect").value;
      const box = $("designatedDonorsBox");
      if (!box) return;
      if (m === "open") {
        box.style.opacity = "0.65";
      } else {
        box.style.opacity = "1";
        if (document.querySelectorAll("#designatedDonorsRows .designated-donor-row").length === 0 && m === "closed") {
          addDesignatedDonorRow();
        }
      }
    };
    $("fundingModeSelect").addEventListener("change", syncMode);
  }
  if ($("assignDonorSelect")) {
    $("assignDonorSelect").addEventListener("change", () => {
      const inp = $("assignDonorAddrInput");
      if (!inp) return;
      const isCustom = $("assignDonorSelect").value === "__custom__";
      inp.style.display = isCustom ? "block" : "none";
      if (!isCustom) inp.value = "";
    });
  }
  if ($("assignDonorBtn")) {
    $("assignDonorBtn").addEventListener("click", async () => {
      const selVal = $("assignDonorSelect") ? $("assignDonorSelect").value : "__custom__";
      const addr = (selVal && selVal !== "__custom__" ? selVal : $("assignDonorAddrInput").value).trim();
      const slots = Number($("assignDonorSlotsInput").value || 0);
      if (!ethers.isAddress(addr)) return toast("กรุณาเลือกองค์กรผู้ให้ทุนหรือกรอก Wallet Address ที่ถูกต้อง", "warning");
      if (slots <= 0) return toast("จำนวนที่นั่งต้องมากกว่า 0", "warning");
      try {
        const tx = await getContract(true).assignDonorToScholarship(getConfig().scholarshipId, addr, slots);
        await tx.wait();
        $("assignDonorAddrInput").value = "";
        if ($("assignDonorSelect")) $("assignDonorSelect").value = "";
        $("assignDonorAddrInput").style.display = "none";
        toast(`มอบหมายผู้ให้ทุน ${shortAddr(addr)} (${slots} ที่นั่ง) สำเร็จ!`, "success");
        setTimeout(() => refreshAllOnChain(true), 1200);
      } catch (err) {
        toast(`มอบหมายผู้ให้ทุนไม่สำเร็จ: ${err.reason || err.message}`, "error");
      }
    });
  }
  if ($("toggleOpenPledgeBtn")) {
    $("toggleOpenPledgeBtn").addEventListener("click", async () => {
      if (!state.scholarship) return;
      const nextAllow = !state.scholarship.allowOpenPledge;
      try {
        const tx = await getContract(true).setAllowOpenPledge(getConfig().scholarshipId, nextAllow);
        await tx.wait();
        toast(nextAllow ? "เปิดให้ผู้ให้ทุนจองที่นั่งเองแล้ว" : "ปิดรับจองเองแล้ว (เฉพาะผู้ให้ทุนที่ Admin ระบุ)", "success");
        setTimeout(() => refreshAllOnChain(true), 1200);
      } catch (err) {
        toast(`เปลี่ยนโหมดไม่สำเร็จ: ${err.reason || err.message}`, "error");
      }
    });
  }

  $("createScholarshipBtn").addEventListener("click", async () => {
    const wGpa = Number($("wGpa").value);
    const wAward = Number($("wAward").value);
    const wProject = Number($("wProject").value);
    if (wGpa + wAward + wProject !== 100) return toast("ค่าน้ำหนักทั้ง 3 ด้านต้องรวมกันได้ 100%", "warning");
    try {
      const contract = getContract(true);
      const appealSeconds = Math.max(1, Number($("appealDays").value || 3)) * 86400;
      const maxRecip = Math.max(1, Number($("maxRecip").value || 1));
      const maxDonors = Math.max(1, Number($("maxDonors").value || 1));
      const mode = $("fundingModeSelect") ? $("fundingModeSelect").value : "open";
      const allowOpenPledge = mode !== "closed";
      const { addrs: designatedDonors, slots: designatedSlots } = collectDesignatedDonors();
      const sumSlots = designatedSlots.reduce((a, b) => a + b, 0);
      if (sumSlots > maxRecip) {
        return toast(`รวมจำนวนที่นั่งที่ระบุ (${sumSlots}) เกินจำนวนผู้รับทุนสูงสุด (${maxRecip})`, "warning");
      }
      const uniqueCount = new Set(designatedDonors.map((a) => a.toLowerCase())).size;
      if (uniqueCount > maxDonors) {
        return toast(`จำนวนผู้ให้ทุนที่ระบุ (${uniqueCount}) เกินจำนวนผู้ให้ทุนสูงสุด (${maxDonors})`, "warning");
      }

      toast("กรุณายืนยันการสร้างกองทุนใน MetaMask...", "info");
      const tx = await contract.createScholarship(
        {
          universityCode: $("uniCode").value.trim(),
          title: $("uniTitle").value.trim(),
          grantAmountTHB: Number($("uniAmount").value),
          gpaWeight: wGpa,
          awardWeight: wAward,
          projectWeight: wProject,
          maxRecipients: maxRecip,
          maxDonors,
          appealDurationSeconds: appealSeconds,
          allowOpenPledge,
        },
        designatedDonors,
        designatedSlots
      );
      const receipt = await tx.wait();
      let newId = null;
      for (const log of receipt.logs || []) {
        try {
          const parsed = contract.interface.parseLog(log);
          if (parsed && parsed.name === "ScholarshipCreated") {
            newId = Number(parsed.args.scholarshipId);
            break;
          }
        } catch {
          // ignore
        }
      }
      if (!newId) {
        try { newId = Number(await contract.nextScholarshipId()) - 1; } catch { newId = Number($("activeScholarshipId").value || 1); }
      }
      $("activeScholarshipId").value = newId;
      localStorage.setItem("edugrant_scholarship_id", String(newId));
      $("uniCreateStatus").innerHTML = `<div class="alert success">✅ สร้างทุน #${newId} เรียบร้อยแล้ว (Tx: ${shortAddr(tx.hash)})</div>`;
      toast(`สร้างทุน #${newId} สำเร็จ`, "success");
      setTimeout(() => refreshAllOnChain(), 1200);
    } catch (err) {
      toast(`สร้างทุนไม่สำเร็จ: ${err.reason || err.message}`, "error");
    }
  });

  $("saveQuorumBtn").addEventListener("click", async () => {
    try {
      const q = Number($("quorumSelect").value || 1);
      const tx = await getContract(true).setCommitteeQuorum(q);
      await tx.wait();
      toast(`อัปเดต Committee Quorum เป็น ${q} เสียงเรียบร้อย`, "success");
      await detectIdentityAndRoles();
      renderRolesSummary();
    } catch (err) {
      toast(`บันทึก Quorum ไม่สำเร็จ: ${err.reason || err.message}`, "error");
    }
  });

  $("confirmRecordAiBtn").addEventListener("click", async () => {
    if (!state.selectedApplicant) return;
    try {
      const tx = await getContract(true).recordAIResult(
        getConfig().scholarshipId,
        state.selectedApplicant.applicant,
        $("evalPassed").value === "true",
        Number($("evalGpaScore").value),
        Number($("evalAwardScore").value),
        Number($("evalProjectScore").value),
        $("evalReasonHash").value.trim()
      );
      await tx.wait();
      closeModal("recordAiModal");
      toast("บันทึกผล AI ลง Smart Contract สำเร็จ", "success");
      setTimeout(() => refreshAllOnChain(true), 1200);
    } catch (err) {
      const msg = err.reason || err.shortMessage || err.message;
      const friendly = String(err.data || msg).includes("0x82b42900")
        ? "ไม่มีสิทธิ์ (Unauthorized) — เฉพาะ Admin หรือ AI Oracle เท่านั้นที่บันทึกผล AI ได้"
        : msg;
      toast(`บันทึกผล AI ไม่สำเร็จ: ${friendly}`, "error");
    }
  });

  $("resApprove").addEventListener("change", syncAppealScoreFields);
  $("confirmResolveAppealBtn").addEventListener("click", async () => {
    if (!state.selectedApplicant) return;
    const reason = $("resReason").value.trim();
    const statusBox = $("modalAppealStatus");
    if (!reason) {
      statusBox.innerHTML = `<div class="alert warning" style="margin-top:0;">⚠️ กรุณาระบุเหตุผลของคณะกรรมการก่อนกดบันทึก</div>`;
      return;
    }
    const btn = $("confirmResolveAppealBtn");
    btn.disabled = true;
    btn.textContent = "⏳ กำลังส่ง Transaction...";
    try {
      const isApprove = $("resApprove").value === "true";
      const app = state.selectedApplicant;
      const tx = await getContract(true).voteAppealResolution(
        getConfig().scholarshipId,
        app.applicant,
        isApprove,
        isApprove ? Number($("resGpa").value) : app.gpaScore,
        isApprove ? Number($("resAward").value) : app.awardScore,
        isApprove ? Number($("resProject").value) : app.projectScore,
        reason
      );
      await tx.wait();
      closeModal("resolveAppealModal");
      toast(isApprove ? "บันทึกโหวตอนุมัติปรับคะแนนสำเร็จ!" : "บันทึกโหวตยืนยันคะแนนเดิมสำเร็จ!", "success");
      setTimeout(() => refreshAllOnChain(true), 1400);
    } catch (err) {
      const msg = err.reason || err.shortMessage || err.message;
      statusBox.innerHTML = `<div class="alert danger" style="margin-top:0;">❌ บันทึกไม่สำเร็จ: ${escapeHtml(msg)}</div>`;
      toast(`บันทึกไม่สำเร็จ: ${msg}`, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "บันทึกผลการพิจารณา";
    }
  });

  $("refreshQueueBtn").addEventListener("click", () => refreshAllOnChain(false));
  $("finalizeBtn").addEventListener("click", async () => {
    try {
      const tx = await getContract(true).finalizeScholarship(getConfig().scholarshipId);
      await tx.wait();
      toast("ล็อกผลผู้ได้ทุนและจับคู่ผู้ให้ทุนสำเร็จ!", "success");
      setTimeout(() => refreshAllOnChain(true), 1400);
    } catch (err) {
      toast(`Finalize ไม่สำเร็จ: ${err.reason || err.message}`, "error");
    }
  });
}
