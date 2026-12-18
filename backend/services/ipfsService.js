const { isValidCid, classifyCid, normalizeCid } = require('../utils/cid');
const { sha256Hex, stableStringify } = require('../utils/canonicalJson');

const DEFAULT_API_URL = process.env.IPFS_API_URL || process.env.IPFS_URL || 'http://127.0.0.1:5001';
const DEFAULT_GATEWAY_URL = process.env.IPFS_GATEWAY || 'http://127.0.0.1:8082';

const parsePositiveInt = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

const MAX_UPLOAD_BYTES = parsePositiveInt(process.env.IPFS_MAX_UPLOAD_BYTES, 10 * 1024 * 1024);
const MAX_RETRIEVAL_BYTES = parsePositiveInt(process.env.IPFS_MAX_RETRIEVAL_BYTES, 25 * 1024 * 1024);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/json',
  'text/plain',
  'text/csv',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

class IpfsError extends Error {
  constructor(message, { code = 'ipfs-error', statusCode = 503 } = {}) {
    super(message);
    this.name = 'IpfsError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

class IpfsUnavailableError extends IpfsError {
  constructor(message = 'The local IPFS node is not available') {
    super(message, { code: 'ipfs-unavailable', statusCode: 503 });
    this.name = 'IpfsUnavailableError';
  }
}

class IpfsValidationError extends IpfsError {
  constructor(message) {
    super(message, { code: 'ipfs-validation', statusCode: 400 });
    this.name = 'IpfsValidationError';
  }
}

class IpfsIntegrityError extends IpfsError {
  constructor(message) {
    super(message, { code: 'ipfs-integrity', statusCode: 409 });
    this.name = 'IpfsIntegrityError';
  }
}

class IPFSService {
  constructor() {
    this.apiUrl = String(DEFAULT_API_URL).replace(/\/+$/, '');
    this.gatewayUrl = String(DEFAULT_GATEWAY_URL).replace(/\/+$/, '');
    this.healthTimeoutMs = parsePositiveInt(process.env.IPFS_HEALTH_TIMEOUT_MS, 3000);
    this.uploadTimeoutMs = parsePositiveInt(process.env.IPFS_UPLOAD_TIMEOUT_MS, 20000);
    this.retrievalTimeoutMs = parsePositiveInt(process.env.IPFS_RETRIEVAL_TIMEOUT_MS, 15000);
    this._health = null;
    this._healthCheckedAt = 0;
    this._healthTtlMs = 5000;
  }

  get maxUploadBytes() {
    return MAX_UPLOAD_BYTES;
  }

  get allowedMimeTypes() {
    return Array.from(ALLOWED_MIME_TYPES);
  }

  buildUrl(path, query = {}) {
    const url = new URL(`${this.apiUrl}/api/v0/${path}`);
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    });
    return url;
  }

  async request(path, { query = {}, method = 'POST', body, timeoutMs } = {}) {
    const url = this.buildUrl(path, query);
    const timeout = parsePositiveInt(timeoutMs, this.retrievalTimeoutMs);
    let response;
    try {
      response = await fetch(url, {
        method,
        body,
        signal: AbortSignal.timeout(timeout),
      });
    } catch (error) {
      if (error.name === 'TimeoutError' || error.name === 'AbortError') {
        throw new IpfsUnavailableError(`IPFS request to ${path} timed out after ${timeout}ms`);
      }
      throw new IpfsUnavailableError(`Could not reach the local IPFS node: ${error.message}`);
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      if (response.status === 500 && /not pinned|not found|no link named|merkle node/i.test(detail)) {
        throw new IpfsValidationError(`IPFS could not find the requested content: ${detail || 'not found'}`);
      }
      if (response.status === 403) {
        throw new IpfsUnavailableError('The local IPFS RPC API rejected the request (HTTP 403)');
      }
      throw new IpfsError(`IPFS ${path} failed with HTTP ${response.status}: ${detail || 'unknown error'}`, {
        code: 'ipfs-request-failed',
        statusCode: 502,
      });
    }

    return response;
  }

