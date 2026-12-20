// Student Council Audit Board & Assignment 1 Custom Blockchain Explorer

function renderAuditView() {
  const sumBox = $("auditSummaryBox");
  const wrap = $("auditTableWrap");
  if (!sumBox || !wrap) return;
  if (!state.scholarship) {
    sumBox.innerHTML = "";
    wrap.className = "empty-state";
    wrap.textContent = "เชื่อมต่อ MetaMask และกด 'โหลดข้อมูลตรวจสอบ' เพื่อดึงข้อมูลจริงจาก Blockchain";
    return;
  }
  const s = state.scholarship;
  const apps = state.applicants;
  const flagged = apps.filter((a) => a.verificationStatus === 2).length;
  const overrides = apps.reduce((acc, a) => acc + a.overrides.length, 0);

  sumBox.innerHTML = `
    <div class="stat-box"><div class="stat-label">ผู้สมัครทั้งหมด</div><div class="stat-value">${apps.length}</div></div>
    <div class="stat-box"><div class="stat-label">ถูกติดธงปลอม (Flagged)</div><div class="stat-value">${flagged}</div></div>
    <div class="stat-box"><div class="stat-label">การแก้ไขคะแนน (Override)</div><div class="stat-value">${overrides}</div></div>
    <div class="stat-box"><div class="stat-label">สถานะทุน</div><div class="stat-value" style="font-size:1.1rem;">${s.finalized ? "🔒 Finalized" : "⏳ เปิดดำเนินการ"}</div></div>`;

  if (apps.length === 0) {
    wrap.className = "empty-state";
    wrap.textContent = "ยังไม่มีผู้สมัครในทุนนี้";
    return;
  }

  wrap.className = "table-wrap";
  const rows = apps
    .map((a) => {
      const ovHtml =
        a.overrides.length === 0
          ? "-"
          : a.overrides.map((o) => `<div><strong>${o.previousTotalScore} → ${o.newTotalScore}</strong> (${o.approveVotes || 0} votes): ${escapeHtml(o.reason)}</div>`).join("");
      const payChangeHtml = (a.payoutChanges || []).length === 0 ? "-" : `${a.payoutChanges.length} ครั้ง`;
      return `
        <tr>
          <td><strong>${escapeHtml(a.anonymizedId)}</strong><br><span style="color:var(--muted);font-size:0.74rem;">${shortAddr(a.applicant)}</span></td>
          <td>${vBadgeHtml(a.verificationStatus)}</td>
          <td>${a.gpaScore}/${a.awardScore}/${a.projectScore} = <strong>${a.totalScore}</strong></td>
          <td>${APPEAL_TH[a.appealStatus]} (${(a.appealVotes || []).length} votes)</td>
          <td>${ovHtml}</td>
          <td>${payChangeHtml}</td>
          <td>${a.isWinner ? `<span class="badge badge-winner">Winner</span>` : "-"} ${a.assignedDonor && a.assignedDonor !== ethers.ZeroAddress ? `<br><span style="font-size:0.72rem;color:var(--muted);">${shortAddr(a.assignedDonor)}</span>` : ""} ${a.disbursed ? `<span class="badge badge-verified">Paid</span>` : ""} ${a.receiptConfirmed ? `<span class="badge badge-verified">Confirmed</span>` : ""}</td>
        </tr>`;
    })
    .join("");
  wrap.innerHTML = `<table><thead><tr><th>Anonymized ID</th><th>สถานะเอกสาร</th><th>คะแนน</th><th>อุทธรณ์</th><th>Score Override Log</th><th>เปลี่ยนบัญชี</th><th>ผล/โอนเงิน</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function renderCustomChain(payload) {
  const { chain, verification, stats } = payload;
  if (verification) {
    const banner = $("chainVerifyBanner");
    if (verification.valid) {
      banner.className = "alert success";
      banner.textContent = `✅ CHAIN VALID: ตรวจสอบ ${verification.total_blocks} Blocks แล้ว ไม่พบการแก้ไขข้อมูลย้อนหลัง`;
    } else {
      banner.className = "alert danger";
      banner.innerHTML = `<strong>🚨 TAMPER DETECTED!</strong> พบการแก้ไขข้อมูลผิดปกติ:<br>${escapeHtml(
        verification.errors.map((e) => `Block #${e.index}: ${e.reason}`).join(" | ")
      )}`;
    }
  }
  if (stats) {
    const uniCards = Object.entries(stats.by_university || {})
      .map(([code, u]) => `<div class="stat-box"><div class="stat-label">${escapeHtml(code)} (Blocks / ผู้สมัคร)</div><div class="stat-value" style="font-size:1.15rem;">${u.blocks} / ${u.unique_applicants}</div></div>`)
      .join("");
    $("chainStatsGrid").innerHTML = `
      <div class="stat-box"><div class="stat-label">จำนวน Blocks ทั้งหมด</div><div class="stat-value">${stats.total_blocks}</div></div>
      <div class="stat-box"><div class="stat-label">คะแนนสูงสุด</div><div class="stat-value">${stats.max_score}</div></div>
      <div class="stat-box"><div class="stat-label">คะแนนเฉลี่ย</div><div class="stat-value">${stats.avg_score}</div></div>
      ${uniCards}`;
  }
  if (Array.isArray(chain)) {
    const invalidSet = new Set((verification?.errors || []).map((e) => e.index));
    $("chainVisualWrap").innerHTML = chain
      .map((b, i) => {
        const v = b.consensus_votes || {};
        const d = b.data || {};
        const isBad = invalidSet.has(b.index);
        const arrow = i > 0 ? `<div class="block-arrow">↓ เชื่อมด้วย Previous Hash</div>` : "";
        return `
          ${arrow}
          <div class="block-card ${isBad ? "invalid" : ""}">
            <div class="block-card-head">
              <div>
                <strong>Block #${b.index}</strong>
                <span class="badge ${isBad ? "badge-flagged" : "badge-verified"}" style="margin-left:6px;">${escapeHtml(d.action || "TX")}</span>
                <span style="font-size:0.8rem;color:var(--muted);margin-left:6px;">${escapeHtml(d.university_code || "")} · ${escapeHtml(d.anonymized_id || "")}</span>
              </div>
              <div style="font-size:0.76rem;color:var(--muted);">${escapeHtml(b.timestamp)}</div>
            </div>
            <div style="font-size:0.88rem;">${escapeHtml(d.details || "")} ${d.score ? `<strong>(Score: ${d.score})</strong>` : ""}</div>
            <div style="font-size:0.76rem;color:var(--muted);margin-top:6px;">
              Consensus: Uni ${v.university_node ? "✅" : "❌"} · Donor ${v.donor_node ? "✅" : "❌"} · Council ${v.student_council_node ? "✅" : "❌"}
            </div>
            <div class="block-hash-row">
              <div><strong>Prev:</strong> ${escapeHtml(b.previous_hash)}</div>
              <div><strong>Hash:</strong> ${escapeHtml(b.block_hash)}</div>
            </div>
          </div>`;
      })
      .join("");
  }
}

async function fetchChain() {
  const res = await fetch(`${getConfig().aiServiceUrl}/api/chain`);
  renderCustomChain(await res.json());
}

function bindAuditAndChainEvents() {
  $("loadAuditBtn").addEventListener("click", () => refreshAllOnChain(false));
  $("refreshChainBtn").addEventListener("click", () => fetchChain().catch((e) => toast(e.message, "error")));
  $("seedChainBtn").addEventListener("click", async () => {
    try {
      const res = await fetch(`${getConfig().aiServiceUrl}/api/chain/seed`, { method: "POST" });
      renderCustomChain(await res.json());
      toast("สร้างตัวอย่าง 6 Blocks สำเร็จ", "success");
    } catch (err) { toast(err.message, "error"); }
  });
  $("resetChainBtn").addEventListener("click", async () => {
    try {
      const res = await fetch(`${getConfig().aiServiceUrl}/api/chain/reset`, { method: "POST" });
      renderCustomChain(await res.json());
      toast("รีเซ็ต Chain แล้ว", "info");
    } catch (err) { toast(err.message, "error"); }
  });
  $("addCustomBlockBtn").addEventListener("click", async () => {
    try {
      const res = await fetch(`${getConfig().aiServiceUrl}/api/chain/add`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: $("cbAction").value.trim(),
          university_code: $("cbUni").value.trim(),
          anonymized_id: $("cbAnonId").value.trim(),
          score: Number($("cbScore").value || 0),
          details: $("cbDetails").value.trim(),
          university_node: $("voteUni").checked,
          donor_node: $("voteDonor").checked,
          student_council_node: $("voteCouncil").checked,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Consensus failed");
      await fetchChain();
      toast("ผ่าน Consensus 3/3 และเพิ่ม Block สำเร็จ!", "success");
    } catch (err) {
      $("chainVerifyBanner").className = "alert danger";
      $("chainVerifyBanner").textContent = `Consensus Rejected: ${err.message}`;
      toast(err.message, "error");
    }
  });
  $("verifyChainBtn").addEventListener("click", async () => {
    try {
      const res = await fetch(`${getConfig().aiServiceUrl}/api/chain/verify`);
      renderCustomChain({ verification: await res.json() });
    } catch (err) { toast(err.message, "error"); }
  });
  $("tamperChainBtn").addEventListener("click", async () => {
    try {
      const res = await fetch(`${getConfig().aiServiceUrl}/api/chain/tamper`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ block_index: Number($("tamperIdx").value), tampered_note: $("tamperNote").value.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Tamper failed");
      await fetchChain();
      toast("จำลองการแก้ไขข้อมูลใน Block แล้ว — ตรวจพบการปลอมแปลง!", "warning");
    } catch (err) { toast(err.message, "error"); }
  });
}

// --- App Bootstrap ---
document.addEventListener("DOMContentLoaded", () => {
  loadSavedConfig();
  loadPublicStats();

  // Navigation bindings
  document.querySelectorAll("[data-go]").forEach((el) => {
    el.addEventListener("click", () => navigateTo(el.dataset.go));
  });
  $("goHomeBrand").addEventListener("click", () => {
    if (state.account && state.identity !== "guest") routeUserByIdentity();
    else navigateTo("home");
  });

  // Settings & Modal bindings
  $("openSettingsBtn").addEventListener("click", () => openModal("settingsModal"));
  $("closeSettingsBtn").addEventListener("click", () => closeModal("settingsModal"));
  $("saveConfigBtn").addEventListener("click", saveConfig);
  $("checkAiBtn").addEventListener("click", async () => {
    try {
      const res = await fetch(`${getConfig().aiServiceUrl}/health`);
      const data = await res.json();
      $("settingsStatusBox").className = "alert success";
      $("settingsStatusBox").textContent = `AI Service ออนไลน์ (${data.status}) | Encrypted DB: ${data.encrypted_db ? "เปิดใช้งาน" : "ปิด"}`;
      loadPublicStats();
    } catch {
      $("settingsStatusBox").className = "alert danger";
      $("settingsStatusBox").textContent = "ไม่สามารถเชื่อมต่อ AI Service ได้ (ตรวจสอบ uvicorn พอร์ต 8000)";
    }
  });
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll(".modal-backdrop").forEach((bd) => {
    bd.addEventListener("click", (e) => {
      if (e.target === bd) bd.classList.remove("open");
    });
  });

  bindWalletAndOnboardingEvents();
  bindStudentEvents();
  bindAdminEvents();
  bindDonorEvents();
  bindAuditAndChainEvents();
  updateNavForIdentity();
  updateStepper();
});
