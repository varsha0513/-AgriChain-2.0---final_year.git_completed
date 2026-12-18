const {
  isValidBatchId,
  buildFreshness,
  buildVerification,
  buildTimeline,
  buildQuality,
  summarizeFeedback,
  buildPublicPassport,
  buildScanWarnings,
} = require('../../services/passportService');

const REAL_HASH = `0x${'a'.repeat(64)}`;
const OWNER_WALLET = '0x1111111111111111111111111111111111111111';
const OTHER_WALLET = '0x2222222222222222222222222222222222222222';

const verifiedChain = (overrides = {}) => ({
  available: true,
  exists: true,
  contractAddress: '0x3333333333333333333333333333333333333333',
  chainId: '31337',
  data: {
    batchId: 'BATCH-P7-TEST',
    ipfsHash: 'QmMetadata',
    createdAt: 1767225600,
    updatedAt: 1767225600,
  },
  state: {
    status: 1,
    custody: 1,
    currentOwner: OWNER_WALLET,
    custodyRole: 'Farmer',
  },
  qualityRecords: [],
  events: [],
  ...overrides,
});

const batch = (overrides = {}) => ({
  batchId: 'BATCH-P7-TEST',
  productName: 'Passport Tomatoes',
  quantity: 20,
  unit: 'kg',
  status: 'Available',
  ipfsHash: 'QmMetadata',
  blockchainStatus: 'confirmed',
  blockchainTxHash: REAL_HASH,
  harvestDate: '2026-11-30T00:00:00.000Z',
  currentOwnerRole: 'Farmer',
  currentOwner: {
    name: 'Private Farmer Name',
    walletAddress: OWNER_WALLET,
    role: 'Farmer',
    organization: 'Green Farms',
  },
  farmer: {
    name: 'Private Farmer Name',
    phone: '+919999999999',
    address: 'Private Farm Address',
    walletAddress: OWNER_WALLET,
    organization: 'Green Farms',
  },
  statusHistory: [
    {
      status: 'Created',
      timestamp: '2026-11-30T01:00:00.000Z',
      blockchainHash: REAL_HASH,
      updatedBy: { role: 'Farmer', organization: 'Green Farms', name: 'Private Farmer Name' },
    },
  ],
  shipment: {},
  qualityRecords: [],
  ...overrides,
});

