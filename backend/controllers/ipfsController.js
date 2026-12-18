const Batch = require('../models/Batch');
const QualityDocument = require('../models/QualityDocument');
const ipfsService = require('../services/ipfsService');
const { isValidCid, classifyCid, normalizeCid } = require('../utils/cid');
const { sha256Hex } = require('../utils/canonicalJson');

const fail = (message, statusCode = 400, extra = {}) => ({
  statusCode,
  body: { success: false, message, ...extra },
});

const sendFail = (res, error) => {
  const statusCode = error.statusCode || 500;
  if (statusCode >= 500) {
    console.error('IPFS error:', error);
  }
  return res.status(statusCode).json(
    error.body || {
      success: false,
      message: statusCode >= 500 ? 'IPFS request failed' : error.message,
      code: error.code || 'ipfs-error',
    }
  );
};

const safeText = (value, maxLength = 255) => {
  if (value === undefined || value === null) return '';
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
};

const parseBoolean = (value, fallback = false) => {
  if (value === undefined || value === null || value === '') return fallback;
  return ['true', '1', 'yes', 'on'].includes(String(value).toLowerCase());
};

const canManageBatch = (batch, user) => {
  if (!user) return false;
  if (user.role === 'Admin') return true;
  const userId = String(user._id);
  return [
    batch.farmer,
    batch.currentOwner,
    batch.shipment?.transporter,
    batch.shipment?.recipient,
  ].some((value) => value && String(value._id || value) === userId);
};

const canViewDocument = (document, user) => {
  if (!user) return false;
  if (user.role === 'Admin') return true;
  return document.uploadedBy && String(document.uploadedBy) === String(user._id);
};

const loadBatch = async (batchId) => {
  const batch = await Batch.findOne({ batchId: String(batchId || '').trim() });
  if (!batch) throw fail('Batch not found', 404);
  return batch;
};

