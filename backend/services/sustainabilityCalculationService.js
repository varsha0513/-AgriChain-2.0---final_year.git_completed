const crypto = require('crypto');
const { isRealTxHash } = require('../utils/provenance');

const METHODOLOGY_VERSION = '1.0.0';

const RESULT_UNIT = 'kg CO2e';

const DATA_ORIGIN_WEIGHTS = {
  measured: 1,
  'independently-verified': 1,
  estimated: 0.5,
  'self-reported': 0.25,
};

const METHODOLOGY = {
  version: METHODOLOGY_VERSION,
  resultUnit: RESULT_UNIT,
  formula:
    'emissions_kgCO2e = activity_quantity_in_factor_unit x emission_factor_value_kgCO2e_per_unit',
  transportFormula:
    'transport tonne-km = (weight_kg / 1000) x distance_km, then tonne-km x transport factor',
  activityUnitNote:
    'Emission factors are defined per activity unit. A record is only calculated when its unit is the factor unit or can be converted using the documented unit table.',
  boundary: {
    label: 'Record-based operational estimate (partial cradle-to-gate)',
    description:
      'Totals are calculated only from sustainability records attached to this batch. They are not a complete life-cycle assessment.',
    excluded: [
      'Land-use change and soil carbon dynamics',
      'On-farm production emissions that were not recorded',
      'Full life-cycle stages without submitted records',
      'Water scarcity or local water-stress weighting',
      'Social, biodiversity, and economic impacts',
      'Independent third-party certification',
    ],
  },
  dataQualityWeights: DATA_ORIGIN_WEIGHTS,
  coverageBasis: 'record-count',
  disclaimer:
    'These figures are calculated from self-reported, estimated, measured, or independently verified records supplied by platform users. They are not a certification, not a full life-cycle assessment, and not a guarantee of environmental performance.',
};

const UNIT_TABLE = {
  kg: { dimension: 'mass', toBase: 1 },
  kilogram: { dimension: 'mass', toBase: 1 },
  g: { dimension: 'mass', toBase: 0.001 },
  gram: { dimension: 'mass', toBase: 0.001 },
  tonne: { dimension: 'mass', toBase: 1000 },
  ton: { dimension: 'mass', toBase: 1000 },
  t: { dimension: 'mass', toBase: 1000 },
  mt: { dimension: 'mass', toBase: 1000 },
  l: { dimension: 'volume', toBase: 1 },
  liter: { dimension: 'volume', toBase: 1 },
  litre: { dimension: 'volume', toBase: 1 },
  litre_plain: { dimension: 'volume', toBase: 1 },
  ml: { dimension: 'volume', toBase: 0.001 },
  m3: { dimension: 'volume', toBase: 1000 },
  kwh: { dimension: 'energy', toBase: 1 },
  wh: { dimension: 'energy', toBase: 0.001 },
  mwh: { dimension: 'energy', toBase: 1000 },
  km: { dimension: 'distance', toBase: 1 },
  m: { dimension: 'distance', toBase: 0.001 },
  mile: { dimension: 'distance', toBase: 1.60934 },
  mi: { dimension: 'distance', toBase: 1.60934 },
  piece: { dimension: 'count', toBase: 1 },
  pieces: { dimension: 'count', toBase: 1 },
  unit: { dimension: 'count', toBase: 1 },
  units: { dimension: 'count', toBase: 1 },
  'tonne-km': { dimension: 'transport-work', toBase: 1 },
  't-km': { dimension: 'transport-work', toBase: 1 },
  tkm: { dimension: 'transport-work', toBase: 1 },
};

const normalizeUnit = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, '-');

