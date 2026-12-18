const {
  EVIDENCE_CATEGORIES,
  CANONICALIZATION_VERSION,
  EvidenceRegistryError,
  normalizeCategory,
  normalizeDigest,
  normalizeVersion,
  normalizeEvidenceId,
  computeEvidenceId,
  computeReasonHash,
  buildRegistrationPayload,
} = require('../../services/evidenceRegistryService');
const {
  buildSustainabilityPayload,
  buildQualityDocumentPayload,
  verifySustainabilityPayload,
} = require('../../services/evidenceDigestService');

const DIGEST = `0x${'ab'.repeat(32)}`;

const assessment = (overrides = {}) => ({
  _id: 'assessment-1',
  batchId: 'BATCH-1',
  status: 'final',
  version: 1,
  methodologyVersion: '1.0.0',
  boundary: { label: 'Operational', description: 'Record-based', excluded: ['transport', 'storage'] },
  inputRecordIds: ['record-2', 'record-1'],
  factorSnapshot: [
    { key: 'diesel', version: 1, category: 'fuel', factorValueKgCo2ePerUnit: 2.68, source: 'DEFRA' },
    { key: 'electricity', version: 1, category: 'energy', factorValueKgCo2ePerUnit: 0.5, source: 'CEA' },
  ],
  breakdown: [
    { category: 'fuel', emissionsKgCo2e: 10, recordCount: 1 },
    { category: 'energy', emissionsKgCo2e: 5, recordCount: 1 },
  ],
  totals: { kgCo2e: 15, tCo2e: 0.015 },
  intensity: { value: 0.5, unit: 'kgCO2e/kg' },
  coverage: {
    recordCount: 3,
    accountedRecords: 2,
    unaccountedRecords: 1,
    percent: 66.7,
    basis: 'records',
    unaccounted: [
      { recordId: 'record-3', category: 'energy', reason: 'missing factor' },
    ],
  },
  dataQuality: {
    score: 80,
    confidence: 'medium',
    originBreakdown: { measured: 2 },
    weightsApplied: { measured: 1 },
  },
  recommendations: ['Attach transport invoices'],
  disclaimers: ['Partial cradle-to-gate'],
  warnings: ['One record excluded'],
  farmer: { email: 'private@example.com', walletAddress: '0xsecret' },
  gps: { latitude: 12.3, longitude: 45.6 },
  ...overrides,
});

