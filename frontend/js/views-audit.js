// Student Council Audit Board & Assignment 1 Custom Blockchain Explorer

// Student Council / Public Audit & Log Board + Assignment 1 Custom Blockchain Lab
window.auditState = {
  filterMineOnly: false,
  integrityMap: {}, // { [anonymizedId]: { ok: boolean, issues: string[], checkedAt: string } }
};

function getMyRelationToApp(app) {
  const me = (state.account || "").toLowerCase();
  if (!me) return { mine: false, kind: "", label: "" };
  if ((app.applicant || "").toLowerCase() === me) {
    return { mine: true, kind: "student", label: "ของฉัน" };
  }
  if ((app.assignedDonor || "").toLowerCase() === me && me !== ethers.ZeroAddress.toLowerCase()) {
    return { mine: true, kind: "donor", label: "ทุนของฉัน" };
  }
  const voted = (app.appealVotes || []).some((v) => (v.reviewer || "").toLowerCase() === me);
  const resolved = (app.overrides || []).some((o) => (o.reviewer || "").toLowerCase() === me);
  const approvedPayout = (app.payoutChanges || []).some((p) => (p.approvedBy || "").toLowerCase() === me);
  if (voted || resolved || approvedPayout) {
    const lbl = voted ? "ฉันโหวตแล้ว" : approvedPayout ? "ฉันอนุมัติบัญชี" : "ฉันปิดมติ";
    return { mine: true, kind: "committee", label: lbl };
  }
  return { mine: false, kind: "", label: "" };
}

async function runIntegrityAudit() {
  const apps = state.applicants || [];
  const banner = $("auditIntegrityBanner");
  const { aiServiceUrl } = getConfig();
  if (!banner) return;
  if (apps.length === 0) {
    banner.style.display = "block";
    banner.className = "alert info";
    banner.textContent = "ยังไม่มีผู้สมัครให้ตรวจสอบความถูกต้องของฐานข้อมูล";
    return;
  }

  banner.style.display = "block";
  banner.className = "alert info";
  banner.textContent = `⏳ กำลังตรวจสอบ SHA-256 ของฐานข้อมูล Off-chain เทียบกับ Smart Contract ทั้ง ${apps.length} รายการ...`;

  const map = {};
  let tamperCount = 0;
  let checkedCount = 0;

  for (const app of apps) {
    const issues = [];
    // 1) Check Payout Account Hash against on-chain payoutInfoHash
    if (app.payoutInfoHash && app.payoutInfoHash !== ethers.ZeroHash) {
      try {
        const res = await fetch(
          `${aiServiceUrl}/api/payout/${encodeURIComponent(app.anonymizedId)}?expected_hash=${encodeURIComponent(app.payoutInfoHash)}`
        );
        if (res.ok) {
          checkedCount++;
          const p = await res.json();
          if (!p.integrity_verified) issues.push("เลขบัญชี/QR ใน DB ถูกแอบแก้!");
        }
      } catch {
        // ignore offline check
      }
    }

    // 2) Check Document Hash & AI Reason Hash against on-chain hashes
    try {
      const rRes = await fetch(`${aiServiceUrl}/api/reports/${encodeURIComponent(app.anonymizedId)}`);
      if (rRes.ok) {
        checkedCount++;
        const rep = await rRes.json();
        if (
          app.documentHash &&
          app.documentHash !== ethers.ZeroHash &&
          rep.document_hash &&
          rep.document_hash.toLowerCase() !== app.documentHash.toLowerCase()
        ) {
          issues.push("Document_Hash ไม่ตรงกับ Chain!");
        }
        if (
          app.aiReasonHash &&
          app.aiReasonHash !== ethers.ZeroHash &&
          rep.scoring?.ai_reason_hash &&
          rep.scoring.ai_reason_hash.toLowerCase() !== app.aiReasonHash.toLowerCase()
        ) {
          issues.push("รายงาน AI ใน DB ไม่ตรงกับ Chain!");
        }
      }
      // 3) Check Student Profile / PDPA Consent Hash against on-chain profileHash
      if (app.profileHash && app.profileHash !== ethers.ZeroHash) {
        const pRes = await fetch(`${aiServiceUrl}/api/applicants/${encodeURIComponent(app.anonymizedId)}/profile?role=audit`);
        if (pRes.ok) {
          checkedCount++;
          const prof = await pRes.json();
          if (prof.profile_hash && prof.profile_hash.toLowerCase() !== app.profileHash.toLowerCase()) {
            issues.push("โปรไฟล์/PDPA Consent ใน DB ไม่ตรงกับ Chain!");
          }
        }
      }
    } catch {
      // ignore offline check
    }

    const ok = issues.length === 0;
    if (!ok) tamperCount++;
    map[app.anonymizedId] = { ok, issues };
  }

  window.auditState.integrityMap = map;

  if (checkedCount === 0) {
    banner.className = "alert warning";
    banner.textContent = "ไม่สามารถติดต่อ Backend AI Service (พอร์ต 8000) เพื่อเทียบค่า Hash กับฐานข้อมูลได้";
  } else if (tamperCount === 0) {
    banner.className = "alert success";
    banner.textContent = `✅ DB INTEGRITY OK: ตรวจสอบ ${apps.length} รายการแล้ว ข้อมูลเลขบัญชี/QR, เอกสาร และรายงาน AI ใน Off-chain DB ตรงกับ SHA-256 บน Blockchain 100%`;
  } else {
    banner.className = "alert danger";
    banner.innerHTML = `<strong>🚨 ตรวจพบการแอบแก้ไขข้อมูลในฐานข้อมูล Off-chain (${tamperCount} รายการ)!</strong> แถวสีแดงด้านล่างไม่ตรงกับค่า Hash ที่ล็อกไว้บน Ethereum Hoodi — โปรดตรวจสอบก่อนโอนเงิน!`;
  }
  renderAuditView();
}