  async requestJson(path, options) {
    const response = await this.request(path, options);
    const text = await response.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      throw new IpfsError(`IPFS ${path} returned invalid JSON`, { code: 'ipfs-invalid-response', statusCode: 502 });
    }
  }

  async version() {
    const data = await this.requestJson('version', { timeoutMs: this.healthTimeoutMs });
    return data.Version || '';
  }

  async isAvailable({ force = false } = {}) {
    const now = Date.now();
    if (!force && this._health !== null && now - this._healthCheckedAt < this._healthTtlMs) {
      return this._health;
    }
    try {
      await this.version();
      this._health = true;
    } catch {
      this._health = false;
    }
    this._healthCheckedAt = now;
    return this._health;
  }

  async ensureAvailable() {
    if (!(await this.isAvailable({ force: true }))) {
      throw new IpfsUnavailableError(
        'The local IPFS node is not available. Start it with scripts/start-native-ipfs.ps1 and try again.'
      );
    }
  }

  validateUpload(buffer, mimeType) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new IpfsValidationError('A non-empty file is required');
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      throw new IpfsValidationError(`File exceeds the ${MAX_UPLOAD_BYTES} byte IPFS upload limit`);
    }
    if (mimeType && !ALLOWED_MIME_TYPES.has(String(mimeType).toLowerCase())) {
      throw new IpfsValidationError(
        `Unsupported file type "${mimeType}". Allowed types: ${Array.from(ALLOWED_MIME_TYPES).join(', ')}`
      );
    }
  }

  async addBuffer(buffer, { filename = 'evidence.bin', mimeType = 'application/octet-stream', pin = true } = {}) {
    this.validateUpload(buffer, mimeType);
    await this.ensureAvailable();

    const digest = sha256Hex(buffer);
    const form = new FormData();
    const blob = new Blob([buffer], { type: mimeType });
    form.append('file', blob, filename);

    const response = await this.request('add', {
      query: { pin: pin ? 'true' : 'false', 'cid-version': '0' },
      method: 'POST',
      body: form,
      timeoutMs: this.uploadTimeoutMs,
    });
    const text = await response.text();
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const last = lines[lines.length - 1];
    if (!last) {
      throw new IpfsError('IPFS add returned no result', { code: 'ipfs-empty-add', statusCode: 502 });
    }

    let parsed;
    try {
      parsed = JSON.parse(last);
    } catch {
      throw new IpfsError('IPFS add returned an unparseable result', { code: 'ipfs-invalid-add', statusCode: 502 });
    }

    const cid = normalizeCid(parsed.Hash);
    if (!isValidCid(cid)) {
      throw new IpfsError('IPFS add returned an invalid CID', { code: 'ipfs-invalid-cid', statusCode: 502 });
    }

    let pinned = false;
    if (pin) {
      pinned = await this.isPinned(cid);
      if (!pinned) {
        await this.pin(cid);
        pinned = true;
      }
    }

    return {
      cid,
      size: buffer.length,
      sha256: digest,
      digestAlgorithm: 'sha256',
      pinned,
      filename,
      mimeType,
      gatewayUrl: this.getGatewayUrl(cid),
      contentPath: this.getContentPath(cid),
      storedAt: new Date().toISOString(),
    };
  }

  async uploadBuffer(buffer, options) {
    return this.addBuffer(buffer, options);
  }

  async addJSON(data, { pin = true, filename = 'evidence.json' } = {}) {
    const payload = stableStringify(data);
    return this.addBuffer(Buffer.from(payload, 'utf8'), {
      filename,
      mimeType: 'application/json',
      pin,
    });
  }

  async uploadJSON(data) {
    const result = await this.addJSON(data);
    return result.cid;
  }

  async pin(cid) {
    const normalized = normalizeCid(cid);
    if (!isValidCid(normalized)) {
      throw new IpfsValidationError('A valid IPFS CID is required to pin content');
    }
    await this.requestJson('pin/add', { query: { arg: normalized, recursive: 'true' } });
    return true;
  }

  async isPinned(cid) {
    const normalized = normalizeCid(cid);
    if (!isValidCid(normalized)) return false;
    try {
      const data = await this.requestJson('pin/ls', { query: { arg: normalized, type: 'recursive' }, timeoutMs: this.healthTimeoutMs });
      return Boolean(data.Keys && data.Keys[normalized]);
    } catch {
      return false;
    }
  }

  async hasBlock(cid) {
    const normalized = normalizeCid(cid);
    if (!isValidCid(normalized)) return false;
    try {
      await this.requestJson('block/stat', { query: { arg: normalized }, timeoutMs: this.healthTimeoutMs });
      return true;
    } catch {
      return false;
    }
  }

  async stat(cid) {
    const normalized = normalizeCid(cid);
    if (!isValidCid(normalized)) {
      throw new IpfsValidationError('A valid IPFS CID is required');
    }
    const data = await this.requestJson('block/stat', { query: { arg: normalized } });
    return { cid: normalized, size: Number(data.Size) || 0 };
  }

  async getBuffer(cid) {
    const normalized = normalizeCid(cid);
    if (!isValidCid(normalized)) {
      throw new IpfsValidationError('A valid IPFS CID is required to retrieve content');
    }
    await this.ensureAvailable();
    const response = await this.request('cat', { query: { arg: normalized }, timeoutMs: this.retrievalTimeoutMs });
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_RETRIEVAL_BYTES) {
      throw new IpfsValidationError(`Retrieved content exceeds the ${MAX_RETRIEVAL_BYTES} byte limit`);
    }
    return buffer;
  }

  async getFile(cid) {
    return this.getBuffer(cid);
  }

  async getJSON(cid) {
    const buffer = await this.getBuffer(cid);
    return JSON.parse(buffer.toString('utf8'));
  }

  async verifyIntegrity(cid, expectedSha256) {
    const normalized = normalizeCid(cid);
    if (!isValidCid(normalized)) {
      throw new IpfsValidationError('A valid IPFS CID is required for integrity verification');
    }
    const expected = String(expectedSha256 || '').trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(expected)) {
      throw new IpfsValidationError('A valid SHA-256 document hash is required for integrity verification');
    }
    const buffer = await this.getBuffer(normalized);
    const actual = sha256Hex(buffer);
    return {
      ok: actual === expected,
      cid: normalized,
      expectedSha256: expected,
      actualSha256: actual,
      size: buffer.length,
      digestAlgorithm: 'sha256',
      checkedAt: new Date().toISOString(),
    };
  }

  getGatewayUrl(cid) {
    const normalized = normalizeCid(cid);
    return `${this.gatewayUrl}/ipfs/${normalized}`;
  }

  getContentPath(cid) {
    return `/api/ipfs/${normalizeCid(cid)}/content`;
  }

  async status() {
    try {
      const version = await this.version();
      return {
        available: true,
        version,
        apiBoundTo: this.apiUrl,
        gatewayBoundTo: this.gatewayUrl,
        mode: 'local',
      };
    } catch (error) {
      return {
        available: false,
        version: '',
        apiBoundTo: this.apiUrl,
        gatewayBoundTo: this.gatewayUrl,
        mode: 'local',
        message: error.message,
      };
    }
  }

  classifyReference(cid) {
    return classifyCid(cid);
  }
}

const service = new IPFSService();

module.exports = service;
module.exports.IPFSService = IPFSService;
module.exports.IpfsError = IpfsError;
module.exports.IpfsUnavailableError = IpfsUnavailableError;
module.exports.IpfsValidationError = IpfsValidationError;
module.exports.IpfsIntegrityError = IpfsIntegrityError;
