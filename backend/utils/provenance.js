const TX_HASH_PATTERN = /^0x[a-fA-F0-9]{64}$/;
const LEGACY_MOCK_PATTERN = /^(dev-mock|demo-mock|mock)[-_]/i;

const isRealTxHash = (hash) => typeof hash === 'string' && TX_HASH_PATTERN.test(hash.trim());

const isLegacyMockHash = (hash) =>
  typeof hash === 'string' && (LEGACY_MOCK_PATTERN.test(hash.trim()) || hash.trim() === 'mock-contract');

/**
 * Classify a stored transaction hash without claiming more than we can prove.
 * - confirmed: valid 0x hash AND the caller independently verified on-chain data
 * - pending: valid 0x hash, not independently verified in this request
 * - legacy-demo: historical dev/demo mock values (not on-chain)
 * - off-chain: no transaction hash
 */
const classifyTxHash = (hash, { verified = false } = {}) => {
  if (isLegacyMockHash(hash)) {
    return { status: 'legacy-demo', txHash: String(hash), onChain: false, verified: false };
  }
  if (!isRealTxHash(hash)) {
    return { status: 'off-chain', txHash: '', onChain: false, verified: false };
  }
  return {
    status: verified ? 'confirmed' : 'pending',
    txHash: String(hash).trim(),
    onChain: true,
    verified: Boolean(verified),
  };
};

const buildBatchProvenance = (batch, { onChainVerified = false } = {}) => {
  const root = classifyTxHash(batch?.blockchainTxHash, { verified: onChainVerified });
  const history = (batch?.statusHistory || []).map((entry) => ({
    status: entry.status,
    timestamp: entry.timestamp,
    ...classifyTxHash(entry.blockchainHash, { verified: onChainVerified }),
  }));

  let status = root.status;
  if (status !== 'confirmed' && history.some((entry) => entry.status === 'confirmed')) {
    status = 'confirmed';
  }
  if (status === 'off-chain' && history.some((entry) => entry.status === 'pending')) {
    status = 'pending';
  }

  return {
    ...root,
    status,
    confirmed: status === 'confirmed',
    history,
  };
};

module.exports = {
  TX_HASH_PATTERN,
  isRealTxHash,
  isLegacyMockHash,
  classifyTxHash,
  buildBatchProvenance,
};