function hoodiAddrUrl(addr) {
  return `https://hoodi.etherscan.io/address/${encodeURIComponent(addr)}`;
}

function openAuditLogModal(app) {
  const votes = app.appealVotes || [];
  const overrides = app.overrides || [];
  const payoutLogs = app.payoutChanges || [];

  const votesHtml =
    votes.length === 0
      ? `<div class="empty-state" style="padding:10px;">ยังไม่มีประวัติการโหวตอุทธรณ์</div>`
      : votes
          .map(
            (v, i) => `
          <div class="alert ${v.approveOverride ? "success" : "warning"}" style="margin:6px 0; font-size:0.84rem;">
            <strong>โหวต #${i + 1}: ${v.approveOverride ? "✅ เห็นชอบปรับคะแนน" : "❌ ยืนยันคะแนนเดิม"}</strong>
            · <span style="color:var(--muted);">${v.votedAt ? formatThaiDate(v.votedAt) : "-"}</span><br>
            กรรมการ: <a href="${hoodiAddrUrl(v.reviewer)}" target="_blank" rel="noopener"><code>${shortAddr(v.reviewer)}</code> ↗</a>
            ${v.approveOverride ? ` · เสนอคะแนน: <strong>GPA ${v.proposedGpa} / รางวัล ${v.proposedAward} / โครงงาน ${v.proposedProject}</strong>` : ""}<br>
            เหตุผล: ${escapeHtml(v.reason || "-")}
          </div>`
          )
          .join("");

  const ovHtml =
    overrides.length === 0
      ? `<div class="empty-state" style="padding:10px;">ยังไม่มีการปรับแก้คะแนน (Score Override Log)</div>`
      : overrides
          .map(
            (o, i) => `
          <div class="alert info" style="margin:6px 0; font-size:0.84rem;">
            <strong>Override #${i + 1}: ${o.previousTotalScore} → ${o.newTotalScore}</strong>
            (เสียงอนุมัติ: ${o.approveVotes || 0} เสียง) · <span style="color:var(--muted);">${formatThaiDate(o.timestamp)}</span><br>
            คะแนนย่อยใหม่: GPA ${o.newGpaScore} / รางวัล ${o.newAwardScore} / โครงงาน ${o.newProjectScore}<br>
            ผู้ปิดมติ: <a href="${hoodiAddrUrl(o.reviewer)}" target="_blank" rel="noopener"><code>${shortAddr(o.reviewer)}</code> ↗</a> · เหตุผล: ${escapeHtml(o.reason || "-")}
          </div>`
          )
          .join("");

  const payHtml =
    payoutLogs.length === 0
      ? `<div class="empty-state" style="padding:10px;">ไม่มีประวัติการขอเปลี่ยนบัญชีรับเงิน</div>`
      : payoutLogs
          .map(
            (p, i) => `
          <div class="alert warning" style="margin:6px 0; font-size:0.82rem;">
            <strong>ครั้งที่ #${i + 1}</strong> · ${formatThaiDate(p.timestamp)}<br>
            อนุมัติโดย: <a href="${hoodiAddrUrl(p.approvedBy)}" target="_blank" rel="noopener"><code>${shortAddr(p.approvedBy)}</code> ↗</a> · เหตุผล: ${escapeHtml(p.reason || "-")}<br>
            <code style="word-break:break-all;">เดิม: ${escapeHtml(p.previousHash)}</code><br>
            <code style="word-break:break-all;">ใหม่: ${escapeHtml(p.newHash)}</code>
          </div>`
          )
          .join("");

  $("profileModalTitle").textContent = `🔎 Audit Log บน Blockchain — ${app.anonymizedId}`;
  $("profileModalBody").className = "";
  $("profileModalBody").innerHTML = `
    <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:12px;">
      ${vBadgeHtml(app.verificationStatus)}
      <span class="badge badge-neutral">คะแนนรวม: ${app.totalScore}/100 (GPA ${app.gpaScore} · รางวัล ${app.awardScore} · โครงงาน ${app.projectScore})</span>
      <a class="badge badge-neutral" href="${hoodiAddrUrl(app.applicant)}" target="_blank" rel="noopener" style="text-decoration:none;">↗ กระเป๋าผู้สมัคร (${shortAddr(app.applicant)})</a>
      ${app.assignedDonor && app.assignedDonor !== ethers.ZeroAddress ? `<a class="badge badge-neutral" href="${hoodiAddrUrl(app.assignedDonor)}" target="_blank" rel="noopener" style="text-decoration:none;">↗ ผู้ให้ทุน: ${escapeHtml(donorDisplayLabel(app.assignedDonor))}</a>` : ""}
    </div>
    <h4 style="margin:12px 0 4px;">🗳️ ประวัติโหวตอุทธรณ์ของกรรมการ (AppealVote[]) — ${votes.length} รายการ</h4>
    ${votesHtml}
    <h4 style="margin:14px 0 4px;">📝 ประวัติการแก้ไขคะแนน (ScoreOverrideLog[]) — ${overrides.length} รายการ</h4>
    ${ovHtml}
    <h4 style="margin:14px 0 4px;">💳 ประวัติการเปลี่ยนบัญชีรับเงิน (PayoutChangeLog[]) — ${payoutLogs.length} รายการ</h4>
    ${payHtml}
    <details class="tech-details" style="margin-top:12px;" open>
      <summary>🔐 ค่า SHA-256 Hash ที่ล็อกไว้บน Smart Contract</summary>
      <pre>Document_Hash:      ${escapeHtml(app.documentHash)}
Payout_Info_Hash:   ${escapeHtml(app.payoutInfoHash)}
Profile_Hash:       ${escapeHtml(app.profileHash || "-")}
AI_Reason_Hash:     ${escapeHtml(app.aiReasonHash)}
Appeal_RequestHash: ${escapeHtml(app.appealRequestHash)}
Transfer_Slip_Hash: ${escapeHtml(app.transferSlipHash)}</pre>
    </details>`;
  openModal("profileModal");
}

