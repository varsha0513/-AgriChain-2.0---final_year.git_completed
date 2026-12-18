/**
 * Isolated Phase 3 supply chain integration stack.
 *
 * Hardhat RPC : 127.0.0.1:8547
 * Backend API : 127.0.0.1:5056
 * MongoDB     : mongodb-memory-server (never the real database)
 */
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { ethers } = require('ethers');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const BACKEND_DIR = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(BACKEND_DIR, '..');
const BLOCKCHAIN_DIR = path.join(REPO_ROOT, 'blockchain');

const RPC_URL = 'http://127.0.0.1:8547';
const BACKEND_PORT = 5056;
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const HARDHAT_MNEMONIC = 'test test test test test test test test test test test junk';
const TEST_JWT_SECRET = 'phase3-integration-jwt-secret-not-a-real-secret';
const NPX = process.platform === 'win32' ? 'npx.cmd' : 'npx';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForRpc(provider, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      await provider.getBlockNumber();
      return;
    } catch (error) {
      lastError = error;
      await sleep(500);
    }
  }
  throw new Error(`Hardhat RPC did not become ready: ${lastError && lastError.message}`);
}

async function waitForHttp(url, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch (error) {
      lastError = error;
    }
    await sleep(500);
  }
  throw new Error(`HTTP endpoint did not become ready: ${url} (${lastError && lastError.message})`);
}

function killTree(child) {
  if (!child || child.killed) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(-child.pid, 'SIGKILL');
    }
  } catch (error) {
    /* ignore */
  }
}

function makeWallet(provider, index) {
  const path42 = `m/44'/60'/0'/0/${index}`;
  return ethers.HDNodeWallet.fromPhrase(HARDHAT_MNEMONIC, '', path42).connect(provider);
}

async function startStack() {
  const logs = [];
  const record = (label) => (data) => logs.push(`[${label}] ${data.toString().trimEnd()}`);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agrichain-phase3-'));
  const supplyChainDeploymentFile = path.join(tmpDir, 'deployment.json');
  const deploymentGenerationId = `phase3-itest-${Date.now()}`;

  const hardhat = spawn(
    NPX,
    ['hardhat', 'node', '--config', 'hardhat.integration.config.js', '--port', '8547'],
    {
      cwd: BLOCKCHAIN_DIR,
      env: { ...process.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: true,
    }
  );
  hardhat.stdout.on('data', record('hardhat'));
  hardhat.stderr.on('data', record('hardhat:err'));

  const provider = new ethers.JsonRpcProvider(RPC_URL, 31337, {
    cacheTimeout: -1,
    staticNetwork: true,
  });

  try {
    await waitForRpc(provider);
  } catch (error) {
    killTree(hardhat);
    throw new Error(`${error.message}\n${logs.join('\n')}`);
  }

  const artifactPath = path.join(
    BLOCKCHAIN_DIR,
    'artifacts/contracts/SupplyChain.sol/SupplyChain.json'
  );
  if (!fs.existsSync(artifactPath)) {
    killTree(hardhat);
    throw new Error('SupplyChain artifact missing. Run: cd blockchain && npx hardhat compile');
  }

  const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
  const ownerWallet = makeWallet(provider, 0);
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, ownerWallet);
  const supplyChain = await factory.deploy();
  await supplyChain.waitForDeployment();
  const contractAddress = await supplyChain.getAddress();
  fs.writeFileSync(supplyChainDeploymentFile, JSON.stringify({
    address: contractAddress,
    chainId: '31337',
    deploymentGenerationId,
    deploymentId: deploymentGenerationId,
    network: 'localhost',
    isolatedTest: true,
    deployedAt: new Date().toISOString(),
  }, null, 2));

  const farmerWallet = makeWallet(provider, 1);
  const distributorWallet = makeWallet(provider, 2);
  const retailerWallet = makeWallet(provider, 6);
  const transporterWallet = makeWallet(provider, 8);

  const roleAssignments = [
    [farmerWallet.address, 1],
    [distributorWallet.address, 2],
    [transporterWallet.address, 3],
    [retailerWallet.address, 4],
  ];

  for (const [wallet, role] of roleAssignments) {
    const tx = await supplyChain.assignRole(wallet, role);
    await tx.wait();
  }

  let mongo;
  try {
    mongo = await MongoMemoryServer.create();
  } catch (error) {
    killTree(hardhat);
    throw new Error(`Failed to start isolated MongoDB: ${error.message}`);
  }
  const mongoUri = mongo.getUri('agrichain_phase3_integration');

  const backendEnv = {
    ...process.env,
    NODE_ENV: 'development',
    PORT: String(BACKEND_PORT),
    MONGODB_URI: mongoUri,
    JWT_SECRET: TEST_JWT_SECRET,
    JWT_EXPIRE: '1d',
    BLOCKCHAIN_RPC_URL: RPC_URL,
    CONTRACT_ADDRESS: contractAddress,
    SUPPLYCHAIN_DEPLOYMENT_FILE: supplyChainDeploymentFile,
    CHAIN_DEPLOYMENT_ID: deploymentGenerationId,
    CHAIN_DEPLOYMENT_GENERATION: deploymentGenerationId,
    ESCROW_CONTRACT_ADDRESS: '0x0000000000000000000000000000000000000000',
  };

  const backend = spawn(process.execPath, ['server.js'], {
    cwd: BACKEND_DIR,
    env: backendEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  backend.stdout.on('data', record('backend'));
  backend.stderr.on('data', record('backend:err'));

  try {
    await waitForHttp(`${BACKEND_URL}/api/health`);
  } catch (error) {
    killTree(hardhat);
    killTree(backend);
    await mongo.stop();
    throw new Error(`${error.message}\n--- server logs ---\n${logs.join('\n')}`);
  }

  await mongoose.connect(mongoUri);

  return {
    rpcUrl: RPC_URL,
    backendUrl: BACKEND_URL,
    contractAddress,
    supplyChainAbi: artifact.abi,
    supplyChain,
    provider,
    ownerWallet,
    farmerWallet,
    distributorWallet,
    transporterWallet,
    retailerWallet,
    mongoUri,
    logs,
    children: { hardhat, backend },
    mongo,
    jwtSecret: TEST_JWT_SECRET,
    deploymentGenerationId,
    supplyChainDeploymentFile,
    tmpDir,
  };
}

async function stopStack(stack) {
  if (!stack) return;
  try {
    await mongoose.disconnect();
  } catch (error) {
    /* ignore */
  }
  killTree(stack.children && stack.children.backend);
  killTree(stack.children && stack.children.hardhat);
  if (stack.mongo) {
    try {
      await stack.mongo.stop();
    } catch (error) {
      /* ignore */
    }
  }
  if (stack.tmpDir) {
    try { fs.rmSync(stack.tmpDir, { recursive: true, force: true }); } catch (error) { /* ignore */ }
  }
}

module.exports = {
  startStack,
  stopStack,
  RPC_URL,
  BACKEND_URL,
  TEST_JWT_SECRET,
};
