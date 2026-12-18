const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { ethers } = require('ethers');

const ROOT = path.resolve(__dirname, '..');
const RPC_URL = process.env.RPC_URL || 'http://127.0.0.1:8545';
const API_BASE = process.env.API_BASE || 'http://127.0.0.1:5000/api';
const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
const FARMER_EMAIL = process.env.FARMER_EMAIL || 'john@example.com';
const FARMER_PASSWORD = process.env.FARMER_PASSWORD || 'password123';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'phase5.admin@agrichain.local';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD) {
  throw new Error('ADMIN_PASSWORD is required; set it securely in the environment. Do not commit credentials.');
}
const MNEMONIC =
  process.env.HARDHAT_MNEMONIC ||
  'test test test test test test test test test test test junk';

const readJson = (relativePath) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));

const runTag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const batchId = `P7-${runTag}-${Math.random().toString(36).slice(2, 6)}`.slice(0, 64);
const ipfsHash = `QmPhase7Runtime${runTag}Metadata`;
const startedAt = new Date();
const checks = [];
const workflow = { batchId, transactions: {} };
let fatalError = null;

const sanitize = (value) =>
  JSON.parse(
    JSON.stringify(value, (_key, item) =>
      typeof item === 'bigint' ? item.toString() : item
    )
  );

const check = (id, description, passed, details = {}) => {
  checks.push({
    id,
    description,
    passed: Boolean(passed),
    details: sanitize(details),
  });
  return Boolean(passed);
};

const must = (condition, message) => {
  if (!condition) throw new Error(message);
};

const http = axios.create({
  baseURL: API_BASE,
  timeout: 30000,
  validateStatus: () => true,
});

const request = (method, url, { token, data, responseType } = {}) =>
  http.request({
    method,
    url,
    data,
    responseType,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });

const dataOf = (response) => response.data && response.data.data;

const expectStatus = async (id, description, requestPromise, expected) => {
  const response = await requestPromise;
  const accepted = Array.isArray(expected) ? expected : [expected];
  const passed = accepted.includes(response.status);
  check(id, description, passed, {
    status: response.status,
    expected: accepted,
    message: response.data && response.data.message,
  });
  must(
    passed,
    `${id} failed: expected HTTP ${accepted.join('/')} but received ${
      response.status
    }${response.data && response.data.message ? ` - ${response.data.message}` : ''}`
  );
  return response;
};

