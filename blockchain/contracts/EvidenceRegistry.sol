// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title EvidenceRegistry
 * @notice Stores integrity commitments for finalized agricultural evidence.
 * @dev Only digests and hashed references are stored. No personal data, financial
 *      records, confidential documents, or precise GPS coordinates are written
 *      on-chain. Authorized issuers register evidence; admins can moderate.
 */
contract EvidenceRegistry {
    enum Status {
        None,
        Active,
        Superseded,
        Revoked
    }

    struct Evidence {
        bytes32 evidenceId;
        bytes32 batchRef;
        bytes32 category;
        bytes32 digest;
        bytes32 cidHash;
        uint16 digestAlgo;
        uint16 canonVersion;
        uint32 version;
        address issuer;
        uint64 registeredAt;
        uint64 updatedAt;
        Status status;
        bytes32 supersedes;
        bytes32 supersededBy;
        bytes32 revokeReasonHash;
    }

    address public owner;

    mapping(address => bool) public admins;
    mapping(address => bool) public issuers;

    mapping(bytes32 => Evidence) private _records;
    mapping(bytes32 => bool) private _exists;
    bytes32[] private _evidenceIds;

    error NotOwner();
    error NotAuthorized();
    error InvalidField();
    error DuplicateEvidence();
    error UnknownEvidence();
    error InvalidStatus();
    error UnrelatedEvidence();
    error InvalidVersion();

    event EvidenceRegistered(
        bytes32 indexed evidenceId,
        bytes32 indexed batchRef,
        bytes32 indexed category,
        bytes32 digest,
        address issuer,
        uint32 version,
        bytes32 supersedes
    );
    event EvidenceSuperseded(bytes32 indexed priorEvidenceId, bytes32 indexed newEvidenceId, address indexed actor);
    event EvidenceRevoked(bytes32 indexed evidenceId, address indexed actor, bytes32 reasonHash);
    event IssuerUpdated(address indexed account, bool allowed, address indexed actor);
    event AdminUpdated(address indexed account, bool allowed, address indexed actor);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyAdmin() {
        if (msg.sender != owner && !admins[msg.sender]) revert NotAuthorized();
        _;
    }

    modifier onlyIssuer() {
        if (!issuers[msg.sender]) revert NotAuthorized();
        _;
    }

    constructor() {
        owner = msg.sender;
        admins[msg.sender] = true;
        issuers[msg.sender] = true;
        emit AdminUpdated(msg.sender, true, msg.sender);
        emit IssuerUpdated(msg.sender, true, msg.sender);
    }

    function setAdmin(address account, bool allowed) external onlyOwner {
        if (account == address(0)) revert InvalidField();
        admins[account] = allowed;
        emit AdminUpdated(account, allowed, msg.sender);
    }

    function setIssuer(address account, bool allowed) external onlyAdmin {
        if (account == address(0)) revert InvalidField();
        issuers[account] = allowed;
        emit IssuerUpdated(account, allowed, msg.sender);
    }

    function registerEvidence(
        bytes32 evidenceId,
        bytes32 batchRef,
        bytes32 category,
        bytes32 digest,
        bytes32 cidHash,
        uint16 digestAlgo,
        uint16 canonVersion,
        uint32 version,
        bytes32 supersedes
    ) external onlyIssuer {
        if (
            evidenceId == bytes32(0) ||
            batchRef == bytes32(0) ||
            category == bytes32(0) ||
            digest == bytes32(0) ||
            digestAlgo == 0 ||
            canonVersion == 0 ||
            version == 0
        ) {
            revert InvalidField();
        }
        if (_exists[evidenceId]) revert DuplicateEvidence();

        if (supersedes != bytes32(0)) {
            if (!_exists[supersedes]) revert UnknownEvidence();
            Evidence storage prior = _records[supersedes];
            if (prior.status != Status.Active) revert InvalidStatus();
            if (prior.batchRef != batchRef || prior.category != category) revert UnrelatedEvidence();
            if (version <= prior.version) revert InvalidVersion();
            if (prior.issuer != msg.sender && msg.sender != owner && !admins[msg.sender]) revert NotAuthorized();

            prior.status = Status.Superseded;
            prior.supersededBy = evidenceId;
            prior.updatedAt = uint64(block.timestamp);
            emit EvidenceSuperseded(supersedes, evidenceId, msg.sender);
        }

        uint64 nowTs = uint64(block.timestamp);
        _records[evidenceId] = Evidence({
            evidenceId: evidenceId,
            batchRef: batchRef,
            category: category,
            digest: digest,
            cidHash: cidHash,
            digestAlgo: digestAlgo,
            canonVersion: canonVersion,
            version: version,
            issuer: msg.sender,
            registeredAt: nowTs,
            updatedAt: nowTs,
            status: Status.Active,
            supersedes: supersedes,
            supersededBy: bytes32(0),
            revokeReasonHash: bytes32(0)
        });
        _exists[evidenceId] = true;
        _evidenceIds.push(evidenceId);

        emit EvidenceRegistered(evidenceId, batchRef, category, digest, msg.sender, version, supersedes);
    }

    function revokeEvidence(bytes32 evidenceId, bytes32 reasonHash) external {
        if (!_exists[evidenceId]) revert UnknownEvidence();
        Evidence storage record = _records[evidenceId];
        if (record.status != Status.Active) revert InvalidStatus();
        if (record.issuer != msg.sender && msg.sender != owner && !admins[msg.sender]) revert NotAuthorized();

        record.status = Status.Revoked;
        record.revokeReasonHash = reasonHash;
        record.updatedAt = uint64(block.timestamp);

        emit EvidenceRevoked(evidenceId, msg.sender, reasonHash);
    }

    function getEvidence(bytes32 evidenceId) external view returns (Evidence memory) {
        if (!_exists[evidenceId]) revert UnknownEvidence();
        return _records[evidenceId];
    }

    function verifyEvidence(bytes32 evidenceId, bytes32 digest) external view returns (bool found, bool active, bool digestMatches) {
        found = _exists[evidenceId];
        if (!found) return (false, false, false);
        Evidence storage record = _records[evidenceId];
        active = record.status == Status.Active;
        digestMatches = record.digest == digest;
    }

    function isActive(bytes32 evidenceId) external view returns (bool) {
        return _exists[evidenceId] && _records[evidenceId].status == Status.Active;
    }

    function exists(bytes32 evidenceId) external view returns (bool) {
        return _exists[evidenceId];
    }

    function evidenceCount() external view returns (uint256) {
        return _evidenceIds.length;
    }

    function evidenceIdAt(uint256 index) external view returns (bytes32) {
        return _evidenceIds[index];
    }
}
