const fs = require('fs');
const path = require('path');

const DEPLOYMENT_ID_ENV_KEYS = ['CHAIN_DEPLOYMENT_ID', 'CHAIN_DEPLOYMENT_GENERATION'];
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const normalize = (value) => String(value || '').trim();
const normalizeAddress = (value) => normalize(value).toLowerCase();

const readJson = (filePath) => {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_error) {
    return null;
  }
};

const deploymentFilePath = (source) => {
  const envPath = source?.envFile ? normalize(process.env[source.envFile]) : '';
  if (envPath) return path.isAbsolute(envPath) ? envPath : path.resolve(envPath);
  return path.join(__dirname, '../../blockchain', source.file);
};

const DEPLOYMENT_SOURCES = {
  SupplyChain: {
    file: 'deployment.json',
    envFile: 'SUPPLYCHAIN_DEPLOYMENT_FILE',
    addressKeys: ['address', 'contractAddress'],
  },
  MarketplaceEscrow: {
    file: 'escrow-deployment.json',
    envFile: 'ESCROW_DEPLOYMENT_FILE',
    addressKeys: ['address', 'contractAddress'],
  },
  CropSaleSettlement: {
    file: 'crop-sale-settlement-deployment.json',
    envFile: 'CROP_SALE_SETTLEMENT_DEPLOYMENT_FILE',
    addressKeys: ['address', 'contractAddress'],
  },
  Microloan: {
    file: 'microloan-deployment.json',
    envFile: 'MICROLOAN_DEPLOYMENT_FILE',
    addressKeys: ['address', 'contractAddress'],
  },
  EvidenceRegistry: {
    file: 'evidence-registry-deployment.json',
    envFile: 'EVIDENCE_REGISTRY_DEPLOYMENT_FILE',
    addressKeys: ['address', 'contractAddress'],
  },
};