describe('Phase 7 passport service', () => {
  test('validates batch identifiers without accepting arbitrary payloads', () => {
    expect(isValidBatchId('BATCH-P7-TEST')).toBe(true);
    expect(isValidBatchId('P4-mxbwqox6-A')).toBe(true);
    expect(isValidBatchId('ab')).toBe(false);
    expect(isValidBatchId('<script>alert(1)</script>')).toBe(false);
  });

  test('calculates elapsed-day freshness bands without claiming expiry', () => {
    const now = new Date('2026-12-08T00:00:00.000Z');
    expect(buildFreshness('2026-12-06T00:00:00.000Z', now)).toMatchObject({
      available: true,
      elapsedDays: 2,
      band: 'recent',
    });
    expect(buildFreshness('2026-12-01T00:00:00.000Z', now).band).toBe('moderate');
    expect(buildFreshness('2026-11-20T00:00:00.000Z', now).band).toBe('older');
    expect(buildFreshness(null, now)).toMatchObject({ available: false, band: 'unknown' });
    expect(buildFreshness('2026-12-06T00:00:00.000Z', now).disclaimer).toMatch(/not a safety, expiry/i);
  });

  test('requires matching batch, metadata hash and owner for a verified state', () => {
    expect(buildVerification(batch(), verifiedChain())).toMatchObject({
      state: 'verified',
      verified: true,
    });

    expect(
      buildVerification(batch(), verifiedChain({ state: { currentOwner: OTHER_WALLET } }))
    ).toMatchObject({ state: 'invalid-inconsistent', verified: false });

    expect(
      buildVerification(batch(), verifiedChain({ data: { batchId: 'BATCH-P7-TEST', ipfsHash: 'QmDifferent' } }))
    ).toMatchObject({ state: 'invalid-inconsistent', verified: false });
  });

  test('never reports success when blockchain is unavailable', () => {
    expect(
      buildVerification(batch(), { available: false, exists: false, error: 'RPC unavailable' })
    ).toMatchObject({ state: 'unavailable', verified: false });

    expect(
      buildVerification(batch({ blockchainStatus: 'legacy-demo', blockchainTxHash: 'demo-mock' }), {
        available: true,
        exists: false,
      })
    ).toMatchObject({ state: 'historical-unverified', verified: false });

    expect(
      buildVerification(batch({ blockchainStatus: 'off-chain', blockchainTxHash: '', statusHistory: [] }), {
        available: true,
        exists: false,
      })
    ).toMatchObject({ state: 'off-chain', verified: false });
  });

  test('builds a privacy-safe public passport', () => {
    const passport = buildPublicPassport({
      batch: batch(),
      chain: verifiedChain({
        events: [
          {
            action: 'BatchCreated',
            txHash: REAL_HASH,
            timestamp: '2026-11-30T01:00:00.000Z',
            actorRole: 'Farmer',
          },
        ],
      }),
      recalls: [],
      qualityDocuments: [],
      feedback: [],
      now: new Date('2026-12-08T00:00:00.000Z'),
    });

    const serialized = JSON.stringify(passport);
    expect(serialized).not.toContain('Private Farmer Name');
    expect(serialized).not.toContain('+919999999999');
    expect(serialized).not.toContain('Private Farm Address');
    expect(serialized).not.toContain(OWNER_WALLET);
    expect(passport.producer.displayName).toBe('Green Farms');
    expect(passport.sustainability.available).toBe(false);
    expect(passport.disclaimers.join(' ')).toMatch(/does not physically prevent counterfeiting/i);
  });

  test('does not expose raw status-history messages in the timeline', () => {
    const timeline = buildTimeline(
      batch({
        statusHistory: [
          {
            status: 'Created',
            message: 'Private farmer note +919999999999',
            timestamp: '2026-11-30T01:00:00.000Z',
            blockchainHash: REAL_HASH,
            updatedBy: { role: 'Farmer', organization: 'Green Farms' },
          },
        ],
      }),
      verifiedChain({ events: [{ txHash: REAL_HASH, timestamp: '2026-11-30T01:00:00.000Z', action: 'BatchCreated' }] }),
      { state: 'verified' }
    );

    expect(JSON.stringify(timeline)).not.toContain('Private farmer note');
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      type: 'status',
      verification: 'verified-on-chain',
      actor: { role: 'Farmer', organization: 'Green Farms' },
    });
  });

  test('distinguishes uploaded quality evidence from on-chain verified evidence', () => {
    const quality = buildQuality(
      batch({
        qualityRecords: [
          {
            ipfsHash: 'QmOnChain',
            timestamp: '2026-11-30T01:00:00.000Z',
            recordedBy: { role: 'Farmer', organization: 'Green Farms' },
          },
        ],
      }),
      verifiedChain({ qualityRecords: [{ qualityHash: 'QmOnChain' }] }),
      { state: 'verified' },
      [
        {
          title: 'Lab report',
          ipfsHash: 'QmUploadedOnly',
          verificationStatus: 'Uploaded',
          verificationBasis: 'Uploader supplied reference only',
          storageStatus: 'ipfs-reference',
        },
      ]
    );

    expect(quality.documents).toHaveLength(2);
    expect(quality.documents[0].verificationStatus).toBe('On-chain verified');
    expect(quality.documents[1].verificationStatus).toBe('Uploaded');
    expect(quality.disclaimer).toMatch(/not a certification/i);
  });

  test('summarizes only approved feedback and hides consumer identity', () => {
    const summary = summarizeFeedback([
      {
        rating: 5,
        status: 'Approved',
        verifiedPurchase: true,
        comment: 'Good produce',
        user: { name: 'Private Buyer' },
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        rating: 1,
        status: 'Pending',
        verifiedPurchase: false,
        comment: 'Should not appear',
        createdAt: '2026-12-02T00:00:00.000Z',
      },
    ]);

    expect(summary.count).toBe(1);
    expect(summary.averageRating).toBe(5);
    expect(summary.recent[0].displayName).toBe('Verified buyer');
    expect(JSON.stringify(summary)).not.toContain('Private Buyer');
    expect(JSON.stringify(summary)).not.toContain('Should not appear');
  });

  test('generates deterministic scan warning signals without counterfeit claims', () => {
    const warnings = buildScanWarnings({
      batchLike: batch({ blockchainStatus: 'legacy-demo', blockchainTxHash: 'demo-mock' }),
      batchId: 'BATCH-P7-TEST',
      payload: 'a QR payload for a different batch',
      recentScans: Array.from({ length: 200 }, () => ({ clientHash: 'client' })),
      totalRecentScans: 200,
      sameClientRecentScans: 20,
      activeRecall: { consumerMessage: 'Do not consume' },
    });

    const codes = warnings.map((warning) => warning.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'payload-batch-mismatch',
        'historical-demo-provenance',
        'high-scan-volume',
        'repeated-client-scan',
        'active-recall',
      ])
    );
    expect(warnings.every((warning) => !/confirmed counterfeit/i.test(warning.message))).toBe(true);
  });

  test('keeps resolved recall history available with audit details', () => {
    const passport = buildPublicPassport({
      batch: batch(),
      chain: verifiedChain(),
      recalls: [
        {
          _id: 'recall-1',
          status: 'Resolved',
          severity: 'High',
          reason: 'Lab deviation',
          consumerMessage: 'Return the product',
          publicNote: 'Resolved after verification',
          resolution: 'Product withdrawn',
          issuedAt: '2026-12-01T00:00:00.000Z',
          resolvedAt: '2026-12-03T00:00:00.000Z',
        },
      ],
      feedback: [],
    });

    expect(passport.recall.active).toBe(false);
    expect(passport.recall.records).toHaveLength(1);
    expect(passport.recall.records[0].resolution).toBe('Product withdrawn');
  });
});
