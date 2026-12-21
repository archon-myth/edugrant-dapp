// Donor / Company Portal: KYB Onboarding, Pool Pledge, Direct P2P Payout & e-Donation

async function renderPoolPledgePanel(contract, scholarshipId) {
  const s = state.scholarship;
  if (!s || !$("poolPledgeMeta")) return;
  const openBadge = s.allowOpenPledge
    ? "🟢 เปิดรับผู้ให้ทุนจองเอง (Open Pledge)"
    : "🔒 เฉพาะผู้ให้ทุนที่ Admin มอบหมาย";
  $("poolPledgeMeta").textContent =
    `ทุน #${s.id}: ${s.title} — จองแล้ว ${s.pledgedSlots}/${s.maxRecipients} ที่นั่ง (สูงสุด ${s.maxDonors} องค์กร) · ${openBadge}`;
  if ($("pledgeBtn")) {
    const canPledge = s.allowOpenPledge || state.roles.isAdmin;
    $("pledgeBtn").disabled = Boolean(s.finalized) || !canPledge;
    $("pledgeBtn").textContent = !canPledge
      ? "🔒 ทุนนี้ปิดรับจองเอง (Admin ระบุผู้ให้ทุน)"
      : "🤝 ยืนยันร่วมสนับสนุนทุน (Pledge)";
  }
  try {
    const donors = await contract.getScholarshipDonors(scholarshipId);
    if (donors.length === 0) {
      $("pledgeDonorsList").innerHTML = `<span style="color:var(--muted);font-size:0.84rem;">ยังไม่มีผู้ให้ทุนเข้าร่วมกองทุนนี้</span>`;
      return;
    }
    const items = [];
    for (const addr of donors) {
      const p = await contract.getDonorPledge(scholarshipId, addr);
      items.push(`<span class="badge badge-verified">${escapeHtml(donorDisplayLabel(addr))} · ${Number(p.slotCount)} ทุน</span>`);
    }
    $("pledgeDonorsList").innerHTML = `<strong>ผู้ให้ทุนที่ร่วมกองทุนนี้:</strong> ${items.join(" ")}`;
  } catch {
    // ignore
  }
}

