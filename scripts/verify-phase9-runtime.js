const fs = require('fs');
const path = require('path');

const API_BASE = process.env.PHASE9_API_BASE || 'http://127.0.0.1:5000/api';
const ADMIN_EMAIL = process.env.PHASE9_ADMIN_EMAIL || 'phase5.admin@agrichain.local';
const ADMIN_PASSWORD = process.env.PHASE9_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD) {
  throw new Error('PHASE9_ADMIN_PASSWORD or ADMIN_PASSWORD is required; set it securely. Do not commit credentials.');
}
const OUT = path.join(__dirname, '..', 'audit', 'phase9-runtime-evidence.json');

const results = { generatedAt: new Date().toISOString(), apiBase: API_BASE, checks: [], evidence: {} };

const call = async (method, endpoint, { token, body } = {}) => {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await response.json();
  } catch (error) {
    json = null;
  }
  return { status: response.status, body: json };
};

const record = (name, passed, detail = '') => {
  results.checks.push({ name, passed: Boolean(passed), detail });
  console.log(`${passed ? 'ok  ' : 'FAIL'} - ${name}${detail ? ` (${detail})` : ''}`);
  if (!passed) results.failed = (results.failed || 0) + 1;
};

const main = async () => {
  const health = await call('GET', '/health');
  record('backend health endpoint', health.status === 200);

  const ipfs = await call('GET', '/ipfs/status');
  const ipfsAvailable = Boolean(ipfs.body?.data?.available ?? ipfs.body?.available);
  record('native IPFS is available', ipfs.status === 200 && ipfsAvailable);

  const registry = await call('GET', '/evidence/status');
  const registryStatus = registry.body?.data?.registry || registry.body?.data || registry.body || {};
  const registryAvailable = Boolean(registryStatus.available);
  record('EvidenceRegistry is reachable', registry.status === 200 && registryAvailable);
  results.evidence.evidenceRegistry = registryStatus;

  let voice = await call('POST', '/product/voice-parse', {
    body: { transcript: 'organic seeds under 500 rupees per kg cheapest', language: 'en-US' },
  });
  record('English voice search parses deterministically', voice.status === 200 && voice.body?.data?.query?.filters?.category === 'Seeds');
  record('voice search requires confirmation and performs no actions', voice.body?.data?.requiresConfirmation === true && (voice.body?.data?.actionsPerformed || []).length === 0);
  results.evidence.englishVoice = voice.body?.data?.query || null;

  const tamil = '\u0B87\u0BAF\u0BB1\u0BCD\u0B95\u0BC8 \u0BB5\u0BBF\u0BA4\u0BC8\u0B95\u0BB3\u0BCD';
  voice = await call('POST', '/product/voice-parse', { body: { transcript: tamil, language: 'ta-IN' } });
  record('Tamil voice search detects Tamil and organic intent', voice.status === 200 && voice.body?.data?.query?.language === 'ta-IN' && voice.body?.data?.query?.filters?.organic === true);
  results.evidence.tamilVoice = voice.body?.data?.query || null;

  const login = await call('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  const token = login.body?.data?.token;
  record('admin login for tracking checks', login.status === 200 && Boolean(token));
  if (!token) {
    finish();
    return;
  }

  const batches = await call('GET', '/batch/all', { token });
  const list = batches.body?.data?.batches || batches.body?.data || [];
  const candidate = list.find((batch) => String(batch.status || '').toLowerCase() !== 'delivered');
  if (!candidate) {
    record('tracking lifecycle check skipped (no non-delivered batch)', true, 'skipped');
    finish();
    return;
  }

  const batchId = candidate.batchId;
  results.evidence.trackingBatchId = batchId;

  let res = await call('POST', '/batch/transport/tracking/start', { token, body: { batchId } });
  record('tracking cannot start without explicit consent', res.status === 400);

  res = await call('POST', '/batch/transport/tracking/start', {
    token,
    body: { batchId, consent: true, intervalSeconds: 15 },
  });
  record('tracking starts after explicit consent', res.status === 200 && res.body?.data?.tracking?.status === 'active');

  res = await call('POST', '/batch/transport/location', {
    token,
    body: { batchId, location: 'Phase 9 runtime check', coordinates: { latitude: 11.0168, longitude: 76.9558, accuracy: 20 } },
  });
  record('validated GPS ping accepted', res.status === 200 && Boolean(res.body?.data?.gpsPoint));
  const analytics = res.body?.data?.analytics || null;

  res = await call('POST', '/batch/transport/location', {
    token,
    body: { batchId, coordinates: { latitude: 999, longitude: 76.9558 } },
  });
  record('invalid coordinates rejected', res.status === 400);

  res = await call('GET', `/batch/${batchId}/tracking/analytics`, { token });
  record('manager can read tracking analytics', res.status === 200 && Number(res.body?.data?.analytics?.pingCount) >= 1);

  res = await call('PATCH', `/batch/${batchId}/geofence`, {
    token,
    body: { enabled: true, label: 'Phase 9 runtime zone', center: { latitude: 11.0168, longitude: 76.9558 }, radiusMeters: 500 },
  });
  record('geofence can be configured without side effects', res.status === 200 && /never transfers ownership/i.test(res.body?.message || ''));

  res = await call('GET', `/batch/${batchId}/tracking`);
  const publicPoints = res.body?.data?.gpsTracking || [];
  record('public tracking is privacy-safe', res.status === 200 && publicPoints.length <= 1 && Boolean(res.body?.data?.privacy));
  results.evidence.publicTracking = res.body?.data?.tracking || null;

  await call('POST', '/batch/transport/tracking/stop', { token, body: { batchId } });
  res = await call('POST', '/batch/transport/location', {
    token,
    body: { batchId, coordinates: { latitude: 11.02, longitude: 76.96 } },
  });
  record('GPS ping rejected after tracking stops', res.status === 409);

  results.evidence.trackingAnalytics = analytics;
  finish();
};

const finish = () => {
  results.passed = results.checks.filter((check) => check.passed).length;
  results.total = results.checks.length;
  results.status = results.failed ? 'FAILED' : 'PASSED';
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${JSON.stringify(results, null, 2)}\n`);
  console.log(`\n${results.status}: ${results.passed}/${results.total} checks`);
  console.log(`Evidence: ${OUT}`);
  if (results.failed) process.exit(1);
};

main().catch((error) => {
  record('runtime verifier completed without exception', false, error.message);
  finish();
});
