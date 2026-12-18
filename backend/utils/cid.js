const CID_V0 = /^Qm[1-9A-HJ-NP-Za-km-z]{44}$/;
const CID_V1_BASE32 = /^b[a-z2-7]{20,}$/;
const CID_V1_BASE58 = /^z[1-9A-HJ-NP-Za-km-z]{20,}$/;

const normalizeCid = (value) => {
  const text = String(value || '').trim();
  if (text.startsWith('/ipfs/')) return text.slice('/ipfs/'.length);
  return text;
};

const isValidCid = (value) => {
  const cid = normalizeCid(value);
  return CID_V0.test(cid) || CID_V1_BASE32.test(cid) || CID_V1_BASE58.test(cid);
};

const isLegacyMockCid = (value) => {
  const cid = normalizeCid(value);
  if (!cid) return false;
  if (cid.startsWith('Qm') && cid.length !== 46) return true;
  return /^(mock|dev-mock|demo-mock)[-_]/i.test(cid);
};

const classifyCid = (value) => {
  const cid = normalizeCid(value);
  if (!cid) return { status: 'not-stored', cid: '' };
  if (isLegacyMockCid(cid)) return { status: 'legacy-mock-or-invalid', cid };
  if (!isValidCid(cid)) return { status: 'invalid-reference', cid };
  return { status: 'valid', cid, version: cid.startsWith('Qm') ? 0 : 1 };
};

module.exports = {
  normalizeCid,
  isValidCid,
  isLegacyMockCid,
  classifyCid,
};
