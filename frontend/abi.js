window.EDUGRANT_ABI = [
  "constructor()",
  "function universityAdmin() view returns (address)",
  "function aiOracle() view returns (address)",
  "function studentCouncil() view returns (address)",
  "function nextScholarshipId() view returns (uint256)",
  "function scholarships(uint256) view returns (uint256 id, string universityCode, string title, uint256 grantAmountTHB, uint8 gpaWeight, uint8 awardWeight, uint8 projectWeight, uint256 maxRecipients, uint256 appealDeadline, bool finalized, address donor)",
  "function createScholarship(string universityCode, string title, uint256 grantAmountTHB, uint8 gpaWeight, uint8 awardWeight, uint8 projectWeight, uint256 maxRecipients, uint256 appealDurationSeconds, address donorAddress) returns (uint256)",
  "function submitApplication(uint256 scholarshipId, string anonymizedId, bytes32 documentHash)",
  "function recordAIResult(uint256 scholarshipId, address applicant, bool passedVerification, uint16 gpaScore, uint16 awardScore, uint16 projectScore, bytes32 aiReasonHash)",
  "function submitAppeal(uint256 scholarshipId, bytes32 appealRequestHash)",
  "function resolveAppeal(uint256 scholarshipId, address applicant, bool approveOverride, uint16 newGpaScore, uint16 newAwardScore, uint16 newProjectScore, string reason)",
  "function finalizeScholarship(uint256 scholarshipId)",
  "function recordDisbursement(uint256 scholarshipId, address applicant, bytes32 transferSlipHash)",
  "function getApplicants(uint256 scholarshipId) view returns (address[])",
  "function getApplication(uint256 scholarshipId, address applicant) view returns (tuple(string anonymizedId, address applicant, bytes32 documentHash, uint256 submittedAt, uint8 verificationStatus, uint16 gpaScore, uint16 awardScore, uint16 projectScore, uint16 totalScore, bytes32 aiReasonHash, uint8 appealStatus, bytes32 appealRequestHash, uint256 appealedAt, bool isWinner, bool disbursed, bytes32 transferSlipHash, bool exists))",
  "function getScoreOverrides(uint256 scholarshipId, address applicant) view returns (tuple(uint256 timestamp, address reviewer, uint16 previousTotalScore, uint16 newGpaScore, uint16 newAwardScore, uint16 newProjectScore, uint16 newTotalScore, string reason)[])"
];
