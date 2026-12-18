const { isRealTxHash, isLegacyMockHash } = require('../utils/provenance');
const { classifyCid } = require('../utils/cid');
const { buildPublicSustainability } = require('./sustainabilityCalculationService');

const BATCH_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,63}$/;

const VERIFICATION_STATES = [
  'verified',
  'partially-verified',
  'historical-unverified',
  'invalid-inconsistent',
  'unavailable',
  'off-chain',
];

const RECALL_SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];

const toPlain = (value) => {
  if (!value) return value;
  return typeof value.toObject === 'function' ? value.toObject() : value;
};

const safeText = (value, maxLength = 500) => {
  if (value === undefined || value === null) return '';
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
};

const normalizeWallet = (value) => String(value || '').trim().toLowerCase();

const isValidBatchId = (value) => BATCH_ID_PATTERN.test(String(value || '').trim());

const toDate = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const daysBetween = (from, to = new Date()) => {
  const start = toDate(from);
  const end = toDate(to);
  if (!start || !end) return null;
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)));
};

const buildFreshness = (harvestDate, now = new Date()) => {
  const date = toDate(harvestDate);
  if (!date) {
    return {
      available: false,
      harvestDate: null,
      elapsedDays: null,
      band: 'unknown',
      label: 'Harvest date not recorded',
      disclaimer: 'No freshness estimate is available because the harvest date is missing.',
    };
  }

  const elapsedDays = daysBetween(date, now);
  let band = 'recent';
  let label = 'Harvested recently';

  if (elapsedDays > 14) {
    band = 'older';
    label = 'Harvested more than two weeks ago';
  } else if (elapsedDays > 7) {
    band = 'moderate';
    label = 'Harvested more than one week ago';
  } else if (elapsedDays > 3) {
    band = 'moderate';
    label = 'Harvested within the last week';
  }

  return {
    available: true,
    harvestDate: date.toISOString(),
    elapsedDays,
    band,
    label,
    disclaimer:
      'Elapsed time is calculated from the recorded harvest date only. It is not a safety, expiry, or quality guarantee.',
  };
};

const classifyTimelineType = (status, message = '') => {
  const text = `${status || ''} ${message || ''}`.toLowerCase();
  if (
    text.includes('transferred') ||
    text.includes('ownership') ||
    text.includes('accepted by retailer') ||
    text.includes('received by retailer')
  ) {
    return 'ownership';
  }
  if (
    text.includes('assigned to transport') ||
    text.includes('picked') ||
    text.includes('transit') ||
    text.includes('delivered') ||
    text.includes('shipment') ||
    text.includes('custody')
  ) {
    return 'custody';
  }
  if (text.includes('quality')) return 'quality';
  return 'status';
};

