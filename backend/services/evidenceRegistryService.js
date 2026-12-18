const fs = require('fs');
const path = require('path');
const { ethers } = require('ethers');
const { stableStringify } = require('../utils/canonicalJson');
const { assertCurrentDeployment, decorateBlockchainTransaction, getExpectedDeploymentId } = require('./deploymentGenerationService');

const DEPLOYMENT_CANDIDATES = [
  path.join(__dirname, '..', 'deployment.evidence-registry.json'),
  path.join(__dirname, '..', '..', 'blockchain', 'evidence-registry-deployment.json'),
];

const ABI_PATH = path.join(__dirname, '..', 'abi', 'EvidenceRegistry.json');

const EVIDENCE_CATEGORIES = [
  'crop-quality-certificate',
  'harvest-documentation',
  'product-inspection',
  'shipment-document',
  'delivery-evidence',
  'packaging-documentation',
  'sustainability-assessment',
  'environmental-report',
  'other-agricultural-evidence',
];

const DIGEST_ALGORITHMS = {
  sha256: { id: 1, bytes: 32, label: 'SHA-256' },
};

const CANONICALIZATION_VERSION = 1;

class EvidenceRegistryError extends Error {
  constructor(message, { code = 'EVIDENCE_REGISTRY_ERROR', statusCode = 400, details = {} } = {}) {
    super(message);
    this.name = 'EvidenceRegistryError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

class EvidenceRegistryUnavailableError extends EvidenceRegistryError {
  constructor(message, details = {}) {
    super(message, { code: 'EVIDENCE_REGISTRY_UNAVAILABLE', statusCode: 503, details });
    this.name = 'EvidenceRegistryUnavailableError';
  }
}

let cachedProvider = null;
let cachedProviderUrl = null;

const getProvider = () => {
  const url =
    process.env.BLOCKCHAIN_RPC_URL || process.env.RPC_URL || 'http://127.0.0.1:8545';
  if (!cachedProvider || cachedProviderUrl !== url) {
    cachedProvider = new ethers.JsonRpcProvider(url);
    cachedProviderUrl = url;
  }
  return cachedProvider;
};

const readJson = (filePath) => {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    return null;
  }
};

const loadDeployment = () => {
  const envPath = String(process.env.EVIDENCE_REGISTRY_DEPLOYMENT_FILE || '').trim();
  if (envPath) {
    const resolved = path.isAbsolute(envPath) ? envPath : path.resolve(envPath);
    const deployment = readJson(resolved);
    if (deployment?.address) return deployment;
  }
  for (const candidate of DEPLOYMENT_CANDIDATES) {
    const deployment = readJson(candidate);
    if (deployment?.address) return deployment;
  }
  return null;
};

const loadAbi = () => {
  const envAddress = String(process.env.EVIDENCE_REGISTRY_ADDRESS || '').trim();
  const deployment = loadDeployment();
  const address = envAddress || deployment?.address || '';
  let abi = deployment?.abi;

  if (!Array.isArray(abi) || abi.length === 0) {
    const abiFile = readJson(ABI_PATH);
    abi = abiFile?.abi;
  }

  if (!address || !Array.isArray(abi) || abi.length === 0) {
    throw new EvidenceRegistryUnavailableError(
      'EvidenceRegistry is not configured. Deploy it with blockchain/scripts/deployEvidenceRegistry.js.',
      { address: address || '', hasAbi: Boolean(abi?.length) }
    );
  }

  return {
    address,
    abi,
    chainId: String(process.env.EVIDENCE_REGISTRY_CHAIN_ID || deployment?.chainId || ''),
    deploymentId: String(deployment?.deploymentGenerationId || deployment?.deploymentId || process.env.CHAIN_DEPLOYMENT_ID || process.env.CHAIN_DEPLOYMENT_GENERATION || ''),
    deployment,
  };
};

const getRegistry = async () => {
  const config = loadAbi();
  const provider = getProvider();

  let network;
  try {
    network = await provider.getNetwork();
  } catch (error) {
    throw new EvidenceRegistryUnavailableError('Blockchain RPC is unavailable', {
      rpcError: error.message,
    });
  }

  if (config.chainId && String(network.chainId) !== String(config.chainId)) {
    throw new EvidenceRegistryUnavailableError(
      `EvidenceRegistry chain ID ${config.chainId} does not match connected chain ${network.chainId}`,
      { expectedChainId: config.chainId, connectedChainId: String(network.chainId) }
    );
  }

  const code = await provider.getCode(config.address);
  if (!code || code === '0x') {
    throw new EvidenceRegistryUnavailableError(
      `No EvidenceRegistry bytecode found at ${config.address} on chain ${network.chainId}`,
      { address: config.address, chainId: String(network.chainId) }
    );
  }

  const current = assertCurrentDeployment({
    contractName: 'EvidenceRegistry',
    contractAddress: config.address,
    chainId: String(network.chainId),
  });
  const contract = new ethers.Contract(config.address, config.abi, provider);
  return {
    provider,
    contract,
    address: ethers.getAddress(config.address),
    chainId: String(network.chainId),
    abi: config.abi,
    deploymentId: current.deploymentId,
    deployment: config.deployment || {},
  };
};

const getStatus = async () => {
  try {
    const registry = await getRegistry();
    let owner = '';
    let count = null;
    try {
      owner = await registry.contract.owner();
      count = Number(await registry.contract.evidenceCount());
    } catch (error) {
      // The registry is reachable even if an optional read fails.
    }
    return {
      available: true,
      contractAddress: registry.address,
      chainId: registry.chainId,
      owner,
      evidenceCount: count,
      categories: EVIDENCE_CATEGORIES,
      digestAlgorithms: Object.entries(DIGEST_ALGORITHMS).map(([key, value]) => ({
        key,
        id: value.id,
        label: value.label,
      })),
      canonicalizationVersion: CANONICALIZATION_VERSION,
      mode: 'digest-only',
      disclaimer:
        'On-chain anchoring proves that a specific digest was registered by an authorized issuer. It does not independently verify the truth, safety, or scientific accuracy of the underlying document.',
    };
  } catch (error) {
    return {
      available: false,
      statusCode: error.statusCode || 503,
      code: error.code || 'EVIDENCE_REGISTRY_UNAVAILABLE',
      message: error.message,
      categories: EVIDENCE_CATEGORIES,
      canonicalizationVersion: CANONICALIZATION_VERSION,
    };
  }
};

const normalizeCategory = (category) => {
  const value = String(category || '').trim().toLowerCase();
  if (!EVIDENCE_CATEGORIES.includes(value)) {
    throw new EvidenceRegistryError(
      `Unsupported evidence category. Allowed: ${EVIDENCE_CATEGORIES.join(', ')}`,
      { code: 'INVALID_CATEGORY' }
    );
  }
  return value;
};

const normalizeDigest = (digest, algorithm = 'sha256') => {
  const algo = String(algorithm || 'sha256').trim().toLowerCase();
  const algorithmConfig = DIGEST_ALGORITHMS[algo];
  if (!algorithmConfig) {
    throw new EvidenceRegistryError('Only sha256 digests are supported for anchoring', {
      code: 'INVALID_DIGEST_ALGORITHM',
    });
  }
  const raw = String(digest || '')
    .trim()
    .toLowerCase()
    .replace(/^0x/, '');
  if (!new RegExp(`^[0-9a-f]{${algorithmConfig.bytes * 2}}$`).test(raw)) {
    throw new EvidenceRegistryError(
      `A ${algorithmConfig.bytes * 2}-character hex ${algorithmConfig.label} digest is required`,
      { code: 'INVALID_DIGEST' }
    );
  }
  return { digest: `0x${raw}`, raw, algorithm: algo, algorithmId: algorithmConfig.id };
};

const normalizeCanonicalizationVersion = (value) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new EvidenceRegistryError('canonicalizationVersion must be a positive integer', {
      code: 'INVALID_CANONICALIZATION_VERSION',
    });
  }
  return parsed;
};

