const {
  assertCurrentDeployment,
  assertRecordCurrentDeployment,
  buildCurrentChainMetadata,
  decorateBlockchainTransaction,
  getExpectedDeploymentId,
} = require('../../services/deploymentGenerationService');

describe('Deployment generation guards', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.CHAIN_DEPLOYMENT_ID = 'phase9-fresh-31337-2026-12-14T15-39-30-092Z';
    process.env.CHAIN_DEPLOYMENT_GENERATION = 'phase9-fresh-31337-2026-12-14T15-39-30-092Z';
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('resolves expected deployment id from env', () => {
    expect(getExpectedDeploymentId()).toBe('phase9-fresh-31337-2026-12-14T15-39-30-092Z');
  });

  test('accepts current deployment metadata for configured contract', () => {
    const current = assertCurrentDeployment({
      contractName: 'MarketplaceEscrow',
      contractAddress: '0x5FC8d32690cc91D4c39d9d3abcBD16989F875707',
      chainId: '31337',
    });
    expect(current.deploymentId).toBe('phase9-fresh-31337-2026-12-14T15-39-30-092Z');
    expect(current.chainId).toBe('31337');
  });

  test('rejects mismatched deployment id on record', () => {
    expect(() =>
      assertRecordCurrentDeployment(
        { escrow: { deploymentId: 'old-deployment', txHash: '0xabc' } },
        { contractName: 'MarketplaceEscrow', label: 'order escrow record' }
      )
    ).toThrow(/different deployment generation/i);
  });

  test('rejects missing deployment id on chain-linked record', () => {
    expect(() =>
      assertRecordCurrentDeployment(
        { escrow: { txHash: '0xabc' } },
        { contractName: 'MarketplaceEscrow', label: 'order escrow record' }
      )
    ).toThrow(/missing deployment generation metadata/i);
  });

  test('rejects historical record on fresh chain', () => {
    expect(() =>
      assertRecordCurrentDeployment(
        { escrow: { historicalState: 'HistoricalUnverified', deploymentId: 'old' } },
        { contractName: 'MarketplaceEscrow', label: 'order escrow record' }
      )
    ).toThrow(/retired chain instance/i);
  });

  test('accepts current record deployment id', () => {
    const result = assertRecordCurrentDeployment(
      { chain: { deploymentId: 'phase9-fresh-31337-2026-12-14T15-39-30-092Z', createTxHash: '0xabc' } },
      { contractName: 'CropSaleSettlement', label: 'crop sale' }
    );
    expect(result.deploymentId).toBe('phase9-fresh-31337-2026-12-14T15-39-30-092Z');
  });

  test('buildCurrentChainMetadata includes deployment id server-side', () => {
    const meta = buildCurrentChainMetadata({
      contractName: 'Microloan',
      contractAddress: '0x0165878A594ca255338adfa4d48449f69242Eb8F',
      chainId: '31337',
      extra: { foo: 'bar' },
    });
    expect(meta.deploymentId).toBe('phase9-fresh-31337-2026-12-14T15-39-30-092Z');
    expect(meta.foo).toBe('bar');
  });

  test('decorateBlockchainTransaction stamps deployment id', () => {
    const tx = decorateBlockchainTransaction({
      contractName: 'CropSaleSettlement',
      contractAddress: '0xa513E6E4b8f2a923D98304ec87F64353C4D5C853',
      chainId: '31337',
      entityType: 'CropSale',
      entityRef: 'SALE-1',
      txHash: '0x123',
    });
    expect(tx.deploymentId).toBe('phase9-fresh-31337-2026-12-14T15-39-30-092Z');
    expect(tx.entityType).toBe('CropSale');
  });

  test('falls back to manifest deployment id when env is missing', () => {
    delete process.env.CHAIN_DEPLOYMENT_ID;
    delete process.env.CHAIN_DEPLOYMENT_GENERATION;
    expect(getExpectedDeploymentId()).toBe('phase9-fresh-31337-2026-12-14T15-39-30-092Z');
    expect(assertCurrentDeployment({ contractName: 'SupplyChain' }).deploymentId).toBe('phase9-fresh-31337-2026-12-14T15-39-30-092Z');
  });
});
