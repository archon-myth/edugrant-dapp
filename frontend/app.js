let provider = null;
let signer = null;
let currentAccount = null;
let lastAiResult = null;
let lastSlipHash = null;
let lastTxHash = "";

const VERIFICATION_LABELS = ["Pending", "Verified", "Flagged"];
const APPEAL_LABELS = ["None", "Pending", "Rejected", "ApprovedOverride"];

function $(id) {
  return document.getElementById(id);
}

function getConfig() {
  return {
    contractAddress: $("contractAddress").value.trim(),
    aiServiceUrl: $("aiServiceUrl").value.trim().replace(/\/$/, ""),
    scholarshipId: Number($("activeScholarshipId").value || 1),
  };
}

function loadSavedConfig() {
  const savedAddr = localStorage.getItem("edugrant_contract_address");
  const savedAi = localStorage.getItem("edugrant_ai_url");
  if (savedAddr) $("contractAddress").value = savedAddr;
  if (savedAi) $("aiServiceUrl").value = savedAi;
}

function saveConfig() {
  const { contractAddress, aiServiceUrl } = getConfig();
  localStorage.setItem("edugrant_contract_address", contractAddress);
  localStorage.setItem("edugrant_ai_url", aiServiceUrl);
  $("configStatus").textContent = "บันทึกแล้ว";
  $("configStatus").className = "badge ok";
}

function getContract(withSigner = true) {
  const { contractAddress } = getConfig();
  if (!contractAddress || !ethers.isAddress(contractAddress)) {
    throw new Error("กรุณาใส่ Contract Address ที่ถูกต้องก่อน");
  }
  if (!provider) {
    throw new Error("กรุณาเชื่อมต่อ MetaMask ก่อน");
  }
  return new ethers.Contract(
    contractAddress,
    window.EDUGRANT_ABI,
    withSigner ? signer : provider
  );
}

async function connectWallet() {
  if (!window.ethereum) {
    alert("ไม่พบ MetaMask กรุณาติดตั้ง MetaMask Extension ก่อนครับ");
    return;
  }
  provider = new ethers.BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);
  signer = await provider.getSigner();
  currentAccount = await signer.getAddress();
  const network = await provider.getNetwork();

  $("accountBadge").textContent =
    currentAccount.slice(0, 6) + "..." + currentAccount.slice(-4);
  $("accountBadge").className = "badge ok";
  $("networkBadge").textContent = `Chain ID: ${network.chainId} (${network.name})`;
  $("networkBadge").className = "badge ok";

  // Auto-fill wallet address fields for solo demo convenience
  if (!$("evalApplicantAddr").value) $("evalApplicantAddr").value = currentAccount;
  if (!$("resApplicantAddr").value) $("resApplicantAddr").value = currentAccount;
  if (!$("donApplicantAddr").value) $("donApplicantAddr").value = currentAccount;
}

// Tabs
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    $(`tab-${btn.dataset.tab}`).classList.add("active");
  });
});

$("connectWalletBtn").addEventListener("click", connectWallet);
$("saveConfigBtn").addEventListener("click", saveConfig);

$("checkAiBtn").addEventListener("click", async () => {
  const { aiServiceUrl } = getConfig();
  try {
    const res = await fetch(`${aiServiceUrl}/health`);
    const data = await res.json();
    $("configStatus").textContent = `AI Service: ${data.status}`;
    $("configStatus").className = "badge ok";
  } catch (err) {
    $("configStatus").textContent = "AI Service ไม่ตอบสนอง";
    $("configStatus").className = "badge warn";
  }
});