async function openPayoutViewer(app) {
  const { aiServiceUrl } = getConfig();
  $("profileModalTitle").textContent = `💳 บัญชีรับเงินตรง (Direct P2P) — ${app.anonymizedId}`;
  $("profileModalBody").className = "empty-state";
  $("profileModalBody").textContent = "⏳ กำลังถอดรหัสและตรวจสอบ Hash เลขบัญชีเทียบกับ Blockchain...";
  openModal("profileModal");

  try {
    const expected = app.payoutInfoHash || "";
    const res = await fetch(`${aiServiceUrl}/api/payout/${encodeURIComponent(app.anonymizedId)}?expected_hash=${encodeURIComponent(expected)}`);
    if (!res.ok) throw new Error("ไม่พบข้อมูลบัญชีรับเงิน Off-chain ของนักศึกษารายนี้");
    const p = await res.json();
    const qrUrl = `${aiServiceUrl}/api/payout/${encodeURIComponent(app.anonymizedId)}/qr?t=${Date.now()}`;

    $("profileModalBody").className = "";
    $("profileModalBody").innerHTML = `
      <div class="alert ${p.integrity_verified ? "success" : "danger"}" style="margin-top:0;">
        <strong>${p.integrity_verified ? "✅ ยืนยันเลขบัญชีแท้ (Hash ตรงกับ Blockchain 100%)" : "🚨 ตรวจพบการแอบแก้เลขบัญชี! (Hash ไม่ตรงกับ Blockchain) — บล็อกการโอน!"}</strong>
      </div>
      ${p.integrity_verified ? `
      <div class="cert-rows" style="background:var(--surface-muted); padding:12px; border-radius:10px; border:1px solid var(--border); margin-top:10px;">
        <div class="cert-field"><span>ธนาคาร</span><strong>${escapeHtml(p.bank_name)}</strong></div>
        <div class="cert-field"><span>เลขที่บัญชี</span><strong>${escapeHtml(p.account_no)}</strong></div>
        <div class="cert-field"><span>ชื่อบัญชี</span><strong>${escapeHtml(p.account_name)}</strong></div>
        <div class="cert-field"><span>PromptPay</span><strong>${escapeHtml(p.promptpay_id || "-")}</strong></div>
      </div>
      ${p.has_qr ? `<div style="text-align:center;margin-top:12px;"><img src="${qrUrl}" alt="PromptPay QR" style="max-width:220px;border-radius:10px;border:1px solid var(--border);" /></div>` : ""}`
        : `<div class="alert warning">ระบบซ่อนเลขบัญชีเพื่อป้องกันการโอนเงินผิดบัญชี กรุณาติดต่อมหาวิทยาลัยตรวจสอบ</div>`}
      <div class="row-actions">
        <button class="btn-danger btn-sm" id="demoTamperPayoutBtn">🧪 ทดลองแอบแก้เลขบัญชีใน DB (Demo)</button>
      </div>
      <details class="tech-details"><summary>ดูการเปรียบเทียบ Hash</summary><pre>On-chain Hash: ${escapeHtml(p.expected_hash)}\nRecomputed:    ${escapeHtml(p.recomputed_hash)}</pre></details>`;
    $("demoTamperPayoutBtn").addEventListener("click", async () => {
      await fetch(`${aiServiceUrl}/api/payout/${encodeURIComponent(app.anonymizedId)}/tamper-test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fake_account_no: "999-9-99999-9 (SCAM)" }),
      });
      toast("จำลองการแอบแก้เลขบัญชีแล้ว — กำลังตรวจซ้ำ!", "warning");
      openPayoutViewer(app);
    });
  } catch (err) {
    $("profileModalBody").className = "alert warning";
    $("profileModalBody").textContent = err.message;
  }
}

function renderDonorWinners() {
  const wrap = $("donorWinnersWrap");
  if (!wrap) return;
  const winners = state.applicants.filter((a) => a.isWinner);
  if (winners.length === 0) {
    wrap.className = "empty-state";
    wrap.textContent = "ยังไม่มีผู้ได้ทุน (รอ Admin กด Finalize)";
    return;
  }

  wrap.className = "table-wrap";
  const amount = state.scholarship ? state.scholarship.grantAmountTHB : 0;
  const rows = winners
    .map(
      (a, idx) => `
      <tr>
        <td><strong>${escapeHtml(a.anonymizedId)}</strong><br><span style="color:var(--muted);font-size:0.74rem;">Sponsor: ${escapeHtml(donorDisplayLabel(a.assignedDonor))}</span></td>
        <td><strong>${a.totalScore}/100</strong><br><span style="color:var(--muted);font-size:0.75rem;">GPA ${a.gpaScore} · รางวัล ${a.awardScore} · โครงงาน ${a.projectScore}</span></td>
        <td>${amount.toLocaleString()} บาท</td>
        <td>${a.disbursed ? `<span class="badge badge-verified">✅ โอนแล้ว</span>` : `<span class="badge badge-pending">รอโอน</span>`}<br>${a.receiptConfirmed ? `<span class="badge badge-verified">นักศึกษายืนยันรับแล้ว</span>` : ""}</td>
        <td>
          <div class="row-actions" style="margin-top:0; gap:6px;">
            <button class="btn-secondary btn-sm" data-donor-profile="${idx}">👤 โปรไฟล์</button>
            <button class="btn-secondary btn-sm" data-donor-payout="${idx}">💳 เลขบัญชี/QR</button>
            <button class="btn-donor btn-sm" data-disburse="${idx}">${a.disbursed ? "🧾 ใบรับรอง/สลิป" : "💸 แนบสลิป &amp; ออก e-Donation"}</button>
          </div>
        </td>
      </tr>`
    )
    .join("");
  wrap.innerHTML = `<table><thead><tr><th>ผู้ได้ทุน (Talent Pool)</th><th>คะแนน</th><th>ยอดทุน</th><th>สถานะ</th><th>ดำเนินการ</th></tr></thead><tbody>${rows}</tbody></table>`;

  wrap.querySelectorAll("[data-donor-profile]").forEach((btn) => {
    btn.addEventListener("click", () => openProfileModal(winners[Number(btn.dataset.donorProfile)], "donor"));
  });
  wrap.querySelectorAll("[data-donor-payout]").forEach((btn) => {
    btn.addEventListener("click", () => openPayoutViewer(winners[Number(btn.dataset.donorPayout)]));
  });
  wrap.querySelectorAll("[data-disburse]").forEach((btn) => {
    btn.addEventListener("click", () => openDisburseModal(winners[Number(btn.dataset.disburse)]));
  });
}

function openDisburseModal(app) {
  state.selectedApplicant = app;
  state.lastUploadedSlip = null;
  const amount = state.scholarship ? state.scholarship.grantAmountTHB : 50000;
  $("modalDisburseMeta").innerHTML = `ผู้รับทุน: <strong>${escapeHtml(app.anonymizedId)}</strong> | ยอดเงินทุนที่ต้องโอน: <strong>${amount.toLocaleString()} บาท</strong>`;
  $("donSlipFile").value = "";
  $("slipPreviewBox").innerHTML = "";
  $("modalDisburseStatus").innerHTML = "";
  $("donSlipRef").value = "";
  // Auto-fill donor org name & tax ID from saved encrypted profile
  const d = state.offchainDonor || {};
  $("donName").value = d.org_name || (state.onchainDonor?.orgName && state.onchainDonor.orgName !== "Assigned Sponsor" ? state.onchainDonor.orgName : "");
  $("donTaxId").value = d.tax_id || "";
  openModal("disburseModal");
}

function renderCertificate(r) {
  $("certificateContainer").className = "";
  $("certificateContainer").innerHTML = `
    <div id="certificatePrintArea" class="certificate">
      <div class="certificate-head">
        <div>
          <h3 class="certificate-title">ใบรับรองการบริจาคอิเล็กทรอนิกส์ (e-Donation Smart Receipt)</h3>
          <div style="font-size:0.8rem;color:var(--muted);">${escapeHtml(r.issued_by)}</div>
        </div>
        <span class="badge badge-verified">✅ ตรวจสอบได้บน Blockchain</span>
      </div>
      <div class="cert-rows">
        <div class="cert-field"><span>เลขที่ใบรับรอง</span><strong>${escapeHtml(r.receipt_id)}</strong></div>
        <div class="cert-field"><span>ผู้บริจาค</span><strong>${escapeHtml(r.donor_name)}</strong></div>
        <div class="cert-field"><span>เลขผู้เสียภาษี (Tax ID)</span><strong>${escapeHtml(r.tax_id)}</strong></div>
        <div class="cert-field"><span>โครงการทุน</span><strong>${escapeHtml(r.scholarship_title)}</strong></div>
        <div class="cert-field"><span>รหัสผู้รับทุน</span><strong>${escapeHtml(r.recipient_anonymized_id)}</strong></div>
        <div class="cert-field"><span>จำนวนเงิน</span><strong>${Number(r.amount_thb).toLocaleString()} บาท</strong></div>
        <div class="cert-field"><span>Transfer_Slip_Hash</span><strong>${escapeHtml(r.transfer_slip_hash)}</strong></div>
        <div class="cert-field"><span>Receipt Verification Hash</span><strong>${escapeHtml(r.receipt_verification_hash)}</strong></div>
      </div>
    </div>`;
  $("certActions").style.display = "flex";
}

async function loadDonorSelfProfileForm() {
  if (!state.account || !$("donorKybCard")) return;
  const isApproved = state.roles.isDonor || state.onchainDonor?.status === 2;
  const titleEl = $("donorKybCardTitle");
  const subEl = $("donorKybCardSubtitle");
  const regBtn = $("registerDonorBtn");
  const updBtn = $("updateDonorProfileBtn");
  const badge = $("donorProfileStatusBadge");
  const warnEl = $("donorProfileMissingAlert");

  let off = null;
  if ($("donorProfileStatusBox")) $("donorProfileStatusBox").innerHTML = "";
  ["regDonorOrg", "regDonorTax", "regDonorEmail", "regDonorWeb"].forEach((id) => {
    if ($(id)) $(id).value = "";
  });
  try {
    const res = await fetch(`${getConfig().aiServiceUrl}/api/donors/${encodeURIComponent(state.account)}?include_sensitive=true`);
    if (res.ok) off = await res.json();
  } catch {
    off = null;
  }
  state.offchainDonor = off;

  if (off) {
    $("regDonorOrg").value = off.org_name || "";
    $("regDonorTax").value = off.tax_id || "";
    $("regDonorBiz").value = off.business_type || "Technology / AI";
    $("regDonorEmail").value = off.contact_email || "";
    $("regDonorWeb").value = off.website || "";
  } else if (state.onchainDonor?.orgName && state.onchainDonor.orgName !== "Assigned Sponsor") {
    $("regDonorOrg").value = state.onchainDonor.orgName;
  }

  if (isApproved || state.onchainDonor?.status === 1) {
    const isPending = !isApproved && state.onchainDonor?.status === 1;
    titleEl.textContent = "✏️ แก้ไขข้อมูลองค์กรผู้ให้ทุน (KYB Profile)";
    subEl.innerHTML = isPending
      ? "คำขอของคุณยังรออนุมัติ — สามารถแก้ไขข้อมูลได้โดยไม่เสียคิวอนุมัติ"
      : "แก้ไขชื่อบริษัท, Tax ID, ประเภทธุรกิจ และอีเมล HR ได้ตลอด โดย<strong>ไม่รีเซ็ตสถานะ Approved</strong> บน <code>EduGrantV4</code>";
    regBtn.style.display = "none";
    updBtn.style.display = "inline-flex";
    badge.className = isPending ? "badge badge-pending" : "badge badge-verified";
    badge.textContent = isPending ? "⏳ Pending (แก้ไขได้)" : "✅ Approved (แก้ไขได้)";

    const isPlaceholder =
      !off ||
      !state.onchainDonor ||
      state.onchainDonor.orgName === "Assigned Sponsor" ||
      state.onchainDonor.taxIdHash === ethers.ZeroHash;
    if (warnEl) {
      if (isPlaceholder) {
        warnEl.style.display = "block";
        warnEl.innerHTML = "⚠️ กระเป๋านี้ได้รับอนุมัติอัตโนมัติบน Chain แต่ยังไม่มีข้อมูลองค์กรครบถ้วน — กรุณากรอกรายละเอียดด้านล่างแล้วกด <strong>บันทึกแก้ไขข้อมูลองค์กร &amp; Sync บน Chain</strong> เพื่อใช้แสดงชื่อในกองทุนและออกใบ e-Donation!";
      } else {
        warnEl.style.display = "none";
      }
    }
  } else {
    titleEl.textContent = "🏢 ลงทะเบียนองค์กรผู้ให้ทุน (KYB Onboarding)";
    subEl.textContent = "กรอกข้อมูลองค์กรและรอ Admin อนุมัติก่อนเข้าร่วมสนับสนุนทุนและเข้าถึง Talent Pool";
    regBtn.style.display = "inline-flex";
    updBtn.style.display = "none";
    badge.className = "badge badge-neutral";
    badge.textContent = state.onchainDonor?.status === 3 ? "❌ Rejected (ส่งใหม่ได้)" : "ยังไม่ลงทะเบียน";
    if (warnEl) warnEl.style.display = "none";
  }
}

function bindDonorEvents() {
  $("registerDonorBtn").addEventListener("click", async () => {
    if (!state.account) return toast("กรุณาเชื่อมต่อ MetaMask ก่อน", "warning");
    const orgName = $("regDonorOrg").value.trim();
    const taxId = $("regDonorTax").value.trim();
    if (!orgName || !taxId) return toast("กรุณากรอกชื่อองค์กรและ Tax ID", "warning");
    try {
      const res = await fetch(`${getConfig().aiServiceUrl}/api/donors/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wallet: state.account,
          org_name: orgName,
          business_type: $("regDonorBiz").value.trim(),
          website: $("regDonorWeb").value.trim(),
          tax_id: taxId,
          contact_email: $("regDonorEmail").value.trim(),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || "Register donor failed");
      const tx = await getContract(true).registerDonor(d.org_name, d.tax_id_hash, d.profile_hash);
      await tx.wait();
      toast("ส่งคำขอลงทะเบียนผู้ให้ทุนแล้ว (รอ Admin อนุมัติ)", "success");
      await detectIdentityAndRoles();
      loadApprovalQueues();
    } catch (err) {
      toast(`ลงทะเบียนไม่สำเร็จ: ${err.reason || err.message}`, "error");
    }
  });

  if ($("updateDonorProfileBtn")) {
    $("updateDonorProfileBtn").addEventListener("click", async () => {
      if (!state.account) return toast("กรุณาเชื่อมต่อ MetaMask ก่อน", "warning");
      const orgName = $("regDonorOrg").value.trim();
      const taxId = $("regDonorTax").value.trim();
      const statusBox = $("donorProfileStatusBox");
      if (!orgName || !taxId) return toast("กรุณากรอกชื่อองค์กรและ Tax ID", "warning");
      try {
        const res = await fetch(`${getConfig().aiServiceUrl}/api/donors/update-profile`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            wallet: state.account,
            org_name: orgName,
            business_type: $("regDonorBiz").value.trim(),
            website: $("regDonorWeb").value.trim(),
            tax_id: taxId,
            contact_email: $("regDonorEmail").value.trim(),
          }),
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.detail || "Update donor profile failed");

        let onChainNote = "บันทึกข้อมูลองค์กรใน Encrypted DB เรียบร้อยแล้ว";
        if (state.onchainDonor && (state.onchainDonor.status === 1 || state.onchainDonor.status === 2)) {
          const tx = await getContract(true).updateDonorProfile(d.org_name, d.tax_id_hash, d.profile_hash);
          await tx.wait();
          onChainNote = `อัปเดตทั้ง DB และ EduGrantV4 สำเร็จ (ไม่เสียสิทธิ์ Approved!) · Tx: ${shortAddr(tx.hash)}`;
        }
        const ts = new Date().toLocaleTimeString("th-TH");
        statusBox.innerHTML = `<div class="alert success">✅ ${escapeHtml(onChainNote)} <span style="color:var(--muted);font-size:0.78rem;">(${ts})</span></div>`;
        toast(`บันทึกข้อมูลองค์กรผู้ให้ทุนแล้ว (${ts})`, "success");
        await detectIdentityAndRoles();
        await loadApprovalQueues();
        if (state.scholarship) renderPoolPledgePanel(getContract(false), getConfig().scholarshipId);
      } catch (err) {
        const msg = err.reason || err.shortMessage || err.message;
        statusBox.innerHTML = `<div class="alert danger">❌ อัปเดตไม่สำเร็จ: ${escapeHtml(msg)}</div>`;
        toast(`อัปเดตไม่สำเร็จ: ${msg}`, "error");
      }
    });
  }

  $("pledgeBtn").addEventListener("click", async () => {
    try {
      const slots = Math.max(1, Number($("pledgeSlotInput").value || 1));
      const tx = await getContract(true).pledgeScholarship(getConfig().scholarshipId, slots);
      await tx.wait();
      toast(`เข้าร่วมสนับสนุน ${slots} ทุนเรียบร้อยแล้ว!`, "success");
      setTimeout(() => refreshAllOnChain(true), 1200);
    } catch (err) {
      toast(`ร่วมสนับสนุนไม่สำเร็จ: ${err.reason || err.message}`, "error");
    }
  });

  $("readSlipBtn").addEventListener("click", async () => {
    if (!state.selectedApplicant) return;
    const slipFile = $("donSlipFile").files[0];
    if (!slipFile) {
      $("modalDisburseStatus").innerHTML = `<div class="alert warning" style="margin-top:0;">กรุณาเลือกไฟล์รูปหรือ PDF สลิปโอนเงินก่อน</div>`;
      return;
    }
    const amount = state.scholarship ? state.scholarship.grantAmountTHB : 50000;
    const form = new FormData();
    form.append("anonymized_id", state.selectedApplicant.anonymizedId);
    form.append("expected_amount_thb", String(amount));
    form.append("fallback_ref", $("donSlipRef").value.trim());
    form.append("file", slipFile);
    $("slipPreviewBox").innerHTML = `<div class="alert info" style="margin-top:0;">⏳ กำลังเข้ารหัสไฟล์สลิปและให้ AI อ่านรายละเอียด...</div>`;
    try {
      const res = await fetch(`${getConfig().aiServiceUrl}/api/disbursement/slip`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Slip upload failed");
      state.lastUploadedSlip = data;
      const ex = data.extracted || {};
      $("donSlipRef").value = ex.reference_no || "";
      $("slipPreviewBox").innerHTML = `
        <div class="alert ${ex.amount_matched ? "success" : "warning"}" style="margin-top:0;">
          <strong>${ex.amount_matched ? "✅ ยอดเงินตรงกับจำนวนทุน" : "⚠️ ตรวจสอบยอดเงินอีกครั้ง"}</strong>
          <span style="float:right;font-size:0.74rem;">${escapeHtml(ex.engine || "")}</span><br>
          ธนาคาร: <strong>${escapeHtml(ex.bank_name)}</strong> | เลขอ้างอิง: <strong>${escapeHtml(ex.reference_no)}</strong> | ยอดเงิน: <strong>${Number(ex.amount_thb || 0).toLocaleString()} บาท</strong>
          <div style="font-size:0.78rem;margin-top:4px;">${escapeHtml(ex.note || "")}</div>
          <details class="tech-details"><summary>ดู SHA-256 ของไฟล์สลิปจริง</summary><pre>${escapeHtml(data.slip_hash)}</pre></details>
        </div>`;
      toast("AI อ่านสลิปและสร้าง Hash เรียบร้อยแล้ว", "success");
    } catch (err) {
      $("slipPreviewBox").innerHTML = `<div class="alert danger" style="margin-top:0;">${escapeHtml(err.message)}</div>`;
    }
  });

  $("confirmDisburseBtn").addEventListener("click", async () => {
    if (!state.selectedApplicant) return;
    const { scholarshipId, aiServiceUrl } = getConfig();
    const app = state.selectedApplicant;
    const amount = state.scholarship ? state.scholarship.grantAmountTHB : 50000;
    const statusBox = $("modalDisburseStatus");

    let slipHash = state.lastUploadedSlip?.slip_hash || "";
    if (!slipHash && !app.disbursed) {
      const slipRef = $("donSlipRef").value.trim();
      if (!slipRef) {
        statusBox.innerHTML = `<div class="alert warning" style="margin-top:0;">กรุณาแนบไฟล์สลิปและกดให้ AI อ่าน หรือกรอกเลขอ้างอิงสลิป</div>`;
        return;
      }
      slipHash = ethers.sha256(ethers.toUtf8Bytes(slipRef));
    }

    const btn = $("confirmDisburseBtn");
    btn.disabled = true;
    btn.textContent = "⏳ กำลังบันทึก...";
    try {
      let txHash = "";
      if (!app.disbursed) {
        const tx = await getContract(true).recordDisbursement(scholarshipId, app.applicant, slipHash);
        await tx.wait();
        txHash = tx.hash;
      }
      const res = await fetch(`${aiServiceUrl}/api/edonation/receipt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          donor_name: $("donName").value.trim(),
          tax_id: $("donTaxId").value.trim(),
          scholarship_title: state.scholarship?.title || "EduGrant Scholarship",
          anonymized_id: app.anonymizedId,
          amount_thb: amount,
          transfer_slip_hash: app.disbursed ? app.transferSlipHash : slipHash,
          tx_hash: txHash,
        }),
      });
      const receipt = await res.json();
      if (!res.ok) throw new Error(receipt.detail || "Receipt failed");
      renderCertificate(receipt);
      closeModal("disburseModal");
      toast("บันทึกสลิป & ออกใบรับรอง e-Donation เรียบร้อยแล้ว!", "success");
      setTimeout(() => refreshAllOnChain(true), 1400);
    } catch (err) {
      const msg = err.reason || err.shortMessage || err.message;
      statusBox.innerHTML = `<div class="alert danger" style="margin-top:0;">❌ ดำเนินการไม่สำเร็จ: ${escapeHtml(msg)}</div>`;
      toast(`ดำเนินการไม่สำเร็จ: ${msg}`, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "ยืนยันบันทึกสลิป & ออกใบรับรอง";
    }
  });

  $("refreshWinnersBtn").addEventListener("click", () => refreshAllOnChain(false));
  $("printCertBtn").addEventListener("click", () => window.print());
}