const normalizeVersion = (value) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 4294967295) {
    throw new EvidenceRegistryError('version must be a positive integer', { code: 'INVALID_VERSION' });
  }
  return parsed;
};

const normalizeEvidenceId = (value) => {
  const text = String(value || '').trim();
  if (!ethers.isHexString(text, 32)) {
    throw new EvidenceRegistryError('evidenceId must be a 32-byte hex value', {
      code: 'INVALID_EVIDENCE_ID',
    });
  }
  return text.toLowerCase();
};

const normalizeSupersedes = (value) => {
  if (value === undefined || value === null || value === '') return ethers.ZeroHash;
  return normalizeEvidenceId(value);
};

const computeEvidenceId = ({
  batchId,
  category,
  digest,
  digestAlgorithm = 'sha256',
  canonicalizationVersion = CANONICALIZATION_VERSION,
  version,
  supersedes = '',
}) => {
  const normalized = normalizeDigest(digest, digestAlgorithm);
  return ethers.id(
    stableStringify({
      schema: 'agrichain.evidence.v1',
      batchId: String(batchId || '').trim(),
      category: normalizeCategory(category),
      digest: normalized.raw,
      digestAlgorithm: normalized.algorithm,
      canonicalizationVersion: normalizeCanonicalizationVersion(canonicalizationVersion),
      version: normalizeVersion(version),
      supersedes: String(supersedes || '').toLowerCase(),
    })
  ).toLowerCase();
};

