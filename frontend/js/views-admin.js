// University Admin & Committee Portal

function renderRolesSummary() {
  if (!state.account || !$("currentRolesBox")) return;
  const r = state.roles;
  $("currentRolesBox").innerHTML = `
    <strong>สิทธิ์ปัจจุบันบน EduGrantV2:</strong><br>
    Admin: <code>${shortAddr(r.adminAddr)}</code> ·
    AI Oracle: <code>${shortAddr(r.oracleAddr)}</code> ·
    สภานักศึกษา: <code>${shortAddr(r.councilAddr)}</code> ·
    <strong>Committee Quorum: ${r.committeeQuorum || 1} เสียง</strong>`;
  if ($("quorumSelect")) $("quorumSelect").value = String(r.committeeQuorum || 1);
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

    if (donors.length === 0) {
      dWrap.className = "empty-state";
      dWrap.textContent = "ยังไม่มีคำขอลงทะเบียนองค์กรผู้ให้ทุน";
    } else {
      dWrap.className = "";
      dWrap.innerHTML = donors
        .map(
          (d) => `
          <div class="alert ${d.status === "Approved" ? "success" : d.status === "Rejected" ? "danger" : "warning"}" style="margin-top:6px;">
            <strong>${escapeHtml(d.org_name)}</strong> (${escapeHtml(d.status)})<br>
            <span style="font-size:0.78rem;">Wallet: ${shortAddr(d.wallet)} · Tax ID: ${escapeHtml(d.tax_id)} · ${escapeHtml(d.contact_email)}</span>
            <div class="row-actions" style="margin-top:6px;">
              <button class="btn-donor btn-sm" data-app-donor="${d.wallet}" data-ok="true">อนุมัติ</button>
              <button class="btn-danger btn-sm" data-app-donor="${d.wallet}" data-ok="false">ปฏิเสธ</button>
            </div>
          </div>`
        )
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
            });
            toast(ok ? "อนุมัติองค์กรผู้ให้ทุนแล้ว" : "ปฏิเสธคำขอแล้ว", "success");
            loadApprovalQueues();
          } catch (err) {
            toast(err.reason || err.message, "error");
          }
        });
      });
    }

    if (comms.length === 0) {
      cWrap.className = "empty-state";
      cWrap.textContent = "ยังไม่มีคำขอเป็นกรรมการ";
    } else {
      cWrap.className = "";
      cWrap.innerHTML = comms
        .map(
          (c) => `
          <div class="alert ${c.status === "Approved" ? "success" : c.status === "Rejected" ? "danger" : "warning"}" style="margin-top:6px;">
            <strong>${escapeHtml(c.full_name)}</strong> — ${escapeHtml(c.department)} (${escapeHtml(c.status)})<br>
            <span style="font-size:0.78rem;">Wallet: ${shortAddr(c.wallet)} · ${escapeHtml(c.email)}</span>
            <div class="row-actions" style="margin-top:6px;">
              <button class="btn-university btn-sm" data-app-comm="${c.wallet}" data-ok="true">อนุมัติ</button>
              <button class="btn-danger btn-sm" data-app-comm="${c.wallet}" data-ok="false">ปฏิเสธ</button>
            </div>
          </div>`
        )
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
            });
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
  const rows = state.applicants
    .map(
      (a, idx) => `
      <tr>
        <td><strong>${escapeHtml(a.anonymizedId)}</strong><br><span style="color:var(--muted);font-size:0.75rem;">${shortAddr(a.applicant)}</span></td>
        <td>${vBadgeHtml(a.verificationStatus)}</td>
        <td>${a.verificationStatus === 0 ? "-" : `${a.gpaScore}/${a.awardScore}/${a.projectScore} = <strong>${a.totalScore}</strong>`}</td>
        <td>${a.appealStatus === 0 ? "-" : `<span class="badge ${a.appealStatus === 1 ? "badge-pending" : "badge-neutral"}">${APPEAL_TH[a.appealStatus]} (${(a.appealVotes || []).length}/${state.roles.committeeQuorum || 1})</span>`}</td>
        <td>
          <div class="row-actions" style="margin-top:0; gap:6px;">
            <button class="btn-secondary btn-sm" data-view-profile="${idx}">📄 ดูข้อมูล &amp; ไฟล์</button>
            <button class="btn-secondary btn-sm" data-open-ai="${idx}">🤖 บันทึกผล AI</button>
            ${a.appealStatus === 1 ? `<button class="btn-warning btn-sm" data-open-appeal="${idx}">⚖️ โหวตอุทธรณ์</button>` : ""}
          </div>
        </td>
      </tr>`
    )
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
  openModal("recordAiModal");
}

function syncAppealScoreFields() {
  const isApprove = $("resApprove").value === "true";
  $("resScoresWrap").style.display = isApprove ? "grid" : "none";
}

async function openResolveAppealModal(app) {
  state.selectedApplicant = app;
  const vCount = (app.appealVotes || []).length;
  $("modalAppealMeta").innerHTML = `ผู้สมัคร: <strong>${escapeHtml(app.anonymizedId)}</strong> | คะแนนเดิม: <strong>${app.totalScore}/100</strong> | โหวตปัจจุบัน: <strong>${vCount}/${state.roles.committeeQuorum || 1}</strong> เสียง`;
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

function bindAdminEvents() {
  ["wGpa", "wAward", "wProject"].forEach((id) => {
    $(id).addEventListener("input", () => {
      const sum = Number($("wGpa").value || 0) + Number($("wAward").value || 0) + Number($("wProject").value || 0);
      $("weightSumBadge").textContent = `รวมน้ำหนัก: ${sum}%`;
      $("weightSumBadge").className = `badge ${sum === 100 ? "badge-verified" : "badge-flagged"}`;
    });
  });

  $("createScholarshipBtn").addEventListener("click", async () => {
    const wGpa = Number($("wGpa").value);
    const wAward = Number($("wAward").value);
    const wProject = Number($("wProject").value);
    if (wGpa + wAward + wProject !== 100) return toast("ค่าน้ำหนักทั้ง 3 ด้านต้องรวมกันได้ 100%", "warning");
    try {
      const contract = getContract(true);
      const appealSeconds = Math.max(1, Number($("appealDays").value || 3)) * 86400;
      const maxDonors = Math.max(1, Number($("maxDonors").value || 1));
      toast("กรุณายืนยันการสร้างกองทุนใน MetaMask...", "info");
      const tx = await contract.createScholarship(
        $("uniCode").value.trim(),
        $("uniTitle").value.trim(),
        Number($("uniAmount").value),
        wGpa,
        wAward,
        wProject,
        Number($("maxRecip").value),
        maxDonors,
        appealSeconds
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
      toast(`บันทึกผล AI ไม่สำเร็จ: ${err.reason || err.message}`, "error");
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