const buildVerification = (batchLike, chain = {}) => {
  const batch = toPlain(batchLike) || {};
  const checkedAt = new Date().toISOString();
  const chainEvents = Array.isArray(chain.events) ? chain.events : Array.isArray(batch.chainEvents) ? batch.chainEvents : [];
  const realTxHashes = [
    batch.blockchainTxHash,
    ...(batch.statusHistory || []).map((entry) => entry.blockchainHash),
    ...chainEvents.map((entry) => entry.txHash),
  ].filter(isRealTxHash);
  const hasLegacyEvidence =
    batch.blockchainStatus === 'legacy-demo' ||
    isLegacyMockHash(batch.blockchainTxHash) ||
    (batch.statusHistory || []).some((entry) => isLegacyMockHash(entry.blockchainHash));

  const base = {
    state: 'off-chain',
    verified: false,
    checkedAt,
    contractAddress: safeText(chain.contractAddress || batch.blockchain?.contractAddress, 80),
    chainId: safeText(chain.chainId || batch.blockchain?.chainId, 40),
    transactionHashes: realTxHashes.slice(0, 25),
    message: 'No on-chain record is available for this batch.',
  };

  if (!chain.available) {
    return {
      ...base,
      state: 'unavailable',
      message:
        'Blockchain verification is temporarily unavailable. This passport is not presenting a blockchain success result.',
      error: safeText(chain.error, 240),
    };
  }

  if (!chain.exists) {
    if (hasLegacyEvidence) {
      return {
        ...base,
        state: 'historical-unverified',
        message:
          'This batch contains historical or demo provenance data that is not currently verifiable on the configured chain.',
      };
    }
    if (realTxHashes.length > 0) {
      return {
        ...base,
        state: 'historical-unverified',
        message:
          'A transaction hash is recorded, but the batch was not found on the configured chain. Treat it as unverified.',
      };
    }
    return {
      ...base,
      state: 'off-chain',
      message: 'This batch is recorded off-chain only. No blockchain authenticity claim is made.',
    };
  }

  const chainBatch = chain.data;
  if (!chainBatch) {
    return {
      ...base,
      state: 'unavailable',
      message: 'The chain responded without a readable batch record. Blockchain verification is unavailable.',
    };
  }

  const inconsistencies = [];
  if (safeText(chainBatch.batchId, 100) && safeText(chainBatch.batchId, 100) !== safeText(batch.batchId, 100)) {
    inconsistencies.push('batch identifier does not match the database record');
  }
  if (
    safeText(chainBatch.ipfsHash, 200) &&
    safeText(batch.ipfsHash, 200) &&
    safeText(chainBatch.ipfsHash, 200) !== safeText(batch.ipfsHash, 200)
  ) {
    inconsistencies.push('metadata hash does not match the chain record');
  }

  const dbOwnerWallet = normalizeWallet(batch.currentOwner?.walletAddress || batch.currentOwnerWallet);
  const chainOwnerWallet = normalizeWallet(chain.state?.currentOwner);
  if (dbOwnerWallet && chainOwnerWallet && dbOwnerWallet !== chainOwnerWallet) {
    inconsistencies.push('current owner does not match the chain record');
  }

  if (inconsistencies.length > 0) {
    return {
      ...base,
      state: 'invalid-inconsistent',
      contractAddress: safeText(chain.contractAddress, 80),
      chainId: safeText(chain.chainId, 40),
      transactionHashes: realTxHashes.slice(0, 25),
      message: `On-chain and off-chain records conflict: ${inconsistencies.join('; ')}. Do not treat this as verified.`,
      chainRecord: {
        batchId: safeText(chainBatch.batchId, 100),
        ipfsHash: safeText(chainBatch.ipfsHash, 200),
        createdAt: chainBatch.createdAt ? new Date(Number(chainBatch.createdAt) * 1000).toISOString() : null,
        updatedAt: chainBatch.updatedAt ? new Date(Number(chainBatch.updatedAt) * 1000).toISOString() : null,
      },
    };
  }

  if (!chain.state || !dbOwnerWallet) {
    return {
      ...base,
      state: 'partially-verified',
      verified: false,
      contractAddress: safeText(chain.contractAddress, 80),
      chainId: safeText(chain.chainId, 40),
      transactionHashes: realTxHashes.slice(0, 25),
      message:
        'The batch exists on-chain, but ownership or state comparison is incomplete. Only the on-chain existence is confirmed.',
    };
  }

  return {
    ...base,
    state: 'verified',
    verified: true,
    contractAddress: safeText(chain.contractAddress, 80),
    chainId: safeText(chain.chainId, 40),
    transactionHashes: realTxHashes.slice(0, 25),
    message: 'The batch identifier, metadata hash, and current owner match the configured SupplyChain contract.',
    chainRecord: {
      batchId: safeText(chainBatch.batchId, 100),
      ipfsHash: safeText(chainBatch.ipfsHash, 200),
      createdAt: chainBatch.createdAt ? new Date(Number(chainBatch.createdAt) * 1000).toISOString() : null,
      updatedAt: chainBatch.updatedAt ? new Date(Number(chainBatch.updatedAt) * 1000).toISOString() : null,
    },
  };
};

const actorFromPopulated = (actor) => {
  const plain = toPlain(actor) || {};
  return {
    role: safeText(plain.role, 40),
    organization: safeText(plain.organization, 160),
  };
};