exports.getStatus = async (req, res) => {
  try {
    const status = await ipfsService.status();
    return res.status(200).json({
      success: true,
      data: {
        ...status,
        maxUploadBytes: ipfsService.maxUploadBytes,
        allowedMimeTypes: ipfsService.allowedMimeTypes,
        privacy:
          'The IPFS RPC API is bound to localhost and is only used by the backend. Private documents are not exposed through public endpoints.',
      },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.uploadDocument = async (req, res) => {
  try {
    if (!req.file) {
      throw fail('A file is required (multipart field name: file)', 400);
    }

    const batchId = safeText(req.body?.batchId, 80);
    if (!batchId) {
      throw fail('batchId is required', 400);
    }

    const batch = await loadBatch(batchId);
    if (!canManageBatch(batch, req.user)) {
      throw fail('You are not authorized to attach evidence to this batch', 403);
    }

    const title = safeText(req.body?.title, 200) || safeText(req.file.originalname, 200) || 'Evidence document';
    const requestedType = safeText(req.body?.documentType, 40).toLowerCase();
    const documentType = ['lab-report', 'certificate', 'inspection', 'other'].includes(requestedType)
      ? requestedType
      : 'other';

    const result = await ipfsService.addBuffer(req.file.buffer, {
      filename: safeText(req.file.originalname, 255) || 'evidence.bin',
      mimeType: req.file.mimetype,
      pin: true,
    });

    const document = await QualityDocument.create({
      batchId: batch.batchId,
      documentType,
      title,
      fileName: safeText(req.file.originalname, 255),
      mimeType: safeText(req.file.mimetype, 120),
      fileSize: req.file.size,
      ipfsHash: result.cid,
      documentHash: result.sha256,
      cidVersion: result.cid.startsWith('Qm') ? 0 : 1,
      digestAlgorithm: 'sha256',
      canonicalizationVersion: 1,
      pinned: result.pinned,
      isPublic: parseBoolean(req.body?.isPublic, true),
      ipfsVerifiedAt: new Date(),
      storageStatus: 'ipfs-verified',
      verificationStatus: 'Uploaded',
      verificationBasis:
        'Stored on the project-local IPFS node and pinned. A SHA-256 digest was computed at upload. This proves storage integrity, not independent certification or food safety.',
      notes: safeText(req.body?.notes, 1000),
      uploadedBy: req.user._id,
      recordedAt: new Date(),
    });

    return res.status(201).json({
      success: true,
      message: 'File stored on the local IPFS node and pinned',
      data: {
        document,
        ipfs: {
          cid: result.cid,
          sha256: result.sha256,
          digestAlgorithm: result.digestAlgorithm,
          pinned: result.pinned,
          size: result.size,
          contentPath: ipfsService.getContentPath(result.cid),
        },
      },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.getContent = async (req, res) => {
  try {
    const cid = normalizeCid(req.params.cid);
    if (!isValidCid(cid)) {
      throw fail('A valid IPFS CID is required', 400);
    }

    const document = await QualityDocument.findOne({ ipfsHash: cid });
    if (!document) {
      throw fail('No stored document matches this CID', 404);
    }

    if (document.isPublic === false && !canViewDocument(document, req.user)) {
      throw fail('This document is private', 403);
    }

    const buffer = await ipfsService.getBuffer(cid);
    const actualSha256 = sha256Hex(buffer);

    if (document.documentHash && actualSha256 !== String(document.documentHash).toLowerCase()) {
      throw fail('Stored content does not match the recorded SHA-256 digest', 409, {
        code: 'ipfs-integrity-mismatch',
        expectedSha256: document.documentHash,
        actualSha256,
      });
    }

    res.setHeader('Content-Type', document.mimeType || 'application/octet-stream');
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('X-IPFS-CID', cid);
    res.setHeader('X-Content-SHA256', actualSha256);
    res.setHeader('X-Content-Integrity', document.documentHash ? 'verified' : 'unverified');
    res.setHeader('Cache-Control', 'private, max-age=60');
    if (parseBoolean(req.query?.download, false)) {
      const safeName = safeText(document.fileName, 200).replace(/["\\\r\n]/g, '_') || 'document';
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }
    return res.send(buffer);
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.getMetadata = async (req, res) => {
  try {
    const cid = normalizeCid(req.params.cid);
    if (!isValidCid(cid)) {
      throw fail('A valid IPFS CID is required', 400);
    }
    const document = await QualityDocument.findOne({ ipfsHash: cid });
    if (!document) {
      throw fail('No stored document matches this CID', 404);
    }
    if (document.isPublic === false && !canViewDocument(document, req.user)) {
      throw fail('This document is private', 403);
    }

    const classification = classifyCid(cid);
    const pinned = await ipfsService.isPinned(cid);
    return res.status(200).json({
      success: true,
      data: {
        cid,
        cidVersion: classification.version ?? null,
        documentHash: document.documentHash,
        digestAlgorithm: document.digestAlgorithm || 'sha256',
        canonicalizationVersion: document.canonicalizationVersion || 1,
        fileSize: document.fileSize,
        mimeType: document.mimeType,
        fileName: document.fileName,
        title: document.title,
        documentType: document.documentType,
        batchId: document.batchId,
        isPublic: document.isPublic !== false,
        storageStatus: document.storageStatus,
        pinned,
        recordedAt: document.recordedAt,
        uploadedAt: document.createdAt,
        verificationStatus: document.verificationStatus,
        verificationBasis: document.verificationBasis,
        contentPath: ipfsService.getContentPath(cid),
        integrity: pinned && document.storageStatus === 'ipfs-verified' ? 'verified-at-upload' : 'unverified',
      },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.verifyDocument = async (req, res) => {
  try {
    const cid = normalizeCid(req.params.cid);
    if (!isValidCid(cid)) {
      throw fail('A valid IPFS CID is required', 400);
    }
    const document = await QualityDocument.findOne({ ipfsHash: cid });
    if (!document) {
      throw fail('No stored document matches this CID', 404);
    }
    if (document.isPublic === false && !canViewDocument(document, req.user)) {
      throw fail('This document is private', 403);
    }

    const expected = safeText(req.body?.expectedSha256, 64) || document.documentHash;
    if (!expected) {
      throw fail('No SHA-256 digest is available to verify this document', 400);
    }

    const result = await ipfsService.verifyIntegrity(cid, expected);
    if (result.ok) {
      document.ipfsVerifiedAt = new Date();
      await document.save();
    }
    return res.status(result.ok ? 200 : 409).json({
      success: result.ok,
      data: result,
      message: result.ok
        ? 'Retrieved content matches the recorded SHA-256 digest'
        : 'Retrieved content does not match the recorded SHA-256 digest',
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.pinDocument = async (req, res) => {
  try {
    const cid = normalizeCid(req.params.cid);
    if (!isValidCid(cid)) {
      throw fail('A valid IPFS CID is required', 400);
    }
    await ipfsService.pin(cid);
    await QualityDocument.updateOne({ ipfsHash: cid }, { $set: { pinned: true } });
    return res.status(200).json({ success: true, message: 'Content pinned on the local IPFS node', data: { cid } });
  } catch (error) {
    return sendFail(res, error);
  }
};