const computeReasonHash = (reason) => {
  const text = String(reason || '').trim();
  if (!text) {
    throw new EvidenceRegistryError('A revocation reason is required', {
      code: 'INVALID_REVOCATION_REASON',
    });
  }
  return ethers.id(text);
};

const buildRegistrationPayload = ({
  evidenceId,
  batchId,
  category,
  digest,
  cid = '',
  version,
  supersedes = '',
  digestAlgorithm = 'sha256',
  canonicalizationVersion = CANONICALIZATION_VERSION,
}) => {
  const trimmedBatchId = String(batchId || '').trim();
  if (!trimmedBatchId) {
    throw new EvidenceRegistryError('batchId is required', { code: 'INVALID_BATCH_ID' });
  }
  const normalizedCategory = normalizeCategory(category);
  const normalizedDigest = normalizeDigest(digest, digestAlgorithm);
  const normalizedVersion = normalizeVersion(version);
  const normalizedCanon = normalizeCanonicalizationVersion(canonicalizationVersion);
  const normalizedSupersedes = normalizeSupersedes(supersedes);
  const normalizedCid = String(cid || '').trim();
  const batchRef = ethers.id(trimmedBatchId);
  const categoryHash = ethers.id(normalizedCategory);
  const cidHash = normalizedCid ? ethers.id(normalizedCid) : ethers.ZeroHash;
  const normalizedEvidenceId =
    evidenceId !== undefined && evidenceId !== null && evidenceId !== ''
      ? normalizeEvidenceId(evidenceId)
      : computeEvidenceId({
          batchId: trimmedBatchId,
          category: normalizedCategory,
          digest: normalizedDigest.raw,
          digestAlgorithm: normalizedDigest.algorithm,
          canonicalizationVersion: normalizedCanon,
          version: normalizedVersion,
          supersedes: normalizedSupersedes,
        });

  const args = [
    normalizedEvidenceId,
    batchRef,
    categoryHash,
    normalizedDigest.digest,
    cidHash,
    normalizedDigest.algorithmId,
    normalizedCanon,
    normalizedVersion,
    normalizedSupersedes,
  ];

  return {
    schema: 'agrichain.evidence.v1',
    evidenceId: normalizedEvidenceId,
    batchId: trimmedBatchId,
    batchRef,
    category: normalizedCategory,
    categoryHash,
    digest: normalizedDigest.digest,
    digestHex: normalizedDigest.raw,
    digestAlgorithm: normalizedDigest.algorithm,
    digestAlgorithmId: normalizedDigest.algorithmId,
    canonicalizationVersion: normalizedCanon,
    version: normalizedVersion,
    cid: normalizedCid,
    cidHash,
    supersedes: normalizedSupersedes,
    args,
    functionName: 'registerEvidence',
  };
};

const buildRegistrationTransaction = async (payload) => {
  const registry = await getRegistry();
  const iface = new ethers.Interface(registry.abi);
  const data = iface.encodeFunctionData(payload.functionName, payload.args);

  return {
    ...payload,
    contractAddress: registry.address,
    chainId: registry.chainId,
    deploymentId: registry.deploymentId,
    transaction: {
      to: registry.address,
      data,
      value: '0',
      chainId: registry.chainId,
      functionName: payload.functionName,
      args: payload.args.map((value) => (typeof value === 'bigint' ? value.toString() : value)),
    },
    signing: {
      required: true,
      note:
        'Submit this transaction from an authorized issuer wallet. The backend never signs evidence registrations on behalf of a stakeholder.',
    },
  };
};

