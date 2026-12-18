/**
 * Phase 5 finance portal end-to-end integration test.
 *
 * Uses an isolated MongoDB memory server and an isolated backend process.
 * No Hardhat node is required: the Microloan contract is intentionally not
 * configured, so this suite verifies the deterministic finance flow and the
 * chain-action fail-closed behavior without touching any real funds.
 */
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../../models/User');
const Loan = require('../../models/Loan');
const LoanOffer = require('../../models/LoanOffer');

const BACKEND_DIR = path.resolve(__dirname, '..', '..');
const BACKEND_PORT = Number(process.env.PHASE5_BACKEND_PORT || 5062);
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const TEST_JWT_SECRET = 'phase5-finance-integration-secret';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const walletAddress = () => `0x${crypto.randomBytes(20).toString('hex')}`;

const signToken = (user) =>
  jwt.sign({ id: user._id.toString() }, TEST_JWT_SECRET, { expiresIn: '1d' });

const waitForHttp = async (url, timeoutMs = 60000) => {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (res.ok) return;
    } catch (error) {
      lastError = error;
    }
    await sleep(400);
  }
  throw new Error(`HTTP endpoint did not become ready: ${url} (${lastError && lastError.message})`);
};

const killTree = (child) => {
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
};

let mongo;
let backend;
let logs = [];
let farmer;
let financier;
let farmerToken;
let financierToken;

