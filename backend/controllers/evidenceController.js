const mongoose = require('mongoose');

const Batch = require('../models/Batch');
const QualityDocument = require('../models/QualityDocument');
const SustainabilityAssessment = require('../models/SustainabilityAssessment');
const EvidenceRecord = require('../models/EvidenceRecord');
const User = require('../models/User');
const ipfsService = require('../services/ipfsService');
const {
  EVIDENCE_CATEGORIES,
  CANONICALIZATION_VERSION,
  EvidenceRegistryError,
  getStatus,
  getIssuerStatus,
  normalizeCategory,
  normalizeEvidenceId,
  buildRegistrationPayload,
  buildRegistrationTransaction,
  buildRevocationTransaction,
  verifyRegistrationTransaction,
  verifyRevocationTransaction,
  readEvidence,
} = require('../services/evidenceRegistryService');
const {
  buildSustainabilityPayload,
  buildQualityDocumentPayload,
} = require('../services/evidenceDigestService');
const { sha256Hex } = require('../utils/canonicalJson');
const { classifyCid } = require('../utils/cid');

const MANAGER_ROLES = ['Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'];

const ROLE_CATEGORY_POLICY = {
  Farmer: [
    'crop-quality-certificate',
    'harvest-documentation',
    'sustainability-assessment',
    'environmental-report',
    'other-agricultural-evidence',
  ],
  Distributor: [
    'shipment-document',
    'delivery-evidence',
    'product-inspection',
    'packaging-documentation',
    'other-agricultural-evidence',
  ],
  Transport: ['shipment-document', 'delivery-evidence'],
  Retailer: ['product-inspection', 'packaging-documentation', 'other-agricultural-evidence'],
  Admin: EVIDENCE_CATEGORIES,
};

const requireCategoryPermission = (user, category) => {
  if (!user) {
    throw fail('Authentication is required to anchor evidence', 401);
  }
  if (user.role === 'Admin') return;
  const allowed = ROLE_CATEGORY_POLICY[user.role] || [];
  if (!allowed.includes(category)) {
    throw fail(`Role '${user.role}' cannot anchor evidence in category '${category}'`, 403, {
      code: 'CATEGORY_NOT_PERMITTED',
      allowedCategories: allowed,
    });
  }
};

const fail = (message, statusCode = 400, extra = {}) =>
  new EvidenceRegistryError(message, {
    code: extra.code || 'EVIDENCE_REQUEST_FAILED',
    statusCode,
    details: extra,
  });

const sendError = (res, error) => {
  const statusCode = error.statusCode || 500;
  if (statusCode >= 500) {
    console.error('Evidence registry error:', error);
  }
  return res.status(statusCode).json({
    success: false,
    code: error.code || 'EVIDENCE_REGISTRY_ERROR',
    message: error.message || 'Unable to process evidence request',
    ...(error.details || {}),
  });
};

const safeText = (value, maxLength = 300) => {
  if (value === undefined || value === null) return '';
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
};

const isValidBatchId = (value) => /^[A-Za-z0-9][A-Za-z0-9._:-]{2,63}$/.test(String(value || '').trim());

const loadBatch = async (batchId) => {
  if (!isValidBatchId(batchId)) {
    throw fail('Invalid batch identifier', 400);
  }
  const batch = await Batch.findOne({ batchId: String(batchId).trim() });
  if (!batch) {
    throw fail('Batch not found', 404);
  }
  return batch;
};

const canManageBatch = (batch, user) => {
  if (!user) return false;
  if (user.role === 'Admin') return true;
  const userId = String(user._id);
  return [
    batch.farmer?._id || batch.farmer,
    batch.currentOwner?._id || batch.currentOwner,
    batch.shipment?.transporter?._id || batch.shipment?.transporter,
    batch.shipment?.recipient?._id || batch.shipment?.recipient,
  ].some((value) => value && String(value) === userId);
};

const requireManage = (batch, req) => {
  if (!canManageBatch(batch, req.user)) {
    throw fail('You are not authorized to anchor evidence for this batch', 403);
  }
};

const requireLiveChainRecord = (record) => {
  if (record?.verificationState === 'historical-unverified') {
    throw fail(
      'This evidence belongs to a retired chain instance. Its historical on-chain state is unverified and it cannot be modified or registered on the fresh chain.',
      409
    );
  }
};

const projectRecord = (recordLike, { includePrivate = false } = {}) => {
  const record = recordLike?.toObject ? recordLike.toObject() : recordLike;
  if (!record) return null;
  const cidVisible = includePrivate || record.isPublic !== false;
  return {
    evidenceId: record.evidenceId,
    batchId: record.batchId,
    category: record.category,
    digest: record.digest,
    digestAlgorithm: record.digestAlgorithm,
    canonicalizationVersion: record.canonicalizationVersion,
    cid: cidVisible ? record.cid || '' : '',
    cidHidden: !cidVisible && Boolean(record.cid),
    isPublic: record.isPublic !== false,
    version: record.version,
    issuer: record.issuer || '',
    issuerRole: record.issuerRole || '',
    status: record.status,
    chainStatus: record.chainStatus || 'unknown',
    verificationState: record.verificationState || '',
    sourceType: record.sourceType || '',
    sourceId: record.sourceId || '',
    supersedes: record.supersedes || '',
    supersededBy: record.supersededBy || '',
    txHash: record.txHash || '',
    blockNumber: record.blockNumber || 0,
    chainId: record.chainId || '',
    contractAddress: record.contractAddress || '',
    registeredAt: record.registeredAt || null,
    confirmedAt: record.confirmedAt || null,
    revokedAt: record.revokedAt || null,
    revokedBy: record.revokedBy || '',
    revocationReasonHash: record.revocationReasonHash || '',
    warnings: record.warnings || [],
    metadata: record.metadata || {},
    createdAt: record.createdAt || null,
    updatedAt: record.updatedAt || null,
  };
};

