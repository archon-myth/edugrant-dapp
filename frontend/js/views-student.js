// Student Portal, Shared Profile Viewer & Transfer Slip Viewer

function renderMyApplication() {
  const box = $("myApplicationBox");
  if (!box) return;
  if (!state.account) {
    box.className = "empty-state";
    box.textContent = "เชื่อมต่อ MetaMask เพื่อตรวจสอบสถานะใบสมัครของคุณ";
    return;
  }
  const mine = state.applicants.find(
    (a) => a.applicant.toLowerCase() === state.account.toLowerCase()
  );
  if (!mine) {
    box.className = "empty-state";
    box.textContent = "ยังไม่มีใบสมัครจากกระเป๋านี้ในทุนที่เลือก — กรอกข้อมูลด้านล่างเพื่อส่งเอกสารได้เลย";
    return;
  }

  const appealBadge =
    mine.appealStatus === 0
      ? ""
      : `<span class="badge ${mine.appealStatus === 3 ? "badge-verified" : mine.appealStatus === 2 ? "badge-flagged" : "badge-pending"}">อุทธรณ์: ${APPEAL_TH[mine.appealStatus]}</span>`;
  const winBadge = mine.isWinner
    ? `<span class="badge badge-winner">🏆 ได้รับทุน${mine.disbursed ? " (โอนเงินแล้ว)" : ""}</span>`
    : "";

  box.className = "";
  box.innerHTML = `
    <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px;">
      <div>
        <strong style="font-size:1.05rem;">${escapeHtml(mine.anonymizedId)}</strong>
        <span style="color:var(--muted); font-size:0.84rem;"> · ส่งเมื่อ ${formatThaiDate(mine.submittedAt)}</span>
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        ${vBadgeHtml(mine.verificationStatus)}
        ${appealBadge}
        ${winBadge}
      </div>
    </div>
    ${mine.verificationStatus !== 0 ? renderScoreBars(mine.gpaScore, mine.awardScore, mine.projectScore) : ""}
    ${mine.verificationStatus !== 0 ? `<div style="margin-top:10px; font-weight:700;">คะแนนรวมถ่วงน้ำหนัก: ${mine.totalScore}/100</div>` : ""}
    <div class="row-actions" style="margin-top:10px;">
      <button class="btn-secondary btn-sm" id="myProfileViewBtn">📄 ดูข้อมูลส่วนตัว &amp; เอกสารของฉัน</button>
      ${mine.disbursed ? `<button class="btn-donor btn-sm" id="mySlipViewBtn">🧾 ดูหลักฐานสลิปโอนเงินทุน</button>` : ""}
      ${mine.disbursed && !mine.receiptConfirmed ? `<button class="btn-success btn-sm" id="myConfirmReceiptBtn">✅ ยืนยันได้รับเงินทุนแล้ว</button>` : ""}
      ${mine.receiptConfirmed ? `<span class="badge badge-verified">✅ ยืนยันได้รับเงินแล้ว</span>` : ""}
    </div>
    <details class="tech-details">
      <summary>ดูหลักฐานทางเทคนิคบน Blockchain (Hash)</summary>
      <pre>Document_Hash: ${escapeHtml(mine.documentHash)}
Payout_Info_Hash: ${escapeHtml(mine.payoutInfoHash)}
AI_Reason_Hash: ${escapeHtml(mine.aiReasonHash)}
Appeal_Hash: ${escapeHtml(mine.appealRequestHash)}
Transfer_Slip_Hash: ${escapeHtml(mine.transferSlipHash)}
Assigned_Donor: ${escapeHtml(mine.assignedDonor)}</pre>
    </details>
  `;
  const profBtn = $("myProfileViewBtn");
  if (profBtn) profBtn.addEventListener("click", () => openProfileModal(mine, "student"));
  const slipBtn = $("mySlipViewBtn");
  if (slipBtn) slipBtn.addEventListener("click", () => openSlipViewer(mine.anonymizedId));
  const confBtn = $("myConfirmReceiptBtn");
  if (confBtn) {
    confBtn.addEventListener("click", async () => {
      try {
        const { scholarshipId, aiServiceUrl } = getConfig();
        const tx = await getContract(true).confirmReceipt(scholarshipId);
        await tx.wait();
        await fetch(`${aiServiceUrl}/api/disbursement/confirm/${encodeURIComponent(mine.anonymizedId)}`, { method: "POST" }).catch(() => {});
        toast("ยืนยันการได้รับเงินทุนเรียบร้อยแล้ว!", "success");
        setTimeout(() => refreshAllOnChain(true), 1200);
      } catch (err) {
        toast(`ยืนยันไม่สำเร็จ: ${err.reason || err.message}`, "error");
      }
    });
  }
}

