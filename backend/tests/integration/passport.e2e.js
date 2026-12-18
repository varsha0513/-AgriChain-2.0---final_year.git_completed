/**
 * Phase 7 public passport end-to-end integration test.
 *
 * Uses the isolated Phase 3 stack (Hardhat on 8547, backend on 5056,
 * mongodb-memory-server) to exercise public passport privacy, scan monitoring,
 * secure labels, recall audit behavior, quality document status, and feedback
 * moderation against the real Express API and SupplyChain contract.
 */
const { ethers } = require('ethers');
const jwt = require('jsonwebtoken');

const { startStack, stopStack, TEST_JWT_SECRET } = require('./phase3Harness');
const User = require('../../models/User');

let stack;
let ctx;
let batchId;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const request = async (method, path, { body, token } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${stack.backendUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      json = await res.json();
    } catch (error) {
      json = null;
    }
  }
  return { status: res.status, body: json, headers: res.headers };
};

const api = {
  get: (path, token) => request('GET', path, { token }),
  post: (path, body, token) => request('POST', path, { body, token }),
  put: (path, body, token) => request('PUT', path, { body, token }),
};

const signToken = (user) => jwt.sign({ id: user._id.toString() }, TEST_JWT_SECRET, { expiresIn: '1d' });

const expectOk = (res, status, label) => {
  if (res.status !== status || !res.body?.success) {
    throw new Error(`${label} failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return res.body;
};

const supplyChainWith = (wallet) =>
  new ethers.Contract(stack.contractAddress, stack.supplyChainAbi, wallet);

beforeAll(async () => {
  stack = await startStack();

  const [farmer, admin] = await User.create([
    {
      name: 'Private Phase 7 Farmer',
      email: 'farmer.phase7@agrichain.test',
      password: 'FarmerPass123!',
      walletAddress: stack.farmerWallet.address,
      phoneNumber: '+919777777777',
      role: 'Farmer',
      organization: 'Phase 7 Green Farms',
      isActive: true,
      farmerProfile: {
        fullName: 'Private Phase 7 Farmer',
        mobileNumber: '+919777777777',
        farmLocation: 'Private Phase 7 Farm Address',
      },
    },
    {
      name: 'Phase 7 Administrator',
      email: 'admin.phase7@agrichain.test',
      password: 'AdminPass123!',
      walletAddress: stack.ownerWallet.address,
      role: 'Admin',
      organization: 'AgriChain Administration',
      isActive: true,
    },
  ]);

  ctx = {
    farmer,
    admin,
    farmerToken: signToken(farmer),
    adminToken: signToken(admin),
  };

  await sleep(1500);
});

afterAll(async () => {
  await stopStack(stack);
});

describe('Phase 7 public consumer passport', () => {
  it('registers an on-chain batch and returns a verified, privacy-safe passport', async () => {
    batchId = `BATCH-P7-${Date.now()}`;
    const ipfsHash = 'QmPhase7IntegrationMetadataHash';
    const chain = supplyChainWith(stack.farmerWallet);

    const tx = await chain.createBatch(batchId, ipfsHash);
    const receipt = await tx.wait();

    const createRes = await api.post(
      '/api/supply-chain/batches',
      {
        batchId,
        productName: 'Phase 7 Passport Tomatoes',
        quantity: 120,
        unit: 'kg',
        price: 35,
        ipfsHash,
        harvestDate: '2026-12-01',
        origin: 'Nashik, Maharashtra',
        qualityGrade: 'A',
        description: 'Phase 7 public passport integration batch',
        txHash: receipt.hash,
      },
      ctx.farmerToken
    );
    expectOk(createRes, 201, 'Batch registration');

    const passportRes = await api.get(`/api/passport/${batchId}`);
    const passport = expectOk(passportRes, 200, 'Public passport').data.passport;

    expect(passport.batch.batchId).toBe(batchId);
    expect(passport.verification.state).toBe('verified');
    expect(passport.verification.verified).toBe(true);
    expect(passport.producer.displayName).toBe('Phase 7 Green Farms');
    expect(passport.freshness.disclaimer).toMatch(/not a safety, expiry/i);
    expect(passport.sustainability.available).toBe(false);
    expect(passport.timeline.length).toBeGreaterThanOrEqual(1);

    const serialized = JSON.stringify(passport);
    expect(serialized).not.toContain('Private Phase 7 Farmer');
    expect(serialized).not.toContain('+919777777777');
    expect(serialized).not.toContain('Private Phase 7 Farm Address');
    expect(serialized).not.toContain(stack.farmerWallet.address.toLowerCase());
    expect(serialized).not.toContain(stack.farmerWallet.address);
  });

  it('returns a clear 404 for an unknown batch and records scan warnings', async () => {
    const unknown = await api.get('/api/passport/BATCH-P7-DOES-NOT-EXIST');
    expect(unknown.status).toBe(404);
    expect(unknown.body.success).toBe(false);

    const scan = await api.post(`/api/passport/${batchId}/scan`, {
      source: 'manual',
      language: 'en',
      payload: `https://passport.example/wrong-batch`,
    });
    const body = expectOk(scan, 200, 'Scan monitoring');
    expect(body.data.warnings.map((warning) => warning.code)).toContain('payload-batch-mismatch');
  });

  it('protects labels and serves canonical QR images', async () => {
    const denied = await api.get(`/api/passport/${batchId}/label`);
    expect(denied.status).toBe(401);

    const label = expectOk(
      await api.get(`/api/passport/${batchId}/label`, ctx.farmerToken),
      200,
      'Label information'
    ).data;
    expect(label.canonicalUrl).toMatch(new RegExp(`/passport/${batchId}$`));
    expect(label.labelWarning).toMatch(/cannot by itself prevent copying/i);

    const png = await fetch(`${stack.backendUrl}/api/passport/${batchId}/qr.png`);
    expect(png.status).toBe(200);
    expect(png.headers.get('content-type')).toBe('image/png');
    expect((await png.arrayBuffer()).byteLength).toBeGreaterThan(100);

    const download = await api.get(`/api/passport/${batchId}/label.png`, ctx.farmerToken);
    expect(download.status).toBe(200);
    expect(download.headers.get('content-type')).toBe('image/png');
  });

  it('registers quality evidence as uploaded, not on-chain certified', async () => {
    const invalid = await api.post(
      `/api/passport/${batchId}/quality-documents`,
      { title: 'Invalid hash document', documentHash: 'not-a-hash' },
      ctx.farmerToken
    );
    expect(invalid.status).toBe(400);

    const ipfsHash = `Qm${'1'.repeat(44)}`;
    const documentRes = await api.post(
      `/api/passport/${batchId}/quality-documents`,
      {
        title: 'Uploader supplied lab report',
        documentType: 'lab-report',
        ipfsHash,
        fileName: 'lab-report.pdf',
        mimeType: 'application/pdf',
        fileSize: 1234,
      },
      ctx.farmerToken
    );
    const document = expectOk(documentRes, 201, 'Quality document registration').data.document;
    expect(document.verificationStatus).toBe('Uploaded');
    expect(document.verificationBasis).toMatch(/not been independently verified/i);

    const passport = expectOk(
      await api.get(`/api/passport/${batchId}`),
      200,
      'Passport after document'
    ).data.passport;
    const uploaded = passport.quality.documents.find((entry) => entry.title === 'Uploader supplied lab report');
    expect(uploaded).toMatchObject({
      verificationStatus: 'Uploaded',
      storageStatus: 'ipfs-reference',
    });
    expect(passport.quality.disclaimer).toMatch(/not a certification/i);
  });

  it('moderates anonymous feedback before publishing it', async () => {
    const submit = await api.post(`/api/passport/${batchId}/feedback`, {
      rating: 4,
      freshnessRating: 5,
      packagingRating: 4,
      issueType: 'none',
      comment: 'Integration public feedback',
    });
    const submitted = expectOk(submit, 201, 'Feedback submission').data;
    expect(submitted.status).toBe('Pending');
    expect(submitted.verifiedPurchase).toBe(false);

    const before = expectOk(
      await api.get(`/api/passport/${batchId}/feedback`),
      200,
      'Public feedback before moderation'
    ).data;
    expect(before.summary.count).toBe(0);

    const pending = expectOk(
      await api.get('/api/passport/admin/feedback?status=Pending', ctx.adminToken),
      200,
      'Admin feedback queue'
    ).data.feedback;
    const item = pending.find((entry) => entry.comment === 'Integration public feedback');
    expect(item).toBeTruthy();
    expect(item.clientHash).toBeUndefined();

    expectOk(
      await api.put(
        `/api/passport/admin/feedback/${item._id}`,
        { status: 'Approved', notes: 'Valid integration feedback' },
        ctx.adminToken
      ),
      200,
      'Feedback approval'
    );

    const after = expectOk(
      await api.get(`/api/passport/${batchId}/feedback`),
      200,
      'Public feedback after moderation'
    ).data;
    expect(after.summary.count).toBe(1);
    expect(after.summary.recent[0].displayName).toBe('Anonymous consumer');
    expect(after.summary.recent[0].comment).toBe('Integration public feedback');
  });

  it('maintains a recall audit trail and preserves resolved recall history', async () => {
    const recallRes = await api.post(
      `/api/passport/${batchId}/recalls`,
      {
        severity: 'High',
        reason: 'Integration quality deviation',
        consumerMessage: 'Do not consume this batch until further notice.',
        actionTaken: 'Distribution paused',
        internalNotes: 'Created by integration test',
      },
      ctx.adminToken
    );
    const recall = expectOk(recallRes, 201, 'Recall creation').data.recall;
    expect(recall.status).toBe('Active');
    expect(recall.auditTrail).toHaveLength(1);
    expect(recall.blockchainSnapshot.registrationTxHash).toMatch(/^0x[a-f0-9]{64}$/i);

    const activePassport = expectOk(
      await api.get(`/api/passport/${batchId}`),
      200,
      'Passport with active recall'
    ).data.passport;
    expect(activePassport.recall.active).toBe(true);
    expect(activePassport.recall.message).toMatch(/Do not consume/i);

    expectOk(
      await api.put(
        `/api/passport/${batchId}/recalls/${recall._id}`,
        {
          status: 'Resolved',
          resolution: 'Retested and withdrawn from sale',
          notes: 'Integration resolution note',
        },
        ctx.adminToken
      ),
      200,
      'Recall resolution'
    );

    const resolvedPassport = expectOk(
      await api.get(`/api/passport/${batchId}`),
      200,
      'Passport after recall resolution'
    ).data.passport;
    expect(resolvedPassport.recall.active).toBe(false);
    expect(resolvedPassport.recall.records).toHaveLength(1);
    expect(resolvedPassport.recall.records[0].resolution).toBe('Retested and withdrawn from sale');

    const recalls = expectOk(
      await api.get(`/api/passport/admin/recalls?batchId=${batchId}`, ctx.adminToken),
      200,
      'Recall register'
    ).data.recalls;
    expect(recalls[0].auditTrail).toHaveLength(2);
    expect(recalls[0].blockchainSnapshot.chainEvents.length).toBeGreaterThanOrEqual(1);
  });

  it('returns aggregate-only scan analytics to administrators', async () => {
    const res = await api.get('/api/passport/admin/analytics?days=30', ctx.adminToken);
    const analytics = expectOk(res, 200, 'Passport analytics').data;
    expect(analytics.scans.total).toBeGreaterThanOrEqual(1);
    expect(analytics.scans.bySource.map((entry) => entry.source)).toContain('manual');
    expect(analytics.privacy).toMatch(/No consumer identity/i);
    expect(analytics).not.toHaveProperty('clientHash');
    expect(JSON.stringify(analytics)).not.toMatch(/127\.0\.0\.1|::1/);
  });
});