const categoryForDocumentType = (documentType) => {
  switch (String(documentType || '').toLowerCase()) {
    case 'lab-report':
    case 'certificate':
      return 'crop-quality-certificate';
    case 'inspection':
      return 'product-inspection';
    default:
      return 'other-agricultural-evidence';
  }
};

const resolveSource = async (req) => {
  const sourceType = safeText(req.body?.sourceType, 40) || 'manual';
  const sourceId = safeText(req.body?.sourceId, 80);
  const requestedCategory = req.body?.category ? normalizeCategory(req.body.category) : '';

  if (sourceType === 'quality-document') {
    if (!mongoose.Types.ObjectId.isValid(sourceId)) {
      throw fail('A valid quality document identifier is required', 400);
    }
    const document = await QualityDocument.findById(sourceId);
    if (!document) {
      throw fail('Quality document not found', 404);
    }
    if (document.verificationStatus === 'Rejected') {
      throw fail('Rejected quality documents cannot be anchored', 409);
    }
    if (!document.documentHash) {
      const cidState = classifyCid(document.ipfsHash);
      if (cidState.status !== 'valid') {
        throw fail('The quality document has no digest and no retrievable CID to hash', 409);
      }
      try {
        const buffer = await ipfsService.getBuffer(cidState.cid);
        document.documentHash = sha256Hex(buffer);
        document.digestAlgorithm = 'sha256';
        await document.save();
      } catch (error) {
        throw fail(
          'The quality document digest is unavailable and IPFS could not be read. Retry when IPFS is reachable.',
          503,
          { code: 'DIGEST_UNAVAILABLE', ipfs: error.message }
        );
      }
    }
    const built = buildQualityDocumentPayload(document);
    const category =
      requestedCategory && requestedCategory !== 'sustainability-assessment'
        ? requestedCategory
        : categoryForDocumentType(document.documentType);
    return {
      batchId: document.batchId,
      document,
      assessment: null,
      category,
      digest: built.digest,
      digestAlgorithm: built.digestAlgorithm,
      canonicalizationVersion: built.canonicalizationVersion,
      cid: classifyCid(document.ipfsHash).status === 'valid' ? classifyCid(document.ipfsHash).cid : '',
      isPublic: document.isPublic !== false,
      sourceType,
      sourceId: String(document._id),
      metadata: {
        ...built.summary,
        documentDigest: document.documentHash,
        canonicalization: 'agrichain.quality-document.v1',
      },
    };
  }

  if (sourceType === 'sustainability-assessment') {
    if (!mongoose.Types.ObjectId.isValid(sourceId)) {
      throw fail('A valid sustainability assessment identifier is required', 400);
    }
    const assessment = await SustainabilityAssessment.findById(sourceId);
    if (!assessment) {
      throw fail('Sustainability assessment not found', 404);
    }
    if (assessment.status !== 'final') {
      throw fail('Only finalized sustainability assessments can be anchored', 409);
    }
    const built = buildSustainabilityPayload(assessment);
    return {
      batchId: assessment.batchId,
      document: null,
      assessment,
      category: 'sustainability-assessment',
      digest: built.digest,
      digestAlgorithm: built.digestAlgorithm,
      canonicalizationVersion: built.canonicalizationVersion,
      cid: '',
      isPublic: true,
      sourceType,
      sourceId: String(assessment._id),
      metadata: {
        ...built.summary,
        canonicalization: 'agrichain.sustainability-assessment.v1',
      },
    };
  }

  if (sourceType !== 'manual') {
    throw fail('sourceType must be quality-document, sustainability-assessment, or manual', 400);
  }

  if (req.body?.finalized !== true) {
    throw fail('Only finalized evidence can be anchored; pass finalized: true after review', 409);
  }
  if (!requestedCategory) {
    throw fail('An evidence category is required', 400);
  }
  const digest = safeText(req.body?.digest, 80);
  if (!digest) {
    throw fail('A SHA-256 digest is required for manual evidence', 400);
  }
  const cidText = safeText(req.body?.cid, 200);
  const cidState = cidText ? classifyCid(cidText) : { status: 'not-stored', cid: '' };
  if (cidText && cidState.status !== 'valid') {
    throw fail('The supplied CID is not a valid IPFS CID', 400);
  }
  return {
    batchId: safeText(req.body?.batchId, 80),
    document: null,
    assessment: null,
    category: requestedCategory,
    digest,
    digestAlgorithm: safeText(req.body?.digestAlgorithm, 20) || 'sha256',
    canonicalizationVersion: Number(req.body?.canonicalizationVersion) || CANONICALIZATION_VERSION,
    cid: cidState.status === 'valid' ? cidState.cid : '',
    isPublic: req.body?.isPublic !== false,
    sourceType: 'manual',
    sourceId: '',
    metadata: { note: safeText(req.body?.note, 300) },
  };
};

