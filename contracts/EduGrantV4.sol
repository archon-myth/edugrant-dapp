// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title EduGrantV4
 * @dev Merit-Based Scholarship Smart Contract V4:
 *      - All 3 funding modes (Designated upfront, Assign/remove later, Open Pledge, Hybrid)
 *      - Self-editable profiles WITHOUT resetting approval status:
 *          * Donor: updateDonorProfile(orgName, taxIdHash, profileHash)
 *          * Committee: updateCommitteeProfile(fullName, profileHash)
 *          * Student: updateApplicantProfileHash(scholarshipId, newProfileHash) (hash-only, zero PII on-chain!)
 *      - Full Payout Change Request lifecycle (request / approve / reject + PayoutChangeLog[])
 *      - Appeal Voting with Committee Quorum (<= 100 validation + AppealVote[] + ScoreOverrideLog[])
 *      - Rich Audit Events for Hoodi Etherscan transparency
 */
contract EduGrantV4 {
    enum VerificationStatus { Pending, Verified, Flagged }
    enum AppealStatus { None, Pending, Rejected, ApprovedOverride }
    enum ApprovalState { None, Pending, Approved, Rejected }

    struct DonorOrg {
        address wallet;
        string orgName;
        bytes32 taxIdHash;
        bytes32 profileHash;
        ApprovalState status;
        uint256 registeredAt;
        uint256 updatedAt;
    }

    struct CommitteeMember {
        address wallet;
        string fullName;
        bytes32 profileHash;
        ApprovalState status;
        uint256 registeredAt;
        uint256 updatedAt;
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
        uint256 maxDonors;
        uint256 pledgedSlots;
        uint256 appealDeadline;
        bool finalized;
        bool allowOpenPledge;
    }

    struct ScholarshipInput {
        string universityCode;
        string title;
        uint256 grantAmountTHB;
        uint8 gpaWeight;
        uint8 awardWeight;
        uint8 projectWeight;
        uint256 maxRecipients;
        uint256 maxDonors;
        uint256 appealDurationSeconds;
        bool allowOpenPledge;
    }

    struct DonorPledge {
        address donor;
        uint256 slotCount;
        uint256 pledgedAt;
    }

    struct Application {
        string anonymizedId;
        address applicant;
        bytes32 documentHash;
        bytes32 payoutInfoHash;
        bytes32 profileHash;
        uint256 submittedAt;
        uint256 profileUpdatedAt;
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
        address assignedDonor;
        bool disbursed;
        bytes32 transferSlipHash;
        bool receiptConfirmed;
        uint256 confirmedAt;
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
        uint256 approveVotes;
        string reason;
    }

    struct AppealVote {
        address reviewer;
        bool approveOverride;
        uint16 proposedGpa;
        uint16 proposedAward;
        uint16 proposedProject;
        string reason;
        uint256 votedAt;
    }

    struct PayoutChangeLog {
        uint256 timestamp;
        bytes32 previousHash;
        bytes32 newHash;
        address approvedBy;
        string reason;
    }

    struct PendingPayoutChange {
        bytes32 newPayoutHash;
        string reason;
        bool active;
    }

    error Unauthorized();
    error InvalidInput();
    error InvalidState();

    address public universityAdmin;
    address public aiOracle;
    address public studentCouncil;
    uint256 public committeeQuorum = 1;

    mapping(address => DonorOrg) private donorOrgs;
    address[] private donorList;
    mapping(address => CommitteeMember) private committees;
    address[] private committeeList;

    uint256 public nextScholarshipId = 1;
    mapping(uint256 => Scholarship) public scholarships;
    mapping(uint256 => address[]) private scholarshipDonors;
    mapping(uint256 => mapping(address => DonorPledge)) private donorPledges;

    mapping(uint256 => address[]) private scholarshipApplicants;
    mapping(uint256 => mapping(address => Application)) private applications;
    mapping(uint256 => mapping(address => ScoreOverrideLog[])) private scoreOverrides;
    mapping(uint256 => mapping(address => AppealVote[])) private appealVotes;
    mapping(uint256 => mapping(address => mapping(address => bool))) private hasVotedAppeal;
    mapping(uint256 => mapping(address => PayoutChangeLog[])) private payoutChangeLogs;
    mapping(uint256 => mapping(address => PendingPayoutChange)) private pendingPayoutChanges;

    // Events for transparent on-chain audit trails
    event SystemAddressesUpdated(address aiOracle, address studentCouncil);
    event CommitteeQuorumUpdated(uint256 quorum);
    event DonorRegistered(address indexed wallet, string orgName, bytes32 taxIdHash, bytes32 profileHash);
    event DonorProfileUpdated(address indexed wallet, string orgName, bytes32 taxIdHash, bytes32 profileHash, uint256 updatedAt);
    event DonorStatusChanged(address indexed wallet, ApprovalState status);
    event CommitteeRequested(address indexed wallet, string fullName, bytes32 profileHash);
    event CommitteeProfileUpdated(address indexed wallet, string fullName, bytes32 profileHash, uint256 updatedAt);
    event CommitteeStatusChanged(address indexed wallet, ApprovalState status);
    event ScholarshipCreated(uint256 indexed scholarshipId, string universityCode, string title, uint256 maxRecipients, uint256 maxDonors, bool allowOpenPledge);
    event DonorAssigned(uint256 indexed scholarshipId, address indexed donor, uint256 slotCount, bool byAdmin);
    event DonorRemoved(uint256 indexed scholarshipId, address indexed donor, uint256 freedSlots);
    event OpenPledgeUpdated(uint256 indexed scholarshipId, bool allowOpenPledge);
    event ApplicationSubmitted(uint256 indexed scholarshipId, address indexed applicant, string anonymizedId, bytes32 profileHash);
    event ApplicantProfileUpdated(uint256 indexed scholarshipId, address indexed applicant, string anonymizedId, bytes32 profileHash, uint256 updatedAt);
    event PayoutChangeRequested(uint256 indexed scholarshipId, address indexed applicant, bytes32 newPayoutHash, string reason);
    event PayoutChangeApproved(uint256 indexed scholarshipId, address indexed applicant, bytes32 previousHash, bytes32 newHash, address approvedBy);
    event PayoutChangeRejected(uint256 indexed scholarshipId, address indexed applicant, address rejectedBy, string reason);
    event AIResultRecorded(uint256 indexed scholarshipId, address indexed applicant, VerificationStatus status, uint16 totalScore);
    event AppealSubmitted(uint256 indexed scholarshipId, address indexed applicant, bytes32 appealRequestHash);
    event AppealResolved(uint256 indexed scholarshipId, address indexed applicant, AppealStatus outcome, uint16 finalTotalScore);
    event ScholarshipFinalized(uint256 indexed scholarshipId, uint256 winnerCount);
    event DisbursementRecorded(uint256 indexed scholarshipId, address indexed applicant, bytes32 transferSlipHash);
    event ReceiptConfirmed(uint256 indexed scholarshipId, address indexed applicant, uint256 confirmedAt);

    modifier onlyAdmin() {
        if (msg.sender != universityAdmin) revert Unauthorized();
        _;
    }

    modifier onlyAIOracle() {
        if (msg.sender != aiOracle && msg.sender != universityAdmin) revert Unauthorized();
        _;
    }

    modifier onlyCommittee() {
        if (committees[msg.sender].status != ApprovalState.Approved && msg.sender != universityAdmin) revert Unauthorized();
        _;
    }

    modifier onlyApprovedDonor() {
        if (donorOrgs[msg.sender].status != ApprovalState.Approved && msg.sender != universityAdmin) revert Unauthorized();
        _;
    }

    constructor() {
        universityAdmin = msg.sender;
        aiOracle = msg.sender;
        studentCouncil = msg.sender;
        committees[msg.sender] = CommitteeMember(
            msg.sender,
            "University Admin",
            bytes32(0),
            ApprovalState.Approved,
            block.timestamp,
            block.timestamp
        );
        committeeList.push(msg.sender);
        donorOrgs[msg.sender] = DonorOrg(
            msg.sender,
            "University Default Fund",
            bytes32(0),
            bytes32(0),
            ApprovalState.Approved,
            block.timestamp,
            block.timestamp
        );
        donorList.push(msg.sender);
    }

    // --- System & Role Config ---

    function setSystemAddresses(address _aiOracle, address _studentCouncil) external onlyAdmin {
        if (_aiOracle != address(0)) aiOracle = _aiOracle;
        if (_studentCouncil != address(0)) studentCouncil = _studentCouncil;
        emit SystemAddressesUpdated(aiOracle, studentCouncil);
    }

    function setCommitteeQuorum(uint256 _quorum) external onlyAdmin {
        if (_quorum == 0) revert InvalidInput();
        committeeQuorum = _quorum;
        emit CommitteeQuorumUpdated(_quorum);
    }

    function isCommittee(address wallet) external view returns (bool) {
        return committees[wallet].status == ApprovalState.Approved;
    }

    function isDonor(address wallet) external view returns (bool) {
        return donorOrgs[wallet].status == ApprovalState.Approved;
    }

    // --- Donor KYB & Self-Editable Profile ---

    function registerDonor(string calldata orgName, bytes32 taxIdHash, bytes32 profileHash) external {
        if (bytes(orgName).length == 0) revert InvalidInput();
        DonorOrg storage d = donorOrgs[msg.sender];
        // Prevent an already-approved donor from accidentally resetting their own approval status.
        if (d.status == ApprovalState.Approved) revert InvalidState();
        if (d.registeredAt == 0) donorList.push(msg.sender);
        d.wallet = msg.sender;
        d.orgName = orgName;
        d.taxIdHash = taxIdHash;
        d.profileHash = profileHash;
        d.status = ApprovalState.Pending;
        if (d.registeredAt == 0) d.registeredAt = block.timestamp;
        d.updatedAt = block.timestamp;
        emit DonorRegistered(msg.sender, orgName, taxIdHash, profileHash);
    }

    /**
     * @dev Approved or Pending donor updates organization metadata/hashes WITHOUT resetting approval status.
     */
    function updateDonorProfile(string calldata orgName, bytes32 taxIdHash, bytes32 profileHash) external {
        if (bytes(orgName).length == 0) revert InvalidInput();
        DonorOrg storage d = donorOrgs[msg.sender];
        if (d.registeredAt == 0 || (d.status != ApprovalState.Approved && d.status != ApprovalState.Pending)) {
            revert Unauthorized();
        }
        d.orgName = orgName;
        d.taxIdHash = taxIdHash;
        d.profileHash = profileHash;
        d.updatedAt = block.timestamp;
        emit DonorProfileUpdated(msg.sender, orgName, taxIdHash, profileHash, block.timestamp);
    }

    function approveDonor(address wallet, bool approve) external onlyAdmin {
        if (wallet == address(0)) revert InvalidInput();
        _ensureDonorEntry(wallet);
        donorOrgs[wallet].status = approve ? ApprovalState.Approved : ApprovalState.Rejected;
        donorOrgs[wallet].updatedAt = block.timestamp;
        emit DonorStatusChanged(wallet, donorOrgs[wallet].status);
    }

    function adminUpdateDonorOrg(
        address wallet,
        string calldata orgName,
        bytes32 taxIdHash,
        bytes32 profileHash,
        bool approve
    ) external onlyAdmin {
        if (wallet == address(0) || bytes(orgName).length == 0) revert InvalidInput();
        DonorOrg storage d = donorOrgs[wallet];
        if (d.registeredAt == 0) {
            donorList.push(wallet);
            d.wallet = wallet;
            d.registeredAt = block.timestamp;
        }
        d.orgName = orgName;
        d.taxIdHash = taxIdHash;
        d.profileHash = profileHash;
        d.status = approve ? ApprovalState.Approved : ApprovalState.Rejected;
        d.updatedAt = block.timestamp;
        emit DonorProfileUpdated(wallet, orgName, taxIdHash, profileHash, block.timestamp);
        emit DonorStatusChanged(wallet, d.status);
    }

    // --- Committee Onboarding & Self-Editable Profile ---

    function requestCommittee(string calldata fullName, bytes32 profileHash) external {
        if (bytes(fullName).length == 0) revert InvalidInput();
        CommitteeMember storage c = committees[msg.sender];
        // Prevent an already-approved committee member from accidentally resetting their own approval status.
        if (c.status == ApprovalState.Approved) revert InvalidState();
        if (c.registeredAt == 0) committeeList.push(msg.sender);
        c.wallet = msg.sender;
        c.fullName = fullName;
        c.profileHash = profileHash;
        c.status = ApprovalState.Pending;
        if (c.registeredAt == 0) c.registeredAt = block.timestamp;
        c.updatedAt = block.timestamp;
        emit CommitteeRequested(msg.sender, fullName, profileHash);
    }

    /**
     * @dev Approved or Pending committee member updates display name and profile hash WITHOUT resetting approval status.
     */
    function updateCommitteeProfile(string calldata fullName, bytes32 profileHash) external {
        if (bytes(fullName).length == 0) revert InvalidInput();
        CommitteeMember storage c = committees[msg.sender];
        if (c.registeredAt == 0 || (c.status != ApprovalState.Approved && c.status != ApprovalState.Pending)) {
            revert Unauthorized();
        }
        c.fullName = fullName;
        c.profileHash = profileHash;
        c.updatedAt = block.timestamp;
        emit CommitteeProfileUpdated(msg.sender, fullName, profileHash, block.timestamp);
    }

    function approveCommittee(address wallet, bool approve) external onlyAdmin {
        if (wallet == address(0)) revert InvalidInput();
        CommitteeMember storage c = committees[wallet];
        if (c.registeredAt == 0) {
            committeeList.push(wallet);
            c.wallet = wallet;
            c.fullName = "Assigned Committee";
            c.registeredAt = block.timestamp;
        }
        c.status = approve ? ApprovalState.Approved : ApprovalState.Rejected;
        c.updatedAt = block.timestamp;
        emit CommitteeStatusChanged(wallet, c.status);
    }

    // --- Internal Donor Helpers ---

    function _ensureDonorEntry(address wallet) internal {
        DonorOrg storage d = donorOrgs[wallet];
        if (d.registeredAt == 0) {
            donorList.push(wallet);
            d.wallet = wallet;
            d.orgName = "Assigned Sponsor";
            d.registeredAt = block.timestamp;
            d.updatedAt = block.timestamp;
        }
    }

    function _addDonorSlot(uint256 scholarshipId, address donor, uint256 slotCount, bool byAdmin) internal {
        Scholarship storage s = scholarships[scholarshipId];
        if (donor == address(0) || slotCount == 0) revert InvalidInput();
        if (s.id == 0 || s.finalized || s.pledgedSlots + slotCount > s.maxRecipients) revert InvalidState();

        DonorPledge storage p = donorPledges[scholarshipId][donor];
        if (p.pledgedAt == 0) {
            if (scholarshipDonors[scholarshipId].length >= s.maxDonors) revert InvalidState();
            scholarshipDonors[scholarshipId].push(donor);
            p.donor = donor;
            p.pledgedAt = block.timestamp;
        }
        p.slotCount += slotCount;
        s.pledgedSlots += slotCount;
        emit DonorAssigned(scholarshipId, donor, slotCount, byAdmin);
    }

    // --- Scholarship Creation & Funding Modes ---

    function createScholarship(
        ScholarshipInput calldata cfg,
        address[] calldata designatedDonors,
        uint256[] calldata designatedSlots
    ) external onlyAdmin returns (uint256) {
        if (
            uint256(cfg.gpaWeight) + uint256(cfg.awardWeight) + uint256(cfg.projectWeight) != 100 ||
            cfg.maxRecipients == 0 ||
            cfg.maxDonors == 0 ||
            designatedDonors.length != designatedSlots.length
        ) revert InvalidInput();

        uint256 id = nextScholarshipId++;
        Scholarship storage s = scholarships[id];
        s.id = id;
        s.universityCode = cfg.universityCode;
        s.title = cfg.title;
        s.grantAmountTHB = cfg.grantAmountTHB;
        s.gpaWeight = cfg.gpaWeight;
        s.awardWeight = cfg.awardWeight;
        s.projectWeight = cfg.projectWeight;
        s.maxRecipients = cfg.maxRecipients;
        s.maxDonors = cfg.maxDonors;
        s.appealDeadline = block.timestamp + cfg.appealDurationSeconds;
        s.allowOpenPledge = cfg.allowOpenPledge;

        emit ScholarshipCreated(id, s.universityCode, s.title, cfg.maxRecipients, cfg.maxDonors, cfg.allowOpenPledge);

        for (uint256 i = 0; i < designatedDonors.length; i++) {
            address dAddr = designatedDonors[i];
            if (dAddr == address(0) || designatedSlots[i] == 0) revert InvalidInput();
            _ensureDonorEntry(dAddr);
            if (donorOrgs[dAddr].status != ApprovalState.Approved) {
                donorOrgs[dAddr].status = ApprovalState.Approved;
                donorOrgs[dAddr].updatedAt = block.timestamp;
                emit DonorStatusChanged(dAddr, ApprovalState.Approved);
            }
            _addDonorSlot(id, dAddr, designatedSlots[i], true);
        }

        return id;
    }

    function assignDonorToScholarship(uint256 scholarshipId, address donor, uint256 slotCount) external onlyAdmin {
        if (donor == address(0) || slotCount == 0) revert InvalidInput();
        _ensureDonorEntry(donor);
        if (donorOrgs[donor].status != ApprovalState.Approved) {
            donorOrgs[donor].status = ApprovalState.Approved;
            donorOrgs[donor].updatedAt = block.timestamp;
            emit DonorStatusChanged(donor, ApprovalState.Approved);
        }
        _addDonorSlot(scholarshipId, donor, slotCount, true);
    }

    function removeDonorAllocation(uint256 scholarshipId, address donor) external onlyAdmin {
        Scholarship storage s = scholarships[scholarshipId];
        if (s.id == 0 || s.finalized) revert InvalidState();
        DonorPledge storage p = donorPledges[scholarshipId][donor];
        if (p.pledgedAt == 0) revert InvalidInput();

        uint256 freed = p.slotCount;
        s.pledgedSlots -= freed;
        delete donorPledges[scholarshipId][donor];

        address[] storage list = scholarshipDonors[scholarshipId];
        for (uint256 i = 0; i < list.length; i++) {
            if (list[i] == donor) {
                list[i] = list[list.length - 1];
                list.pop();
                break;
            }
        }
        emit DonorRemoved(scholarshipId, donor, freed);
    }

    function setAllowOpenPledge(uint256 scholarshipId, bool allow) external onlyAdmin {
        Scholarship storage s = scholarships[scholarshipId];
        if (s.id == 0 || s.finalized) revert InvalidState();
        s.allowOpenPledge = allow;
        emit OpenPledgeUpdated(scholarshipId, allow);
    }

    function pledgeScholarship(uint256 scholarshipId, uint256 slotCount) external onlyApprovedDonor {
        Scholarship storage s = scholarships[scholarshipId];
        if (s.id == 0 || s.finalized) revert InvalidState();
        if (!s.allowOpenPledge && msg.sender != universityAdmin) revert Unauthorized();
        _addDonorSlot(scholarshipId, msg.sender, slotCount, false);
    }

    // --- Applications & Privacy-Preserving Student Profile Hash ---

    function submitApplication(
        uint256 scholarshipId,
        string calldata anonymizedId,
        bytes32 documentHash,
        bytes32 payoutInfoHash,
        bytes32 profileHash
    ) external {
        Scholarship storage s = scholarships[scholarshipId];
        Application storage app = applications[scholarshipId][msg.sender];
        if (s.id == 0 || s.finalized || app.exists) revert InvalidState();
        if (bytes(anonymizedId).length == 0 || documentHash == bytes32(0) || payoutInfoHash == bytes32(0)) {
            revert InvalidInput();
        }

        app.anonymizedId = anonymizedId;
        app.applicant = msg.sender;
        app.documentHash = documentHash;
        app.payoutInfoHash = payoutInfoHash;
        app.profileHash = profileHash;
        app.submittedAt = block.timestamp;
        app.profileUpdatedAt = block.timestamp;
        app.exists = true;
        scholarshipApplicants[scholarshipId].push(msg.sender);

        emit ApplicationSubmitted(scholarshipId, msg.sender, anonymizedId, profileHash);
    }

    /**
     * @dev Student updates ONLY the off-chain encrypted profile/PDPA-consent hash.
     *      Never exposes PII on-chain and never alters documentHash, payoutInfoHash, or AI scores.
     */
    function updateApplicantProfileHash(uint256 scholarshipId, bytes32 newProfileHash) external {
        Application storage app = applications[scholarshipId][msg.sender];
        if (!app.exists || newProfileHash == bytes32(0)) revert InvalidState();
        app.profileHash = newProfileHash;
        app.profileUpdatedAt = block.timestamp;
        emit ApplicantProfileUpdated(scholarshipId, msg.sender, app.anonymizedId, newProfileHash, block.timestamp);
    }

    // --- Payout Change Request Lifecycle ---

    function requestPayoutChange(uint256 scholarshipId, bytes32 newPayoutHash, string calldata reason) external {
        Application storage app = applications[scholarshipId][msg.sender];
        if (!app.exists || newPayoutHash == bytes32(0)) revert InvalidState();
        pendingPayoutChanges[scholarshipId][msg.sender] = PendingPayoutChange(newPayoutHash, reason, true);
        emit PayoutChangeRequested(scholarshipId, msg.sender, newPayoutHash, reason);
    }

    function approvePayoutChange(uint256 scholarshipId, address applicant) external onlyAdmin {
        Application storage app = applications[scholarshipId][applicant];
        PendingPayoutChange storage req = pendingPayoutChanges[scholarshipId][applicant];
        if (!app.exists || !req.active) revert InvalidState();
        bytes32 prevHash = app.payoutInfoHash;
        payoutChangeLogs[scholarshipId][applicant].push(
            PayoutChangeLog(block.timestamp, prevHash, req.newPayoutHash, msg.sender, req.reason)
        );
        app.payoutInfoHash = req.newPayoutHash;
        req.active = false;
        emit PayoutChangeApproved(scholarshipId, applicant, prevHash, app.payoutInfoHash, msg.sender);
    }

    function rejectPayoutChange(uint256 scholarshipId, address applicant, string calldata reason) external onlyAdmin {
        Application storage app = applications[scholarshipId][applicant];
        PendingPayoutChange storage req = pendingPayoutChanges[scholarshipId][applicant];
        if (!app.exists || !req.active) revert InvalidState();
        req.active = false;
        emit PayoutChangeRejected(scholarshipId, applicant, msg.sender, reason);
    }

    // --- AI Scoring & Appeals ---

    function _weighted(uint256 scholarshipId, uint16 g, uint16 a, uint16 p) internal view returns (uint16) {
        Scholarship storage s = scholarships[scholarshipId];
        return uint16((uint256(g) * s.gpaWeight + uint256(a) * s.awardWeight + uint256(p) * s.projectWeight) / 100);
    }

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
        if (!app.exists || scholarships[scholarshipId].finalized) revert InvalidState();
        if (gpaScore > 100 || awardScore > 100 || projectScore > 100) revert InvalidInput();

        app.aiReasonHash = aiReasonHash;
        if (passedVerification) {
            app.verificationStatus = VerificationStatus.Verified;
            app.gpaScore = gpaScore;
            app.awardScore = awardScore;
            app.projectScore = projectScore;
            app.totalScore = _weighted(scholarshipId, gpaScore, awardScore, projectScore);
        } else {
            app.verificationStatus = VerificationStatus.Flagged;
            app.gpaScore = 0;
            app.awardScore = 0;
            app.projectScore = 0;
            app.totalScore = 0;
        }
        emit AIResultRecorded(scholarshipId, applicant, app.verificationStatus, app.totalScore);
    }

    function submitAppeal(uint256 scholarshipId, bytes32 appealRequestHash) external {
        Scholarship storage s = scholarships[scholarshipId];
        Application storage app = applications[scholarshipId][msg.sender];
        if (!app.exists || s.finalized || block.timestamp > s.appealDeadline || app.appealStatus == AppealStatus.Pending) {
            revert InvalidState();
        }
        if (appealRequestHash == bytes32(0)) revert InvalidInput();
        app.appealStatus = AppealStatus.Pending;
        app.appealRequestHash = appealRequestHash;
        app.appealedAt = block.timestamp;
        emit AppealSubmitted(scholarshipId, msg.sender, appealRequestHash);
    }

    function voteAppealResolution(
        uint256 scholarshipId,
        address applicant,
        bool approveOverride,
        uint16 newGpaScore,
        uint16 newAwardScore,
        uint16 newProjectScore,
        string calldata reason
    ) external onlyCommittee {
        Application storage app = applications[scholarshipId][applicant];
        if (!app.exists || scholarships[scholarshipId].finalized || app.appealStatus != AppealStatus.Pending) {
            revert InvalidState();
        }
        if (hasVotedAppeal[scholarshipId][applicant][msg.sender]) revert InvalidState();
        if (approveOverride && (newGpaScore > 100 || newAwardScore > 100 || newProjectScore > 100)) {
            revert InvalidInput();
        }

        hasVotedAppeal[scholarshipId][applicant][msg.sender] = true;
        AppealVote[] storage vList = appealVotes[scholarshipId][applicant];
        vList.push(AppealVote(msg.sender, approveOverride, newGpaScore, newAwardScore, newProjectScore, reason, block.timestamp));

        uint256 okCount;
        uint256 noCount;
        for (uint256 i = 0; i < vList.length; i++) {
            if (vList[i].approveOverride) okCount++;
            else noCount++;
        }

        if (okCount >= committeeQuorum) {
            uint16 prev = app.totalScore;
            uint16 nt = _weighted(scholarshipId, newGpaScore, newAwardScore, newProjectScore);
            app.verificationStatus = VerificationStatus.Verified;
            app.gpaScore = newGpaScore;
            app.awardScore = newAwardScore;
            app.projectScore = newProjectScore;
            app.totalScore = nt;
            app.appealStatus = AppealStatus.ApprovedOverride;
            scoreOverrides[scholarshipId][applicant].push(
                ScoreOverrideLog(block.timestamp, msg.sender, prev, newGpaScore, newAwardScore, newProjectScore, nt, okCount, reason)
            );
            emit AppealResolved(scholarshipId, applicant, app.appealStatus, nt);
        } else if (noCount >= committeeQuorum) {
            app.appealStatus = AppealStatus.Rejected;
            scoreOverrides[scholarshipId][applicant].push(
                ScoreOverrideLog(block.timestamp, msg.sender, app.totalScore, app.gpaScore, app.awardScore, app.projectScore, app.totalScore, 0, reason)
            );
            emit AppealResolved(scholarshipId, applicant, app.appealStatus, app.totalScore);
        }
    }

    // --- Finalization, Disbursement & Receipt Confirmation ---

    function finalizeScholarship(uint256 scholarshipId) external onlyAdmin {
        Scholarship storage s = scholarships[scholarshipId];
        if (s.id == 0 || s.finalized) revert InvalidState();

        address[] storage applicants = scholarshipApplicants[scholarshipId];
        uint256 n = applicants.length;
        bool[] memory picked = new bool[](n);
        address[] storage donors = scholarshipDonors[scholarshipId];
        uint256 dIdx;
        uint256 dUsed;
        uint256 winnerCount;

        for (uint256 k = 0; k < s.maxRecipients && k < n; k++) {
            int256 bestIdx = -1;
            uint16 bestScore;
            for (uint256 i = 0; i < n; i++) {
                if (picked[i]) continue;
                Application storage c = applications[scholarshipId][applicants[i]];
                if (c.verificationStatus == VerificationStatus.Verified && (bestIdx == -1 || c.totalScore > bestScore)) {
                    bestScore = c.totalScore;
                    bestIdx = int256(i);
                }
            }
            if (bestIdx < 0) break;
            picked[uint256(bestIdx)] = true;
            Application storage win = applications[scholarshipId][applicants[uint256(bestIdx)]];
            win.isWinner = true;
            while (dIdx < donors.length && dUsed >= donorPledges[scholarshipId][donors[dIdx]].slotCount) {
                dIdx++;
                dUsed = 0;
            }
            win.assignedDonor = dIdx < donors.length ? donors[dIdx] : universityAdmin;
            if (dIdx < donors.length) dUsed++;
            winnerCount++;
        }

        s.finalized = true;
        emit ScholarshipFinalized(scholarshipId, winnerCount);
    }

    function recordDisbursement(uint256 scholarshipId, address applicant, bytes32 transferSlipHash) external {
        Application storage app = applications[scholarshipId][applicant];
        if (!scholarships[scholarshipId].finalized || !app.exists || !app.isWinner || transferSlipHash == bytes32(0)) {
            revert InvalidState();
        }
        if (msg.sender != app.assignedDonor && msg.sender != universityAdmin) revert Unauthorized();
        app.disbursed = true;
        app.transferSlipHash = transferSlipHash;
        emit DisbursementRecorded(scholarshipId, applicant, transferSlipHash);
    }

    function confirmReceipt(uint256 scholarshipId) external {
        Application storage app = applications[scholarshipId][msg.sender];
        if (!app.exists || !app.isWinner || !app.disbursed || app.receiptConfirmed) revert InvalidState();
        app.receiptConfirmed = true;
        app.confirmedAt = block.timestamp;
        emit ReceiptConfirmed(scholarshipId, msg.sender, block.timestamp);
    }

    // --- Read / Audit Getters ---

    function getDonorList() external view returns (address[] memory) { return donorList; }
    function getCommitteeList() external view returns (address[] memory) { return committeeList; }
    function getScholarshipDonors(uint256 scholarshipId) external view returns (address[] memory) { return scholarshipDonors[scholarshipId]; }
    function getDonorPledge(uint256 scholarshipId, address donor) external view returns (DonorPledge memory) { return donorPledges[scholarshipId][donor]; }
    function getApplicants(uint256 scholarshipId) external view returns (address[] memory) { return scholarshipApplicants[scholarshipId]; }
    function getApplication(uint256 scholarshipId, address applicant) external view returns (Application memory) { return applications[scholarshipId][applicant]; }
    function getScoreOverrides(uint256 scholarshipId, address applicant) external view returns (ScoreOverrideLog[] memory) { return scoreOverrides[scholarshipId][applicant]; }
    function getAppealVotes(uint256 scholarshipId, address applicant) external view returns (AppealVote[] memory) { return appealVotes[scholarshipId][applicant]; }
    function getPayoutChanges(uint256 scholarshipId, address applicant) external view returns (PayoutChangeLog[] memory) { return payoutChangeLogs[scholarshipId][applicant]; }
    function getDonorOrg(address wallet) external view returns (DonorOrg memory) { return donorOrgs[wallet]; }
    function getCommitteeMember(address wallet) external view returns (CommitteeMember memory) { return committees[wallet]; }
    function getPendingPayoutChange(uint256 scholarshipId, address applicant) external view returns (PendingPayoutChange memory) { return pendingPayoutChanges[scholarshipId][applicant]; }
}