const buildRevocationTransaction = async ({ evidenceId, reason }) => {
  const registry = await getRegistry();
  const normalizedEvidenceId = normalizeEvidenceId(evidenceId);
  const reasonHash = computeReasonHash(reason);
  const iface = new ethers.Interface(registry.abi);
  const args = [normalizedEvidenceId, reasonHash];
  const data = iface.encodeFunctionData('revokeEvidence', args);

  return {
    evidenceId: normalizedEvidenceId,
    reasonHash,
    contractAddress: registry.address,
    chainId: registry.chainId,
    deploymentId: registry.deploymentId,
    transaction: {
      to: registry.address,
      data,
      value: '0',
      chainId: registry.chainId,
      functionName: 'revokeEvidence',
      args,
    },
    signing: {
      required: true,
      note:
        'Submit this transaction from the original issuer, an authorized admin, or the contract owner. The backend never signs revocations on behalf of a stakeholder.',
    },
  };
};

const parseReceiptEvent = (registry, receipt, eventName) => {
  const iface = new ethers.Interface(registry.abi);
  const contractAddress = registry.address.toLowerCase();
  for (const log of receipt.logs || []) {
    if (String(log.address || '').toLowerCase() !== contractAddress) continue;
    try {
      const parsed = iface.parseLog({ topics: log.topics, data: log.data });
      if (parsed?.name === eventName) {
        return { parsed, log };
      }
    } catch (error) {
      // Not one of our events.
    }
  }
  return null;
};

const compareHex = (left, right) => String(left || '').toLowerCase() === String(right || '').toLowerCase();

const verifyRegistrationTransaction = async (txHash, expected = {}) => {
  const registry = await getRegistry();
  const hash = String(txHash || '').trim();
  if (!ethers.isHexString(hash, 32)) {
    throw new EvidenceRegistryError('A valid transaction hash is required', {
      code: 'INVALID_TX_HASH',
    });
  }

  let receipt;
  try {
    receipt = await registry.provider.getTransactionReceipt(hash);
  } catch (error) {
    throw new EvidenceRegistryUnavailableError('Blockchain RPC is unavailable', {
      rpcError: error.message,
    });
  }

  if (!receipt) {
    throw new EvidenceRegistryError(
      'Transaction is not mined yet. Submit the transaction and retry after it is confirmed.',
      { code: 'TX_NOT_MINED', statusCode: 409 }
    );
  }
  if (Number(receipt.status) !== 1) {
    throw new EvidenceRegistryError('Transaction reverted on-chain', {
      code: 'TX_REVERTED',
      statusCode: 422,
      details: { txHash: hash },
    });
  }

  const matched = parseReceiptEvent(registry, receipt, 'EvidenceRegistered');
  if (!matched) {
    throw new EvidenceRegistryError(
      'Transaction did not emit an EvidenceRegistered event from the configured EvidenceRegistry.',
      { code: 'EVENT_NOT_FOUND', statusCode: 422, details: { txHash: hash } }
    );
  }

  const event = matched.parsed.args;
  const eventData = {
    evidenceId: String(event.evidenceId).toLowerCase(),
    batchRef: String(event.batchRef).toLowerCase(),
    category: String(event.category).toLowerCase(),
    digest: String(event.digest).toLowerCase(),
    issuer: ethers.getAddress(event.issuer),
    version: Number(event.version),
    supersedes: String(event.supersedes).toLowerCase(),
  };

  let issuerAuthorized = false;
  try {
    issuerAuthorized = Boolean(await registry.contract.issuers(eventData.issuer));
  } catch (error) {
    issuerAuthorized = false;
  }
  if (!issuerAuthorized) {
    throw new EvidenceRegistryError('The transaction sender is not an authorized evidence issuer', {
      code: 'ISSUER_NOT_AUTHORIZED',
      statusCode: 403,
      details: { issuer: eventData.issuer },
    });
  }

  if (expected.evidenceId && !compareHex(eventData.evidenceId, expected.evidenceId)) {
    throw new EvidenceRegistryError('Registered evidence ID does not match the expected payload', {
      code: 'EVIDENCE_ID_MISMATCH',
      statusCode: 422,
    });
  }
  if (expected.batchId) {
    const expectedBatchRef = ethers.id(String(expected.batchId).trim());
    if (!compareHex(eventData.batchRef, expectedBatchRef)) {
      throw new EvidenceRegistryError('Registered batch reference does not match the expected batch', {
        code: 'BATCH_MISMATCH',
        statusCode: 422,
      });
    }
  }
  if (expected.category) {
    const expectedCategory = ethers.id(normalizeCategory(expected.category));
    if (!compareHex(eventData.category, expectedCategory)) {
      throw new EvidenceRegistryError('Registered category does not match the expected category', {
        code: 'CATEGORY_MISMATCH',
        statusCode: 422,
      });
    }
  }
  if (expected.digest) {
    const expectedDigest = normalizeDigest(expected.digest, expected.digestAlgorithm || 'sha256');
    if (!compareHex(eventData.digest, expectedDigest.digest)) {
      throw new EvidenceRegistryError('Registered digest does not match the expected digest', {
        code: 'DIGEST_MISMATCH',
        statusCode: 422,
      });
    }
  }
  if (expected.version !== undefined && Number(expected.version) !== eventData.version) {
    throw new EvidenceRegistryError('Registered version does not match the expected version', {
      code: 'VERSION_MISMATCH',
      statusCode: 422,
    });
  }
  if (expected.supersedes !== undefined) {
    const expectedSupersedes = expected.supersedes
      ? normalizeEvidenceId(expected.supersedes)
      : ethers.ZeroHash;
    if (!compareHex(eventData.supersedes, expectedSupersedes)) {
      throw new EvidenceRegistryError('Registered supersession link does not match the expected evidence', {
        code: 'SUPERSEDES_MISMATCH',
        statusCode: 422,
      });
    }
  }
  if (expected.issuerAddress && !compareHex(expected.issuerAddress, receipt.from)) {
    throw new EvidenceRegistryError('Transaction was not signed by the expected issuer wallet', {
      code: 'ISSUER_WALLET_MISMATCH',
      statusCode: 403,
      details: { expected: expected.issuerAddress, actual: receipt.from },
    });
  }

  const block = await registry.provider.getBlock(receipt.blockNumber);
  let confirmations = 0;
  try {
    confirmations = await receipt.confirmations();
  } catch (error) {
    confirmations = 0;
  }

  return {
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    blockHash: receipt.blockHash,
    blockTimestamp: block ? new Date(block.timestamp * 1000).toISOString() : null,
    confirmations: Number(confirmations) || 0,
    from: ethers.getAddress(receipt.from),
    to: ethers.getAddress(receipt.to || registry.address),
    chainId: registry.chainId,
    contractAddress: registry.address,
    issuerAuthorized,
    event: eventData,
    eventName: 'EvidenceRegistered',
    verifiedAt: new Date().toISOString(),
  };
};

