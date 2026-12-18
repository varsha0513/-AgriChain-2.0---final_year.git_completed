const crypto = require('crypto');

const stableStringify = (value) => {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
};

const canonicalize = (value) => stableStringify(value);

const sha256Hex = (value) =>
  crypto.createHash('sha256').update(Buffer.isBuffer(value) ? value : String(value)).digest('hex');

const sha512Hex = (value) =>
  crypto.createHash('sha512').update(Buffer.isBuffer(value) ? value : String(value)).digest('hex');

const canonicalDigest = (value, algorithm = 'sha256') => {
  const payload = canonicalize(value);
  const hasher = crypto.createHash(algorithm);
  hasher.update(payload);
  return { digest: hasher.digest('hex'), algorithm, canonicalizationVersion: 1, payload };
};

module.exports = {
  stableStringify,
  canonicalize,
  sha256Hex,
  sha512Hex,
  canonicalDigest,
};
