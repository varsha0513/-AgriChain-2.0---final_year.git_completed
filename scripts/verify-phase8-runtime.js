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
  process.env.HARDHAT_MNEMONIC || 'test test test test test test test test test test test junk';

const readJson = (relativePath) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));

const runTag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const batchId = `P8-${runTag}-${Math.random().toString(36).slice(2, 6)}`.slice(0, 64);
const factorKey = `runtime.energy.${runTag}`.toLowerCase();
const ipfsHash = `QmPhase8Runtime${runTag}Metadata`;
const startedAt = new Date();
const checks = [];
const workflow = { batchId, factorKey, transactions: {} };
let fatalError = null;

const sanitize = (value) =>
  JSON.parse(
    JSON.stringify(value, (_key, item) => (typeof item === 'bigint' ? item.toString() : item))
  );

const check = (id, description, passed, details = {}) => {
  checks.push({ id, description, passed: Boolean(passed), details: sanitize(details) });
  return Boolean(passed);
};

const must = (condition, message) => {
  if (!condition) throw new Error(message);
};

const http = axios.create({ baseURL: API_BASE, timeout: 30000, validateStatus: () => true });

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
    `${id} failed: expected HTTP ${accepted.join('/')} but received ${response.status}${
      response.data && response.data.message ? ` - ${response.data.message}` : ''
    }`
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
  workflow.deployments = { supplyChain: deployment.address, chainId: deployment.chainId };

  await waitForHealth();
  check('backend.health', 'Backend health endpoint is available', true, { apiBase: API_BASE });

  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const network = await provider.getNetwork();
  check(
    'chain.network',
    'Local chain is reachable with the expected chain ID',
    String(network.chainId) === '31337',
    { rpcUrl: RPC_URL, chainId: String(network.chainId) }
  );
  must(String(network.chainId) === '31337', 'Chain ID is not 31337');

  const farmer = await login('farmer.login', 'Seeded farmer can authenticate', FARMER_EMAIL, FARMER_PASSWORD);
  const admin = await login('admin.login', 'Runtime administrator can authenticate', ADMIN_EMAIL, ADMIN_PASSWORD);
  check(
    'actor.roles',
    'Authenticated actors have the expected roles',
    farmer.role === 'Farmer' && admin.role === 'Admin',
    { farmerRole: farmer.role, adminRole: admin.role }
  );
  must(farmer.role === 'Farmer' && admin.role === 'Admin', 'Unexpected actor roles');

  const mnemonic = ethers.Mnemonic.fromPhrase(MNEMONIC);
  const farmerWallet = ethers.HDNodeWallet.fromMnemonic(mnemonic, "m/44'/60'/0'/0/1").connect(provider);
  const chain = new ethers.Contract(deployment.address, artifact.abi, farmerWallet);

  const createTx = await chain.createBatch(batchId, ipfsHash);
  const createReceipt = await createTx.wait();
  workflow.transactions.registration = createReceipt.hash || createReceipt.transactionHash;
  check('chain.batch.created', 'A batch was registered on the SupplyChain contract', createReceipt.status === 1, {
    batchId,
    txHash: workflow.transactions.registration,
  });

  await expectStatus(
    'batch.register',
    'Backend registers the on-chain batch record',
    request('post', '/supply-chain/batches', {
      token: farmer.token,
      data: {
        batchId,
        productName: 'Phase 8 Runtime Rice',
        quantity: 100,
        unit: 'kg',
        price: 55,
        ipfsHash,
        harvestDate: '2026-12-06',
        origin: 'Thanjavur, Tamil Nadu',
        qualityGrade: 'A',
        description: 'Phase 8 sustainability runtime verification batch',
        txHash: workflow.transactions.registration,
      },
    }),
    201
  );

  const prePassport = await expectStatus(
    'passport.pre',
    'Public passport is readable before any assessment exists',
    request('get', `/passport/${batchId}`),
    200
  );
  const preSustainability = dataOf(prePassport).passport.sustainability;
  check(
    'sustainability.unavailable.before',
    'Passport states no environmental score before an assessment exists',
    preSustainability.available === false &&
      /no environmental score is being claimed/i.test(preSustainability.message),
    { sustainability: preSustainability }
  );

  const farmerFactorAttempt = await request('post', '/sustainability/admin/factors', {
    token: farmer.token,
    data: {
      key: factorKey,
      category: 'energy',
      label: 'Runtime factor (farmer attempt)',
      factorValueKgCo2ePerUnit: 0.5,
      activityUnit: 'kWh',
      source: 'Runtime verification',
    },
  });
  check(
    'factor.rbac',
    'Non-admin cannot create emission factors',
    farmerFactorAttempt.status === 403,
    { status: farmerFactorAttempt.status }
  );

  const factorResponse = await expectStatus(
    'factor.create',
    'Administrator can register a documented emission factor',
    request('post', '/sustainability/admin/factors', {
      token: admin.token,
      data: {
        key: factorKey,
        category: 'energy',
        label: 'Runtime grid electricity',
        factorValueKgCo2ePerUnit: 0.5,
        activityUnit: 'kWh',
        source: 'Phase 8 runtime verification fixture',
        sourceUrl: 'https://example.invalid/runtime-fixture',
        verification: 'documented-source',
        notes: 'Created by runtime verifier and retired at the end.',
      },
    }),
    201
  );
  const factor = dataOf(factorResponse).factor;
  workflow.factor = { id: factor._id, key: factor.key, version: factor.version };
  check(
    'factor.persisted',
    'Registered factor stores category, unit, value, and source',
    factor.key === factorKey &&
      factor.category === 'energy' &&
      factor.activityUnit === 'kWh' &&
      Number(factor.factorValueKgCo2ePerUnit) === 0.5 &&
      Boolean(factor.source),
    { factor }
  );

  const activeFactors = await expectStatus(
    'factor.list',
    'Authenticated users can list active emission factors',
    request('get', '/sustainability/factors', { token: farmer.token }),
    200
  );
  check(
    'factor.list.contains',
    'Active factor list includes the runtime factor',
    (dataOf(activeFactors).factors || []).some((entry) => entry.key === factorKey),
    { count: (dataOf(activeFactors).factors || []).length }
  );

  const unauthRecord = await request('post', `/sustainability/${batchId}/records`, {
    data: {
      category: 'energy',
      factorKey,
      quantity: 1,
      unit: 'kWh',
      dataOrigin: 'measured',
    },
  });
  check(
    'record.rbac',
    'Unauthenticated users cannot add sustainability records',
    unauthRecord.status === 401,
    { status: unauthRecord.status }
  );

  const badRecord = await request('post', `/sustainability/${batchId}/records`, {
    token: farmer.token,
    data: {
      category: 'energy',
      factorKey: `missing.${runTag}`,
      quantity: 1,
      unit: 'kWh',
      dataOrigin: 'measured',
    },
  });
  check(
    'record.validation',
    'Records require an active emission factor',
    badRecord.status === 400,
    { status: badRecord.status, message: badRecord.data && badRecord.data.message }
  );

  await expectStatus(
    'record.create.measured',
    'Farmer can add a measured activity record',
    request('post', `/sustainability/${batchId}/records`, {
      token: farmer.token,
      data: {
        category: 'energy',
        stage: 'storage',
        factorKey,
        quantity: 100,
        unit: 'kWh',
        dataOrigin: 'measured',
        occurredAt: new Date().toISOString(),
        location: 'Cold storage',
      },
    }),
    201
  );

  await expectStatus(
    'record.create.incompatible',
    'Farmer can add a record whose unit will not match the factor at calculation time',
    request('post', `/sustainability/${batchId}/records`, {
      token: farmer.token,
      data: {
        category: 'energy',
        stage: 'storage',
        factorKey,
        quantity: 5,
        unit: 'kg',
        dataOrigin: 'self-reported',
        occurredAt: new Date().toISOString(),
      },
    }),
    201
  );

  const recordsResponse = await expectStatus(
    'record.list',
    'Batch manager can list sustainability records with calculation warnings',
    request('get', `/sustainability/${batchId}/records`, { token: farmer.token }),
    200
  );
  const records = dataOf(recordsResponse).records || [];
  check(
    'record.list.verification',
    'Records expose the resolved emission factor snapshot',
    records.length === 2 &&
      records.every((entry) => entry.calculatedFactor && entry.calculatedFactor.key === factorKey),
    { count: records.length }
  );

  const assessmentResponse = await expectStatus(
    'assessment.compute',
    'Farmer can compute a transparent final assessment',
    request('post', `/sustainability/${batchId}/assessments`, {
      token: farmer.token,
      data: { status: 'final' },
    }),
    201
  );
  const assessment = dataOf(assessmentResponse).assessment;
  workflow.assessment = {
    id: assessment._id,
    version: assessment.version,
    totalKgCo2e: assessment.totals.kgCo2e,
    coveragePercent: assessment.coverage.percent,
  };
  check(
    'assessment.math',
    'Assessment computes 100 kWh x 0.5 = 50 kg CO2e and excludes the incompatible record',
    Number(assessment.totals.kgCo2e) === 50 &&
      assessment.coverage.recordCount === 2 &&
      assessment.coverage.accountedRecords === 1 &&
      Number(assessment.coverage.percent) === 50,
    { totals: assessment.totals, coverage: assessment.coverage }
  );
  check(
    'assessment.boundary',
    'Assessment exposes methodology version, boundary, and disclaimers',
    assessment.methodologyVersion === '1.0.0' &&
      Boolean(assessment.boundary && assessment.boundary.label) &&
      (assessment.disclaimers || []).some((entry) => /not a certification/i.test(entry)),
    { methodologyVersion: assessment.methodologyVersion, boundary: assessment.boundary }
  );
  check(
    'assessment.blockchain.honest',
    'Assessment is marked off-chain and does not claim environmental verification',
    assessment.blockchain.anchored === false &&
      /off-chain only/i.test(assessment.blockchain.message) &&
      /environmental claim/i.test(assessment.blockchain.note),
    { blockchain: assessment.blockchain }
  );
  check(
    'assessment.hash',
    'Assessment stores a deterministic SHA-256 hash',
    /^[a-f0-9]{64}$/.test(assessment.assessmentHash || ''),
    { assessmentHash: assessment.assessmentHash }
  );

  const latestResponse = await expectStatus(
    'assessment.latest',
    'Batch manager can read the latest assessment version',
    request('get', `/sustainability/${batchId}/assessments/latest`, { token: farmer.token }),
    200
  );
  check(
    'assessment.latest.version',
    'Latest assessment is version 1 and final',
    dataOf(latestResponse).assessment &&
      dataOf(latestResponse).assessment.version === 1 &&
      dataOf(latestResponse).assessment.status === 'final',
    { latest: dataOf(latestResponse).assessment && dataOf(latestResponse).assessment.version }
  );

  const publicResponse = await expectStatus(
    'public.summary',
    'Public eco-summary is readable without authentication',
    request('get', `/sustainability/public/${batchId}`),
    200
  );
  const publicSummary = dataOf(publicResponse).sustainability;
  check(
    'public.available',
    'Public summary exposes the finalized total and coverage',
    publicSummary.available === true &&
      Number(publicSummary.totals.kgCo2e) === 50 &&
      Number(publicSummary.coverage.percent) === 50,
    { totals: publicSummary.totals, coverage: publicSummary.coverage }
  );
  check(
    'public.privacy',
    'Public summary never leaks record identifiers or unaccounted reasons',
    !JSON.stringify(publicSummary).includes(String(records[0]?._id || '__none__')) &&
      publicSummary.coverage.unaccounted === undefined,
    { coverage: publicSummary.coverage }
  );
  check(
    'public.blockchain.caveat',
    'Public summary states an on-chain record is not independent environmental verification',
    publicSummary.blockchain.anchored === false &&
      /environmental claim/i.test(publicSummary.blockchain.note),
    { blockchain: publicSummary.blockchain }
  );

  const postPassport = await expectStatus(
    'passport.post',
    'Public passport now includes the finalized eco-summary',
    request('get', `/passport/${batchId}`),
    200
  );
  const passportSustainability = dataOf(postPassport).passport.sustainability;
  check(
    'passport.sustainability.available',
    'Passport exposes sustainability only after a final assessment exists',
    passportSustainability.available === true &&
      Number(passportSustainability.totals.kgCo2e) === 50,
    { totals: passportSustainability.totals }
  );

  const csvResponse = await expectStatus(
    'report.csv',
    'Batch manager can download the assessment as CSV',
    request('get', `/sustainability/${batchId}/assessments/${assessment._id}/report/csv`, {
      token: farmer.token,
      responseType: 'arraybuffer',
    }),
    200
  );
  const csvText = Buffer.from(csvResponse.data).toString('utf8');
  check(
    'report.csv.content',
    'CSV report contains totals, coverage, and the assessment hash',
    /totalKgCo2e/.test(csvText) && /assessmentHash/.test(csvText) && /50/.test(csvText),
    { bytes: csvText.length }
  );

  const pdfResponse = await expectStatus(
    'report.pdf',
    'Batch manager can download the assessment as PDF',
    request('get', `/sustainability/${batchId}/assessments/${assessment._id}/report/pdf`, {
      token: farmer.token,
      responseType: 'arraybuffer',
    }),
    200
  );
  const pdfBuffer = Buffer.from(pdfResponse.data);
  check(
    'report.pdf.content',
    'PDF report is a valid PDF document',
    pdfBuffer.slice(0, 5).toString() === '%PDF-' && pdfBuffer.length > 200,
    { bytes: pdfBuffer.length }
  );

  const analyticsResponse = await expectStatus(
    'analytics.admin',
    'Administrator can read aggregate sustainability analytics',
    request('get', '/sustainability/admin/analytics', { token: admin.token }),
    200
  );
  const analytics = dataOf(analyticsResponse);
  check(
    'analytics.shape',
    'Analytics returns only aggregate counts and no user identity',
    analytics.factors &&
      analytics.assessments &&
      analytics.records &&
      !JSON.stringify(analytics).includes(farmer.email || '__none__'),
    { factors: analytics.factors, assessments: analytics.assessments }
  );

  const farmerAnalytics = await request('get', '/sustainability/admin/analytics', { token: farmer.token });
  check(
    'analytics.rbac',
    'Non-admin cannot read admin sustainability analytics',
    farmerAnalytics.status === 403,
    { status: farmerAnalytics.status }
  );

  const retireResponse = await expectStatus(
    'factor.retire',
    'Administrator can retire an emission factor',
    request('patch', `/sustainability/admin/factors/${factor._id}/retire`, { token: admin.token }),
    200
  );
  check(
    'factor.retired',
    'Retired factor is marked retired',
    dataOf(retireResponse).factor.status === 'retired',
    { status: dataOf(retireResponse).factor.status }
  );

  const activeAfter = await request('get', '/sustainability/factors', { token: farmer.token });
  check(
    'factor.retired.excluded',
    'Retired factor is excluded from the active factor list',
    activeAfter.status === 200 &&
      !(activeAfter.data?.data?.factors || []).some((entry) => entry.key === factorKey),
    { status: activeAfter.status }
  );

  try {
    const frontendRoute = await axios.get(`${FRONTEND_URL}/`, {
      timeout: 20000,
      responseType: 'text',
      validateStatus: () => true,
    });
    const body = String(frontendRoute.data || '');
    check(
      'frontend.route',
      'Frontend app is served for the sustainability workspace',
      frontendRoute.status === 200 && /<div id="root">/.test(body),
      { status: frontendRoute.status, bytes: body.length }
    );

    const bundle = await axios.get(`${FRONTEND_URL}/static/js/bundle.js`, {
      timeout: 20000,
      responseType: 'text',
      validateStatus: () => true,
    });
    const bundleText = String(bundle.data || '');
    check(
      'frontend.bundle',
      'Frontend development bundle contains the sustainability workspace and eco-summary',
      bundle.status === 200 &&
        bundleText.includes('Sustainability & carbon workspace') &&
        bundleText.includes('Environmental footprint'),
      { status: bundle.status, bytes: bundleText.length }
    );
  } catch (frontendError) {
    check('frontend.route', 'Frontend serves the sustainability workspace route', false, {
      message: frontendError.message,
      frontendUrl: FRONTEND_URL,
    });
  }
};

const writeEvidence = () => {
  const finishedAt = new Date();
  const passed = checks.filter((entry) => entry.passed).length;
  const failed = checks.length - passed;
  const evidence = sanitize({
    title: 'AgriChain Phase 8 sustainability runtime verification',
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
    fatalError: fatalError ? { message: fatalError.message, stack: fatalError.stack } : null,
  });
  const outputPath = path.join(ROOT, 'audit/phase8-runtime-evidence.json');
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
        { status: evidence.summary.status, fatalError: error.message, evidence: outputPath },
        null,
        2
      )
    );
    process.exitCode = 1;
  });