const verifyRevocationTransaction = async (txHash, expected = {}) => {
  const registry = await getRegistry();
  const hash = String(txHash || '').trim();
  if (!ethers.isHexString(hash, 32)) {
    throw new EvidenceRegistryError('A valid transaction hash is required', {
      code: 'INVALID_TX_HASH',
    });
  }

  const receipt = await registry.provider.getTransactionReceipt(hash);
  if (!receipt) {
    throw new EvidenceRegistryError(
      'Transaction is not mined yet. Submit the transaction and retry after it is confirmed.',
      { code: 'TX_NOT_MINED', statusCode: 409 }
    );
  }
  if (Number(receipt.status) !== 1) {
    throw new EvidenceRegistryError('Transaction reverted on-chain', {
      code: 'TX_REVERTED',
      statusCode: 422,
    });
  }

  const matched = parseReceiptEvent(registry, receipt, 'EvidenceRevoked');
  if (!matched) {
    throw new EvidenceRegistryError(
      'Transaction did not emit an EvidenceRevoked event from the configured EvidenceRegistry.',
      { code: 'EVENT_NOT_FOUND', statusCode: 422 }
    );
  }

  const event = matched.parsed.args;
  const eventData = {
    evidenceId: String(event.evidenceId).toLowerCase(),
    actor: ethers.getAddress(event.actor),
    reasonHash: String(event.reasonHash).toLowerCase(),
  };

  if (expected.evidenceId && !compareHex(eventData.evidenceId, expected.evidenceId)) {
    throw new EvidenceRegistryError('Revoked evidence ID does not match the expected evidence', {
      code: 'EVIDENCE_ID_MISMATCH',
      statusCode: 422,
    });
  }
  if (expected.reasonHash && !compareHex(eventData.reasonHash, expected.reasonHash)) {
    throw new EvidenceRegistryError('Revocation reason hash does not match the prepared payload', {
      code: 'REASON_MISMATCH',
      statusCode: 422,
    });
  }

  let actorAuthorized = false;
  try {
    const [isIssuer, isAdmin, owner] = await Promise.all([
      registry.contract.issuers(eventData.actor),
      registry.contract.admins(eventData.actor),
      registry.contract.owner(),
    ]);
    actorAuthorized =
      Boolean(isIssuer) || Boolean(isAdmin) || compareHex(owner, eventData.actor);
  } catch (error) {
    actorAuthorized = false;
  }
  if (!actorAuthorized) {
    throw new EvidenceRegistryError('The revocation sender is not authorized', {
      code: 'ISSUER_NOT_AUTHORIZED',
      statusCode: 403,
    });
  }

  const block = await registry.provider.getBlock(receipt.blockNumber);
  return {
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    blockHash: receipt.blockHash,
    blockTimestamp: block ? new Date(block.timestamp * 1000).toISOString() : null,
    confirmations: Number(await receipt.confirmations().catch(() => 0)) || 0,
    from: ethers.getAddress(receipt.from),
    to: ethers.getAddress(receipt.to || registry.address),
    chainId: registry.chainId,
    contractAddress: registry.address,
    actorAuthorized,
    event: eventData,
    eventName: 'EvidenceRevoked',
    verifiedAt: new Date().toISOString(),
  };
};

