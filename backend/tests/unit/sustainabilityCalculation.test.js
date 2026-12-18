const {
  computeAssessment,
  hashAssessment,
  buildPublicSustainability,
  convertQuantity,
  resolveActivityQuantity,
} = require('../../services/sustainabilityCalculationService');
const { buildAssessmentCsv, buildAssessmentPdf } = require('../../services/sustainabilityReportService');

const factor = (overrides = {}) => ({
  _id: 'factor-1',
  key: 'energy.grid',
  category: 'energy',
  label: 'Grid electricity',
  factorValueKgCo2ePerUnit: 0.5,
  activityUnit: 'kWh',
  source: 'Documented test source',
  verification: 'documented-source',
  version: 1,
  status: 'active',
  effectiveFrom: new Date('2020-01-01T00:00:00.000Z'),
  ...overrides,
});

const record = (overrides = {}) => ({
  _id: 'record-1',
  batchId: 'PHASE8-BATCH-001',
  category: 'energy',
  factorKey: 'energy.grid',
  quantity: 10,
  unit: 'kWh',
  dataOrigin: 'measured',
  occurredAt: new Date('2026-12-01T00:00:00.000Z'),
  ...overrides,
});

const batch = (overrides = {}) => ({
  batchId: 'PHASE8-BATCH-001',
  productName: 'Rice',
  quantity: 100,
  unit: 'kg',
  blockchainTxHash: '0x' + 'a'.repeat(64),
  statusHistory: [],
  ...overrides,
});

describe('sustainability calculation service', () => {
  test('computes emissions with documented unit conversion', () => {
    expect(convertQuantity(1000, 'kg', 'tonne').value).toBe(1);
    expect(convertQuantity(2000, 'Wh', 'kWh').value).toBe(2);
    expect(convertQuantity(1, 'kg', 'kWh').value).toBeNull();
  });

  test('computes a transport tonne-km record from distance and weight', () => {
    const transportFactor = factor({
      key: 'transport.truck',
      category: 'transport',
      activityUnit: 'tonne-km',
      factorValueKgCo2ePerUnit: 0.1,
    });
    const transportRecord = record({
      category: 'transport',
      factorKey: 'transport.truck',
      quantity: 0,
      unit: 'tonne-km',
      distanceKm: 100,
      weightKg: 1000,
      dataOrigin: 'measured',
    });

    const resolved = resolveActivityQuantity(transportRecord, transportFactor);
    expect(resolved.quantity).toBe(100);

    const assessment = computeAssessment({
      batch: batch(),
      records: [transportRecord],
      factors: [transportFactor],
    });

    expect(assessment.totals.kgCo2e).toBe(10);
    expect(assessment.breakdown).toEqual([
      { category: 'transport', emissionsKgCo2e: 10, recordCount: 1 },
    ]);
  });

  test('excludes unaccounted records and reports record-count coverage', () => {
    const assessment = computeAssessment({
      batch: batch(),
      records: [
        record({ _id: 'r1', quantity: 10 }),
        record({ _id: 'r2', factorKey: 'missing.factor' }),
      ],
      factors: [factor()],
    });

    expect(assessment.totals.kgCo2e).toBe(5);
    expect(assessment.coverage.recordCount).toBe(2);
    expect(assessment.coverage.accountedRecords).toBe(1);
    expect(assessment.coverage.unaccountedRecords).toBe(1);
    expect(assessment.coverage.percent).toBe(50);
    expect(assessment.warnings.join(' ')).toMatch(/could not be calculated/i);
  });

  test('does not claim a numeric result when no record can be calculated', () => {
    const assessment = computeAssessment({
      batch: batch(),
      records: [record({ factorKey: 'missing.factor' })],
      factors: [factor()],
    });

    expect(assessment.totals.kgCo2e).toBe(0);
    expect(assessment.coverage.accountedRecords).toBe(0);
    expect(assessment.recommendations.join(' ')).toMatch(/could not be calculated|coverage/i);
    expect(assessment.blockchain.anchored).toBe(false);
  });

  test('weights data quality by origin without claiming certification', () => {
    const assessment = computeAssessment({
      batch: batch(),
      records: [
        record({ _id: 'r1', dataOrigin: 'measured' }),
        record({ _id: 'r2', dataOrigin: 'self-reported' }),
      ],
      factors: [factor()],
    });

    expect(assessment.dataQuality.score).toBe(62.5);
    expect(assessment.dataQuality.confidence).toBe('medium');
    expect(assessment.dataQuality.originBreakdown).toMatchObject({ measured: 1, 'self-reported': 1 });
    expect(assessment.disclaimers.join(' ')).toMatch(/not a certification/i);
  });

  test('produces a stable hash regardless of key ordering', () => {
    const left = { b: 2, a: [1, { y: 2, x: 1 }] };
    const right = { a: [1, { x: 1, y: 2 }], b: 2 };
    expect(hashAssessment(left)).toBe(hashAssessment(right));
    expect(hashAssessment(left)).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe('public sustainability projection', () => {
  const finalAssessment = () =>
    computeAssessment({
      batch: batch(),
      records: [record({ dataOrigin: 'measured' }), record({ _id: 'r2', factorKey: 'missing.factor' })],
      factors: [factor()],
    });

  test('is unavailable when no assessment exists', () => {
    expect(buildPublicSustainability(null)).toMatchObject({
      available: false,
      status: 'no-assessment',
    });
    expect(buildPublicSustainability(null).message).toMatch(/no environmental score/i);
  });

  test('is unavailable when the assessment is not final', () => {
    const projection = buildPublicSustainability({ ...finalAssessment(), status: 'draft' });
    expect(projection.available).toBe(false);
    expect(projection.status).toBe('not-final');
  });

  test('exposes finalized totals but never leaks record identifiers', () => {
    const projection = buildPublicSustainability({ ...finalAssessment(), status: 'final' });

    expect(projection.available).toBe(true);
    expect(projection.totals.unit).toBe('kg CO2e');
    expect(projection.blockchain.anchored).toBe(false);
    expect(projection.blockchain.message).toMatch(/off-chain only/i);
    expect(projection.blockchain.note).toMatch(/not independent verification of the environmental claim/i);
    expect(JSON.stringify(projection)).not.toContain('record-1');
    expect(JSON.stringify(projection)).not.toContain('r2');
    expect(projection.coverage.unaccounted).toBeUndefined();
  });
});

describe('sustainability report service', () => {
  test('renders CSV and PDF buffers from an assessment', () => {
    const assessment = {
      ...computeAssessment({ batch: batch(), records: [record()], factors: [factor()] }),
      version: 1,
      status: 'final',
    };
    const csv = buildAssessmentCsv(assessment, batch());
    expect(csv).toMatch(/totalKgCo2e/);
    expect(csv).toMatch(/assessmentHash/);

    const pdf = buildAssessmentPdf(assessment, batch());
    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.slice(0, 5).toString()).toBe('%PDF-');
  });
});
