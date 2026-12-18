const { expect } = require("chai");
const { ethers } = require("hardhat");

const id = (value) => ethers.id(value);
const ZERO = ethers.ZeroHash;

describe("EvidenceRegistry", function () {
  let registry;
  let owner;
  let admin;
  let issuer;
  let otherIssuer;
  let outsider;

  const batchRef = id("BATCH-9C-1");
  const category = id("sustainability-assessment");
  const digest = id("digest-v1");
  const cidHash = id("cid-v1");
  const evidenceId = id("evidence-1");
  const supersedeId = id("evidence-2");

  const register = async (signer, overrides = {}) => {
    const fields = {
      evidenceId,
      batchRef,
      category,
      digest,
      cidHash,
      digestAlgo: 1,
      canonVersion: 1,
      version: 1,
      supersedes: ZERO,
      ...overrides,
    };
    return registry
      .connect(signer)
      .registerEvidence(
        fields.evidenceId,
        fields.batchRef,
        fields.category,
        fields.digest,
        fields.cidHash,
        fields.digestAlgo,
        fields.canonVersion,
        fields.version,
        fields.supersedes
      );
  };

  beforeEach(async function () {
    [owner, admin, issuer, otherIssuer, outsider] = await ethers.getSigners();
    const EvidenceRegistry = await ethers.getContractFactory("EvidenceRegistry");
    registry = await EvidenceRegistry.deploy();
    await registry.waitForDeployment();

    await registry.connect(owner).setAdmin(admin.address, true);
    await registry.connect(owner).setIssuer(issuer.address, true);
    await registry.connect(owner).setIssuer(otherIssuer.address, true);
  });

  it("sets the deployer as owner, admin, and issuer", async function () {
    expect(await registry.owner()).to.equal(owner.address);
    expect(await registry.admins(owner.address)).to.equal(true);
    expect(await registry.issuers(owner.address)).to.equal(true);
    expect(await registry.admins(admin.address)).to.equal(true);
    expect(await registry.issuers(issuer.address)).to.equal(true);
    expect(await registry.issuers(outsider.address)).to.equal(false);
  });

  it("restricts admin and issuer management to authorized roles", async function () {
    await expect(registry.connect(issuer).setAdmin(outsider.address, true)).to.be.revertedWithCustomError(
      registry,
      "NotOwner"
    );
    await expect(registry.connect(outsider).setIssuer(outsider.address, true)).to.be.revertedWithCustomError(
      registry,
      "NotAuthorized"
    );

    await expect(registry.connect(admin).setIssuer(outsider.address, true))
      .to.emit(registry, "IssuerUpdated")
      .withArgs(outsider.address, true, admin.address);
    expect(await registry.issuers(outsider.address)).to.equal(true);

    await expect(registry.connect(owner).setAdmin(ethers.ZeroAddress, true)).to.be.revertedWithCustomError(
      registry,
      "InvalidField"
    );
    await expect(registry.connect(admin).setIssuer(ethers.ZeroAddress, true)).to.be.revertedWithCustomError(
      registry,
      "InvalidField"
    );
  });

  it("registers digest-only evidence from an authorized issuer", async function () {
    await expect(register(issuer))
      .to.emit(registry, "EvidenceRegistered")
      .withArgs(evidenceId, batchRef, category, digest, issuer.address, 1, ZERO);

    const record = await registry.getEvidence(evidenceId);
    expect(record.evidenceId).to.equal(evidenceId);
    expect(record.batchRef).to.equal(batchRef);
    expect(record.category).to.equal(category);
    expect(record.digest).to.equal(digest);
    expect(record.cidHash).to.equal(cidHash);
    expect(record.digestAlgo).to.equal(1);
    expect(record.canonVersion).to.equal(1);
    expect(record.version).to.equal(1);
    expect(record.issuer).to.equal(issuer.address);
    expect(record.status).to.equal(1);
    expect(record.supersedes).to.equal(ZERO);
    expect(await registry.exists(evidenceId)).to.equal(true);
    expect(await registry.isActive(evidenceId)).to.equal(true);
    expect(await registry.evidenceCount()).to.equal(1);
    expect(await registry.evidenceIdAt(0)).to.equal(evidenceId);
  });

  it("rejects registration from unauthorized accounts", async function () {
    await expect(register(outsider)).to.be.revertedWithCustomError(registry, "NotAuthorized");
  });

  it("rejects invalid field values", async function () {
    await expect(register(issuer, { evidenceId: ZERO })).to.be.revertedWithCustomError(registry, "InvalidField");
    await expect(register(issuer, { batchRef: ZERO })).to.be.revertedWithCustomError(registry, "InvalidField");
    await expect(register(issuer, { category: ZERO })).to.be.revertedWithCustomError(registry, "InvalidField");
    await expect(register(issuer, { digest: ZERO })).to.be.revertedWithCustomError(registry, "InvalidField");
    await expect(register(issuer, { digestAlgo: 0 })).to.be.revertedWithCustomError(registry, "InvalidField");
    await expect(register(issuer, { canonVersion: 0 })).to.be.revertedWithCustomError(registry, "InvalidField");
    await expect(register(issuer, { version: 0 })).to.be.revertedWithCustomError(registry, "InvalidField");
  });

  it("rejects duplicate evidence identifiers", async function () {
    await register(issuer);
    await expect(register(issuer)).to.be.revertedWithCustomError(registry, "DuplicateEvidence");
  });

  it("supersedes active evidence with a higher version and links both records", async function () {
    await register(issuer);
    const nextDigest = id("digest-v2");

    await expect(register(issuer, { evidenceId: supersedeId, digest: nextDigest, version: 2, supersedes: evidenceId }))
      .to.emit(registry, "EvidenceSuperseded")
      .withArgs(evidenceId, supersedeId, issuer.address);

    const prior = await registry.getEvidence(evidenceId);
    const next = await registry.getEvidence(supersedeId);
    expect(prior.status).to.equal(2);
    expect(prior.supersededBy).to.equal(supersedeId);
    expect(next.status).to.equal(1);
    expect(next.supersedes).to.equal(evidenceId);
    expect(await registry.isActive(evidenceId)).to.equal(false);
    expect(await registry.isActive(supersedeId)).to.equal(true);
  });

  it("rejects invalid supersession attempts", async function () {
    await register(issuer);

    await expect(
      register(issuer, { evidenceId: supersedeId, version: 2, supersedes: id("unknown") })
    ).to.be.revertedWithCustomError(registry, "UnknownEvidence");

    await expect(
      register(issuer, { evidenceId: supersedeId, version: 1, supersedes: evidenceId })
    ).to.be.revertedWithCustomError(registry, "InvalidVersion");

    await expect(
      register(issuer, { evidenceId: supersedeId, version: 2, supersedes: evidenceId, category: id("other") })
    ).to.be.revertedWithCustomError(registry, "UnrelatedEvidence");

    await expect(
      register(otherIssuer, { evidenceId: supersedeId, version: 2, supersedes: evidenceId })
    ).to.be.revertedWithCustomError(registry, "NotAuthorized");

    await register(issuer, { evidenceId: supersedeId, version: 2, supersedes: evidenceId });
    await expect(
      register(issuer, { evidenceId: id("evidence-3"), version: 3, supersedes: evidenceId })
    ).to.be.revertedWithCustomError(registry, "InvalidStatus");
  });

  it("allows the issuer or owner to revoke active evidence once", async function () {
    await register(issuer);
    const reasonHash = id("reason");

    await expect(registry.connect(issuer).revokeEvidence(evidenceId, reasonHash))
      .to.emit(registry, "EvidenceRevoked")
      .withArgs(evidenceId, issuer.address, reasonHash);

    const record = await registry.getEvidence(evidenceId);
    expect(record.status).to.equal(3);
    expect(record.revokeReasonHash).to.equal(reasonHash);
    expect(await registry.isActive(evidenceId)).to.equal(false);

    await expect(
      registry.connect(issuer).revokeEvidence(evidenceId, reasonHash)
    ).to.be.revertedWithCustomError(registry, "InvalidStatus");
  });

  it("rejects revocation by unrelated accounts and unknown evidence", async function () {
    await register(issuer);
    await expect(
      registry.connect(outsider).revokeEvidence(evidenceId, id("reason"))
    ).to.be.revertedWithCustomError(registry, "NotAuthorized");
    await expect(
      registry.connect(issuer).revokeEvidence(id("missing"), id("reason"))
    ).to.be.revertedWithCustomError(registry, "UnknownEvidence");

    await registry.connect(owner).revokeEvidence(evidenceId, id("owner-reason"));
    expect(await registry.isActive(evidenceId)).to.equal(false);
  });

  it("verifies found, active, and digest match flags", async function () {
    await register(issuer);

    const matching = await registry.verifyEvidence(evidenceId, digest);
    expect(matching.found).to.equal(true);
    expect(matching.active).to.equal(true);
    expect(matching.digestMatches).to.equal(true);

    const wrongDigest = await registry.verifyEvidence(evidenceId, id("other-digest"));
    expect(wrongDigest.found).to.equal(true);
    expect(wrongDigest.digestMatches).to.equal(false);

    const missing = await registry.verifyEvidence(id("missing"), digest);
    expect(missing.found).to.equal(false);
    expect(missing.active).to.equal(false);
    expect(missing.digestMatches).to.equal(false);
  });

  it("reverts when reading unknown evidence", async function () {
    await expect(registry.getEvidence(id("missing"))).to.be.revertedWithCustomError(registry, "UnknownEvidence");
  });
});
