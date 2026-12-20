// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title EduGrant
 * @dev Merit-Based Scholarship Smart Contract with AI Fraud Detection,
 *      Explainable AI Scoring Hash, Transparent Appeals (Append-Only Override Log),
 *      and e-Donation Transfer Slip Verification.
 */
contract EduGrant {
    enum VerificationStatus {
        Pending,
        Verified,
        Flagged
    }

    enum AppealStatus {
        None,
        Pending,
        Rejected,
        ApprovedOverride
    }

    struct Scholarship {
        uint256 id;
        string universityCode;
        string title;
        uint256 grantAmountTHB;
        uint8 gpaWeight;
        uint8 awardWeight;
        uint8 projectWeight;
        uint256 maxRecipients;
        uint256 appealDeadline;
        bool finalized;
        address donor;
    }

    struct Application {
        string anonymizedId;
        address applicant;
        bytes32 documentHash;
        uint256 submittedAt;
        VerificationStatus verificationStatus;
        uint16 gpaScore;
        uint16 awardScore;
        uint16 projectScore;
        uint16 totalScore;
        bytes32 aiReasonHash;
        AppealStatus appealStatus;
        bytes32 appealRequestHash;
        uint256 appealedAt;
        bool isWinner;
        bool disbursed;
        bytes32 transferSlipHash;
        bool exists;
    }

    struct ScoreOverrideLog {
        uint256 timestamp;
        address reviewer;
        uint16 previousTotalScore;
        uint16 newGpaScore;
        uint16 newAwardScore;
        uint16 newProjectScore;
        uint16 newTotalScore;
        string reason;
    }

    address public universityAdmin;
    address public aiOracle;
    address public studentCouncil;

    mapping(address => bool) public isCommittee;
    mapping(address => bool) public isDonor;

    uint256 public nextScholarshipId = 1;
    mapping(uint256 => Scholarship) public scholarships;
    mapping(uint256 => address[]) private scholarshipApplicants;
    mapping(uint256 => mapping(address => Application)) private applications;
    mapping(uint256 => mapping(address => ScoreOverrideLog[])) private scoreOverrides;

    // Events for real-time Node & Student Council auditing
    event ScholarshipCreated(
        uint256 indexed scholarshipId,
        string universityCode,
        string title,
        uint8 gpaWeight,
        uint8 awardWeight,
        uint8 projectWeight,
        address indexed donor
    );
    event ApplicationSubmitted(
        uint256 indexed scholarshipId,
        address indexed applicant,
        string anonymizedId,
        bytes32 documentHash,
        uint256 timestamp
    );
    event AIEvaluationRecorded(
        uint256 indexed scholarshipId,
        address indexed applicant,
        VerificationStatus status,
        uint16 totalScore,
        bytes32 aiReasonHash
    );
    event AppealSubmitted(
        uint256 indexed scholarshipId,
        address indexed applicant,
        bytes32 appealRequestHash,
        uint256 timestamp
    );
    event AppealResolved(
        uint256 indexed scholarshipId,
        address indexed applicant,
        AppealStatus outcome,
        uint16 finalTotalScore,
        address indexed reviewer
    );
    event ScholarshipFinalized(
        uint256 indexed scholarshipId,
        uint256 winnerCount,
        uint256 timestamp
    );
    event DisbursementRecorded(
        uint256 indexed scholarshipId,
        address indexed applicant,
        bytes32 transferSlipHash,
        uint256 timestamp
    );

    modifier onlyAdmin() {
        require(msg.sender == universityAdmin, "Only university admin");
        _;
    }

    modifier onlyAIOracle() {
        require(
            msg.sender == aiOracle || msg.sender == universityAdmin,
            "Only authorized AI oracle"
        );
        _;
    }

    modifier onlyCommittee() {
        require(
            isCommittee[msg.sender] || msg.sender == universityAdmin,
            "Only committee member"
        );
        _;
    }

    modifier onlyDonorOrAdmin(uint256 scholarshipId) {
        require(
            msg.sender == scholarships[scholarshipId].donor ||
                isDonor[msg.sender] ||
                msg.sender == universityAdmin,
            "Only donor or admin"
        );
        _;
    }

    constructor() {
        universityAdmin = msg.sender;
        aiOracle = msg.sender;
        studentCouncil = msg.sender;
        isCommittee[msg.sender] = true;
        isDonor[msg.sender] = true;
    }

    function setRoles(
        address _aiOracle,
        address _studentCouncil,
        address _committeeMember,
        address _donor
    ) external onlyAdmin {
        if (_aiOracle != address(0)) aiOracle = _aiOracle;
        if (_studentCouncil != address(0)) studentCouncil = _studentCouncil;
        if (_committeeMember != address(0)) isCommittee[_committeeMember] = true;
        if (_donor != address(0)) isDonor[_donor] = true;
    }

    /**
     * @dev Step 1: University & Donor lock scholarship criteria weights on-chain.
     */
    function createScholarship(
        string calldata universityCode,
        string calldata title,
        uint256 grantAmountTHB,
        uint8 gpaWeight,
        uint8 awardWeight,
        uint8 projectWeight,
        uint256 maxRecipients,
        uint256 appealDurationSeconds,
        address donorAddress
    ) external onlyAdmin returns (uint256) {
        require(
            uint256(gpaWeight) + uint256(awardWeight) + uint256(projectWeight) == 100,
            "Weights must sum to 100"
        );
        require(maxRecipients > 0, "Invalid maxRecipients");

        uint256 id = nextScholarshipId++;
        Scholarship storage s = scholarships[id];
        s.id = id;
        s.universityCode = universityCode;
        s.title = title;
        s.grantAmountTHB = grantAmountTHB;
        s.gpaWeight = gpaWeight;
        s.awardWeight = awardWeight;
        s.projectWeight = projectWeight;
        s.maxRecipients = maxRecipients;
        s.appealDeadline = block.timestamp + appealDurationSeconds;
        s.finalized = false;
        s.donor = donorAddress == address(0) ? msg.sender : donorAddress;

        emit ScholarshipCreated(
            id,
            s.universityCode,
            s.title,
            s.gpaWeight,
            s.awardWeight,
            s.projectWeight,
            s.donor
        );
        return id;
    }

    /**
     * @dev Step 2: Student submits anonymized ID and SHA-256 documentHash.
     */
    function submitApplication(
        uint256 scholarshipId,
        string calldata anonymizedId,
        bytes32 documentHash
    ) external {
        Scholarship storage s = scholarships[scholarshipId];
        require(s.id != 0, "Scholarship not found");
        require(!s.finalized, "Scholarship already finalized");
        require(documentHash != bytes32(0), "Invalid documentHash");
        require(!applications[scholarshipId][msg.sender].exists, "Already submitted");

        applications[scholarshipId][msg.sender] = Application({
            anonymizedId: anonymizedId,
            applicant: msg.sender,
            documentHash: documentHash,
            submittedAt: block.timestamp,
            verificationStatus: VerificationStatus.Pending,
            gpaScore: 0,
            awardScore: 0,
            projectScore: 0,
            totalScore: 0,
            aiReasonHash: bytes32(0),
            appealStatus: AppealStatus.None,
            appealRequestHash: bytes32(0),
            appealedAt: 0,
            isWinner: false,
            disbursed: false,
            transferSlipHash: bytes32(0),
            exists: true
        });

        scholarshipApplicants[scholarshipId].push(msg.sender);

        emit ApplicationSubmitted(
            scholarshipId,
            msg.sender,
            anonymizedId,
            documentHash,
            block.timestamp
        );
    }

    /**
     * @dev Step 3 & 4: AI records Fraud Detection status and Merit Scores + AI_Reason_Hash.
     */
    function recordAIResult(
        uint256 scholarshipId,
        address applicant,
        bool passedVerification,
        uint16 gpaScore,
        uint16 awardScore,
        uint16 projectScore,
        bytes32 aiReasonHash
    ) external onlyAIOracle {
        Application storage app = applications[scholarshipId][applicant];
        require(app.exists, "Application not found");
        require(!scholarships[scholarshipId].finalized, "Already finalized");

        if (!passedVerification) {
            app.verificationStatus = VerificationStatus.Flagged;
            app.gpaScore = 0;
            app.awardScore = 0;
            app.projectScore = 0;
            app.totalScore = 0;
            app.aiReasonHash = aiReasonHash;
        } else {
            Scholarship storage s = scholarships[scholarshipId];
            uint16 weightedTotal = uint16(
                (uint256(gpaScore) * s.gpaWeight +
                    uint256(awardScore) * s.awardWeight +
                    uint256(projectScore) * s.projectWeight) / 100
            );

            app.verificationStatus = VerificationStatus.Verified;
            app.gpaScore = gpaScore;
            app.awardScore = awardScore;
            app.projectScore = projectScore;
            app.totalScore = weightedTotal;
            app.aiReasonHash = aiReasonHash;
        }

        emit AIEvaluationRecorded(
            scholarshipId,
            applicant,
            app.verificationStatus,
            app.totalScore,
            aiReasonHash
        );
    }

    /**
     * @dev Step 6a: Student submits transparent appeal on-chain.
     */
    function submitAppeal(
        uint256 scholarshipId,
        bytes32 appealRequestHash
    ) external {
        Scholarship storage s = scholarships[scholarshipId];
        Application storage app = applications[scholarshipId][msg.sender];

        require(app.exists, "Application not found");
        require(!s.finalized, "Already finalized");
        require(block.timestamp <= s.appealDeadline, "Appeal window closed");
        require(appealRequestHash != bytes32(0), "Invalid appeal hash");
        require(app.appealStatus == AppealStatus.None, "Appeal already submitted");

        app.appealStatus = AppealStatus.Pending;
        app.appealRequestHash = appealRequestHash;
        app.appealedAt = block.timestamp;

        emit AppealSubmitted(
            scholarshipId,
            msg.sender,
            appealRequestHash,
            block.timestamp
        );
    }

    /**
     * @dev Step 6b: Committee resolves appeal. If approved, appends ScoreOverrideLog
     *      without deleting original AI scores.
     */
    function resolveAppeal(
        uint256 scholarshipId,
        address applicant,
        bool approveOverride,
        uint16 newGpaScore,
        uint16 newAwardScore,
        uint16 newProjectScore,
        string calldata reason
    ) external onlyCommittee {
        Scholarship storage s = scholarships[scholarshipId];
        Application storage app = applications[scholarshipId][applicant];

        require(app.exists, "Application not found");
        require(!s.finalized, "Already finalized");
        require(app.appealStatus == AppealStatus.Pending, "No pending appeal");

        if (!approveOverride) {
            app.appealStatus = AppealStatus.Rejected;
            scoreOverrides[scholarshipId][applicant].push(
                ScoreOverrideLog({
                    timestamp: block.timestamp,
                    reviewer: msg.sender,
                    previousTotalScore: app.totalScore,
                    newGpaScore: app.gpaScore,
                    newAwardScore: app.awardScore,
                    newProjectScore: app.projectScore,
                    newTotalScore: app.totalScore,
                    reason: reason
                })
            );
        } else {
            uint16 prevTotal = app.totalScore;
            uint16 newTotal = uint16(
                (uint256(newGpaScore) * s.gpaWeight +
                    uint256(newAwardScore) * s.awardWeight +
                    uint256(newProjectScore) * s.projectWeight) / 100
            );

            app.verificationStatus = VerificationStatus.Verified;
            app.gpaScore = newGpaScore;
            app.awardScore = newAwardScore;
            app.projectScore = newProjectScore;
            app.totalScore = newTotal;
            app.appealStatus = AppealStatus.ApprovedOverride;

            scoreOverrides[scholarshipId][applicant].push(
                ScoreOverrideLog({
                    timestamp: block.timestamp,
                    reviewer: msg.sender,
                    previousTotalScore: prevTotal,
                    newGpaScore: newGpaScore,
                    newAwardScore: newAwardScore,
                    newProjectScore: newProjectScore,
                    newTotalScore: newTotal,
                    reason: reason
                })
            );
        }

        emit AppealResolved(
            scholarshipId,
            applicant,
            app.appealStatus,
            app.totalScore,
            msg.sender
        );
    }

    /**
     * @dev Step 7a: Finalize scholarship and lock top Verified winners.
     */
    function finalizeScholarship(uint256 scholarshipId) external onlyAdmin {
        Scholarship storage s = scholarships[scholarshipId];
        require(s.id != 0, "Scholarship not found");
        require(!s.finalized, "Already finalized");

        address[] storage applicants = scholarshipApplicants[scholarshipId];
        uint256 n = applicants.length;

        // Simple selection of top maxRecipients Verified applicants
        bool[] memory picked = new bool[](n);
        uint256 winnerCount = 0;

        for (uint256 k = 0; k < s.maxRecipients && k < n; k++) {
            int256 bestIdx = -1;
            uint16 bestScore = 0;

            for (uint256 i = 0; i < n; i++) {
                if (picked[i]) continue;
                Application storage candidate = applications[scholarshipId][applicants[i]];
                if (candidate.verificationStatus == VerificationStatus.Verified) {
                    if (bestIdx == -1 || candidate.totalScore > bestScore) {
                        bestScore = candidate.totalScore;
                        bestIdx = int256(i);
                    }
                }
            }

            if (bestIdx >= 0) {
                uint256 idx = uint256(bestIdx);
                picked[idx] = true;
                applications[scholarshipId][applicants[idx]].isWinner = true;
                winnerCount++;
            } else {
                break;
            }
        }

        s.finalized = true;
        emit ScholarshipFinalized(scholarshipId, winnerCount, block.timestamp);
    }

    /**
     * @dev Step 7b: Donor or Admin records transferSlipHash for e-Donation tax proof.
     */
    function recordDisbursement(
        uint256 scholarshipId,
        address applicant,
        bytes32 transferSlipHash
    ) external onlyDonorOrAdmin(scholarshipId) {
        Scholarship storage s = scholarships[scholarshipId];
        Application storage app = applications[scholarshipId][applicant];

        require(s.finalized, "Scholarship not finalized");
        require(app.exists && app.isWinner, "Applicant is not a winner");
        require(transferSlipHash != bytes32(0), "Invalid transferSlipHash");

        app.disbursed = true;
        app.transferSlipHash = transferSlipHash;

        emit DisbursementRecorded(
            scholarshipId,
            applicant,
            transferSlipHash,
            block.timestamp
        );
    }

    // --- Audit & View Helpers ---

    function getApplicants(uint256 scholarshipId) external view returns (address[] memory) {
        return scholarshipApplicants[scholarshipId];
    }

    function getApplication(
        uint256 scholarshipId,
        address applicant
    ) external view returns (Application memory) {
        return applications[scholarshipId][applicant];
    }

    function getScoreOverrides(
        uint256 scholarshipId,
        address applicant
    ) external view returns (ScoreOverrideLog[] memory) {
        return scoreOverrides[scholarshipId][applicant];
    }
}