async function openProfileModal(app, viewerRole = "committee") {
  const { aiServiceUrl } = getConfig();
  const titleMap = {
    committee: `📄 ข้อมูลผู้สมัครและเอกสาร — ${app.anonymizedId}`,
    donor: `👤 โปรไฟล์ผู้ได้ทุน (Talent Pool) — ${app.anonymizedId}`,
    student: `📄 ข้อมูลใบสมัครและไฟล์ของฉัน — ${app.anonymizedId}`,
  };
  $("profileModalTitle").textContent = titleMap[viewerRole] || app.anonymizedId;
  $("profileModalBody").className = "empty-state";
  $("profileModalBody").textContent = "⏳ กำลังถอดรหัสข้อมูลจาก Off-chain Encrypted DB...";
  openModal("profileModal");

  try {
    const res = await fetch(`${aiServiceUrl}/api/applicants/${encodeURIComponent(app.anonymizedId)}/profile?role=${viewerRole}`);
    if (!res.ok) throw new Error("ยังไม่มีข้อมูลโปรไฟล์ Off-chain ของผู้สมัครรายนี้");
    const d = await res.json();

    const reasoning = (d.report?.scoring?.report?.reasoning || []).map((r) => `<li>${escapeHtml(r)}</li>`).join("");
    const consentBadge = d.talent_pool_consent
      ? `<span class="badge badge-verified">✅ ยินยอมเปิดเผยตัวตนให้บริษัทผู้ให้ทุน</span>`
      : `<span class="badge badge-pending">🔒 ไม่ยินยอมเปิดเผยตัวตนต่อบริษัท</span>`;

    let piiSection = "";
    if (!d.pii_visible) {
      piiSection = `<div class="alert warning" style="margin-top:0;">
        <strong>🔒 ซ่อนข้อมูลส่วนตัวตามหลัก PDPA</strong><br>
        ผู้ได้ทุนรายนี้ไม่ได้กดยินยอมเปิดเผยตัวตนต่อบริษัทผู้ให้ทุน คุณจึงดูได้เฉพาะ <code>${escapeHtml(d.anonymized_id)}</code> และคะแนนที่รับรองแล้ว
      </div>`;
    } else {
      const p = d.profile || {};
      const fileLinks = (d.files || [])
        .map((f) => {
          const url = `${aiServiceUrl}/api/applicants/${encodeURIComponent(d.anonymized_id)}/files/${encodeURIComponent(f.doc_key)}`;
          return `<li><strong>${escapeHtml(f.label)}:</strong> <a href="${url}" target="_blank" rel="noopener">${escapeHtml(f.filename)}</a> <span style="color:var(--muted);font-size:0.75rem;">(ถอดรหัสเพื่อเปิดดู)</span></li>`;
        })
        .join("");

      piiSection = `
        <div class="cert-rows" style="background:var(--surface-muted); padding:12px; border-radius:10px; border:1px solid var(--border);">
          <div class="cert-field"><span>ชื่อ-นามสกุล</span><strong>${escapeHtml(p.full_name || "-")}</strong></div>
          <div class="cert-field"><span>รหัสนักศึกษา</span><strong>${escapeHtml(p.student_id || "-")}</strong></div>
          <div class="cert-field"><span>คณะ / สาขา</span><strong>${escapeHtml(p.faculty || "-")} / ${escapeHtml(p.major || "-")}</strong></div>
          <div class="cert-field"><span>อีเมลติดต่อ</span><strong>${escapeHtml(p.email || "-")}</strong></div>
          <div class="cert-field"><span>เบอร์โทรศัพท์</span><strong>${escapeHtml(p.phone || "-")}</strong></div>
          <div class="cert-field"><span>GitHub / Portfolio</span><strong>${p.github_url ? `<a href="${escapeHtml(p.github_url)}" target="_blank" rel="noopener">${escapeHtml(p.github_url)}</a>` : "-"}</strong></div>
        </div>
        <div style="margin-top:10px;">${consentBadge}</div>
        <div class="alert info" style="margin-top:10px;">
          <strong>📎 เอกสารที่แนบ (เข้ารหัส .enc บน Off-chain)</strong>
          <ul class="reason-list">${fileLinks || "<li>ไม่มีไฟล์</li>"}</ul>
        </div>`;
    }

    $("profileModalBody").className = "";
    $("profileModalBody").innerHTML = `
      ${piiSection}
      ${renderScoreBars(d.gpa_score, d.award_score, d.project_score)}
      <div class="alert info" style="margin-top:10px;">
        <strong>💡 รายงานการประเมินจาก AI</strong>
        <ul class="reason-list">${reasoning || "<li>ไม่มีคำอธิบาย</li>"}</ul>
      </div>`;
  } catch (err) {
    $("profileModalBody").className = "alert danger";
    $("profileModalBody").textContent = err.message;
  }
}