// Step 2-4: AI Evaluation
$("runAiEvalBtn").addEventListener("click", async () => {
  const { aiServiceUrl } = getConfig();
  const fileInput = $("stuFile");
  if (!fileInput.files.length) {
    alert("กรุณาเลือกไฟล์ Transcript หรือเกียรติบัตรก่อนครับ");
    return;
  }

  const form = new FormData();
  form.append("anonymized_id", $("stuAnonId").value.trim());
  form.append("gpa", $("stuGpa").value);
  form.append("award_level", $("stuAward").value);
  form.append("project_count", $("stuProjects").value);
  form.append("github_url", $("stuGithub").value.trim());
  form.append("claimed_qr_ref", $("stuQrRef").value.trim());
  form.append("file", fileInput.files[0]);

  $("studentAiOutput").textContent = "กำลังส่งไฟล์ให้ AI ตรวจสอบเอกสารและให้คะแนน...";
  try {
    const res = await fetch(`${aiServiceUrl}/api/evaluate`, {
      method: "POST",
      body: form,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Evaluation failed");

    lastAiResult = data;
    $("studentAiOutput").textContent = JSON.stringify(data, null, 2);

    // Auto-fill University AI recording form for fast solo testing
    $("evalPassed").value = String(data.verification.passed);
    $("evalReasonHash").value = data.scoring.ai_reason_hash;
    $("evalGpaScore").value = data.scoring.gpa_score;
    $("evalAwardScore").value = data.scoring.award_score;
    $("evalProjectScore").value = data.scoring.project_score;
  } catch (err) {
    $("studentAiOutput").textContent = `Error: ${err.message}`;
  }
});

// Step 2 On-chain: Submit Document Hash
$("submitOnChainBtn").addEventListener("click", async () => {
  if (!lastAiResult) {
    alert("กรุณากด '1) ส่งให้ AI ตรวจเอกสาร & คำนวณ Hash' ก่อน");
    return;
  }
  try {
    const contract = getContract(true);
    const { scholarshipId } = getConfig();
    $("studentAiOutput").textContent = "กำลังส่ง Transaction ผ่าน MetaMask...";
    const tx = await contract.submitApplication(
      scholarshipId,
      $("stuAnonId").value.trim(),
      lastAiResult.document_hash
    );
    await tx.wait();
    $("studentAiOutput").textContent = `ส่ง Document_Hash ขึ้น Blockchain สำเร็จ!\nTx: ${tx.hash}\nDocument_Hash: ${lastAiResult.document_hash}`;
  } catch (err) {
    $("studentAiOutput").textContent = `Blockchain Error: ${err.message}`;
  }
});

// Step 6: Submit Appeal
$("submitAppealBtn").addEventListener("click", async () => {
  const { aiServiceUrl, scholarshipId } = getConfig();
  try {
    const res = await fetch(`${aiServiceUrl}/api/appeal/hash`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        anonymized_id: $("stuAnonId").value.trim(),
        category: $("appealCategory").value,
        explanation: $("appealExplanation").value.trim(),
      }),
    });
    const data = await res.json();
    const contract = getContract(true);
    $("appealOutput").textContent = "กำลังบันทึก Appeal_Request_Hash ลง Blockchain...";
    const tx = await contract.submitAppeal(scholarshipId, data.appeal_request_hash);
    await tx.wait();
    $("appealOutput").textContent = `ยื่นอุทธรณ์สำเร็จ!\nTx: ${tx.hash}\nAppeal_Request_Hash: ${data.appeal_request_hash}`;
  } catch (err) {
    $("appealOutput").textContent = `Error: ${err.message}`;
  }
});

// Step 1: Create Scholarship
$("createScholarshipBtn").addEventListener("click", async () => {
  try {
    const contract = getContract(true);
    const donor = $("donorAddr").value.trim() || ethers.ZeroAddress;
    $("uniCreateOutput").textContent = "กำลังสร้างทุนและล็อกเกณฑ์บน Blockchain...";
    const tx = await contract.createScholarship(
      $("uniCode").value.trim(),
      $("uniTitle").value.trim(),
      Number($("uniAmount").value),
      Number($("wGpa").value),
      Number($("wAward").value),
      Number($("wProject").value),
      Number($("maxRecip").value),
      Number($("appealSecs").value),
      donor
    );
    await tx.wait();
    const nextId = await contract.nextScholarshipId();
    const createdId = Number(nextId) - 1;
    $("activeScholarshipId").value = createdId;
    $("uniCreateOutput").textContent = `สร้างทุนสำเร็จ! Scholarship ID = ${createdId}\nTx: ${tx.hash}`;
  } catch (err) {
    $("uniCreateOutput").textContent = `Error: ${err.message}`;
  }
});

// Step 3-4: Record AI Result
$("recordAiBtn").addEventListener("click", async () => {
  try {
    const contract = getContract(true);
    const { scholarshipId } = getConfig();
    $("uniAiOutput").textContent = "กำลังบันทึกผล AI ลง Smart Contract...";
    const tx = await contract.recordAIResult(
      scholarshipId,
      $("evalApplicantAddr").value.trim(),
      $("evalPassed").value === "true",
      Number($("evalGpaScore").value),
      Number($("evalAwardScore").value),
      Number($("evalProjectScore").value),
      $("evalReasonHash").value.trim()
    );
    await tx.wait();
    $("uniAiOutput").textContent = `บันทึกผล AI สำเร็จ!\nTx: ${tx.hash}`;
  } catch (err) {
    $("uniAiOutput").textContent = `Error: ${err.message}`;
  }
});

// Step 6b: Resolve Appeal
$("resolveAppealBtn").addEventListener("click", async () => {
  try {
    const contract = getContract(true);
    const { scholarshipId } = getConfig();
    $("uniResolveOutput").textContent = "กำลังบันทึกผลการพิจารณาอุทธรณ์...";
    const tx = await contract.resolveAppeal(
      scholarshipId,
      $("resApplicantAddr").value.trim(),
      $("resApprove").value === "true",
      Number($("resGpa").value),
      Number($("resAward").value),
      Number($("resProject").value),
      $("resReason").value.trim()
    );
    await tx.wait();
    $("uniResolveOutput").textContent = `บันทึกผลการอุทธรณ์ (Score_Override_Log) สำเร็จ!\nTx: ${tx.hash}`;
  } catch (err) {
    $("uniResolveOutput").textContent = `Error: ${err.message}`;
  }
});

