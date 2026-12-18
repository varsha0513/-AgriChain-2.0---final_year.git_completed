/**
 * Integration test harness for the marketplace escrow module.
 *
 * Boots a fully isolated local stack:
 *   1. A local Hardhat node (ephemeral, in-memory chain) on 127.0.0.1:8545.
 *   2. A fresh MarketplaceEscrow deployment on that node.
 *   3. An in-memory MongoDB (mongodb-memory-server) - never the real Atlas URI.
 *   4. The backend API server as a child process pointed at the two above.
 *
 * No live network, no real funds, no real secrets. The only private keys used
 * are the well-known public Hardhat test accounts derived from the standard
 * test mnemonic, which are throwaway and valueless.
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

const RPC_PORT = Number(process.env.PHASE2_RPC_PORT || 8645);
const RPC_URL = `http://127.0.0.1:${RPC_PORT}`;
const BACKEND_PORT = Number(process.env.PHASE2_BACKEND_PORT || 5155);
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;

// Standard, publicly documented Hardhat development mnemonic. Test-only.
const HARDHAT_MNEMONIC = 'test test test test test test test test test test test junk';

const TEST_JWT_SECRET = 'integration-jwt-secret-not-a-real-secret';
const DEFAULT_ESCROW_WEI = '1000000000000000'; // 0.001 ETH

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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agrichain-phase2-'));
  const deploymentFile = path.join(tmpDir, 'escrow-deployment.json');
  const deploymentGenerationId = `phase2-itest-${Date.now()}`;

  // 1. Local Hardhat node -----------------------------------------------------
  const hardhat = spawn(
    NPX,
    [
      'hardhat',
      'node',
      '--config',
      'hardhat.integration.config.js',
      '--port',
      String(RPC_PORT),
    ],
    {
      cwd: BLOCKCHAIN_DIR,
      env: { ...process.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: true,
    }
  );
  hardhat.stdout.on('data', record('hardhat'));
  hardhat.stderr.on('data', record('hardhat:err'));

  // Ethers v6 caches low-level RPC responses for `cacheTimeout` ms (default
  // 250). With Hardhat's instant automine every call lands inside that window,
  // so `getTransactionCount` returns the pre-mine nonce and the next tx reuses
  // it ("nonce too low"). Disable the cache and pin the static network.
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

  // 2. Deploy MarketplaceEscrow ----------------------------------------------
  const artifactPath = path.join(
    BLOCKCHAIN_DIR,
    'artifacts/contracts/MarketplaceEscrow.sol/MarketplaceEscrow.json'
  );
  if (!fs.existsSync(artifactPath)) {
    killTree(hardhat);
    throw new Error('MarketplaceEscrow artifact missing. Run: cd blockchain && npx hardhat compile');
  }
  const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));

  // Account 0 is the deployer and therefore the escrow contract owner/admin.
  const ownerWallet = makeWallet(provider, 0);
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, ownerWallet);
  const escrow = await factory.deploy();
  await escrow.waitForDeployment();
  const escrowAddress = await escrow.getAddress();
  fs.writeFileSync(
    deploymentFile,
    JSON.stringify(
      {
        address: escrowAddress,
        chainId: '31337',
        deploymentGenerationId,
        deploymentId: deploymentGenerationId,
        network: 'localhost',
        deployedAt: new Date().toISOString(),
        isolatedTest: true,
      },
      null,
      2
    )
  );

  const wallets = [0, 1, 2, 3, 4, 5].map((i) => makeWallet(provider, i));

  // 3. In-memory MongoDB ------------------------------------------------------
  let mongo;
  try {
    mongo = await MongoMemoryServer.create();
  } catch (error) {
    killTree(hardhat);
    throw new Error(
      `Failed to start mongodb-memory-server (isolated DB). No real DB was used. Cause: ${error.message}`
    );
  }
  const mongoUri = mongo.getUri('agrichain_integration');

  // 4. Backend API server -----------------------------------------------------
  const backendEnv = {
    ...process.env,
    NODE_ENV: 'development',
    PORT: String(BACKEND_PORT),
    MONGODB_URI: mongoUri,
    JWT_SECRET: TEST_JWT_SECRET,
    JWT_EXPIRE: '1d',
    BLOCKCHAIN_RPC_URL: RPC_URL,
    ESCROW_CONTRACT_ADDRESS: escrowAddress,
    ESCROW_DEPLOYMENT_FILE: deploymentFile,
    CHAIN_DEPLOYMENT_ID: deploymentGenerationId,
    CHAIN_DEPLOYMENT_GENERATION: deploymentGenerationId,
    DEFAULT_ESCROW_WEI,
    CONTRACT_ADDRESS: '0x0000000000000000000000000000000000000000',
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

  // 5. Test-side DB connection for seeding + direct assertions ---------------
  await mongoose.connect(mongoUri);

  return {
    rpcUrl: RPC_URL,
    backendUrl: BACKEND_URL,
    escrowAddress,
    escrowAbi: artifact.abi,
    provider,
    ownerWallet,
    wallets,
    mongoUri,
    logs,
    children: { hardhat, backend },
    mongo,
    jwtSecret: TEST_JWT_SECRET,
    deploymentGenerationId,
    deploymentFile,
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
    try {
      fs.rmSync(stack.tmpDir, { recursive: true, force: true });
    } catch (error) {
      /* ignore */
    }
  }
}

module.exports = {
  startStack,
  stopStack,
  RPC_URL,
  BACKEND_URL,
  DEFAULT_ESCROW_WEI,
  TEST_JWT_SECRET,
};