async function openSlipViewer(anonymizedId) {
  const { aiServiceUrl } = getConfig();
  $("profileModalTitle").textContent = `🧾 หลักฐานสลิปโอนเงินทุน — ${anonymizedId}`;
  $("profileModalBody").className = "empty-state";
  $("profileModalBody").textContent = "⏳ กำลังถอดรหัสสลิปโอนเงิน...";
  openModal("profileModal");

  try {
    const res = await fetch(`${aiServiceUrl}/api/disbursement/slip/${encodeURIComponent(anonymizedId)}`);
    if (!res.ok) throw new Error("ไม่พบไฟล์สลิปโอนเงิน Off-chain");
    const s = await res.json();
    const ex = s.extracted || {};
    const fileUrl = `${aiServiceUrl}/api/disbursement/slip/${encodeURIComponent(anonymizedId)}/file`;

    $("profileModalBody").className = "";
    $("profileModalBody").innerHTML = `
      <div class="cert-rows" style="background:var(--success-soft); padding:12px; border-radius:10px; border:1px solid #a7f3d0;">
        <div class="cert-field"><span>ธนาคาร</span><strong>${escapeHtml(ex.bank_name || "-")}</strong></div>
        <div class="cert-field"><span>เลขอ้างอิงสลิป</span><strong>${escapeHtml(ex.reference_no || "-")}</strong></div>
        <div class="cert-field"><span>ยอดเงินที่โอน</span><strong>${Number(ex.amount_thb || 0).toLocaleString()} บาท</strong></div>
        <div class="cert-field"><span>วันที่/เวลาโอน</span><strong>${escapeHtml(ex.transfer_date || s.uploaded_at)}</strong></div>
      </div>
      <div class="alert ${ex.amount_matched ? "success" : "warning"}">${escapeHtml(ex.note || "")}</div>
      <div style="margin-top:10px;">
        <a href="${fileUrl}" target="_blank" rel="noopener"><button type="button" class="btn-donor btn-sm">📥 เปิด/ดาวน์โหลดไฟล์สลิปต้นฉบับ</button></a>
      </div>
      <details class="tech-details"><summary>ดู SHA-256 Transfer_Slip_Hash</summary><pre>${escapeHtml(s.slip_hash)}</pre></details>`;
  } catch (err) {
    $("profileModalBody").className = "alert warning";
    $("profileModalBody").textContent = err.message;
  }
}