// Step 7a: Finalize Scholarship
$("finalizeBtn").addEventListener("click", async () => {
  try {
    const contract = getContract(true);
    const { scholarshipId } = getConfig();
    $("uniResolveOutput").textContent = "กำลังล็อกรายชื่อผู้ได้ทุนขั้นสุดท้าย...";
    const tx = await contract.finalizeScholarship(scholarshipId);
    await tx.wait();
    $("uniResolveOutput").textContent = `Finalize ทุนสำเร็จ!\nTx: ${tx.hash}`;
  } catch (err) {
    $("uniResolveOutput").textContent = `Error: ${err.message}`;
  }
});

// Step 7b: Disbursement & e-Donation
$("recordDisburseBtn").addEventListener("click", async () => {
  try {
    const contract = getContract(true);
    const { scholarshipId } = getConfig();
    const slipRef = $("donSlipRef").value.trim();
    lastSlipHash = ethers.sha256(ethers.toUtf8Bytes(slipRef));
    $("donorOutput").textContent = "กำลังบันทึก Transfer_Slip_Hash ลง Blockchain...";
    const tx = await contract.recordDisbursement(
      scholarshipId,
      $("donApplicantAddr").value.trim(),
      lastSlipHash
    );
    await tx.wait();
    lastTxHash = tx.hash;
    $("donorOutput").textContent = `บันทึก Transfer_Slip_Hash สำเร็จ!\nTx: ${tx.hash}\nTransfer_Slip_Hash: ${lastSlipHash}`;
  } catch (err) {
    $("donorOutput").textContent = `Error: ${err.message}`;
  }
});

$("genReceiptBtn").addEventListener("click", async () => {
  const { aiServiceUrl } = getConfig();
  const slipHash =
    lastSlipHash || ethers.sha256(ethers.toUtf8Bytes($("donSlipRef").value.trim()));
  try {
    const res = await fetch(`${aiServiceUrl}/api/edonation/receipt`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        donor_name: $("donName").value.trim(),
        tax_id: $("donTaxId").value.trim(),
        scholarship_title: $("uniTitle").value.trim(),
        anonymized_id: $("donAnonId").value.trim(),
        amount_thb: Number($("donAmount").value),
        transfer_slip_hash: slipHash,
        tx_hash: lastTxHash,
      }),
    });
    const receipt = await res.json();
    $("donorOutput").textContent = JSON.stringify(receipt, null, 2);
  } catch (err) {
    $("donorOutput").textContent = `Error: ${err.message}`;
  }
});

// Audit Table
$("loadAuditBtn").addEventListener("click", async () => {
  try {
    const contract = getContract(false);
    const { scholarshipId } = getConfig();
    const s = await contract.scholarships(scholarshipId);
    const applicants = await contract.getApplicants(scholarshipId);

    $("auditSummary").textContent =
      `ทุน #${s.id}: ${s.title} (${s.universityCode}) | ` +
      `เกณฑ์: GPA ${s.gpaWeight}% / Award ${s.awardWeight}% / Project ${s.projectWeight}% | ` +
      `Finalized: ${s.finalized} | ผู้สมัครทั้งหมด: ${applicants.length}`;

    const tbody = $("auditTable").querySelector("tbody");
    tbody.innerHTML = "";

    for (const addr of applicants) {
      const app = await contract.getApplication(scholarshipId, addr);
      const overrides = await contract.getScoreOverrides(scholarshipId, addr);

      const vStatus = VERIFICATION_LABELS[Number(app.verificationStatus)] || "Unknown";
      const aStatus = APPEAL_LABELS[Number(app.appealStatus)] || "None";

      const vClass =
        vStatus === "Verified"
          ? "pill-verified"
          : vStatus === "Flagged"
          ? "pill-flagged"
          : "pill-pending";

      const overrideText =
        overrides.length === 0
          ? "-"
          : overrides
              .map(
                (o) =>
                  `${o.previousTotalScore} → ${o.newTotalScore} (${o.reason})`
              )
              .join("<br>");

      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><strong>${app.anonymizedId}</strong></td>
        <td>${addr.slice(0, 6)}...${addr.slice(-4)}</td>
        <td><span class="pill ${vClass}">${vStatus}</span></td>
        <td>${app.gpaScore}/${app.awardScore}/${app.projectScore} = <strong>${app.totalScore}</strong></td>
        <td>${aStatus}</td>
        <td>${overrideText}</td>
        <td>${app.isWinner ? "Winner" : "-"} / ${app.disbursed ? "Disbursed" : "Pending"}</td>
      `;
      tbody.appendChild(tr);
    }
  } catch (err) {
    $("auditSummary").textContent = `Error: ${err.message}`;
  }
});

loadSavedConfig();