describe('Evidence registry normalization', () => {
  test('exposes the supported evidence categories', () => {
    expect(EVIDENCE_CATEGORIES).toContain('sustainability-assessment');
    expect(EVIDENCE_CATEGORIES).toContain('other-agricultural-evidence');
    expect(CANONICALIZATION_VERSION).toBe(1);
  });

  test('normalizes supported categories and rejects unknown values', () => {
    expect(normalizeCategory('Sustainability-Assessment')).toBe('sustainability-assessment');
    expect(() => normalizeCategory('random-category')).toThrow(EvidenceRegistryError);
    expect(() => normalizeCategory('')).toThrow(/Unsupported evidence category/);
  });

  test('normalizes sha256 digests and rejects malformed values', () => {
    const normalized = normalizeDigest(DIGEST.toUpperCase().replace('0X', '0x'));
    expect(normalized.digest).toBe(DIGEST);
    expect(normalized.raw).toBe('ab'.repeat(32));
    expect(normalized.algorithmId).toBe(1);
    expect(() => normalizeDigest('0x1234')).toThrow(/64-character/);
    expect(() => normalizeDigest(DIGEST, 'md5')).toThrow(/Only sha256/);
  });

  test('normalizes versions and evidence identifiers', () => {
    expect(normalizeVersion('3')).toBe(3);
    expect(() => normalizeVersion(0)).toThrow(/version must be a positive integer/);
    expect(normalizeEvidenceId(DIGEST.toUpperCase().replace('0X', '0x'))).toBe(DIGEST);
    expect(() => normalizeEvidenceId('0x1234')).toThrow(/32-byte hex/);
  });

  test('computes deterministic evidence IDs with explicit versioning', () => {
    const base = {
      batchId: 'BATCH-1',
      category: 'sustainability-assessment',
      digest: DIGEST,
      version: 1,
    };
    expect(computeEvidenceId(base)).toBe(computeEvidenceId({ ...base }));
    expect(computeEvidenceId(base)).toMatch(/^0x[0-9a-f]{64}$/);
    expect(computeEvidenceId({ ...base, version: 2 })).not.toBe(computeEvidenceId(base));
    expect(computeEvidenceId({ ...base, batchId: 'BATCH-2' })).not.toBe(computeEvidenceId(base));
    expect(computeEvidenceId({ ...base, digest: `0x${'cd'.repeat(32)}` })).not.toBe(
      computeEvidenceId(base)
    );
  });

  test('hashes revocation reasons deterministically and rejects empty reasons', () => {
    expect(computeReasonHash('mistake')).toBe(computeReasonHash('mistake'));
    expect(computeReasonHash('mistake')).toMatch(/^0x[0-9a-f]{64}$/);
    expect(() => computeReasonHash('   ')).toThrow(/revocation reason is required/);
  });

  test('builds a digest-only registration payload without RPC access', () => {
    const payload = buildRegistrationPayload({
      batchId: 'BATCH-1',
      category: 'sustainability-assessment',
      digest: DIGEST,
      cid: 'QmExample',
      version: 1,
    });
    expect(payload.digest).toBe(DIGEST);
    expect(payload.batchRef).toMatch(/^0x[0-9a-f]{64}$/);
    expect(payload.categoryHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(payload.cidHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(payload.args).toHaveLength(9);
    expect(payload.functionName).toBe('registerEvidence');
    expect(Object.keys(payload)).not.toContain('farmerEmail');
  });
});

describe('Evidence digest payloads', () => {
  test('builds a stable sustainability digest with no personal or GPS data', () => {
    const first = buildSustainabilityPayload(assessment());
    const second = buildSustainabilityPayload(
      assessment({
        inputRecordIds: ['record-1', 'record-2'],
        factorSnapshot: [...assessment().factorSnapshot].reverse(),
        breakdown: [...assessment().breakdown].reverse(),
      })
    );

    expect(first.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(second.digest).toBe(first.digest);
    expect(first.payload.schema).toBe('agrichain.sustainability-assessment.v1');
    expect(first.payload.inputRecordIds).toEqual(['record-1', 'record-2']);
    expect(first.payload.coverage.unaccounted).toEqual([
      { recordId: 'record-3', reason: 'missing factor' },
    ]);

    const serialized = JSON.stringify(first.payload);
    expect(serialized).not.toContain('private@example.com');
    expect(serialized).not.toContain('0xsecret');
    expect(serialized).not.toContain('latitude');
    expect(serialized).not.toContain('longitude');
    expect(serialized).not.toContain('blockchain');
  });

  test('stringifies record identifiers so database and JSON inputs match', () => {
    const stringIds = buildSustainabilityPayload(assessment());
    const objectIds = buildSustainabilityPayload(
      assessment({
        inputRecordIds: [
          { toString: () => 'record-2', toJSON: () => 'record-2' },
          { toString: () => 'record-1', toJSON: () => 'record-1' },
        ],
      })
    );
    expect(objectIds.digest).toBe(stringIds.digest);
    expect(objectIds.payload.inputRecordIds).toEqual(['record-1', 'record-2']);
  });

  test('rejects non-final assessments and missing identifiers', () => {
    expect(() => buildSustainabilityPayload(assessment({ status: 'draft' }))).toThrow(
      /Only finalized/
    );
    expect(() => buildSustainabilityPayload(assessment({ _id: null }))).toThrow(
      /persisted sustainability assessment/
    );
    expect(() => buildSustainabilityPayload(assessment({ batchId: '' }))).toThrow(
      /missing its batch reference/
    );
  });

  test('verifies sustainability digests with or without a 0x prefix', () => {
    const built = buildSustainabilityPayload(assessment());
    expect(verifySustainabilityPayload(assessment(), built.digest).matches).toBe(true);
    expect(verifySustainabilityPayload(assessment(), `0x${built.digest}`).matches).toBe(true);
    expect(verifySustainabilityPayload(assessment(), `0x${'00'.repeat(32)}`).matches).toBe(false);
  });

  test('builds a stable quality document digest without exposing file contents', () => {
    const document = {
      _id: 'document-1',
      batchId: 'BATCH-1',
      documentType: 'lab-report',
      ipfsHash: 'QmExample',
      documentHash: DIGEST.replace('0x', ''),
      digestAlgorithm: 'sha256',
      fileSize: 128,
      mimeType: 'text/plain',
      recordedAt: '2026-01-01T00:00:00.000Z',
      fileContent: 'private file contents',
      uploadedBy: 'private@example.com',
    };
    const built = buildQualityDocumentPayload(document);
    expect(built.category).toBe('other-agricultural-evidence');
    expect(built.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(built.payload.schema).toBe('agrichain.quality-document.v1');
    expect(built.payload.digest).toBe('ab'.repeat(32));
    expect(built.payload.recordedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(JSON.stringify(built.payload)).not.toContain('private file contents');
    expect(JSON.stringify(built.payload)).not.toContain('private@example.com');
  });

  test('rejects quality documents without identity or digest', () => {
    expect(() => buildQualityDocumentPayload({})).toThrow(/persisted quality document/);
    expect(() =>
      buildQualityDocumentPayload({ _id: 'document-1', batchId: 'BATCH-1' })
    ).toThrow(/no digest to anchor/);
  });
});