const buildTimeline = (batchLike, chain = {}, verification = {}) => {
  const batch = toPlain(batchLike) || {};
  const chainAvailable = Boolean(chain.available && chain.exists);
  const verifiedHashes = new Set(
    chainAvailable && verification.state === 'verified'
      ? (chain.events || []).map((entry) => safeText(entry.txHash, 80)).filter(isRealTxHash)
      : []
  );
  const seen = new Set();
  const timeline = [];

  const addEntry = (entry) => {
    if (!entry || !entry.timestamp) return;
    const timestamp = toDate(entry.timestamp);
    if (!timestamp) return;
    const key = `${entry.type}|${entry.status}|${timestamp.toISOString()}|${entry.txHash || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    timeline.push({
      ...entry,
      timestamp: timestamp.toISOString(),
    });
  };

  (batch.statusHistory || []).forEach((entry) => {
    const status = safeText(entry.status, 120);
    const location = safeText(entry.location, 160);
    const txHash = safeText(entry.blockchainHash, 80);
    const verified = Boolean(txHash && verifiedHashes.has(txHash));
    addEntry({
      type: classifyTimelineType(status, entry.message),
      status,
      label: status,
      location,
      timestamp: entry.timestamp,
      actor: actorFromPopulated(entry.updatedBy),
      verification: verified
        ? 'verified-on-chain'
        : isRealTxHash(txHash)
        ? 'transaction-recorded-not-verified-here'
        : 'off-chain-record',
      txHash: isRealTxHash(txHash) ? txHash : '',
    });
  });

  (chain.events || []).forEach((entry) => {
    const txHash = safeText(entry.txHash, 80);
    if (!txHash) return;
    if ((batch.statusHistory || []).some((history) => safeText(history.blockchainHash, 80) === txHash)) {
      return;
    }
    const action = safeText(entry.action || entry.eventName, 120) || 'Blockchain event';
    addEntry({
      type: action.toLowerCase().includes('quality')
        ? 'quality'
        : action.toLowerCase().includes('shipment') || action.toLowerCase().includes('custody')
        ? 'custody'
        : action.toLowerCase().includes('ownership')
        ? 'ownership'
        : 'status',
      status: action,
      label: action.replace(/[-_]+/g, ' '),
      location: '',
      timestamp: entry.timestamp,
      actor: { role: safeText(entry.actorRole, 40), organization: '' },
      verification: verifiedHashes.has(txHash) ? 'verified-on-chain' : 'transaction-recorded-not-verified-here',
      txHash,
    });
  });

  const shipment = toPlain(batch.shipment) || {};
  const shipmentEvents = [
    ['Shipment assigned', shipment.assignedAt, shipment.assignmentTxHash, 'Distributor', shipment.pickupLocation],
    ['Transport assignment accepted', shipment.acceptedAt, shipment.acceptanceTxHash, 'Transport', shipment.pickupLocation],
    ['Picked up by transport', shipment.pickedUpAt, shipment.pickupTxHash, 'Transport', shipment.pickupLocation],
    ['Delivered by transport', shipment.deliveredAt, shipment.deliveryTxHash, 'Transport', shipment.currentLocation],
    ['Receipt confirmed by retailer', shipment.receivedAt, shipment.receiptTxHash, 'Retailer', shipment.currentLocation],
  ];

  shipmentEvents.forEach(([status, timestamp, txHash, role, location]) => {
    if (!timestamp) return;
    const normalizedHash = safeText(txHash, 80);
    if ((batch.statusHistory || []).some((entry) => safeText(entry.blockchainHash, 80) === normalizedHash)) {
      return;
    }
    addEntry({
      type: 'custody',
      status,
      label: status,
      location: safeText(location, 160),
      timestamp,
      actor: { role, organization: '' },
      verification: normalizedHash && verifiedHashes.has(normalizedHash)
        ? 'verified-on-chain'
        : isRealTxHash(normalizedHash)
        ? 'transaction-recorded-not-verified-here'
        : 'off-chain-record',
      txHash: isRealTxHash(normalizedHash) ? normalizedHash : '',
    });
  });

  return timeline.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
};

const buildQuality = (batchLike, chain = {}, verification = {}, extraDocuments = []) => {
  const batch = toPlain(batchLike) || {};
  const chainHashes = new Set(
    chain.available && verification.state !== 'invalid-inconsistent'
      ? (chain.qualityRecords || []).map((record) => safeText(record.qualityHash, 200))
      : []
  );

  const records = (batch.qualityRecords || []).map((record) => {
    const ipfsHash = safeText(record.ipfsHash, 200);
    const cidState = classifyCid(ipfsHash);
    const onChain = Boolean(ipfsHash && chainHashes.has(ipfsHash));
    return {
      title: 'Quality inspection record',
      documentType: 'inspection',
      ipfsHash: cidState.status === 'valid' ? cidState.cid : '',
      fileName: '',
      mimeType: '',
      recordedAt: toDate(record.timestamp)?.toISOString() || null,
      uploadedByRole: safeText(record.recordedBy?.role, 40),
      uploadedByOrganization: safeText(record.recordedBy?.organization, 160),
      verificationStatus: onChain ? 'On-chain verified' : 'Uploaded',
      verificationBasis: onChain
        ? 'Matching quality hash was found in the configured SupplyChain contract.'
        : 'A quality hash is stored, but it was not verified against the chain in this request.',
      storageStatus: ipfsHash ? 'ipfs-reference' : 'not-stored',
      cidStatus: cidState.status,
      integrity: cidState.status === 'valid' ? 'unverified' : 'invalid-or-legacy',
      txHash: '',
    };
  });

  (extraDocuments || []).forEach((documentLike) => {
    const document = toPlain(documentLike) || {};
    if (document.isPublic === false) return;
    const ipfsHash = safeText(document.ipfsHash, 200);
    const cidState = classifyCid(ipfsHash);
    const storedStatus = safeText(document.storageStatus, 40) || 'not-stored';
    const integrity =
      cidState.status !== 'valid'
        ? 'invalid-or-legacy'
        : storedStatus === 'ipfs-verified' && document.pinned === true
          ? 'verified-at-upload'
          : 'unverified';
    records.push({
      title: safeText(document.title, 200) || 'Quality document',
      documentType: safeText(document.documentType, 40) || 'other',
      ipfsHash: cidState.status === 'valid' ? cidState.cid : '',
      fileName: safeText(document.fileName, 255),
      mimeType: safeText(document.mimeType, 120),
      recordedAt: toDate(document.recordedAt || document.createdAt)?.toISOString() || null,
      uploadedByRole: '',
      uploadedByOrganization: '',
      verificationStatus: safeText(document.verificationStatus, 40) || 'Uploaded',
      verificationBasis: safeText(document.verificationBasis, 300),
      storageStatus: storedStatus,
      cidStatus: cidState.status,
      integrity,
      documentHash: safeText(document.documentHash, 64),
      digestAlgorithm: safeText(document.digestAlgorithm, 20) || 'sha256',
      pinned: Boolean(document.pinned),
      contentPath: cidState.status === 'valid' ? `/api/ipfs/${cidState.cid}/content` : '',
      txHash: isRealTxHash(document.txHash) ? safeText(document.txHash, 80) : '',
      evidence: {
        evidenceId: safeText(document.evidenceId, 80),
        anchored: Boolean(document.evidenceId) && document.evidenceStatus === 'active',
        status: safeText(document.evidenceStatus, 20) || 'not-anchored',
        txHash: isRealTxHash(document.evidenceTxHash) ? safeText(document.evidenceTxHash, 80) : '',
        digest: safeText(document.anchoredDigest, 64),
        digestAlgorithm: safeText(document.anchoredDigestAlgorithm, 20),
        canonicalizationVersion: Number(document.anchoredCanonicalizationVersion) || null,
        anchoredAt: toDate(document.anchoredAt)?.toISOString() || null,
      },
    });
  });

  return {
    qualityGrade: safeText(batch.qualityGrade, 80),
    documents: records,
    disclaimer:
      'Documents marked Uploaded or Self-reported are not independently verified. A stored hash is not a certification or food-safety guarantee.',
  };
};

const summarizeFeedback = (feedbackDocs = []) => {
  const approved = (feedbackDocs || []).filter((entry) => {
    const plain = toPlain(entry) || {};
    return plain.status === 'Approved';
  });
  const ratings = approved.map((entry) => Number(toPlain(entry).rating)).filter((value) => Number.isFinite(value));
  const averageRating =
    ratings.length > 0 ? Number((ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(2)) : null;
  const verifiedCount = approved.filter((entry) => Boolean(toPlain(entry).verifiedPurchase)).length;

  return {
    count: approved.length,
    verifiedCount,
    averageRating,
    recent: approved
      .slice()
      .sort((a, b) => new Date(toPlain(b).createdAt || 0) - new Date(toPlain(a).createdAt || 0))
      .slice(0, 8)
      .map((entryLike) => {
        const entry = toPlain(entryLike) || {};
        return {
          rating: Number(entry.rating) || null,
          freshnessRating: Number(entry.freshnessRating) || null,
          packagingRating: Number(entry.packagingRating) || null,
          issueType: safeText(entry.issueType, 40) || 'none',
          comment: safeText(entry.comment, 1000),
          verifiedPurchase: Boolean(entry.verifiedPurchase),
          displayName: entry.verifiedPurchase ? 'Verified buyer' : 'Anonymous consumer',
          createdAt: toDate(entry.createdAt)?.toISOString() || null,
        };
      }),
  };
};

const buildEvidenceAnchoring = (evidenceRecords = []) => {
  const records = (evidenceRecords || []).map(toPlain).filter(Boolean);
  const publicRecords = records.filter((record) => record.isPublic !== false);
  const privateAnchoredCount = records.filter(
    (record) => record.isPublic === false && record.status === 'active'
  ).length;

  const details = publicRecords.map((record) => ({
    evidenceId: safeText(record.evidenceId, 80),
    category: safeText(record.category, 80),
    version: Number(record.version) || 0,
    digest: safeText(record.digest, 66),
    digestAlgorithm: safeText(record.digestAlgorithm, 20) || 'sha256',
    canonicalizationVersion: Number(record.canonicalizationVersion) || 1,
    issuer: safeText(record.issuer, 42),
    status: safeText(record.chainStatus || record.status, 20),
    txHash: isRealTxHash(record.txHash) ? safeText(record.txHash, 80) : '',
    registeredAt: toDate(record.registeredAt)?.toISOString() || null,
    verificationState: safeText(record.verificationState, 40),
    supersedes: safeText(record.supersedes, 80),
    supersededBy: safeText(record.supersededBy, 80),
    sourceType: safeText(record.sourceType, 40),
    chainId: safeText(record.chainId, 40),
    contractAddress: safeText(record.contractAddress, 42),
  }));

  const active = details.filter((record) => record.status === 'Active').length;
  const revoked = details.filter((record) => record.status === 'Revoked').length;
  const superseded = details.filter((record) => record.status === 'Superseded').length;

  let status = 'not-anchored';
  if (details.length > 0) {
    if (active > 0) status = 'anchored';
    else if (revoked > 0) status = 'revoked';
    else if (superseded > 0) status = 'superseded';
    else status = 'recorded';
  }

  return {
    available: details.length > 0 || privateAnchoredCount > 0,
    status,
    activeCount: active,
    revokedCount: revoked,
    supersededCount: superseded,
    privateAnchoredCount,
    contractAddress: details.find((record) => record.contractAddress)?.contractAddress || '',
    chainId: details.find((record) => record.chainId)?.chainId || '',
    records: details,
    disclaimer:
      'An on-chain digest proves that a specific evidence commitment was registered by an authorized issuer. It does not independently verify the truth, safety, or scientific accuracy of the underlying evidence. Private evidence is counted but not disclosed.',
  };
};

const buildPublicPassport = ({
  batch: batchLike,
  chain = {},
  recalls = [],
  qualityDocuments = [],
  feedback = [],
  sustainability = null,
  evidenceRecords = [],
  now = new Date(),
}) => {
  const batch = toPlain(batchLike) || {};
  const verification = buildVerification(batch, chain);
  const activeRecall = (recalls || [])
    .map(toPlain)
    .filter((recall) => recall && recall.status === 'Active')
    .sort((a, b) => new Date(b.issuedAt || 0) - new Date(a.issuedAt || 0))[0];

  const recallRecords = (recalls || []).map((recallLike) => {
    const recall = toPlain(recallLike) || {};
    return {
      id: String(recall._id || ''),
      severity: safeText(recall.severity, 40),
      status: safeText(recall.status, 40),
      reason: safeText(recall.reason, 240),
      consumerMessage: safeText(recall.consumerMessage, 600),
      publicNote: safeText(recall.publicNote, 600),
      resolution: safeText(recall.resolution, 600),
      issuedAt: toDate(recall.issuedAt)?.toISOString() || null,
      resolvedAt: toDate(recall.resolvedAt)?.toISOString() || null,
    };
  });

  const shipment = toPlain(batch.shipment) || {};
  const currentOwner = toPlain(batch.currentOwner) || {};
  const farmer = toPlain(batch.farmer) || {};
  const metadata = toPlain(batch.metadata) || {};

  return {
    passportVersion: '1.0',
    generatedAt: now.toISOString(),
    batch: {
      batchId: safeText(batch.batchId, 100),
      productName: safeText(batch.productName, 200),
      description: safeText(batch.description, 1000),
      category: safeText(metadata.category, 80),
      imageUrl: safeText(metadata.productImage || metadata.imageUrl, 1000),
      quantity: Number(batch.quantity) || 0,
      unit: safeText(batch.unit, 20),
      status: safeText(batch.status, 80),
      origin: safeText(batch.origin, 200),
      createdAt: toDate(batch.createdAt)?.toISOString() || null,
      updatedAt: toDate(batch.updatedAt)?.toISOString() || null,
    },
    producer: {
      displayName: safeText(farmer.organization || 'Registered producer', 160),
      organization: safeText(farmer.organization, 160),
      role: 'Farmer',
    },
    freshness: buildFreshness(batch.harvestDate, now),
    ownership: {
      currentRole: safeText(batch.currentOwnerRole || currentOwner.role, 40),
      custodyRole: safeText(chain.state?.custodyRole, 40),
    },
    shipment: {
      status: safeText(shipment.status, 40),
      currentLocation: safeText(shipment.currentLocation || batch.location, 160),
      transportCompany: safeText(shipment.transportCompany || batch.transportDetails?.transportCompany, 160),
      vehicleNumber: safeText(shipment.vehicleNumber || batch.transportDetails?.vehicleNumber, 60),
      assignedAt: toDate(shipment.assignedAt)?.toISOString() || null,
      pickedUpAt: toDate(shipment.pickedUpAt)?.toISOString() || null,
      deliveredAt: toDate(shipment.deliveredAt || batch.deliveredAt)?.toISOString() || null,
      receivedAt: toDate(shipment.receivedAt)?.toISOString() || null,
    },
    verification,
    timeline: buildTimeline(batch, chain, verification),
    quality: buildQuality(batch, chain, verification, qualityDocuments),
    evidence: buildEvidenceAnchoring(evidenceRecords),
    recall: {
      active: Boolean(activeRecall),
      severity: activeRecall ? safeText(activeRecall.severity, 40) : '',
      message: activeRecall ? safeText(activeRecall.consumerMessage, 600) : '',
      issuedAt: activeRecall ? toDate(activeRecall.issuedAt)?.toISOString() || null : null,
      records: recallRecords,
    },
    feedback: summarizeFeedback(feedback),
    sustainability: buildPublicSustainability(sustainability),
    disclaimers: [
      'A QR code identifies a record; it does not physically prevent counterfeiting.',
      'On-chain entries show that a wallet recorded an event. They do not by themselves prove farming, food safety, or product quality.',
      'Freshness is calculated only from the recorded harvest date and is not an expiry or safety guarantee.',
    ],
  };
};

const buildScanWarnings = ({
  batchLike,
  batchId,
  payload,
  recentScans = [],
  totalRecentScans = 0,
  sameClientRecentScans = 0,
  activeRecall = null,
}) => {
  const batch = toPlain(batchLike) || {};
  const warnings = [];
  const rawPayload = safeText(payload, 600);

  if (rawPayload && !rawPayload.includes(batchId)) {
    warnings.push({
      code: 'payload-batch-mismatch',
      severity: 'medium',
      message:
        'The scanned payload does not contain the expected batch identifier. Verify the physical label before relying on this page.',
    });
  }

  if (batch.blockchainStatus === 'legacy-demo' || isLegacyMockHash(batch.blockchainTxHash)) {
    warnings.push({
      code: 'historical-demo-provenance',
      severity: 'low',
      message: 'This record contains historical demo provenance and is not currently verifiable on-chain.',
    });
  }

  if (totalRecentScans >= 200) {
    warnings.push({
      code: 'high-scan-volume',
      severity: 'low',
      message:
        'This passport has received an unusually high number of scans recently. This is an operational signal, not proof of counterfeiting.',
    });
  }

  if (sameClientRecentScans >= 20) {
    warnings.push({
      code: 'repeated-client-scan',
      severity: 'medium',
      message:
        'This device or network has scanned the same passport repeatedly. This is a warning signal only, not proof of a problem.',
    });
  }

  if ((recentScans || []).length === 0 && totalRecentScans === 0) {
    warnings.push({
      code: 'limited-scan-history',
      severity: 'info',
      message: 'Scan monitoring has limited history for this batch.',
    });
  }

  if (activeRecall) {
    warnings.push({
      code: 'active-recall',
      severity: 'high',
      message: `An active recall is associated with this batch: ${safeText(activeRecall.consumerMessage, 400)}`,
    });
  }

  return warnings;
};

module.exports = {
  BATCH_ID_PATTERN,
  VERIFICATION_STATES,
  RECALL_SEVERITIES,
  toPlain,
  safeText,
  normalizeWallet,
  isValidBatchId,
  toDate,
  buildFreshness,
  classifyTimelineType,
  buildVerification,
  buildTimeline,
  buildQuality,
  summarizeFeedback,
  buildPublicPassport,
  buildScanWarnings,
};