const nextVersionFor = async (batchId, category) => {
  const latest = await EvidenceRecord.findOne({ batchId, category })
    .sort({ version: -1 })
    .select('version');
  return latest?.version ? latest.version + 1 : 1;
};

exports.getStatus = async (req, res) => {
  try {
    const status = await getStatus();
    return res.status(200).json({ success: true, data: { registry: status } });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.getConfig = async (req, res) => {
  try {
    const status = await getStatus();
    let issuer = null;
    if (status.available && req.user?.walletAddress) {
      try {
        issuer = await getIssuerStatus(req.user.walletAddress);
      } catch (error) {
        issuer = null;
      }
    }
    return res.status(200).json({
      success: true,
      data: {
        registry: status,
        categories: EVIDENCE_CATEGORIES,
        canonicalizationVersion: CANONICALIZATION_VERSION,
        issuer,
        walletAddress: req.user?.walletAddress || '',
        preparationOnly: true,
        note:
          'The backend prepares digest-only transactions. An authorized issuer wallet must sign and submit them. The backend never signs on behalf of a stakeholder.',
      },
    });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.prepareEvidence = async (req, res) => {
  try {
    const source = await resolveSource(req);
    const batch = await loadBatch(source.batchId || req.body?.batchId);
    requireManage(batch, req);
    if (batch?.blockchain?.historicalState === 'HistoricalUnverified') {
      throw fail(
        'This batch belongs to a retired chain instance and cannot anchor new evidence on the fresh chain',
        409
      );
    }
    try {
      if (batch?.blockchain?.registrationTxHash) {
        assertRecordCurrentDeployment({ blockchain: batch.blockchain }, { contractName: 'SupplyChain', label: 'batch' });
      }
    } catch (error) {
      throw fail(error.message, error.statusCode || 409);
    }
    requireCategoryPermission(req.user, source.category);

    let version;
    if (req.body?.version !== undefined && req.body?.version !== null && req.body?.version !== '') {
      version = Number(req.body.version);
    } else {
      version = await nextVersionFor(batch.batchId, source.category);
    }

    const supersedes = req.body?.supersedes ? normalizeEvidenceId(req.body.supersedes) : '';

    if (supersedes) {
      const prior = await EvidenceRecord.findOne({ evidenceId: supersedes });
      const chainPrior = await readEvidence(supersedes).catch(() => null);
      if (!prior && !chainPrior?.exists) {
        throw fail('The evidence being superseded was not found', 404);
      }
      if (prior && prior.batchId !== batch.batchId) {
        throw fail('You cannot supersede evidence from another batch', 403);
      }
      if (chainPrior?.exists && chainPrior.batchRef) {
        const { ethers } = require('ethers');
        if (ethers.id(batch.batchId) !== chainPrior.batchRef) {
          throw fail('The on-chain evidence belongs to another batch', 403);
        }
      }
      const priorVersion = prior?.version || chainPrior?.version || 0;
      if (version <= priorVersion) {
        version = priorVersion + 1;
      }
    }

    const payload = buildRegistrationPayload({
      batchId: batch.batchId,
      category: source.category,
      digest: source.digest,
      digestAlgorithm: source.digestAlgorithm,
      canonicalizationVersion: source.canonicalizationVersion,
      cid: source.cid,
      version,
      supersedes,
    });

    const existing = await EvidenceRecord.findOne({ evidenceId: payload.evidenceId });
    const chainExisting = await readEvidence(payload.evidenceId).catch(() => null);
    const duplicate = supersedes
      ? null
      : await EvidenceRecord.findOne({
          batchId: batch.batchId,
          category: payload.category,
          digest: payload.digest,
          status: 'active',
        });
    if (duplicate && duplicate.evidenceId !== payload.evidenceId) {
      const chain = await readEvidence(duplicate.evidenceId).catch(() => null);
      return res.status(200).json({
        success: true,
        message: 'Matching evidence is already anchored',
        alreadyAnchored: true,
        data: { alreadyAnchored: true, record: projectRecord(duplicate), chain },
      });
    }
    if (chainExisting?.exists && !existing) {
      return res.status(200).json({
        success: true,
        message: 'This evidence commitment already exists on-chain',
        alreadyAnchored: true,
        data: { alreadyAnchored: true, record: null, chain: chainExisting },
      });
    }
    if (existing) {
      const existingBatch = await loadBatch(existing.batchId);
      requireManage(existingBatch, req);
      if (existing.status === 'active') {
        const chain = await readEvidence(existing.evidenceId).catch(() => null);
        return res.status(200).json({
          success: true,
          message: 'This evidence is already anchored',
          alreadyAnchored: true,
          data: {
            alreadyAnchored: true,
            record: projectRecord(existing),
            chain,
          },
        });
      }
      if (['revoked', 'superseded'].includes(existing.status)) {
        throw fail(`This evidence is ${existing.status} and cannot be re-anchored`, 409);
      }
      existing.set({
        preparedBy: req.user._id,
        sourceType: source.sourceType,
        sourceId: source.sourceId,
        metadata: source.metadata,
        isPublic: source.isPublic,
      });
      await existing.save();
      const preparation = await buildRegistrationTransaction(payload);
      return res.status(200).json({
        success: true,
        message: 'Evidence preparation refreshed',
        data: { record: projectRecord(existing), preparation },
      });
    }

    const preparation = await buildRegistrationTransaction(payload);
    const record = await EvidenceRecord.create({
      evidenceId: payload.evidenceId,
      batchId: batch.batchId,
      batchRef: payload.batchRef,
      category: payload.category,
      categoryHash: payload.categoryHash,
      digest: payload.digest,
      digestAlgorithm: payload.digestAlgorithm,
      canonicalizationVersion: payload.canonicalizationVersion,
      cid: payload.cid,
      cidHash: payload.cidHash,
      isPublic: source.isPublic,
      version: payload.version,
      supersedes: supersedes || '',
      sourceType: source.sourceType,
      sourceId: source.sourceId,
      preparedBy: req.user._id,
      status: 'prepared',
      chainStatus: 'unknown',
      verificationState: 'prepared',
      metadata: source.metadata,
      warnings: [
        'Anchoring is not environmental certification. An on-chain digest proves integrity and issuer authorization only.',
      ],
    });

    return res.status(201).json({
      success: true,
      message:
        'Evidence transaction prepared. Sign it with an authorized issuer wallet, then confirm the transaction hash.',
      data: { record: projectRecord(record), preparation },
    });
  } catch (error) {
    return sendError(res, error);
  }
};

const resolveIssuerRole = async (address) => {
  try {
    const user = await User.findOne({ walletAddress: String(address || '').toLowerCase() }).select('role');
    return user?.role || '';
  } catch (error) {
    return '';
  }
};

const applySourceConfirmation = async (record, verification) => {
  if (record.sourceType === 'quality-document' && mongoose.Types.ObjectId.isValid(record.sourceId)) {
    const document = await QualityDocument.findById(record.sourceId);
    if (document && document.batchId === record.batchId) {
      document.evidenceId = record.evidenceId;
      document.evidenceTxHash = verification.txHash;
      document.anchoredAt = verification.blockTimestamp ? new Date(verification.blockTimestamp) : new Date();
      document.anchoredDigest = record.digest;
      document.anchoredDigestAlgorithm = record.digestAlgorithm;
      document.anchoredCanonicalizationVersion = record.canonicalizationVersion;
      document.evidenceStatus = 'active';
      await document.save();
    }
  }

  if (record.sourceType === 'sustainability-assessment' && mongoose.Types.ObjectId.isValid(record.sourceId)) {
    const assessment = await SustainabilityAssessment.findById(record.sourceId);
    if (assessment && assessment.batchId === record.batchId) {
      assessment.blockchain = {
        ...(assessment.blockchain?.toObject ? assessment.blockchain.toObject() : assessment.blockchain || {}),
        anchored: true,
        status: 'anchored',
        message: 'The finalized assessment digest is registered in the configured EvidenceRegistry.',
        note:
          'On-chain integrity proves the digest was registered by an authorized issuer. It does not independently verify the environmental calculation or its inputs.',
        evidenceId: record.evidenceId,
        txHash: verification.txHash,
        chainId: verification.chainId,
        contractAddress: verification.contractAddress,
        digest: record.digest,
        digestAlgorithm: record.digestAlgorithm,
        canonicalizationVersion: record.canonicalizationVersion,
        evidenceVersion: record.version,
        issuer: verification.from,
        registeredAt: verification.blockTimestamp ? new Date(verification.blockTimestamp) : new Date(),
        verificationState: 'chain-verified',
        verifiedAt: new Date(),
        relatedBatchTxHashes: Array.from(
          new Set([...(assessment.blockchain?.relatedBatchTxHashes || []), verification.txHash])
        ),
      };
      await assessment.save();
    }
  }
};

const applySourceRevocation = async (record, verification) => {
  if (record.sourceType === 'quality-document' && mongoose.Types.ObjectId.isValid(record.sourceId)) {
    await QualityDocument.updateOne({ _id: record.sourceId }, { $set: { evidenceStatus: 'revoked' } });
  }
  if (record.sourceType === 'sustainability-assessment' && mongoose.Types.ObjectId.isValid(record.sourceId)) {
    const assessment = await SustainabilityAssessment.findById(record.sourceId);
    if (assessment) {
      assessment.blockchain = {
        ...(assessment.blockchain?.toObject ? assessment.blockchain.toObject() : assessment.blockchain || {}),
        anchored: false,
        status: 'revoked',
        message: 'The on-chain evidence registration was revoked.',
        verificationState: 'revoked',
        verifiedAt: new Date(),
      };
      await assessment.save();
    }
  }
};

const applyPriorSupersession = async (record) => {
  if (!record.supersedes) return;
  const prior = await EvidenceRecord.findOne({ evidenceId: record.supersedes });
  if (!prior) return;
  prior.status = 'superseded';
  prior.chainStatus = 'Superseded';
  prior.verificationState = 'superseded';
  prior.supersededBy = record.evidenceId;
  prior.lastSyncedAt = new Date();
  await prior.save();
  if (prior.sourceType === 'quality-document' && mongoose.Types.ObjectId.isValid(prior.sourceId)) {
    await QualityDocument.updateOne({ _id: prior.sourceId }, { $set: { evidenceStatus: 'superseded' } });
  }
  if (prior.sourceType === 'sustainability-assessment' && mongoose.Types.ObjectId.isValid(prior.sourceId)) {
    const assessment = await SustainabilityAssessment.findById(prior.sourceId);
    if (assessment) {
      assessment.blockchain = {
        ...(assessment.blockchain?.toObject ? assessment.blockchain.toObject() : assessment.blockchain || {}),
        anchored: false,
        status: 'superseded',
        message: `Superseded by evidence ${record.evidenceId}.`,
        verificationState: 'superseded',
      };
      await assessment.save();
    }
  }
};

exports.registerEvidence = async (req, res) => {
  try {
    const txHash = safeText(req.body?.txHash, 80);
    if (!txHash) {
      throw fail('A transaction hash is required', 400);
    }

    const requestedEvidenceId = req.body?.evidenceId ? normalizeEvidenceId(req.body.evidenceId) : '';
    let record = requestedEvidenceId
      ? await EvidenceRecord.findOne({ evidenceId: requestedEvidenceId })
      : null;
    requireLiveChainRecord(record);

    let expected;
    if (record) {
      expected = {
        evidenceId: record.evidenceId,
        batchId: record.batchId,
        category: record.category,
        digest: record.digest,
        digestAlgorithm: record.digestAlgorithm,
        version: record.version,
        supersedes: record.supersedes || '',
        issuerAddress: req.body?.issuerAddress,
      };
    } else {
      expected = {
        evidenceId: requestedEvidenceId || undefined,
        batchId: safeText(req.body?.batchId, 80) || undefined,
        category: req.body?.category || undefined,
        digest: safeText(req.body?.digest, 80) || undefined,
        digestAlgorithm: safeText(req.body?.digestAlgorithm, 20) || 'sha256',
        version:
          req.body?.version !== undefined && req.body?.version !== null && req.body?.version !== ''
            ? Number(req.body.version)
            : undefined,
        issuerAddress: req.body?.issuerAddress,
      };
      if (!expected.batchId || !expected.digest || !expected.category) {
        throw fail(
          'No prepared evidence was found. Provide batchId, category, and digest to register an existing authorized transaction.',
          400
        );
      }
    }

    const verification = await verifyRegistrationTransaction(txHash, expected);
    const evidenceId = verification.event.evidenceId;

    record = await EvidenceRecord.findOne({ evidenceId });
    if (!record) {
      const batch = await loadBatch(expected.batchId || req.body?.batchId);
      requireManage(batch, req);
      record = new EvidenceRecord({
        evidenceId,
        batchId: batch.batchId,
        batchRef: verification.event.batchRef,
        category: expected.category,
        digest: verification.event.digest,
        digestAlgorithm: expected.digestAlgorithm || 'sha256',
        canonicalizationVersion:
          Number(req.body?.canonicalizationVersion) || CANONICALIZATION_VERSION,
        version: verification.event.version,
        supersedes:
          verification.event.supersedes === '0x0000000000000000000000000000000000000000000000000000000000000000'
            ? ''
            : verification.event.supersedes,
        sourceType: 'manual',
        sourceId: '',
        status: 'active',
        metadata: { registeredWithoutPreparation: true },
      });
    }

    const batch = await loadBatch(record.batchId);
    requireManage(batch, req);
    requireCategoryPermission(req.user, record.category);

    if (record.txHash && String(record.txHash).toLowerCase() === txHash.toLowerCase() && record.status === 'active') {
      return res.status(200).json({
        success: true,
        message: 'This transaction was already confirmed',
        data: { record: projectRecord(record), verification },
      });
    }
    if (record.txHash && String(record.txHash).toLowerCase() !== txHash.toLowerCase()) {
      throw fail('This evidence already has a different confirmed transaction', 409);
    }

    const issuerRole = await resolveIssuerRole(verification.from);
    let chainState = null;
    chainState = await readEvidence(evidenceId).catch(() => null);

    record.set({
      batchId: batch.batchId,
      batchRef: verification.event.batchRef,
      category: record.category,
      categoryHash: require('ethers').id(record.category),
      digest: verification.event.digest,
      cidHash: record.cid ? require('ethers').id(record.cid) : require('ethers').ZeroHash,
      version: verification.event.version,
      issuer: verification.from,
      issuerRole,
      status: chainState?.status === 'Revoked' ? 'revoked' : 'active',
      chainStatus: chainState?.status || 'Active',
      verificationState: chainState?.status === 'Revoked' ? 'revoked' : 'chain-verified',
      txHash: verification.txHash,
      blockNumber: verification.blockNumber,
      chainId: verification.chainId,
      contractAddress: verification.contractAddress,
      registeredAt: verification.blockTimestamp ? new Date(verification.blockTimestamp) : new Date(),
      confirmedAt: new Date(),
      confirmedBy: req.user._id,
      lastSyncedAt: new Date(),
    });
    await record.save();

    if (record.status === 'active') {
      await applySourceConfirmation(record, verification);
      await applyPriorSupersession(record);
    }

    return res.status(200).json({
      success: true,
      message:
        record.status === 'active'
          ? 'Evidence registered and verified against the configured EvidenceRegistry'
          : `Evidence transaction confirmed; on-chain status is ${record.chainStatus}`,
      data: { record: projectRecord(record), verification },
    });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.prepareRevocation = async (req, res) => {
  try {
    const evidenceId = normalizeEvidenceId(req.body?.evidenceId);
    const reason = safeText(req.body?.reason, 500);
    if (!reason || reason.length < 3) {
      throw fail('A revocation reason of at least 3 characters is required', 400);
    }

    const record = await EvidenceRecord.findOne({ evidenceId });
    requireLiveChainRecord(record);
    if (record) {
      const batch = await loadBatch(record.batchId);
      requireManage(batch, req);
    } else if (req.user.role !== 'Admin') {
      throw fail('Only an administrator can prepare a revocation for untracked evidence', 403);
    }

    const preparation = await buildRevocationTransaction({ evidenceId, reason });
    return res.status(200).json({
      success: true,
      message:
        'Revocation transaction prepared. The reason is hashed; the plaintext reason is not written on-chain. Sign with the issuer wallet or an authorized admin.',
      data: { record: projectRecord(record), preparation },
    });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.confirmRevocation = async (req, res) => {
  try {
    const txHash = safeText(req.body?.txHash, 80);
    const evidenceId = normalizeEvidenceId(req.body?.evidenceId);
    if (!txHash) {
      throw fail('A transaction hash is required', 400);
    }

    let reasonHash = '';
    if (req.body?.reason) {
      const { computeReasonHash } = require('../services/evidenceRegistryService');
      reasonHash = computeReasonHash(safeText(req.body.reason, 500));
    }

    const verification = await verifyRevocationTransaction(txHash, {
      evidenceId,
      reasonHash: reasonHash || undefined,
    });

    const record = await EvidenceRecord.findOne({ evidenceId: verification.event.evidenceId });
    if (!record) {
      throw fail('No tracked evidence record matches this revocation transaction', 404);
    }
    requireLiveChainRecord(record);
    const batch = await loadBatch(record.batchId);
    requireManage(batch, req);

    if (record.status === 'revoked' && record.txHash === verification.txHash) {
      return res.status(200).json({
        success: true,
        message: 'This revocation was already confirmed',
        data: { record: projectRecord(record), verification },
      });
    }

    record.set({
      status: 'revoked',
      chainStatus: 'Revoked',
      verificationState: 'revoked',
      revokedAt: verification.blockTimestamp ? new Date(verification.blockTimestamp) : new Date(),
      revokedBy: verification.from,
      revocationReasonHash: verification.event.reasonHash,
      lastSyncedAt: new Date(),
      warnings: Array.from(
        new Set([...(record.warnings || []), 'This evidence registration was revoked on-chain.'])
      ),
    });
    await record.save();
    await applySourceRevocation(record, verification);

    return res.status(200).json({
      success: true,
      message: 'Evidence revocation confirmed and verified',
      data: { record: projectRecord(record), verification },
    });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.listEvidence = async (req, res) => {
  try {
    const batch = await loadBatch(req.query?.batchId);
    requireManage(batch, req);
    const query = { batchId: batch.batchId };
    if (req.query?.category) query.category = normalizeCategory(req.query.category);
    if (req.query?.status) query.status = safeText(req.query.status, 20);

    const records = await EvidenceRecord.find(query)
      .sort({ version: -1, createdAt: -1 })
      .limit(200);
    return res.status(200).json({
      success: true,
      count: records.length,
      data: {
        batchId: batch.batchId,
        records: records.map((record) => projectRecord(record)),
        note:
          'On-chain anchoring proves digest integrity and issuer authorization, not the truth or safety of the underlying evidence.',
      },
    });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.getEvidence = async (req, res) => {
  try {
    const evidenceId = normalizeEvidenceId(req.params.evidenceId);
    const record = await EvidenceRecord.findOne({ evidenceId });
    let chain = null;
    if (record) {
      const batch = await loadBatch(record.batchId);
      requireManage(batch, req);
    } else if (req.user.role !== 'Admin') {
      throw fail('Evidence not found', 404);
    }
    chain = await readEvidence(evidenceId).catch(() => null);
    if (!record && !chain?.exists) {
      throw fail('Evidence not found on-chain or off-chain', 404);
    }
    return res.status(200).json({
      success: true,
      data: {
        record: projectRecord(record, { includePrivate: true }),
        chain,
      },
    });
  } catch (error) {
    return sendError(res, error);
  }
};

const normalizeHex = (value) => String(value || '').toLowerCase().replace(/^0x/, '');

exports.verifyEvidence = async (req, res) => {
  try {
    const evidenceId = normalizeEvidenceId(req.params.evidenceId);
    const record = await EvidenceRecord.findOne({ evidenceId });
    if (record) {
      const batch = await loadBatch(record.batchId);
      requireManage(batch, req);
    } else if (req.user.role !== 'Admin') {
      throw fail('Evidence not found', 404);
    }

    if (record?.verificationState === 'historical-unverified') {
      return res.status(200).json({
        success: true,
        data: {
          evidenceId,
          verificationState: 'historical-unverified',
          checks: {
            chainAvailable: false,
            chainExists: false,
            digestMatchesDatabase: null,
            sourceDigestMatches: null,
            ipfsIntegrity: null,
            issuerAuthorized: null,
          },
          warnings: [
            'This evidence belongs to the retired pre-Phase 9 chain instance. Its on-chain authenticity cannot be verified on the fresh chain.',
          ],
          chain: null,
          record: projectRecord(record, { includePrivate: true }),
          note:
            'Historical evidence is preserved for audit but is not presented as verified on the fresh chain.',
        },
      });
    }

    let chain = null;
    let chainAvailable = true;
    try {
      chain = await readEvidence(evidenceId);
    } catch (error) {
      chainAvailable = false;
      chain = { exists: false, unavailable: true, message: error.message };
    }

    if (!record && (!chainAvailable || !chain?.exists)) {
      throw fail('Evidence not found', 404);
    }

    const checks = {
      chainAvailable,
      chainExists: Boolean(chain?.exists),
      digestMatchesDatabase: null,
      sourceDigestMatches: null,
      ipfsIntegrity: null,
      issuerAuthorized: null,
    };
    const warnings = [];

    if (chain?.exists && record) {
      checks.digestMatchesDatabase = chain.digest === String(record.digest || '').toLowerCase();
      if (!checks.digestMatchesDatabase) {
        warnings.push('The on-chain digest does not match the stored digest.');
      }
      try {
        const issuer = await getIssuerStatus(chain.issuer);
        checks.issuerAuthorized = issuer.isIssuer || issuer.isAdmin || issuer.isOwner;
      } catch (error) {
        checks.issuerAuthorized = null;
      }
    }

    if (record?.sourceType === 'sustainability-assessment' && mongoose.Types.ObjectId.isValid(record.sourceId)) {
      const assessment = await SustainabilityAssessment.findById(record.sourceId);
      if (assessment) {
        const built = buildSustainabilityPayload(assessment);
        checks.sourceDigestMatches = normalizeHex(built.digest) === normalizeHex(record.digest);
        if (!checks.sourceDigestMatches) {
          warnings.push('The assessment content no longer reproduces the anchored digest.');
        }
      } else {
        warnings.push('The linked sustainability assessment is no longer available.');
      }
    }

    if (record?.sourceType === 'quality-document' && mongoose.Types.ObjectId.isValid(record.sourceId)) {
      const document = await QualityDocument.findById(record.sourceId);
      if (document) {
        const built = buildQualityDocumentPayload(document);
        checks.sourceDigestMatches = normalizeHex(built.digest) === normalizeHex(record.digest);
        if (!checks.sourceDigestMatches) {
          warnings.push('The document metadata no longer reproduces the anchored digest.');
        }
        const cidState = classifyCid(document.ipfsHash);
        if (cidState.status === 'valid') {
          try {
            const verified = await ipfsService.verifyIntegrity(cidState.cid, document.documentHash);
            checks.ipfsIntegrity = verified.ok;
            if (!verified.ok) {
              warnings.push('The stored IPFS bytes do not match the document digest.');
            }
          } catch (error) {
            checks.ipfsIntegrity = null;
            warnings.push(`IPFS integrity could not be checked: ${error.message}`);
          }
        }
      } else {
        warnings.push('The linked quality document is no longer available.');
      }
    }

    let verificationState = 'chain-available';
    if (!chainAvailable) {
      verificationState = 'chain-unavailable';
    } else if (!chain?.exists) {
      verificationState = 'not-found';
    } else if (chain.status === 'Revoked') {
      verificationState = 'revoked';
    } else if (chain.status === 'Superseded') {
      verificationState = 'superseded';
    } else if (checks.digestMatchesDatabase === false || checks.sourceDigestMatches === false) {
      verificationState = 'digest-mismatch';
    } else {
      verificationState = 'chain-verified';
    }

    if (record) {
      record.chainStatus = chain?.status || 'unknown';
      record.verificationState = verificationState;
      record.lastSyncedAt = new Date();
      await record.save();
    }

    return res.status(200).json({
      success: true,
      data: {
        evidenceId,
        verificationState,
        checks,
        warnings,
        chain,
        record: projectRecord(record, { includePrivate: true }),
        note:
          'These checks confirm digest integrity and issuer authorization. They do not independently verify the truth, safety, or environmental accuracy of the underlying evidence.',
      },
    });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.reconcile = async (req, res) => {
  try {
    if (req.user.role !== 'Admin') {
      throw fail('Only an administrator can reconcile evidence records', 403);
    }
    const query = {};
    if (req.body?.batchId) query.batchId = safeText(req.body.batchId, 80);
    const records = await EvidenceRecord.find({
      ...query,
      txHash: { $exists: true, $ne: null },
      verificationState: { $ne: 'historical-unverified' },
    })
      .sort({ updatedAt: -1 })
      .limit(200);

    let updated = 0;
    let unavailable = 0;
    for (const record of records) {
      let chain;
      try {
        chain = await readEvidence(record.evidenceId);
      } catch (error) {
        unavailable += 1;
        record.verificationState = 'chain-unavailable';
        record.lastSyncedAt = new Date();
        await record.save();
        continue;
      }
      if (!chain.exists) {
        record.verificationState = 'not-found';
        record.chainStatus = 'unknown';
      } else {
        record.chainStatus = chain.status;
        record.verificationState =
          chain.status === 'Revoked'
            ? 'revoked'
            : chain.status === 'Superseded'
              ? 'superseded'
              : chain.digest === String(record.digest || '').toLowerCase()
                ? 'chain-verified'
                : 'digest-mismatch';
        record.status =
          chain.status === 'Revoked'
            ? 'revoked'
            : chain.status === 'Superseded'
              ? 'superseded'
              : record.status === 'prepared'
                ? 'active'
                : record.status;
        if (chain.status === 'Active' && record.status === 'active') {
          record.issuer = chain.issuer;
          record.registeredAt = new Date(chain.registeredAt);
        }
      }
      record.lastSyncedAt = new Date();
      await record.save();
      updated += 1;
    }

    return res.status(200).json({
      success: true,
      message: 'Evidence records reconciled against the configured registry',
      data: { scanned: records.length, updated, unavailable },
    });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.getIssuer = async (req, res) => {
  try {
    if (req.user.role !== 'Admin') {
      throw fail('Only an administrator can inspect issuer authorization', 403);
    }
    const issuer = await getIssuerStatus(req.params.address);
    return res.status(200).json({ success: true, data: { issuer } });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.MANAGER_ROLES = MANAGER_ROLES;

exports.prepareSustainabilityAnchor = async (req, res) => {
  req.body = {
    ...(req.body || {}),
    sourceType: 'sustainability-assessment',
    sourceId: req.params.assessmentId,
    batchId: req.params.batchId,
    category: 'sustainability-assessment',
  };
  return exports.prepareEvidence(req, res);
};

exports.confirmSustainabilityAnchor = async (req, res) => {
  try {
    let evidenceId = req.body?.evidenceId;
    if (!evidenceId) {
      const prepared = await EvidenceRecord.findOne({
        sourceType: 'sustainability-assessment',
        sourceId: req.params.assessmentId,
        batchId: req.params.batchId,
        status: 'prepared',
      }).sort({ createdAt: -1 });
      evidenceId = prepared?.evidenceId;
    }
    if (!evidenceId) {
      throw fail('Prepare the sustainability anchor first, then confirm the transaction hash', 409);
    }
    req.body = { ...(req.body || {}), evidenceId };
    return exports.registerEvidence(req, res);
  } catch (error) {
    return sendError(res, error);
  }
};

exports.prepareQualityDocumentAnchor = async (req, res) => {
  req.body = {
    ...(req.body || {}),
    sourceType: 'quality-document',
    sourceId: req.params.documentId,
    batchId: req.params.batchId,
  };
  return exports.prepareEvidence(req, res);
};

exports.verifySustainabilityAnchor = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.assessmentId)) {
      throw fail('Invalid assessment identifier', 400);
    }
    const assessment = await SustainabilityAssessment.findOne({
      _id: req.params.assessmentId,
      batchId: String(req.params.batchId || '').trim(),
    });
    if (!assessment) {
      throw fail('Sustainability assessment not found', 404);
    }
    const batch = await loadBatch(assessment.batchId);
    requireManage(batch, req);
    if (!assessment.blockchain?.evidenceId) {
      throw fail('This assessment is not anchored yet', 409);
    }
    req.params.evidenceId = assessment.blockchain.evidenceId;
    return exports.verifyEvidence(req, res);
  } catch (error) {
    return sendError(res, error);
  }
};

exports.verifyQualityDocumentAnchor = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.documentId)) {
      throw fail('Invalid quality document identifier', 400);
    }
    const document = await QualityDocument.findOne({
      _id: req.params.documentId,
      batchId: String(req.params.batchId || '').trim(),
    });
    if (!document) {
      throw fail('Quality document not found', 404);
    }
    const batch = await loadBatch(document.batchId);
    requireManage(batch, req);
    if (!document.evidenceId) {
      throw fail('This document is not anchored yet', 409);
    }
    req.params.evidenceId = document.evidenceId;
    return exports.verifyEvidence(req, res);
  } catch (error) {
    return sendError(res, error);
  }
};

exports.confirmQualityDocumentAnchor = async (req, res) => {
  try {
    let evidenceId = req.body?.evidenceId;
    if (!evidenceId) {
      const prepared = await EvidenceRecord.findOne({
        sourceType: 'quality-document',
        sourceId: req.params.documentId,
        batchId: req.params.batchId,
        status: 'prepared',
      }).sort({ createdAt: -1 });
      evidenceId = prepared?.evidenceId;
    }
    if (!evidenceId) {
      throw fail('Prepare the document anchor first, then confirm the transaction hash', 409);
    }
    req.body = { ...(req.body || {}), evidenceId };
    return exports.registerEvidence(req, res);
  } catch (error) {
    return sendError(res, error);
  }
};
