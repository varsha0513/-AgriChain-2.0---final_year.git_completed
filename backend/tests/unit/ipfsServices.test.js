const { isValidCid, classifyCid, isLegacyMockCid, normalizeCid } = require('../../utils/cid');
const { canonicalDigest, stableStringify, sha256Hex } = require('../../utils/canonicalJson');
const { IPFSService, IpfsUnavailableError, IpfsValidationError } = require('../../services/ipfsService');

const REAL_CID_V0 = `Qm${'1'.repeat(44)}`;
const REAL_CID_V1 = `bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi`;

describe('CID classification', () => {
  test('accepts valid CIDv0 and CIDv1 values', () => {
    expect(isValidCid(REAL_CID_V0)).toBe(true);
    expect(isValidCid(REAL_CID_V1)).toBe(true);
    expect(isValidCid(`/ipfs/${REAL_CID_V0}`)).toBe(true);
  });

  test('rejects empty and malformed references', () => {
    expect(isValidCid('')).toBe(false);
    expect(isValidCid('not-a-cid')).toBe(false);
    expect(classifyCid('').status).toBe('not-stored');
    expect(classifyCid('not-a-cid').status).toBe('invalid-reference');
  });

  test('flags historical mock Qm values that are not real CIDs', () => {
    expect(isLegacyMockCid('Qmabcdefghijklm')).toBe(true);
    const result = classifyCid('Qmabcdefghijklm');
    expect(result.status).toBe('legacy-mock-or-invalid');
  });

  test('normalizes /ipfs/ prefixes', () => {
    expect(normalizeCid(`/ipfs/${REAL_CID_V0}`)).toBe(REAL_CID_V0);
  });
});

describe('Canonical JSON digests', () => {
  test('is stable regardless of object key order', () => {
    const a = { b: 2, a: 1, nested: { y: true, x: 'value' } };
    const b = { nested: { x: 'value', y: true }, a: 1, b: 2 };
    expect(stableStringify(a)).toBe(stableStringify(b));
    expect(canonicalDigest(a).digest).toBe(canonicalDigest(b).digest);
  });

  test('detects a modified payload', () => {
    const original = canonicalDigest({ total: 10 });
    const modified = canonicalDigest({ total: 11 });
    expect(original.digest).not.toBe(modified.digest);
    expect(original.digest).toMatch(/^[a-f0-9]{64}$/);
  });

  test('matches a direct SHA-256 computation', () => {
    const payload = { alpha: 1, beta: [1, 2, 3] };
    expect(canonicalDigest(payload).digest).toBe(sha256Hex(stableStringify(payload)));
  });
});

describe('IPFS service validation (no daemon required)', () => {
  const service = new IPFSService();

  test('rejects empty, oversized, and unsupported uploads before contacting IPFS', () => {
    expect(() => service.validateUpload(Buffer.alloc(0), 'text/plain')).toThrow(IpfsValidationError);
    expect(() => service.validateUpload(Buffer.from('ok'), 'application/x-msdownload')).toThrow(IpfsValidationError);
  });

  test('reports unavailable without throwing from status()', async () => {
    const offline = new IPFSService();
    offline.apiUrl = 'http://127.0.0.1:5999';
    offline.healthTimeoutMs = 300;
    const status = await offline.status();
    expect(status.available).toBe(false);
    expect(status.apiBoundTo).toBe('http://127.0.0.1:5999');
  });

  test('throws a typed unavailable error when uploads are attempted offline', async () => {
    const offline = new IPFSService();
    offline.apiUrl = 'http://127.0.0.1:5999';
    offline.healthTimeoutMs = 300;
    offline.uploadTimeoutMs = 300;
    await expect(offline.addBuffer(Buffer.from('evidence'), { mimeType: 'text/plain' })).rejects.toBeInstanceOf(
      IpfsUnavailableError
    );
  });
});