const round = (value, decimals = 6) => {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const toPlain = (value) => {
  if (!value) return value;
  return typeof value.toObject === 'function' ? value.toObject() : value;
};

const convertQuantity = (quantity, fromUnit, toUnit) => {
  const from = UNIT_TABLE[normalizeUnit(fromUnit)];
  const to = UNIT_TABLE[normalizeUnit(toUnit)];
  if (!from || !to) {
    return { value: null, reason: `unsupported unit conversion ${fromUnit} -> ${toUnit}` };
  }
  if (from.dimension !== to.dimension) {
    return { value: null, reason: `incompatible units ${fromUnit} -> ${toUnit}` };
  }
  return { value: (quantity * from.toBase) / to.toBase, reason: '' };
};

const resolveActivityQuantity = (record, factor) => {
  const factorUnit = normalizeUnit(factor.activityUnit);
  if (factorUnit === 'tonne-km' || factorUnit === 't-km' || factorUnit === 'tkm') {
    const distanceKm = Number(record.distanceKm);
    const weightKg = Number(record.weightKg);
    if (!Number.isFinite(distanceKm) || !Number.isFinite(weightKg) || distanceKm <= 0 || weightKg <= 0) {
      return { quantity: null, reason: 'transport record requires positive distanceKm and weightKg' };
    }
    return { quantity: (weightKg / 1000) * distanceKm, reason: '' };
  }

  const quantity = Number(record.quantity);
  if (!Number.isFinite(quantity) || quantity < 0) {
    return { quantity: null, reason: 'activity quantity is missing or invalid' };
  }
  const converted = convertQuantity(quantity, record.unit, factor.activityUnit);
  if (converted.value === null) {
    return { quantity: null, reason: converted.reason };
  }
  return { quantity: converted.value, reason: '' };
};

const selectFactor = (record, factorList) => {
  const key = String(record.factorKey || '').trim();
  const candidates = factorList.filter((factor) => factor.key === key);
  if (candidates.length === 0) {
    return { factor: null, reason: `no emission factor found for key "${key}"` };
  }

  const active = candidates.filter((factor) => factor.status === 'active');
  if (active.length === 0) {
    return { factor: null, reason: `emission factor "${key}" is retired or inactive` };
  }

  const occurredAt = record.occurredAt ? new Date(record.occurredAt).getTime() : Date.now();
  const effective = active
    .filter((factor) => {
      const from = factor.effectiveFrom ? new Date(factor.effectiveFrom).getTime() : -Infinity;
      const to = factor.effectiveTo ? new Date(factor.effectiveTo).getTime() : Infinity;
      return occurredAt >= from && occurredAt <= to;
    })
    .sort((a, b) => b.version - a.version);

  if (effective.length === 0) {
    return { factor: null, reason: `emission factor "${key}" is not effective for the record date` };
  }

  return { factor: effective[0], reason: '' };
};

const buildRecommendations = ({ breakdown, coverage, dataQuality, recordCount }) => {
  const recommendations = [];

  if (recordCount === 0) {
    recommendations.push(
      'No sustainability records have been submitted for this batch yet. Add activity records before drawing environmental conclusions.'
    );
    return recommendations;
  }

  const ranked = [...breakdown].filter((entry) => entry.recordCount > 0).sort((a, b) => b.emissionsKgCo2e - a.emissionsKgCo2e);
  const top = ranked[0];

  if (top && top.emissionsKgCo2e > 0) {
    const categoryLabel = top.category.replace(/-/g, ' ');
    const messages = {
      transport: 'Transport is the largest recorded contributor. Consolidating loads or using lower-emission vehicles may help.',
      energy: 'Energy use is the largest recorded contributor. Reviewing high-consumption equipment or energy sources may help.',
      packaging: 'Packaging is the largest recorded contributor. Reducing material weight or choosing lower-impact materials may help.',
      waste: 'Waste handling is the largest recorded contributor. Improving sorting or reducing losses may help.',
      water: 'Water use is the largest recorded contributor. Reviewing irrigation efficiency or reuse may help.',
      fertilizer: 'Fertilizer inputs are the largest recorded contributor. Discussing application rates with an agronomist may help.',
      processing: 'Processing emissions are the largest recorded contributor. Reviewing process energy and throughput may help.',
      other: 'Miscellaneous inputs are the largest recorded contributor. Reviewing the underlying records may help.',
    };
    recommendations.push(messages[top.category] || messages.other);
  }

  if (coverage.unaccountedRecords > 0) {
    recommendations.push(
      `${coverage.unaccountedRecords} record(s) could not be calculated because of missing, retired, or unit-incompatible factors. Review these records so the estimate is more complete.`
    );
  }

  if (coverage.percent < 100) {
    recommendations.push(
      `Data coverage is ${coverage.percent}% of submitted records. Coverage measures calculated records, not full environmental completeness.`
    );
  }

  if (dataQuality.confidence === 'low') {
    recommendations.push(
      'Most inputs are self-reported or estimated. Adding measured or independently verified evidence would improve data quality.'
    );
  }

  return recommendations;
};

const buildDisclaimers = (coverage) => {
  const disclaimers = [
    METHODOLOGY.disclaimer,
    `Calculation boundary: ${METHODOLOGY.boundary.label}. ${METHODOLOGY.boundary.description}`,
    'An on-chain hash, even if present, proves that data was recorded, not that the environmental claim is independently true.',
  ];
  if (coverage.recordCount === 0) {
    disclaimers.push('No activity records were available, so no emissions total could be calculated.');
  }
  return disclaimers;
};

const buildBlockchainEvidence = (batch) => {
  const plain = toPlain(batch) || {};
  const hashes = [
    plain.blockchainTxHash,
    plain.blockchain && plain.blockchain.registrationTxHash,
    ...(plain.statusHistory || []).map((entry) => entry.blockchainHash),
  ]
    .filter(isRealTxHash)
    .map((hash) => String(hash).trim());
  const unique = Array.from(new Set(hashes)).slice(0, 10);

  return {
    anchored: false,
    status: 'not-anchored',
    message:
      'This sustainability assessment is stored off-chain only until its digest is explicitly anchored by an authorized issuer. Anchoring is optional.',
    relatedBatchTxHashes: unique,
    note:
      'Related supply-chain transaction hashes are listed for transparency only. They record supply-chain events, not independent verification of the environmental claim.',
  };
};

const computeAssessment = ({ batch, records = [], factors = [], computedAt = new Date() }) => {
  const factorList = (factors || []).map(toPlain).filter(Boolean);
  const recordList = (records || []).map(toPlain).filter(Boolean);

  const breakdownMap = new Map();
  const unaccounted = [];
  const originBreakdown = { measured: 0, estimated: 0, 'self-reported': 0, 'independently-verified': 0 };
  const usedFactors = new Map();
  let totalKg = 0;
  let accountedRecords = 0;

  recordList.forEach((record) => {
    const { factor, reason } = selectFactor(record, factorList);
    if (!factor) {
      unaccounted.push({ recordId: String(record._id || ''), category: record.category, reason });
      return;
    }

    const { quantity, reason: quantityReason } = resolveActivityQuantity(record, factor);
    if (quantity === null) {
      unaccounted.push({ recordId: String(record._id || ''), category: record.category, reason: quantityReason });
      return;
    }

    const emissions = quantity * Number(factor.factorValueKgCo2ePerUnit || 0);
    const category = factor.category || record.category || 'other';
    const existing = breakdownMap.get(category) || { category, emissionsKgCo2e: 0, recordCount: 0 };
    existing.emissionsKgCo2e += emissions;
    existing.recordCount += 1;
    breakdownMap.set(category, existing);

    totalKg += emissions;
    accountedRecords += 1;

    const origin = originBreakdown[record.dataOrigin] === undefined ? null : record.dataOrigin;
    if (origin) originBreakdown[origin] += 1;

    usedFactors.set(`${factor.key}@${factor.version}`, {
      key: factor.key,
      version: factor.version,
      category: factor.category,
      label: factor.label,
      activityUnit: factor.activityUnit,
      factorValueKgCo2ePerUnit: Number(factor.factorValueKgCo2ePerUnit),
      source: factor.source,
      verification: factor.verification,
    });
  });

  const breakdown = Array.from(breakdownMap.values())
    .map((entry) => ({
      category: entry.category,
      emissionsKgCo2e: round(entry.emissionsKgCo2e, 4),
      recordCount: entry.recordCount,
    }))
    .sort((a, b) => b.emissionsKgCo2e - a.emissionsKgCo2e);

  const recordCount = recordList.length;
  const unaccountedRecords = unaccounted.length;
  const coveragePercent = recordCount > 0 ? round((accountedRecords / recordCount) * 100, 2) : 0;

  let weightedSum = 0;
  let weightTotal = 0;
  Object.entries(originBreakdown).forEach(([origin, count]) => {
    const weight = DATA_ORIGIN_WEIGHTS[origin] || 0;
    weightedSum += count * weight;
    weightTotal += count;
  });
  const qualityScore = weightTotal > 0 ? round((weightedSum / weightTotal) * 100, 2) : 0;
  const confidence = qualityScore >= 80 ? 'high' : qualityScore >= 50 ? 'medium' : 'low';

  const batchPlain = toPlain(batch) || {};
  const batchQuantity = Number(batchPlain.quantity);
  const intensityValue =
    Number.isFinite(batchQuantity) && batchQuantity > 0 && accountedRecords > 0
      ? round(totalKg / batchQuantity, 4)
      : null;

  const coverage = {
    recordCount,
    accountedRecords,
    unaccountedRecords,
    percent: coveragePercent,
    basis: METHODOLOGY.coverageBasis,
    unaccounted,
  };

  const dataQuality = {
    score: qualityScore,
    confidence,
    originBreakdown,
    weightsApplied: DATA_ORIGIN_WEIGHTS,
  };

  const assessment = {
    batchId: String(batchPlain.batchId || ''),
    methodologyVersion: METHODOLOGY_VERSION,
    boundary: METHODOLOGY.boundary,
    inputRecordIds: recordList.map((record) => record._id).filter(Boolean),
    factorSnapshot: Array.from(usedFactors.values()),
    breakdown,
    totals: {
      kgCo2e: round(totalKg, 4),
      tCo2e: round(totalKg / 1000, 6),
    },
    intensity: {
      value: intensityValue,
      unit:
        intensityValue !== null
          ? `${RESULT_UNIT} per ${batchPlain.unit || 'unit'}`
          : '',
    },
    coverage,
    dataQuality,
    recommendations: buildRecommendations({ breakdown, coverage, dataQuality, recordCount }),
    disclaimers: buildDisclaimers(coverage),
    warnings: [],
    blockchain: buildBlockchainEvidence(batchPlain),
    computedAt,
  };

  if (unaccountedRecords > 0) {
    assessment.warnings.push(
      `${unaccountedRecords} record(s) could not be calculated and are excluded from the totals.`
    );
  }
  assessment.warnings.push(
    'Totals reflect submitted records only and are not a complete life-cycle assessment.'
  );

  assessment.assessmentHash = hashAssessment({
    batchId: assessment.batchId,
    methodologyVersion: assessment.methodologyVersion,
    factorSnapshot: assessment.factorSnapshot,
    breakdown: assessment.breakdown,
    totals: assessment.totals,
    coverage: assessment.coverage,
    dataQuality: assessment.dataQuality,
  });

  return assessment;
};

const stableStringify = (value) => {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
};

const hashAssessment = (payload) =>
  crypto.createHash('sha256').update(stableStringify(payload)).digest('hex');

const buildPublicSustainability = (assessmentLike) => {
  if (!assessmentLike) {
    return {
      available: false,
      status: 'no-assessment',
      message:
        'No finalized sustainability assessment is available for this batch. No environmental score is being claimed.',
      disclaimer: METHODOLOGY.disclaimer,
    };
  }

  const assessment = toPlain(assessmentLike);
  if (assessment.status !== 'final') {
    return {
      available: false,
      status: 'not-final',
      message:
        'A sustainability assessment exists for this batch but has not been finalized. No environmental score is being claimed.',
      disclaimer: METHODOLOGY.disclaimer,
    };
  }

  return {
    available: true,
    status: 'available',
    methodologyVersion: assessment.methodologyVersion,
    boundary: {
      label: assessment.boundary?.label || METHODOLOGY.boundary.label,
      description: assessment.boundary?.description || METHODOLOGY.boundary.description,
      excluded: assessment.boundary?.excluded || METHODOLOGY.boundary.excluded,
    },
    totals: {
      kgCo2e: Number(assessment.totals?.kgCo2e) || 0,
      tCo2e: Number(assessment.totals?.tCo2e) || 0,
      unit: RESULT_UNIT,
    },
    intensity: {
      value: assessment.intensity?.value ?? null,
      unit: assessment.intensity?.unit || '',
    },
    breakdown: (assessment.breakdown || []).map((entry) => ({
      category: entry.category,
      emissionsKgCo2e: Number(entry.emissionsKgCo2e) || 0,
      recordCount: Number(entry.recordCount) || 0,
    })),
    coverage: {
      recordCount: Number(assessment.coverage?.recordCount) || 0,
      accountedRecords: Number(assessment.coverage?.accountedRecords) || 0,
      unaccountedRecords: Number(assessment.coverage?.unaccountedRecords) || 0,
      percent: Number(assessment.coverage?.percent) || 0,
      basis: assessment.coverage?.basis || METHODOLOGY.coverageBasis,
    },
    dataQuality: {
      score: Number(assessment.dataQuality?.score) || 0,
      confidence: assessment.dataQuality?.confidence || 'low',
      originBreakdown: assessment.dataQuality?.originBreakdown || {},
    },
    recommendations: assessment.recommendations || [],
    disclaimers: assessment.disclaimers || [METHODOLOGY.disclaimer],
    computedAt: assessment.computedAt ? new Date(assessment.computedAt).toISOString() : null,
    assessmentHash: assessment.assessmentHash || '',
    blockchain: {
      anchored: Boolean(assessment.blockchain?.anchored),
      status: assessment.blockchain?.status || 'not-anchored',
      message:
        assessment.blockchain?.message ||
        'This sustainability assessment is stored off-chain only. It is not anchored on-chain in this release.',
      note:
        assessment.blockchain?.note ||
        'An on-chain hash would prove data was recorded, not independent verification of the environmental claim.',
      relatedBatchTxHashes: assessment.blockchain?.relatedBatchTxHashes || [],
      evidenceId: assessment.blockchain?.evidenceId || '',
      txHash: assessment.blockchain?.txHash || '',
      chainId: assessment.blockchain?.chainId || '',
      contractAddress: assessment.blockchain?.contractAddress || '',
      digest: assessment.blockchain?.digest || '',
      digestAlgorithm: assessment.blockchain?.digestAlgorithm || '',
      canonicalizationVersion: assessment.blockchain?.canonicalizationVersion ?? null,
      evidenceVersion: assessment.blockchain?.evidenceVersion ?? null,
      issuer: assessment.blockchain?.issuer || '',
      registeredAt: assessment.blockchain?.registeredAt
        ? new Date(assessment.blockchain.registeredAt).toISOString()
        : null,
      verificationState: assessment.blockchain?.verificationState || '',
      verifiedAt: assessment.blockchain?.verifiedAt
        ? new Date(assessment.blockchain.verifiedAt).toISOString()
        : null,
    },
    disclaimer: METHODOLOGY.disclaimer,
  };
};

module.exports = {
  METHODOLOGY_VERSION,
  METHODOLOGY,
  RESULT_UNIT,
  DATA_ORIGIN_WEIGHTS,
  UNIT_TABLE,
  normalizeUnit,
  convertQuantity,
  resolveActivityQuantity,
  selectFactor,
  computeAssessment,
  hashAssessment,
  stableStringify,
  buildPublicSustainability,
};