const request = async (method, apiPath, { body, token } = {}) => {
  const response = await fetch(`${BACKEND_URL}${apiPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  let json = null;
  try {
    json = await response.json();
  } catch (error) {
    json = null;
  }
  return { status: response.status, body: json };
};

const expectStatus = (res, status, label) => {
  if (res.status !== status) {
    throw new Error(`${label} expected ${status} but got ${res.status}: ${JSON.stringify(res.body)}`);
  }
  return res.body;
};

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  const mongoUri = mongo.getUri('agrichain_phase5_finance');

  backend = spawn(process.execPath, ['server.js'], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(BACKEND_PORT),
      MONGODB_URI: mongoUri,
      JWT_SECRET: TEST_JWT_SECRET,
      JWT_EXPIRE: '1d',
      BLOCKCHAIN_RPC_URL: 'http://127.0.0.1:59999',
      CONTRACT_ADDRESS: '0x0000000000000000000000000000000000000000',
      ESCROW_CONTRACT_ADDRESS: '0x0000000000000000000000000000000000000000',
      CROP_SALE_SETTLEMENT_ADDRESS: '0x0000000000000000000000000000000000000000',
      MICROLOAN_CONTRACT_ADDRESS: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  backend.stdout.on('data', (data) => logs.push(`[backend] ${data.toString().trimEnd()}`));
  backend.stderr.on('data', (data) => logs.push(`[backend:err] ${data.toString().trimEnd()}`));

  try {
    await waitForHttp(`${BACKEND_URL}/api/health`);
  } catch (error) {
    throw new Error(`${error.message}\n${logs.slice(-30).join('\n')}`);
  }

  await mongoose.connect(mongoUri);

  [farmer, financier] = await User.create([
    {
      name: 'Phase 5 Farmer',
      email: 'phase5.farmer@agrichain.test',
      password: 'FarmerPass123!',
      walletAddress: walletAddress(),
      role: 'Farmer',
      organization: 'Phase 5 Farm',
      isActive: true,
    },
    {
      name: 'Phase 5 Financier',
      email: 'phase5.financier@agrichain.test',
      password: 'FinancierPass123!',
      walletAddress: walletAddress(),
      role: 'Financier',
      organization: 'Phase 5 Capital',
      financierProfile: {
        organizationName: 'Phase 5 Capital',
        registrationNumber: 'P5TEST',
        contactNumber: '9999999999',
        city: 'Pune',
        state: 'Maharashtra',
        verificationStatus: 'Pending',
      },
      isActive: true,
    },
  ]);

  farmerToken = signToken(farmer);
  financierToken = signToken(financier);
});

afterAll(async () => {
  try {
    await mongoose.disconnect();
  } catch (error) {
    /* ignore */
  }
  killTree(backend);
  if (mongo) {
    try {
      await mongo.stop();
    } catch (error) {
      /* ignore */
    }
  }
});

test('public repayment calculator returns a deterministic quote', async () => {
  const res = await request('POST', '/api/finance/calculator', {
    body: {
      principalPaise: 1000000,
      annualInterestRateBps: 1200,
      durationMonths: 12,
      repaymentFrequency: 'Monthly',
      interestMethod: 'ReducingBalance',
    },
  });
  const body = expectStatus(res, 200, 'calculator');
  expect(body.success).toBe(true);
  expect(body.data.quote.totalRepaymentPaise).toBeGreaterThan(1000000);
  expect(Array.isArray(body.data.quote.schedule) || body.data.quote.periods > 0).toBe(true);
});

test('unverified financier cannot access the farmer directory', async () => {
  const res = await request('GET', '/api/finance/farmers', { token: financierToken });
  expectStatus(res, 403, 'unverified financier directory');
});

test('farmer cannot share an application with an unverified financier', async () => {
  const res = await request('POST', '/api/finance/applications', {
    token: farmerToken,
    body: {
      requestedAmountPaise: 1000000,
      purpose: 'SeedsAndInputs',
      durationMonths: 6,
      repaymentFrequency: 'Monthly',
      financierId: financier._id.toString(),
    },
  });
  expectStatus(res, 400, 'unverified consent');
});

test('verified financier can receive consent and see the farmer', async () => {
  await User.updateOne(
    { _id: financier._id },
    { $set: { 'financierProfile.verificationStatus': 'Verified' } }
  );

  const consent = await request('POST', '/api/finance/consents', {
    token: farmerToken,
    body: {
      financierId: financier._id.toString(),
      scopes: ['FinancialProfile', 'HealthScore', 'Applications', 'LoanServicing'],
    },
  });
  expectStatus(consent, 201, 'grant consent');

  const farmers = await request('GET', '/api/finance/farmers', { token: financierToken });
  const body = expectStatus(farmers, 200, 'farmer directory');
  expect(body.data.some((row) => String(row.id || row._id) === String(farmer._id))).toBe(true);
});

test('application, offer, and acceptance create a loan', async () => {
  const application = await request('POST', '/api/finance/applications', {
    token: farmerToken,
    body: {
      requestedAmountPaise: 1000000,
      purpose: 'SeedsAndInputs',
      purposeNotes: 'Phase 5 integration test',
      durationMonths: 6,
      repaymentFrequency: 'Monthly',
      financierId: financier._id.toString(),
    },
  });
  const applicationBody = expectStatus(application, 201, 'create application');
  const applicationId = applicationBody.data._id;

  const requests = await request('GET', '/api/finance/applications', { token: financierToken });
  const requestsBody = expectStatus(requests, 200, 'financier requests');
  expect(requestsBody.data.some((row) => String(row._id) === String(applicationId))).toBe(true);

  const offer = await request('POST', `/api/finance/applications/${applicationId}/offers`, {
    token: financierToken,
    body: {
      amountPaise: 1000000,
      annualInterestRateBps: 1200,
      durationMonths: 6,
      repaymentFrequency: 'Monthly',
      interestMethod: 'ReducingBalance',
      autoRepaymentBps: 2500,
      conditions: 'Phase 6 automatic repayment integration test offer',
    },
  });
  const offerBody = expectStatus(offer, 201, 'create offer');
  expect(offerBody.data.autoRepaymentBps).toBe(2500);

  const storedOffer = await LoanOffer.findById(offerBody.data._id).lean();
  expect(storedOffer.autoRepaymentBps).toBe(2500);

  const accepted = await request('POST', `/api/finance/offers/${offerBody.data._id}/accept`, {
    token: farmerToken,
  });
  expectStatus(accepted, 200, 'accept offer');

  const loans = await request('GET', '/api/finance/loans', { token: farmerToken });
  const loansBody = expectStatus(loans, 200, 'farmer loans');
  expect(loansBody.data).toHaveLength(1);
  expect(loansBody.data[0].status).toBe('AwaitingOnChain');
  expect(loansBody.data[0].autoRepayment?.bps).toBe(2500);
  expect(loansBody.data[0].autoRepayment?.authorized).toBe(false);

  const storedLoan = await Loan.findById(loansBody.data[0]._id).lean();
  expect(storedLoan.terms.termsVersion).toBe('2.0');
  expect(storedLoan.terms.snapshot.autoRepaymentBps).toBe(2500);
  expect(storedLoan.autoRepayment.bps).toBe(2500);
  expect(storedLoan.autoRepayment.required).toBe(true);
  expect(storedLoan.autoRepayment.authorized).toBe(false);
});

test('chain action fails closed when Microloan is not configured', async () => {
  const loans = await request('GET', '/api/finance/loans', { token: farmerToken });
  const loansBody = expectStatus(loans, 200, 'farmer loans for chain test');
  const loanId = loansBody.data[0]._id;

  const res = await request('POST', `/api/finance/loans/${loanId}/chain/create`, {
    token: financierToken,
  });
  expect(res.status).toBeGreaterThanOrEqual(400);
  expect(res.body.success).not.toBe(true);

  const after = await request('GET', `/api/finance/loans/${loanId}`, { token: farmerToken });
  const afterBody = expectStatus(after, 200, 'loan after failed chain action');
  expect(afterBody.data.loan.status).toBe('AwaitingOnChain');
  expect(afterBody.data.loan.chain?.createTxHash).toBeFalsy();
});