const readEvidence = async (evidenceId) => {
  const registry = await getRegistry();
  const normalizedEvidenceId = normalizeEvidenceId(evidenceId);
  const exists = Boolean(await registry.contract.exists(normalizedEvidenceId));
  if (!exists) {
    return { exists: false, evidenceId: normalizedEvidenceId };
  }
  const record = await registry.contract.getEvidence(normalizedEvidenceId);
  return {
    exists: true,
    evidenceId: String(record.evidenceId).toLowerCase(),
    batchRef: String(record.batchRef).toLowerCase(),
    categoryHash: String(record.category).toLowerCase(),
    digest: String(record.digest).toLowerCase(),
    cidHash: String(record.cidHash).toLowerCase(),
    digestAlgo: Number(record.digestAlgo),
    canonVersion: Number(record.canonVersion),
    version: Number(record.version),
    issuer: ethers.getAddress(record.issuer),
    registeredAt: new Date(Number(record.registeredAt) * 1000).toISOString(),
    updatedAt: new Date(Number(record.updatedAt) * 1000).toISOString(),
    status: ['None', 'Active', 'Superseded', 'Revoked'][Number(record.status)] || 'Unknown',
    supersedes: String(record.supersedes).toLowerCase(),
    supersededBy: String(record.supersededBy).toLowerCase(),
    revokeReasonHash: String(record.revokeReasonHash).toLowerCase(),
    chainId: registry.chainId,
    contractAddress: registry.address,
  };
};

const getIssuerStatus = async (address) => {
  const registry = await getRegistry();
  if (!ethers.isAddress(address)) {
    throw new EvidenceRegistryError('A valid wallet address is required', {
      code: 'INVALID_ADDRESS',
    });
  }
  const [isIssuer, isAdmin, owner] = await Promise.all([
    registry.contract.issuers(address),
    registry.contract.admins(address),
    registry.contract.owner(),
  ]);
  return {
    address: ethers.getAddress(address),
    isIssuer: Boolean(isIssuer),
    isAdmin: Boolean(isAdmin),
    isOwner: compareHex(owner, address),
    contractAddress: registry.address,
    chainId: registry.chainId,
  };
};

module.exports = {
  EVIDENCE_CATEGORIES,
  DIGEST_ALGORITHMS,
  CANONICALIZATION_VERSION,
  EvidenceRegistryError,
  EvidenceRegistryUnavailableError,
  getRegistry,
  getStatus,
  getProvider,
  normalizeCategory,
  normalizeDigest,
  normalizeVersion,
  normalizeEvidenceId,
  computeEvidenceId,
  computeReasonHash,
  buildRegistrationPayload,
  buildRegistrationTransaction,
  buildRevocationTransaction,
  verifyRegistrationTransaction,
  verifyRevocationTransaction,
  readEvidence,
  getIssuerStatus,
};
