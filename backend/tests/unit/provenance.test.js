const {
  isRealTxHash,
  isLegacyMockHash,
  classifyTxHash,
  buildBatchProvenance,
} = require('../../utils/provenance');

const REAL_HASH = `0x${'a'.repeat(64)}`;

describe('provenance classification', () => {
  test('recognizes only 32-byte hex transaction hashes as real', () => {
    expect(isRealTxHash(REAL_HASH)).toBe(true);
    expect(isRealTxHash(REAL_HASH.toUpperCase().replace('0X', '0x'))).toBe(true);
    expect(isRealTxHash('0x1234')).toBe(false);
    expect(isRealTxHash('demo-mock-tx-1')).toBe(false);
    expect(isRealTxHash(undefined)).toBe(false);
  });

  test('classifies legacy demo hashes without treating them as on-chain', () => {
    expect(isLegacyMockHash('dev-mock-123')).toBe(true);
    expect(isLegacyMockHash('demo-mock-tx-abc')).toBe(true);
    expect(isLegacyMockHash('mock-contract')).toBe(true);

    const result = classifyTxHash('demo-mock-tx-abc');
    expect(result).toMatchObject({
      status: 'legacy-demo',
      onChain: false,
      verified: false,
    });
  });

  test('distinguishes pending from independently verified hashes', () => {
    expect(classifyTxHash(REAL_HASH).status).toBe('pending');
    expect(classifyTxHash(REAL_HASH, { verified: true }).status).toBe('confirmed');
    expect(classifyTxHash('').status).toBe('off-chain');
  });

  test('builds history provenance and promotes confirmed history', () => {
    const provenance = buildBatchProvenance(
      {
        blockchainTxHash: '',
        statusHistory: [
          { status: 'Created', blockchainHash: 'demo-mock-tx-1', timestamp: '2026-01-01' },
          { status: 'In Transit', blockchainHash: REAL_HASH, timestamp: '2026-01-02' },
        ],
      },
      { onChainVerified: true }
    );

    expect(provenance.status).toBe('confirmed');
    expect(provenance.confirmed).toBe(true);
    expect(provenance.history[0].status).toBe('legacy-demo');
    expect(provenance.history[1].status).toBe('confirmed');
  });
});
