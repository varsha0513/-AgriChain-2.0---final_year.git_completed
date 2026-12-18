const { stableStringify, sha256Hex } = require('../utils/canonicalJson');
const { CANONICALIZATION_VERSION } = require('./evidenceRegistryService');

const toPlain = (value) => {
  if (!value) return value;
  return typeof value.toObject === 'function' ? value.toObject() : value;
};

const sortedBy = (items, selector) =>
  [...(items || [])].sort((left, right) => {
    const a = selector(left);
    const b = selector(right);
    return String(a).localeCompare(String(b));
  });

const buildSustainabilityPayload = (assessmentLike) => {
  const assessment = toPlain(assessmentLike) || {};
  if (assessment.status !== 'final') {
    throw new Error('Only finalized sustainability assessments can be anchored');
  }
  if (!assessment._id) {
    throw new Error('A persisted sustainability assessment is required');
  }
  if (!assessment.batchId) {
    throw new Error('The sustainability assessment is missing its batch reference');
  }

  const payload = {
    schema: 'agrichain.sustainability-assessment.v1',
    canonicalizationVersion: CANONICALIZATION_VERSION,
    assessmentId: String(assessment._id),
    batchId: String(assessment.batchId),
    assessmentVersion: Number(assessment.version),
    methodologyVersion: String(assessment.methodologyVersion || ''),
    boundary: {
      label: String(assessment.boundary?.label || ''),
      description: String(assessment.boundary?.description || ''),
      excluded: [...(assessment.boundary?.excluded || [])],
    },
    inputRecordIds: sortedBy(assessment.inputRecordIds, (id) => String(id)).map((id) => String(id)),
    factorSnapshot: sortedBy(
      assessment.factorSnapshot,
      (factor) => `${String(factor.key)}@${Number(factor.version)}`
    ).map((factor) => ({
      key: String(factor.key || ''),
      version: Number(factor.version) || 0,
      category: String(factor.category || ''),
      label: String(factor.label || ''),
      activityUnit: String(factor.activityUnit || ''),
      factorValueKgCo2ePerUnit: Number(factor.factorValueKgCo2ePerUnit) || 0,
      source: String(factor.source || ''),
      verification: String(factor.verification || ''),
    })),
    breakdown: sortedBy(assessment.breakdown, (entry) => String(entry.category)).map((entry) => ({
      category: String(entry.category || ''),
      emissionsKgCo2e: Number(entry.emissionsKgCo2e) || 0,
      recordCount: Number(entry.recordCount) || 0,
    })),
    totals: {
      kgCo2e: Number(assessment.totals?.kgCo2e) || 0,
      tCo2e: Number(assessment.totals?.tCo2e) || 0,
    },
    intensity: {
      value: assessment.intensity?.value ?? null,
      unit: String(assessment.intensity?.unit || ''),
    },
    coverage: {
      recordCount: Number(assessment.coverage?.recordCount) || 0,
      accountedRecords: Number(assessment.coverage?.accountedRecords) || 0,
      unaccountedRecords: Number(assessment.coverage?.unaccountedRecords) || 0,
      percent: Number(assessment.coverage?.percent) || 0,
      basis: String(assessment.coverage?.basis || ''),
      unaccounted: sortedBy(
        assessment.coverage?.unaccounted,
        (entry) => `${String(entry.recordId || '')}|${String(entry.reason || '')}`
      ).map((entry) => ({
        recordId: String(entry.recordId || ''),
        reason: String(entry.reason || ''),
      })),
    },
    dataQuality: {
      score: Number(assessment.dataQuality?.score) || 0,
      confidence: String(assessment.dataQuality?.confidence || 'low'),
      originBreakdown: assessment.dataQuality?.originBreakdown || {},
      weightsApplied: assessment.dataQuality?.weightsApplied || {},
    },
    recommendations: [...(assessment.recommendations || [])].map(String),
    disclaimers: [...(assessment.disclaimers || [])].map(String),
    warnings: [...(assessment.warnings || [])].map(String),
  };

  const canonicalJson = stableStringify(payload);
  return {
    category: 'sustainability-assessment',
    payload,
    canonicalJson,
    digest: sha256Hex(canonicalJson),
    digestAlgorithm: 'sha256',
    canonicalizationVersion: CANONICALIZATION_VERSION,
    summary: {
      assessmentId: String(assessment._id),
      batchId: String(assessment.batchId),
      assessmentVersion: Number(assessment.version),
      methodologyVersion: String(assessment.methodologyVersion || ''),
      totals: payload.totals,
      coveragePercent: payload.coverage.percent,
      dataQualityScore: payload.dataQuality.score,
    },
  };
};

const buildQualityDocumentPayload = (documentLike) => {
  const document = toPlain(documentLike) || {};
  if (!document._id) {
    throw new Error('A persisted quality document is required');
  }
  if (!document.digest && !document.documentHash) {
    throw new Error('The quality document has no digest to anchor');
  }

  const payload = {
    schema: 'agrichain.quality-document.v1',
    canonicalizationVersion: CANONICALIZATION_VERSION,
    documentId: String(document._id),
    batchId: String(document.batchId || ''),
    documentType: String(document.documentType || 'other'),
    cid: String(document.ipfsHash || ''),
    digest: String(document.documentHash || document.digest || '').toLowerCase(),
    digestAlgorithm: String(document.digestAlgorithm || 'sha256').toLowerCase(),
    fileSize: Number(document.fileSize) || 0,
    mimeType: String(document.mimeType || ''),
    recordedAt: document.recordedAt
      ? new Date(document.recordedAt).toISOString()
      : document.createdAt
        ? new Date(document.createdAt).toISOString()
        : null,
  };

  const canonicalJson = stableStringify(payload);
  return {
    category: 'other-agricultural-evidence',
    payload,
    canonicalJson,
    digest: sha256Hex(canonicalJson),
    digestAlgorithm: 'sha256',
    canonicalizationVersion: CANONICALIZATION_VERSION,
    summary: {
      documentId: String(document._id),
      batchId: String(document.batchId || ''),
      documentType: String(document.documentType || 'other'),
    },
  };
};

const verifySustainabilityPayload = (assessmentLike, expectedDigest) => {
  const built = buildSustainabilityPayload(assessmentLike);
  return {
    ...built,
    matches: String(expectedDigest || '').toLowerCase().replace(/^0x/, '') === built.digest,
  };
};

module.exports = {
  buildSustainabilityPayload,
  buildQualityDocumentPayload,
  verifySustainabilityPayload,
};