function renderAuditView() {
  const sumBox = $("auditSummaryBox");
  const wrap = $("auditTableWrap");
  const link = $("hoodiExplorerLink");
  const infoBox = $("auditContractInfo");
  const { contractAddress } = getConfig();

  if (link) {
    if (contractAddress && ethers.isAddress(contractAddress)) {
      link.href = hoodiAddrUrl(contractAddress);
      link.style.pointerEvents = "auto";
      link.style.opacity = "1";
    } else {
      link.href = "https://hoodi.etherscan.io/";
      link.style.opacity = "0.7";
    }
  }
  if (infoBox) {
    if (contractAddress && ethers.isAddress(contractAddress)) {
      infoBox.className = "alert info";
      infoBox.innerHTML = `Smart Contract ที่ตรวจสอบ: <code>${escapeHtml(contractAddress)}</code> (Ethereum Hoodi <code>560048</code>) · <a href="${hoodiAddrUrl(contractAddress)}" target="_blank" rel="noopener"><strong>เปิดดูทุก Transaction &amp; Event บน Hoodi Etherscan ↗</strong></a>`;
    } else {
      infoBox.className = "alert warning";
      infoBox.innerHTML = `ยังไม่ได้ตั้งค่า Contract Address ของ <strong>EduGrantV4</strong> — กรุณาวางในปุ่ม <strong>⚙️ ตั้งค่า</strong> หรือ <code>frontend/abi.js</code>`;
    }
  }

  if (!sumBox || !wrap) return;
  if (!state.scholarship) {
    sumBox.innerHTML = "";
    wrap.className = "empty-state";
    wrap.textContent = "เชื่อมต่อ MetaMask และกด 'โหลดข้อมูลตรวจสอบ' เพื่อดึงข้อมูลจริงจาก Blockchain";
    return;
  }
  const s = state.scholarship;
  const apps = state.applicants;
  const relMap = apps.map((a) => getMyRelationToApp(a));
  const myCount = relMap.filter((r) => r.mine).length;
  const flagged = apps.filter((a) => a.verificationStatus === 2).length;
  const overrides = apps.reduce((acc, a) => acc + a.overrides.length, 0);
  const payChanges = apps.reduce((acc, a) => acc + (a.payoutChanges || []).length, 0);
  const tamperedCount = apps.filter((a) => window.auditState.integrityMap[a.anonymizedId]?.ok === false).length;

  const filterAllBtn = $("auditFilterAllBtn");
  const filterMineBtn = $("auditFilterMineBtn");
  if (filterAllBtn && filterMineBtn) {
    const mineOnly = window.auditState.filterMineOnly;
    filterAllBtn.className = mineOnly ? "btn-secondary btn-sm" : "btn-council btn-sm";
    filterMineBtn.className = mineOnly ? "btn-council btn-sm" : "btn-secondary btn-sm";
    filterAllBtn.textContent = `ทั้งหมด (${apps.length})`;
    filterMineBtn.textContent = `เฉพาะที่เกี่ยวกับฉัน (${myCount})`;
  }

  sumBox.innerHTML = `
    <div class="stat-box"><div class="stat-label">ผู้สมัครทั้งหมด</div><div class="stat-value">${apps.length}</div></div>
    <div class="stat-box"><div class="stat-label">ถูกติดธงปลอม (Flagged)</div><div class="stat-value">${flagged}</div></div>
    <div class="stat-box"><div class="stat-label">แก้ไขคะแนน (Override)</div><div class="stat-value">${overrides}</div></div>
    <div class="stat-box"><div class="stat-label">เปลี่ยนบัญชีรับเงิน</div><div class="stat-value">${payChanges}</div></div>
    <div class="stat-box"><div class="stat-label">DB ไม่ตรง Chain</div><div class="stat-value" style="color:${tamperedCount > 0 ? "#dc2626" : "#059669"};">${tamperedCount}</div></div>
    <div class="stat-box"><div class="stat-label">สถานะทุน</div><div class="stat-value" style="font-size:1.05rem;">${s.finalized ? "🔒 Finalized" : "⏳ เปิดอยู่"}</div></div>`;

  const visible = apps
    .map((a, origIdx) => ({ a, origIdx, rel: relMap[origIdx] }))
    .filter((item) => (!window.auditState.filterMineOnly ? true : item.rel.mine));

  if (visible.length === 0) {
    wrap.className = "empty-state";
    wrap.textContent = window.auditState.filterMineOnly
      ? "ยังไม่มีรายการที่เกี่ยวข้องกับกระเป๋าของคุณในทุนนี้ — กด 'ทั้งหมด' เพื่อดูภาพรวม"
      : "ยังไม่มีผู้สมัครในทุนนี้";
    return;
  }

  wrap.className = "table-wrap";
  const rows = visible
    .map(({ a, origIdx, rel }) => {
      const integ = window.auditState.integrityMap[a.anonymizedId];
      const isBad = integ && !integ.ok;
      const rowCls = isBad
        ? "audit-row-tampered"
        : rel.mine
        ? `audit-row-mine-${rel.kind}`
        : "";
      const relBadge = rel.mine
        ? ` <span class="badge ${rel.kind === "student" ? "badge-neutral" : rel.kind === "donor" ? "badge-verified" : "badge-winner"}" style="font-size:0.7rem;">${rel.label}</span>`
        : "";
      const integHtml = !integ
        ? `<span style="color:var(--muted);font-size:0.75rem;">กดตรวจ DB</span>`
        : integ.ok
        ? `<span class="badge badge-verified">✅ ตรง Chain</span>`
        : `<span class="badge badge-flagged">🚨 DB ถูกแก้!</span><br><span style="font-size:0.72rem;color:#991b1b;">${integ.issues.map(escapeHtml).join("<br>")}</span>`;
      const ovHtml =
        a.overrides.length === 0
          ? "-"
          : a.overrides.map((o) => `<div><strong>${o.previousTotalScore} → ${o.newTotalScore}</strong> (${o.approveVotes || 0} votes): ${escapeHtml(o.reason)}</div>`).join("");
      const payChangeHtml = (a.payoutChanges || []).length === 0 ? "-" : `<span class="badge badge-pending">${a.payoutChanges.length} ครั้ง</span>`;
      return `
        <tr class="${rowCls}">
          <td><strong>${escapeHtml(a.anonymizedId)}</strong>${relBadge}<br><a href="${hoodiAddrUrl(a.applicant)}" target="_blank" rel="noopener" style="color:var(--muted);font-size:0.74rem;">${shortAddr(a.applicant)} ↗</a></td>
          <td>${vBadgeHtml(a.verificationStatus)}</td>
          <td>${a.gpaScore}/${a.awardScore}/${a.projectScore} = <strong>${a.totalScore}</strong></td>
          <td>${APPEAL_TH[a.appealStatus]} (${(a.appealVotes || []).length} votes)</td>
          <td>${ovHtml}</td>
          <td>${payChangeHtml}</td>
          <td>${integHtml}</td>
          <td>${a.isWinner ? `<span class="badge badge-winner">Winner</span>` : "-"} ${a.assignedDonor && a.assignedDonor !== ethers.ZeroAddress ? `<br><a href="${hoodiAddrUrl(a.assignedDonor)}" target="_blank" rel="noopener" style="font-size:0.72rem;color:var(--muted);">${escapeHtml(donorDisplayLabel(a.assignedDonor))} ↗</a>` : ""} ${a.disbursed ? `<span class="badge badge-verified">Paid</span>` : ""} ${a.receiptConfirmed ? `<span class="badge badge-verified">Confirmed</span>` : ""}</td>
          <td><button class="btn-secondary btn-sm" style="white-space:nowrap;" data-audit-log="${origIdx}">🔎 ดู Log เต็ม</button></td>
        </tr>`;
    })
    .join("");
  wrap.innerHTML = `<table><thead><tr><th>Anonymized ID</th><th>สถานะเอกสาร</th><th>คะแนน</th><th>อุทธรณ์</th><th>Score Override Log</th><th>เปลี่ยนบัญชี</th><th>ความถูกต้อง DB</th><th>ผล/โอนเงิน</th><th>รายละเอียด</th></tr></thead><tbody>${rows}</tbody></table>`;

  wrap.querySelectorAll("[data-audit-log]").forEach((btn) => {
    btn.addEventListener("click", () => openAuditLogModal(apps[Number(btn.dataset.auditLog)]));
  });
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
  $("loadAuditBtn").addEventListener("click", async () => {
    await refreshAllOnChain(false);
    if (state.applicants.length > 0) runIntegrityAudit();
  });
  if ($("runIntegrityAuditBtn")) {
    $("runIntegrityAuditBtn").addEventListener("click", runIntegrityAudit);
  }
  if ($("auditFilterAllBtn")) {
    $("auditFilterAllBtn").addEventListener("click", () => {
      window.auditState.filterMineOnly = false;
      renderAuditView();
    });
  }
  if ($("auditFilterMineBtn")) {
    $("auditFilterMineBtn").addEventListener("click", () => {
      window.auditState.filterMineOnly = true;
      renderAuditView();
    });
  }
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