function bindStudentEvents() {
  $("runAiEvalBtn").addEventListener("click", async () => {
    const { aiServiceUrl } = getConfig();
    const transcriptFile = $("stuTranscriptFile").files[0];
    const certFile = $("stuCertFile").files[0];
    const portfolioFile = $("stuPortfolioFile").files[0];
    if (!transcriptFile && !certFile && !portfolioFile) {
      return toast("กรุณาแนบเอกสารอย่างน้อย 1 ไฟล์ (เช่น Transcript หรือเกียรติบัตร)", "warning");
    }

    const form = new FormData();
    form.append("wallet", state.account || "");
    form.append("anonymized_id", $("stuAnonId").value.trim());
    form.append("gpa", $("stuGpa").value);
    form.append("award_level", $("stuAward").value);
    form.append("project_count", $("stuProjects").value);
    form.append("github_url", $("stuGithub").value.trim());
    form.append("claimed_qr_ref", $("stuQrRef").value.trim());
    form.append("full_name", $("stuFullName").value.trim());
    form.append("student_id", $("stuStudentId").value.trim());
    form.append("faculty", $("stuFaculty").value.trim());
    form.append("major", $("stuMajor").value.trim());
    form.append("email", $("stuEmail").value.trim());
    form.append("phone", $("stuPhone").value.trim());
    form.append("talent_pool_consent", String($("stuConsent").checked));
    form.append("bank_name", $("stuBankName").value.trim());
    form.append("account_no", $("stuAccountNo").value.trim());
    form.append("account_name", $("stuAccountName").value.trim());
    form.append("promptpay_id", $("stuPromptPay").value.trim());
    const qrFile = $("stuQrFile").files[0];
    if (qrFile) form.append("qr_file", qrFile);
    if (transcriptFile) form.append("transcript_file", transcriptFile);
    if (certFile) form.append("certificate_file", certFile);
    if (portfolioFile) form.append("portfolio_file", portfolioFile);

    $("studentAiVisual").innerHTML = `<div class="alert info">⏳ กำลังเข้ารหัสข้อมูลส่วนตัวและเอกสาร พร้อมส่งให้ AI ตรวจสอบ...</div>`;
    try {
      const res = await fetch(`${aiServiceUrl}/api/evaluate`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "AI Evaluation failed");

      state.lastAiResult = data;
      $("submitOnChainBtn").disabled = false;

      // Blind Fraud Gate (Anti-Gaming): Do NOT leak fraud detection details or scores
      // to applicants before submission — only committees see full fraud flags.
      const filesCount = data.files_count || (data.files ? data.files.length : 1);
      $("studentAiVisual").innerHTML = `
        <div class="alert info">
          <strong>✅ รับเอกสารและสร้างหลักฐานดิจิทัลเรียบร้อยแล้ว (${filesCount} ไฟล์)</strong><br>
          ระบบได้เข้ารหัสไฟล์และส่งให้ AI ตรวจสอบเบื้องต้นไว้แล้วสำหรับคณะกรรมการ (ซ่อนรายละเอียดเพื่อป้องกันการหลบเลี่ยงระบบตรวจจับเอกสารปลอม)<br>
          <strong>ขั้นต่อไป:</strong> กดปุ่มสีเขียว <strong>"2) ยืนยันส่ง Hash ขึ้น Blockchain"</strong> ด้านบนเพื่อยืนยันการสมัคร
        </div>
        <details class="tech-details">
          <summary>ดูเฉพาะค่า SHA-256 Hash ที่จะส่งขึ้น Blockchain</summary>
          <pre>Document_Hash: ${escapeHtml(data.document_hash)}
Payout_Info_Hash: ${escapeHtml(data.payout_info_hash || "-")}</pre>
        </details>`;
      toast("รับเอกสารแล้ว กดขั้นที่ 2 เพื่อยืนยันส่ง Hash ขึ้น Blockchain", "success");
      loadPublicStats();
    } catch (err) {
      $("studentAiVisual").innerHTML = `<div class="alert danger">เกิดข้อผิดพลาด: ${escapeHtml(err.message)}</div>`;
      toast(`AI Service Error: ${err.message}`, "error");
    }
  });

  $("submitOnChainBtn").addEventListener("click", async () => {
    if (!state.lastAiResult) return;
    try {
      const { scholarshipId } = getConfig();
      const payoutHash =
        state.lastAiResult.payout_info_hash ||
        ethers.sha256(ethers.toUtf8Bytes($("stuAccountNo").value.trim() || $("stuAnonId").value.trim()));
      toast("กรุณายืนยัน Transaction ใน MetaMask...", "info");
      const tx = await getContract(true).submitApplication(
        scholarshipId,
        $("stuAnonId").value.trim(),
        state.lastAiResult.document_hash,
        payoutHash
      );
      await tx.wait();
      toast("ส่ง Document_Hash & Payout_Info_Hash ขึ้น Blockchain สำเร็จ!", "success");
      setTimeout(() => refreshAllOnChain(true), 1200);
    } catch (err) {
      toast(`ส่งใบสมัครไม่สำเร็จ: ${err.reason || err.shortMessage || err.message}`, "error");
    }
  });

  $("submitAppealBtn").addEventListener("click", async () => {
    const { aiServiceUrl, scholarshipId } = getConfig();
    const explanation = $("appealExplanation").value.trim();
    if (!explanation) return toast("กรุณากรอกคำชี้แจงเหตุผลการอุทธรณ์", "warning");
    try {
      const res = await fetch(`${aiServiceUrl}/api/appeal/hash`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anonymized_id: $("stuAnonId").value.trim(),
          category: $("appealCategory").value,
          explanation,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Appeal hash failed");
      const tx = await getContract(true).submitAppeal(scholarshipId, data.appeal_request_hash);
      await tx.wait();
      $("appealStatusBox").innerHTML = `
        <div class="alert success">✅ บันทึกคำร้องอุทธรณ์ลง Blockchain เรียบร้อยแล้ว
        <details class="tech-details"><summary>ดู Hash &amp; Tx</summary><pre>Tx: ${tx.hash}\nAppeal_Request_Hash: ${data.appeal_request_hash}</pre></details></div>`;
      toast("ยื่นอุทธรณ์สำเร็จ", "success");
      setTimeout(() => refreshAllOnChain(true), 1200);
    } catch (err) {
      toast(`ยื่นอุทธรณ์ไม่สำเร็จ: ${err.reason || err.message}`, "error");
    }
  });
}