class DeploymentGenerationError extends Error {
  constructor(message, statusCode = 409, details = {}) {
    super(message);
    this.name = 'DeploymentGenerationError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

const getEnvDeploymentId = () => {
  for (const key of DEPLOYMENT_ID_ENV_KEYS) {
    const value = normalize(process.env[key]);
    if (value) return value;
  }
  return '';
};

const getManifestDeploymentId = (deployment) =>
  normalize(
    deployment?.deploymentGenerationId ||
      deployment?.deploymentId ||
      deployment?.generationId ||
      ''
  );

const getExpectedDeploymentId = () => {
  const envId = getEnvDeploymentId();
  if (envId) return envId;
  // If a per-contract manifest override is explicitly configured, do not fall
  // back to other manifests (prevents isolated tests from inheriting shared dev IDs).
  const hasOverride = Object.values(DEPLOYMENT_SOURCES).some((s) => s?.envFile && normalize(process.env[s.envFile]));
  const sources = hasOverride
    ? Object.values(DEPLOYMENT_SOURCES).filter((s) => s?.envFile && normalize(process.env[s.envFile]))
    : Object.values(DEPLOYMENT_SOURCES);
  for (const source of sources) {
    const manifest = readJson(deploymentFilePath(source));
    const id = getManifestDeploymentId(manifest);
    if (id) return id;
  }
  return '';
};

const loadManifest = (contractName) => {
  const source = DEPLOYMENT_SOURCES[contractName];
  if (!source) return null;
  return readJson(deploymentFilePath(source));
};

const getManifestAddress = (contractName) => {
  const source = DEPLOYMENT_SOURCES[contractName];
  const manifest = loadManifest(contractName);
  if (!source || !manifest) return '';
  for (const key of source.addressKeys) {
    const value = normalize(manifest[key]);
    if (value) return value;
  }
  return '';
};

const getManifestChainId = (contractName) => {
  const manifest = loadManifest(contractName);
  return normalize(manifest?.chainId);
};

const assertDeploymentConfigured = (contractName) => {
  const expectedDeploymentId = getExpectedDeploymentId();
  if (!expectedDeploymentId) {
    throw new DeploymentGenerationError(
      'Blockchain deployment generation is not configured. Set CHAIN_DEPLOYMENT_ID to the current deployment generation.',
      503,
      { contractName }
    );
  }
  return expectedDeploymentId;
};

const assertCurrentDeployment = ({ contractName, contractAddress = '', chainId = '' } = {}) => {
  const expectedDeploymentId = assertDeploymentConfigured(contractName);
  const manifest = loadManifest(contractName);
  const manifestDeploymentId = getManifestDeploymentId(manifest);
  const manifestAddress = getManifestAddress(contractName);
  const manifestChainId = getManifestChainId(contractName);

  if (manifestDeploymentId && manifestDeploymentId !== expectedDeploymentId) {
    throw new DeploymentGenerationError(
      `Deployment generation mismatch for ${contractName}: backend config does not match the deployment manifest.`,
      503,
      { contractName, expectedDeploymentId, manifestDeploymentId }
    );
  }

  if (chainId && manifestChainId && normalize(chainId) !== manifestChainId) {
    throw new DeploymentGenerationError(
      `Deployment chain mismatch for ${contractName}.`,
      503,
      { contractName, expectedChainId: manifestChainId, actualChainId: normalize(chainId) }
    );
  }

  if (contractAddress && manifestAddress && normalizeAddress(contractAddress) !== normalizeAddress(manifestAddress)) {
    throw new DeploymentGenerationError(
      `Deployment contract address mismatch for ${contractName}.`,
      503,
      { contractName, expectedAddress: manifestAddress, actualAddress: normalize(contractAddress) }
    );
  }

  return {
    deploymentId: expectedDeploymentId,
    chainId: manifestChainId || normalize(chainId),
    contractAddress: manifestAddress || normalize(contractAddress),
    manifest,
    configured: true,
  };
};

const isHistoricalRecord = (record) => {
  const historicalState = normalize(
    record?.chain?.historicalState ||
      record?.blockchain?.historicalState ||
      record?.escrow?.historicalState ||
      record?.anchor?.historicalState ||
      record?.historicalState ||
      record?.verificationState
  ).toLowerCase();
  return historicalState === 'historicalunverified';
};

const getRecordDeploymentId = (record) =>
  normalize(
    record?.chain?.deploymentId ||
      record?.blockchain?.deploymentId ||
      record?.escrow?.deploymentId ||
      record?.anchor?.deploymentId ||
      record?.deploymentId ||
      ''
  );

const assertRecordCurrentDeployment = (record, { contractName, label = 'record' } = {}) => {
  const expected = assertCurrentDeployment({ contractName });
  if (isHistoricalRecord(record)) {
    throw new DeploymentGenerationError(
      `This ${label} belongs to a retired chain instance and cannot be used on the fresh chain.`,
      409,
      { contractName, deploymentId: getRecordDeploymentId(record), expectedDeploymentId: expected.deploymentId, historical: true }
    );
  }
  const recordDeploymentId = getRecordDeploymentId(record);
  if (!recordDeploymentId) {
    throw new DeploymentGenerationError(
      `This ${label} is missing deployment generation metadata and cannot be safely used on the fresh chain.`,
      409,
      { contractName, expectedDeploymentId: expected.deploymentId, missingDeploymentId: true }
    );
  }
  if (recordDeploymentId !== expected.deploymentId) {
    throw new DeploymentGenerationError(
      `This ${label} belongs to a different deployment generation and cannot be used on the fresh chain.`,
      409,
      { contractName, recordDeploymentId, expectedDeploymentId: expected.deploymentId }
    );
  }
  return expected;
};

const buildCurrentChainMetadata = ({ contractName, contractAddress = '', chainId = '', extra = {} } = {}) => {
  const current = assertCurrentDeployment({ contractName, contractAddress, chainId });
  const meta = {
    ...extra,
    contractAddress: current.contractAddress || normalize(contractAddress),
    chainId: current.chainId || normalize(chainId),
  };
  if (current.deploymentId) meta.deploymentId = current.deploymentId;
  return meta;
};

const decorateBlockchainTransaction = ({ contractName, contractAddress = '', chainId = '', ...rest } = {}) => {
  const current = assertCurrentDeployment({ contractName, contractAddress, chainId });
  const out = {
    ...rest,
    contractAddress: current.contractAddress || normalize(contractAddress),
    chainId: current.chainId || normalize(chainId),
  };
  if (current.deploymentId) out.deploymentId = current.deploymentId;
  return out;
};

module.exports = {
  DeploymentGenerationError,
  DEPLOYMENT_SOURCES,
  getExpectedDeploymentId,
  getManifestDeploymentId,
  assertDeploymentConfigured,
  assertCurrentDeployment,
  isHistoricalRecord,
  getRecordDeploymentId,
  assertRecordCurrentDeployment,
  buildCurrentChainMetadata,
  decorateBlockchainTransaction,
};