const waitForHealth = async () => {
  const deadline = Date.now() + 60000;
  let lastStatus = 0;
  while (Date.now() < deadline) {
    try {
      const response = await request('get', '/health');
      lastStatus = response.status;
      if (response.status === 200) return response;
    } catch (error) {
      lastStatus = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`Backend health check did not become ready (last ${lastStatus})`);
};

const login = async (id, description, email, password) => {
  const response = await expectStatus(
    id,
    description,
    request('post', '/auth/login', { data: { email, password } }),
    200
  );
  const data = dataOf(response);
  return { ...data.user, token: data.token };
};

const main = async () => {
  const deployment = readJson('blockchain/deployment.json');
  const artifact = readJson('frontend/src/contracts/SupplyChain.json');
  workflow.deployments = {
    supplyChain: deployment.address,
    chainId: deployment.chainId,
  };

  await waitForHealth();
  check('backend.health', 'Backend health endpoint is available', true, {
    apiBase: API_BASE,
  });

  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const network = await provider.getNetwork();
  check(
    'chain.network',
    'Local chain is reachable with the expected chain ID',
    String(network.chainId) === '31337',
    { rpcUrl: RPC_URL, chainId: String(network.chainId) }
  );
  must(String(network.chainId) === '31337', 'Chain ID is not 31337');

  const farmer = await login(
    'farmer.login',
    'Seeded farmer can authenticate',
    FARMER_EMAIL,
    FARMER_PASSWORD
  );
  const admin = await login(
    'admin.login',
    'Runtime administrator can authenticate',
    ADMIN_EMAIL,
    ADMIN_PASSWORD
  );
  check(
    'actor.roles',
    'Authenticated actors have the expected roles',
    farmer.role === 'Farmer' && admin.role === 'Admin',
    { farmerRole: farmer.role, adminRole: admin.role }
  );
  must(farmer.role === 'Farmer' && admin.role === 'Admin', 'Unexpected actor roles');

  const mnemonic = ethers.Mnemonic.fromPhrase(MNEMONIC);
  const farmerWallet = ethers.HDNodeWallet.fromMnemonic(
    mnemonic,
    "m/44'/60'/0'/0/1"
  ).connect(provider);
  const chain = new ethers.Contract(
    deployment.address,
    artifact.abi,
    farmerWallet
  );

  check(
    'farmer.wallet',
    'Seeded farmer wallet matches the local Hardhat signer',
    String(farmer.walletAddress || '').toLowerCase() ===
      String(farmerWallet.address).toLowerCase(),
    { walletAddress: farmer.walletAddress }
  );
  must(
    String(farmer.walletAddress || '').toLowerCase() ===
      String(farmerWallet.address).toLowerCase(),
    'Seeded farmer wallet does not match Hardhat signer index 1'
  );

  const createTx = await chain.createBatch(batchId, ipfsHash);
  const createReceipt = await createTx.wait();
  workflow.transactions.registration =
    createReceipt.hash || createReceipt.transactionHash;
  check(
    'chain.batch.created',
    'A new batch was registered directly on the SupplyChain contract',
    createReceipt.status === 1,
    {
      batchId,
      txHash: workflow.transactions.registration,
      blockNumber: createReceipt.blockNumber,
    }
  );

  const createBatch = await expectStatus(
    'batch.register',
    'Backend registers the on-chain batch record',
    request('post', '/supply-chain/batches', {
      token: farmer.token,
      data: {
        batchId,
        productName: 'Phase 7 Runtime Tomatoes',
        quantity: 90,
        unit: 'kg',
        price: 42,
        ipfsHash,
        harvestDate: '2026-12-06',
        origin: 'Nashik, Maharashtra',
        qualityGrade: 'A',
        description: 'Phase 7 runtime verification batch',
        txHash: workflow.transactions.registration,
      },
    }),
    201
  );
  check(
    'batch.qr.canonical',
    'Stored QR URL uses the canonical public passport route',
    String(dataOf(createBatch).batch.qrCodeUrl || '').endsWith(`/passport/${batchId}`),
    { qrCodeUrl: dataOf(createBatch).batch.qrCodeUrl }
  );

  const passportResponse = await expectStatus(
    'passport.get',
    'Public passport is readable without authentication',
    request('get', `/passport/${batchId}`),
    200
  );
  const passport = dataOf(passportResponse).passport;
  check(
    'passport.verified',
    'On-chain passport reports a verified state',
    passport.verification.state === 'verified' && passport.verification.verified === true,
    { verification: passport.verification }
  );
  const serializedPassport = JSON.stringify(passport);
  const privateValues = [
    'John Farmer',
    '+1234567890',
    String(farmer.walletAddress || '').toLowerCase(),
  ];
  check(
    'passport.privacy',
    'Public passport omits farmer name, phone number, and wallet address',
    privateValues.every((value) => value && !serializedPassport.includes(value)),
    { checkedValues: privateValues }
  );
  check(
    'passport.producer',
    'Public passport exposes the producer organization but not private identity',
    passport.producer.displayName === 'Green Farms' &&
      !serializedPassport.includes('John Farmer'),
    { producer: passport.producer }
  );
  check(
    'passport.freshness',
    'Freshness is elapsed-time only and states that it is not an expiry guarantee',
    passport.freshness.available === true &&
      /not a safety, expiry/i.test(passport.freshness.disclaimer),
    { freshness: passport.freshness }
  );
  check(
    'passport.timeline',
    'Public timeline contains recorded on-chain evidence',
    Array.isArray(passport.timeline) &&
      passport.timeline.length >= 1 &&
      passport.timeline.every((entry) => entry.timestamp),
    { events: passport.timeline.length }
  );
  check(
    'passport.sustainability.placeholder',
    'Sustainability stays explicitly unavailable when no finalized assessment exists',
    passport.sustainability.available === false &&
      /no environmental score is being claimed/i.test(passport.sustainability.message),
    { sustainability: passport.sustainability }
  );

  const unknown = await request('get', '/passport/P7-DOES-NOT-EXIST');
  check(
    'passport.unknown',
    'Unknown batch IDs return a clear 404 instead of a fabricated passport',
    unknown.status === 404 && unknown.data && unknown.data.success === false,
    { status: unknown.status, message: unknown.data && unknown.data.message }
  );

  const deniedLabel = await request('get', `/passport/${batchId}/label`);
  check(
    'label.denied',
    'Label metadata requires authentication',
    deniedLabel.status === 401,
    { status: deniedLabel.status }
  );

  const label = await expectStatus(
    'label.info',
    'Authorized farmer can read canonical label metadata',
    request('get', `/passport/${batchId}/label`, { token: farmer.token }),
    200
  );
  const labelData = dataOf(label);
  check(
    'label.canonicalUrl',
    'Label canonical URL points to the public passport',
    labelData.canonicalUrl === `${FRONTEND_URL}/passport/${batchId}`,
    { canonicalUrl: labelData.canonicalUrl }
  );
  check(
    'label.warning',
    'Label metadata warns that QR labels do not prevent physical copying',
    /cannot by itself prevent copying/i.test(labelData.labelWarning),
    { labelWarning: labelData.labelWarning }
  );

  const qr = await request('get', `/passport/${batchId}/qr.png`, {
    responseType: 'arraybuffer',
  });
  check(
    'label.qr.public',
    'Public QR image is served as a PNG without authentication',
    qr.status === 200 &&
      String(qr.headers['content-type'] || '').includes('image/png') &&
      qr.data.byteLength > 100,
    {
      status: qr.status,
      contentType: qr.headers['content-type'],
      bytes: qr.data && qr.data.byteLength,
    }
  );

  const labelPng = await request('get', `/passport/${batchId}/label.png`, {
    token: farmer.token,
    responseType: 'arraybuffer',
  });
  check(
    'label.download',
    'Authorized farmer can download the printable QR PNG',
    labelPng.status === 200 &&
      String(labelPng.headers['content-type'] || '').includes('image/png') &&
      labelPng.data.byteLength > 100,
    {
      status: labelPng.status,
      contentType: labelPng.headers['content-type'],
      bytes: labelPng.data && labelPng.data.byteLength,
    }
  );

  const scan = await expectStatus(
    'scan.record',
    'Public scan telemetry is accepted',
    request('post', `/passport/${batchId}/scan`, {
      data: {
        source: 'manual',
        language: 'en',
        payload: 'https://passport.example/passport/P7-WRONG-BATCH',
      },
    }),
    200
  );
  const warningCodes = (dataOf(scan).warnings || []).map((entry) => entry.code);
  check(
    'scan.warnings',
    'Scan warnings flag payload mismatches without claiming counterfeiting',
    warningCodes.includes('payload-batch-mismatch') &&
      dataOf(scan).warnings.every((entry) => !/confirmed counterfeit/i.test(entry.message)),
    { warningCodes }
  );

  const invalidQuality = await request(
    'post',
    `/passport/${batchId}/quality-documents`,
    {
      token: farmer.token,
      data: { title: 'Invalid lab report', documentHash: 'not-a-valid-hash' },
    }
  );
  check(
    'quality.invalid',
    'Invalid quality document hashes are rejected',
    invalidQuality.status === 400,
    { status: invalidQuality.status }
  );

  const quality = await expectStatus(
    'quality.uploaded',
    'Quality evidence can be registered by an authorized batch participant',
    request('post', `/passport/${batchId}/quality-documents`, {
      token: farmer.token,
      data: {
        title: 'Runtime supplied lab report',
        documentType: 'lab-report',
        ipfsHash: `Qm${'1'.repeat(44)}`,
        fileName: 'runtime-lab-report.pdf',
        mimeType: 'application/pdf',
        fileSize: 2048,
      },
    }),
    201
  );
  const qualityDocument = dataOf(quality).document;
  check(
    'quality.not-certified',
    'Uploaded quality evidence is not presented as independently certified',
    qualityDocument.verificationStatus === 'Uploaded' &&
      /not been independently verified/i.test(qualityDocument.verificationBasis),
    { document: qualityDocument }
  );

  const feedback = await expectStatus(
    'feedback.submit',
    'Anonymous consumer feedback can be submitted for moderation',
    request('post', `/passport/${batchId}/feedback`, {
      data: {
        rating: 4,
        freshnessRating: 5,
        packagingRating: 4,
        issueType: 'none',
        comment: 'Phase 7 runtime consumer feedback',
      },
    }),
    201
  );
  const submittedFeedback = dataOf(feedback);
  check(
    'feedback.pending',
    'New feedback remains pending until administrator moderation',
    submittedFeedback.status === 'Pending' && submittedFeedback.verifiedPurchase === false,
    { feedback: submittedFeedback }
  );

  const publicBefore = await expectStatus(
    'feedback.public.before',
    'Pending feedback is not published automatically',
    request('get', `/passport/${batchId}/feedback`),
    200
  );
  check(
    'feedback.public.before.count',
    'Public feedback summary is empty before moderation',
    dataOf(publicBefore).summary.count === 0,
    { summary: dataOf(publicBefore).summary }
  );

  const adminFeedback = await expectStatus(
    'feedback.admin.queue',
    'Administrator can read the moderation queue',
    request('get', '/passport/admin/feedback?status=Pending', { token: admin.token }),
    200
  );
  const feedbackItem = (dataOf(adminFeedback).feedback || []).find(
    (entry) => entry.comment === 'Phase 7 runtime consumer feedback'
  );
  check(
    'feedback.admin.found',
    'Submitted feedback appears in the administrator queue',
    Boolean(feedbackItem),
    { feedbackId: feedbackItem && feedbackItem._id }
  );
  must(feedbackItem, 'Submitted feedback was not found in the moderation queue');

  const approve = await expectStatus(
    'feedback.approve',
    'Administrator can approve feedback',
    request('put', `/passport/admin/feedback/${feedbackItem._id}`, {
      token: admin.token,
      data: { status: 'Approved', notes: 'Phase 7 runtime approval' },
    }),
    200
  );
  check(
    'feedback.clientHash.hidden',
    'Moderation and public responses do not expose the scan client hash',
    approve.data &&
      JSON.stringify(approve.data).indexOf('clientHash') === -1 &&
      JSON.stringify(dataOf(adminFeedback)).indexOf('clientHash') === -1,
    { moderationStatus: dataOf(approve).feedback.status }
  );

  const publicAfter = await expectStatus(
    'feedback.public.after',
    'Approved feedback is published anonymously',
    request('get', `/passport/${batchId}/feedback`),
    200
  );
  const afterSummary = dataOf(publicAfter).summary;
  check(
    'feedback.public.after.count',
    'Approved feedback contributes to the public rating summary',
    afterSummary.count === 1 &&
      afterSummary.averageRating === 4 &&
      afterSummary.recent[0].displayName === 'Anonymous consumer',
    { summary: afterSummary }
  );

  const unauthAnalytics = await request('get', '/passport/admin/analytics');
  check(
    'analytics.denied',
    'Passport analytics requires administrator authentication',
    unauthAnalytics.status === 401,
    { status: unauthAnalytics.status }
  );

  const analytics = await expectStatus(
    'analytics.admin',
    'Administrator can read aggregate scan analytics',
    request('get', '/passport/admin/analytics?days=30', { token: admin.token }),
    200
  );
  const analyticsData = dataOf(analytics);
  const serializedAnalytics = JSON.stringify(analyticsData);
  check(
    'analytics.aggregate',
    'Analytics are aggregate-only and omit consumer identity and network addresses',
    analyticsData.scans.total >= 1 &&
      /No consumer identity/i.test(analyticsData.privacy) &&
      !serializedAnalytics.includes('clientHash') &&
      !/127\.0\.0\.1|::1/.test(serializedAnalytics),
    {
      totalScans: analyticsData.scans.total,
      sources: analyticsData.scans.bySource,
      privacy: analyticsData.privacy,
    }
  );

  const recallResponse = await expectStatus(
    'recall.create',
    'Administrator can issue a public recall',
    request('post', `/passport/${batchId}/recalls`, {
      token: admin.token,
      data: {
        severity: 'High',
        reason: 'Phase 7 runtime quality deviation',
        consumerMessage: 'Do not consume this batch until further notice.',
        actionTaken: 'Distribution paused',
        internalNotes: 'Phase 7 runtime recall audit note',
      },
    }),
    201
  );
  const recall = dataOf(recallResponse).recall;
  check(
    'recall.snapshot',
    'Recall audit record preserves the blockchain registration snapshot',
    recall.status === 'Active' &&
      recall.auditTrail.length === 1 &&
      /^0x[a-f0-9]{64}$/i.test(recall.blockchainSnapshot.registrationTxHash),
    { recall }
  );

  const activePassport = await expectStatus(
    'recall.passport.active',
    'Active recall is surfaced on the public passport',
    request('get', `/passport/${batchId}`),
    200
  );
  check(
    'recall.passport.active.flag',
    'Active recall warning message is visible to consumers',
    dataOf(activePassport).passport.recall.active === true &&
      /Do not consume/i.test(dataOf(activePassport).passport.recall.message),
    { recall: dataOf(activePassport).passport.recall }
  );

  await expectStatus(
    'recall.resolve',
    'Administrator can resolve a recall with an audit note',
    request('put', `/passport/${batchId}/recalls/${recall._id}`, {
      token: admin.token,
      data: {
        status: 'Resolved',
        resolution: 'Retested and withdrawn from sale',
        notes: 'Phase 7 runtime resolution',
      },
    }),
    200
  );

  const resolvedPassport = await expectStatus(
    'recall.passport.resolved',
    'Resolved passport remains readable after the active recall ends',
    request('get', `/passport/${batchId}`),
    200
  );
  const resolvedRecall = dataOf(resolvedPassport).passport.recall;
  check(
    'recall.history.preserved',
    'Resolved recall history is preserved with its resolution',
    resolvedRecall.active === false &&
      resolvedRecall.records.length === 1 &&
      resolvedRecall.records[0].resolution === 'Retested and withdrawn from sale',
    { recall: resolvedRecall }
  );

  const recallRegister = await expectStatus(
    'recall.register',
    'Administrator can read the recall audit register',
    request('get', `/passport/admin/recalls?batchId=${batchId}`, {
      token: admin.token,
    }),
    200
  );
  const storedRecall = (dataOf(recallRegister).recalls || [])[0];
  check(
    'recall.auditTrail',
    'Recall audit trail retains both issue and resolution actions',
    storedRecall &&
      storedRecall.auditTrail.length === 2 &&
      storedRecall.blockchainSnapshot.chainEvents.length >= 1,
    {
      auditEntries: storedRecall && storedRecall.auditTrail.length,
      chainEvents: storedRecall && storedRecall.blockchainSnapshot.chainEvents.length,
    }
  );

  const frontendPaths = ['/scan', `/passport/${batchId}`, '/dashboard/admin/passport'];
  try {
    const responses = await Promise.all(
      frontendPaths.map((frontendPath) =>
        axios.get(`${FRONTEND_URL}${frontendPath}`, {
          timeout: 15000,
          headers: { Accept: 'text/html' },
          validateStatus: () => true,
        })
      )
    );
    check(
      'frontend.routes',
      'Frontend serves the scan, passport, and admin passport routes',
      responses.every((response) => response.status === 200 && /<html/i.test(String(response.data))),
      {
        statuses: responses.map((response) => response.status),
        paths: frontendPaths,
      }
    );

    const bundle = await axios.get(`${FRONTEND_URL}/static/js/bundle.js`, {
      timeout: 20000,
      responseType: 'text',
      validateStatus: () => true,
    });
    const bundleText = String(bundle.data || '');
    check(
      'frontend.bundle',
      'Frontend development bundle contains the Phase 7 scan, passport, and admin screens',
      bundle.status === 200 &&
        bundleText.includes('Consumer passport operations') &&
        bundleText.includes('submitFeedback') &&
        bundleText.includes('agrichain-passport-language'),
      { status: bundle.status, bytes: bundleText.length }
    );
  } catch (frontendError) {
    check(
      'frontend.routes',
      'Frontend serves the scan, passport, and admin passport routes',
      false,
      { message: frontendError.message, frontendUrl: FRONTEND_URL }
    );
  }
};

const writeEvidence = () => {
  const finishedAt = new Date();
  const passed = checks.filter((entry) => entry.passed).length;
  const failed = checks.length - passed;
  const evidence = sanitize({
    title: 'AgriChain Phase 7 public passport runtime verification',
    generatedAt: finishedAt.toISOString(),
    startedAt: startedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    runTag,
    environment: {
      root: ROOT,
      rpcUrl: RPC_URL,
      apiBase: API_BASE,
      frontendUrl: FRONTEND_URL,
      chainId: '31337',
    },
    workflow,
    checks,
    summary: {
      total: checks.length,
      passed,
      failed,
      status: failed === 0 && !fatalError ? 'PASSED' : 'FAILED',
    },
    fatalError: fatalError
      ? { message: fatalError.message, stack: fatalError.stack }
      : null,
  });
  const outputPath = path.join(ROOT, 'audit/phase7-runtime-evidence.json');
  fs.writeFileSync(outputPath, JSON.stringify(evidence, null, 2));
  return { outputPath, evidence };
};

main()
  .then(() => {
    const { outputPath, evidence } = writeEvidence();
    console.log(
      JSON.stringify(
        {
          status: evidence.summary.status,
          checks: evidence.summary.total,
          passed: evidence.summary.passed,
          failed: evidence.summary.failed,
          evidence: outputPath,
        },
        null,
        2
      )
    );
    if (evidence.summary.status !== 'PASSED') process.exitCode = 1;
  })
  .catch((error) => {
    fatalError = error;
    check('runtime.fatal', 'Runtime verification completed without fatal errors', false, {
      message: error.message,
    });
    const { outputPath, evidence } = writeEvidence();
    console.error(
      JSON.stringify(
        {
          status: evidence.summary.status,
          fatalError: error.message,
          evidence: outputPath,
        },
        null,
        2
      )
    );
    process.exitCode = 1;
  });

