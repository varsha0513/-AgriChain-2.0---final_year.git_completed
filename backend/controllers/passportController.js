const crypto = require('crypto');
const mongoose = require('mongoose');

const Batch = require('../models/Batch');
const Order = require('../models/Order');
const BatchRecall = require('../models/BatchRecall');
const PassportScan = require('../models/PassportScan');
const PassportFeedback = require('../models/PassportFeedback');
const QualityDocument = require('../models/QualityDocument');
const EvidenceRecord = require('../models/EvidenceRecord');
const SustainabilityAssessment = require('../models/SustainabilityAssessment');
const blockchainService = require('../services/blockchainService');
const qrService = require('../services/qrService');
const { classifyCid } = require('../utils/cid');
const { getOnChainState } = require('../services/supplyChainVerificationService');
const {
  isValidBatchId,
  safeText,
  toDate,
  buildPublicPassport,
  summarizeFeedback,
  buildScanWarnings,
} = require('../services/passportService');

const CUSTODY_ROLES = {
  0: '',
  1: 'Farmer',
  2: 'Distributor',
  3: 'Transporter',
  4: 'Retailer',
};

const fail = (message, statusCode = 400, extra = {}) => ({
  statusCode,
  body: { success: false, message, ...extra },
});

const sendFail = (res, error) => {
  const statusCode = error.statusCode || 500;
  if (statusCode >= 500) {
    console.error('Passport error:', error);
  }
  return res.status(statusCode).json(error.body || {
    success: false,
    message: 'Unable to process passport request',
  });
};

const populateBatch = (query) =>
  query
    .populate('farmer', 'name organization role walletAddress')
    .populate('currentOwner', 'name organization role walletAddress')
    .populate('shipment.transporter', 'name organization role walletAddress')
    .populate('shipment.recipient', 'name organization role walletAddress')
    .populate('statusHistory.updatedBy', 'name organization role')
    .populate('qualityRecords.recordedBy', 'name organization role');

const loadBatch = async (batchId) => {
  if (!isValidBatchId(batchId)) {
    throw fail('Invalid batch identifier', 400);
  }
  const batch = await populateBatch(Batch.findOne({ batchId: String(batchId).trim() }));
  if (!batch) {
    throw fail('Batch not found', 404);
  }
  return batch;
};

const getChainSnapshot = async (batch) => {
  if (!blockchainService.isReady()) {
    return {
      available: false,
      exists: false,
      error: 'Blockchain service is not initialized',
      events: batch.chainEvents || [],
    };
  }

  try {
    const exists = await blockchainService.verifyBatch(batch.batchId);
    if (!exists) {
      return {
        available: true,
        exists: false,
        contractAddress: blockchainService.getContractAddress(),
        chainId: String(blockchainService.chainId || ''),
        events: batch.chainEvents || [],
      };
    }

    const [data, state, qualityRecords] = await Promise.all([
      blockchainService.getBatch(batch.batchId),
      getOnChainState(batch.batchId),
      blockchainService.getQualityRecords(batch.batchId),
    ]);

    return {
      available: true,
      exists: Boolean(data),
      data,
      state: {
        ...state,
        custodyRole: CUSTODY_ROLES[state.custody] || '',
      },
      qualityRecords,
      contractAddress: blockchainService.getContractAddress(),
      chainId: String(blockchainService.chainId || ''),
      events: batch.chainEvents || [],
    };
  } catch (error) {
    return {
      available: false,
      exists: false,
      error: error.message,
      contractAddress: blockchainService.getContractAddress(),
      chainId: String(blockchainService.chainId || ''),
      events: batch.chainEvents || [],
    };
  }
};

const getActiveRecall = (batchId) =>
  BatchRecall.findOne({ batchId, status: 'Active' }).sort({ issuedAt: -1 });

const clientHash = (req) => {
  const salt = process.env.PASSPORT_HASH_SALT || process.env.JWT_SECRET || 'agrichain-passport-scan';
  const source = `${salt}:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
  return crypto.createHash('sha256').update(source).digest('hex').slice(0, 40);
};

const payloadHash = (payload) => {
  const text = safeText(payload, 600);
  if (!text) return '';
  return crypto.createHash('sha256').update(text).digest('hex');
};

const deviceType = (req) => {
  const userAgent = String(req.headers['user-agent'] || '').toLowerCase();
  if (/ipad|tablet|kindle|silk/.test(userAgent)) return 'tablet';
  if (/mobi|android|iphone|ipod/.test(userAgent)) return 'mobile';
  if (userAgent) return 'desktop';
  return 'unknown';
};

const sourceValue = (value) => {
  const normalized = String(value || '').toLowerCase();
  return ['camera', 'upload', 'manual', 'direct', 'unknown'].includes(normalized) ? normalized : 'unknown';
};

const languageValue = (value) => (String(value || '').toLowerCase() === 'ta' ? 'ta' : 'en');

const canManageBatch = (batch, user) => {
  if (!user) return false;
  if (user.role === 'Admin') return true;
  const userId = String(user._id);
  return [
    batch.farmer?._id || batch.farmer,
    batch.currentOwner?._id || batch.currentOwner,
    batch.shipment?.transporter?._id || batch.shipment?.transporter,
    batch.shipment?.recipient?._id || batch.shipment?.recipient,
  ].some((value) => value && String(value) === userId);
};

const canGenerateLabel = (batch, user) => {
  if (!user) return false;
  if (user.role === 'Admin') return true;
  const userId = String(user._id);
  if (user.role === 'Farmer') {
    return String(batch.farmer?._id || batch.farmer || '') === userId;
  }
  if (user.role === 'Retailer') {
    return (
      String(batch.currentOwner?._id || batch.currentOwner || '') === userId ||
      String(batch.shipment?.recipient?._id || batch.shipment?.recipient || '') === userId ||
      String(batch.currentOwnerRole || '').toLowerCase() === 'retailer'
    );
  }
  return false;
};

const buildFeedbackSummary = (feedback) => summarizeFeedback(feedback);

exports.getPassport = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId);
    const [chain, recalls, qualityDocuments, feedback, sustainability, evidenceRecords] = await Promise.all([
      getChainSnapshot(batch),
      BatchRecall.find({ batchId: batch.batchId }).sort({ issuedAt: -1 }).limit(20),
      QualityDocument.find({ batchId: batch.batchId }).sort({ recordedAt: -1 }).limit(30),
      PassportFeedback.find({ batchId: batch.batchId, status: 'Approved' }).sort({ createdAt: -1 }).limit(50),
      SustainabilityAssessment.findOne({ batchId: batch.batchId, status: 'final' }).sort({ version: -1 }),
      EvidenceRecord.find({ batchId: batch.batchId }).sort({ version: -1, createdAt: -1 }).limit(50),
    ]);

    const passport = buildPublicPassport({
      batch,
      chain,
      recalls,
      qualityDocuments,
      feedback,
      sustainability,
      evidenceRecords,
    });

    return res.status(200).json({
      success: true,
      data: { passport },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.recordScan = async (req, res) => {
  try {
    const batchId = String(req.params.batchId || '').trim();
    if (!isValidBatchId(batchId)) {
      throw fail('Invalid batch identifier', 400);
    }

    const batch = await Batch.findOne({ batchId }).select(
      'batchId productName blockchainStatus blockchainTxHash status'
    );
    const hash = clientHash(req);
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    const [recentScans, sameClientRecentScans, activeRecall] = await Promise.all([
      PassportScan.find({ batchId, scanAt: { $gte: tenMinutesAgo } }).select('clientHash').limit(500),
      PassportScan.countDocuments({ batchId, clientHash: hash, scanAt: { $gte: tenMinutesAgo } }),
      getActiveRecall(batchId),
    ]);

    const warnings = buildScanWarnings({
      batchLike: batch,
      batchId,
      payload: req.body?.payload,
      recentScans,
      totalRecentScans: recentScans.length,
      sameClientRecentScans,
      activeRecall,
    });

    await PassportScan.create({
      batchId,
      outcome: batch ? 'found' : 'unknown-batch',
      source: sourceValue(req.body?.source),
      language: languageValue(req.body?.language),
      deviceType: deviceType(req),
      clientHash: hash,
      payloadHash: payloadHash(req.body?.payload),
      warnings,
    });

    if (!batch) {
      return res.status(404).json({
        success: false,
        message: 'Batch not found',
        data: { warnings },
      });
    }

    return res.status(200).json({
      success: true,
      data: { warnings },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.getFeedback = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId);
    const feedback = await PassportFeedback.find({
      batchId: batch.batchId,
      status: 'Approved',
    })
      .sort({ createdAt: -1 })
      .limit(50);

    return res.status(200).json({
      success: true,
      data: {
        summary: buildFeedbackSummary(feedback),
        feedback: buildFeedbackSummary(feedback).recent,
      },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.submitFeedback = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId);
    const rating = Number(req.body?.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw fail('Rating must be an integer from 1 to 5', 400);
    }

    const optionalRating = (value, field) => {
      if (value === undefined || value === null || value === '') return undefined;
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
        throw fail(`${field} must be an integer from 1 to 5`, 400);
      }
      return parsed;
    };

    const freshnessRating = optionalRating(req.body?.freshnessRating, 'Freshness rating');
    const packagingRating = optionalRating(req.body?.packagingRating, 'Packaging rating');
    const issueTypeValue = String(req.body?.issueType || 'none').toLowerCase();
    const issueTypes = ['none', 'freshness', 'packaging', 'authenticity', 'recall', 'other'];
    if (!issueTypes.includes(issueTypeValue)) {
      throw fail('Invalid feedback issue type', 400);
    }

    const comment = safeText(req.body?.comment, 1000);
    const orderId = safeText(req.body?.orderId, 120);
    const user = req.user || null;
    let verifiedPurchase = false;
    let verificationBasis = 'unverified';

    if (user && orderId) {
      const order = await Order.findOne({
        orderId,
        buyer: user._id,
        status: { $in: ['Delivered', 'Delivery Confirmed', 'Completed'] },
      }).select('_id orderId');
      if (order) {
        verifiedPurchase = true;
        verificationBasis = 'order-account-match';
      }
    }

    const hash = clientHash(req);
    const duplicateWindow = new Date(Date.now() - 15 * 60 * 1000);
    const duplicate = await PassportFeedback.findOne({
      batchId: batch.batchId,
      clientHash: hash,
      createdAt: { $gte: duplicateWindow },
    }).select('_id');
    if (duplicate) {
      throw fail('Please wait before submitting another feedback entry for this batch', 429);
    }

    const feedback = await PassportFeedback.create({
      batchId: batch.batchId,
      user: user?._id,
      isAnonymous: !user,
      verifiedPurchase,
      verificationBasis,
      orderId,
      rating,
      freshnessRating,
      packagingRating,
      issueType: issueTypeValue,
      comment,
      status: 'Pending',
      clientHash: hash,
      moderationHistory: [
        {
          status: 'Pending',
          notes: 'Submitted for administrator review',
        },
      ],
    });

    return res.status(201).json({
      success: true,
      message: 'Feedback submitted for moderation',
      data: {
        id: feedback._id,
        status: feedback.status,
        verifiedPurchase: feedback.verifiedPurchase,
        verificationBasis: feedback.verificationBasis,
        message:
          'Feedback is published only after administrator review. Verified purchase status is based on an order linked to the signed-in account, not on a physical product inspection.',
      },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.registerQualityDocument = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId);
    if (!canManageBatch(batch, req.user)) {
      throw fail('You are not authorized to add quality evidence for this batch', 403);
    }

    const title = safeText(req.body?.title, 200);
    if (!title) {
      throw fail('Document title is required', 400);
    }

    const ipfsHash = safeText(req.body?.ipfsHash, 200);
    const documentHash = safeText(req.body?.documentHash, 128);
    const cidState = classifyCid(ipfsHash);
    const validIpfs = cidState.status === 'valid';
    const validDocumentHash = /^[a-f0-9]{64}$/i.test(documentHash);

    if (!validIpfs && !validDocumentHash) {
      throw fail('A valid IPFS CID or SHA-256 document hash is required', 400);
    }

    const documentType = ['lab-report', 'certificate', 'inspection', 'other'].includes(
      String(req.body?.documentType || '').toLowerCase()
    )
      ? String(req.body.documentType).toLowerCase()
      : 'other';

    const document = await QualityDocument.create({
      batchId: batch.batchId,
      documentType,
      title,
      fileName: safeText(req.body?.fileName, 255),
      mimeType: safeText(req.body?.mimeType, 120),
      fileSize: Math.max(0, Number(req.body?.fileSize) || 0),
      ipfsHash: validIpfs ? ipfsHash : '',
      documentHash: validDocumentHash ? documentHash.toLowerCase() : '',
      cidVersion: validIpfs ? (ipfsHash.startsWith('Qm') ? 0 : 1) : null,
      digestAlgorithm: 'sha256',
      canonicalizationVersion: 1,
      pinned: false,
      isPublic: req.body?.isPublic === undefined ? true : Boolean(req.body.isPublic),
      storageStatus: validIpfs ? 'ipfs-reference' : 'not-stored',
      verificationStatus: 'Uploaded',
      verificationBasis: validIpfs
        ? 'An IPFS reference was supplied by the uploader. It has not been independently verified in this phase.'
        : 'A document hash was supplied by the uploader. The underlying document is not stored or independently verified in this phase.',
      notes: safeText(req.body?.notes, 1000),
      uploadedBy: req.user._id,
      recordedAt: new Date(),
    });

    return res.status(201).json({
      success: true,
      message: 'Quality document reference registered',
      data: { document },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.getLabelInfo = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId);
    if (!canGenerateLabel(batch, req.user)) {
      throw fail('Only the authorized farmer, retailer, or an administrator can generate this label', 403);
    }

    const canonicalUrl = qrService.getPassportUrl(batch.batchId);
    const apiOrigin = process.env.API_PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
    return res.status(200).json({
      success: true,
      data: {
        batchId: batch.batchId,
        productName: batch.productName,
        canonicalUrl,
        qrPngUrl: `${apiOrigin.replace(/\/$/, '')}/api/passport/${encodeURIComponent(batch.batchId)}/qr.png`,
        printUrl: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/passport/${encodeURIComponent(batch.batchId)}/label`,
        labelWarning:
          'A QR label identifies a record. It cannot by itself prevent copying or prove that a physical product is genuine.',
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.getPublicQr = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId);
    const buffer = await qrService.generateQRBuffer(qrService.getPassportUrl(batch.batchId));
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(buffer);
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.downloadLabelPng = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId);
    if (!canGenerateLabel(batch, req.user)) {
      throw fail('Only the authorized farmer, retailer, or an administrator can generate this label', 403);
    }

    const buffer = await qrService.generateQRBuffer(qrService.getPassportUrl(batch.batchId));
    const safeBatchId = batch.batchId.replace(/[^A-Za-z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'image/png');
    res.setHeader(
      'Content-Disposition',
      `${req.query.download === '0' ? 'inline' : 'attachment'}; filename="agrichain-${safeBatchId}-qr.png"`
    );
    res.setHeader('Cache-Control', 'private, max-age=60');
    return res.send(buffer);
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.createRecall = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId);
    const reason = safeText(req.body?.reason, 240);
    const consumerMessage = safeText(req.body?.consumerMessage, 600);
    const severity = safeText(req.body?.severity, 40);
    if (!reason || !consumerMessage) {
      throw fail('Recall reason and consumer message are required', 400);
    }
    if (!['Low', 'Medium', 'High', 'Critical'].includes(severity)) {
      throw fail('Recall severity must be Low, Medium, High, or Critical', 400);
    }

    const recall = await BatchRecall.create({
      batchId: batch.batchId,
      reason,
      description: safeText(req.body?.description, 1000),
      severity,
      status: 'Active',
      consumerMessage,
      publicNote: safeText(req.body?.publicNote, 600),
      internalNotes: safeText(req.body?.internalNotes, 1000),
      actionTaken: safeText(req.body?.actionTaken, 600),
      issuedBy: req.user._id,
      issuedAt: new Date(),
      blockchainSnapshot: {
        contractAddress: batch.blockchain?.contractAddress || blockchainService.getContractAddress() || '',
        chainId: batch.blockchain?.chainId || String(blockchainService.chainId || ''),
        registrationTxHash: batch.blockchain?.registrationTxHash || batch.blockchainTxHash || '',
        chainEvents: (batch.chainEvents || []).map((entry) => ({
          action: entry.action,
          eventName: entry.eventName,
          txHash: entry.txHash,
          blockNumber: entry.blockNumber,
          actorRole: entry.actorRole,
          timestamp: entry.timestamp,
        })),
        capturedAt: new Date(),
      },
      auditTrail: [
        {
          action: 'Recall issued',
          actor: req.user._id,
          actorRole: req.user.role,
          notes: safeText(req.body?.internalNotes, 1000),
          timestamp: new Date(),
        },
      ],
    });

    return res.status(201).json({
      success: true,
      message: 'Recall issued. Blockchain evidence was preserved in the recall audit trail.',
      data: { recall },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.updateRecall = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.recallId)) {
      throw fail('Invalid recall identifier', 400);
    }
    const recall = await BatchRecall.findOne({
      _id: req.params.recallId,
      batchId: String(req.params.batchId).trim(),
    });
    if (!recall) {
      throw fail('Recall not found', 404);
    }

    const nextStatus = safeText(req.body?.status, 40);
    if (nextStatus && !['Active', 'Resolved', 'Cancelled'].includes(nextStatus)) {
      throw fail('Recall status must be Active, Resolved, or Cancelled', 400);
    }

    const notes = safeText(req.body?.notes, 1000);
    if (nextStatus && nextStatus !== recall.status) {
      recall.status = nextStatus;
      if (nextStatus !== 'Active') {
        recall.resolvedBy = req.user._id;
        recall.resolvedAt = new Date();
      }
      recall.auditTrail.push({
        action: `Recall status changed to ${nextStatus}`,
        actor: req.user._id,
        actorRole: req.user.role,
        notes,
        timestamp: new Date(),
      });
    }

    if (req.body?.resolution !== undefined) recall.resolution = safeText(req.body.resolution, 600);
    if (req.body?.publicNote !== undefined) recall.publicNote = safeText(req.body.publicNote, 600);
    if (req.body?.actionTaken !== undefined) recall.actionTaken = safeText(req.body.actionTaken, 600);
    if (req.body?.consumerMessage !== undefined) {
      recall.consumerMessage = safeText(req.body.consumerMessage, 600);
    }

    await recall.save();
    return res.status(200).json({
      success: true,
      message: 'Recall updated',
      data: { recall },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.listRecalls = async (req, res) => {
  try {
    const query = {};
    if (req.query.status) query.status = String(req.query.status);
    if (req.query.batchId) query.batchId = String(req.query.batchId);
    const recalls = await BatchRecall.find(query)
      .populate('issuedBy', 'name email role')
      .populate('resolvedBy', 'name email role')
      .sort({ issuedAt: -1 })
      .limit(200);

    return res.status(200).json({ success: true, count: recalls.length, data: { recalls } });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.listFeedback = async (req, res) => {
  try {
    const query = {};
    if (req.query.status) query.status = String(req.query.status);
    if (req.query.batchId) query.batchId = String(req.query.batchId);
    const feedback = await PassportFeedback.find(query)
      .select('-clientHash')
      .sort({ createdAt: -1 })
      .limit(200);

    return res.status(200).json({ success: true, count: feedback.length, data: { feedback } });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.moderateFeedback = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.feedbackId)) {
      throw fail('Invalid feedback identifier', 400);
    }
    const feedback = await PassportFeedback.findById(req.params.feedbackId);
    if (!feedback) {
      throw fail('Feedback not found', 404);
    }

    const status = safeText(req.body?.status, 40);
    if (!['Approved', 'Rejected', 'Pending'].includes(status)) {
      throw fail('Feedback status must be Approved, Rejected, or Pending', 400);
    }

    feedback.status = status;
    feedback.moderatedBy = req.user._id;
    feedback.moderatedAt = new Date();
    feedback.moderationNotes = safeText(req.body?.notes, 600);
    feedback.moderationHistory.push({
      status,
      actor: req.user._id,
      notes: feedback.moderationNotes,
      timestamp: new Date(),
    });
    await feedback.save();

    return res.status(200).json({
      success: true,
      message: `Feedback ${status.toLowerCase()}`,
      data: { feedback: feedback.toObject({ versionKey: false, transform: (doc, ret) => {
        delete ret.clientHash;
        return ret;
      } }) },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.getAnalytics = async (req, res) => {
  try {
    const requestedDays = Number(req.query.days);
    const days = Number.isFinite(requestedDays) ? Math.min(Math.max(1, requestedDays), 365) : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const scanMatch = { createdAt: { $gte: since } };

    const [
      totalScans,
      foundScans,
      unknownScans,
      uniqueClients,
      dailyScans,
      sourceBreakdown,
      topBatches,
      feedbackCounts,
      ratingStats,
      activeRecalls,
    ] = await Promise.all([
      PassportScan.countDocuments(scanMatch),
      PassportScan.countDocuments({ ...scanMatch, outcome: 'found' }),
      PassportScan.countDocuments({ ...scanMatch, outcome: 'unknown-batch' }),
      PassportScan.distinct('clientHash', { ...scanMatch, clientHash: { $ne: '' } }),
      PassportScan.aggregate([
        { $match: scanMatch },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            scans: { $sum: 1 },
            warnings: { $sum: { $cond: [{ $gt: [{ $size: { $ifNull: ['$warnings', []] } }, 0] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      PassportScan.aggregate([
        { $match: scanMatch },
        { $group: { _id: '$source', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      PassportScan.aggregate([
        { $match: scanMatch },
        { $group: { _id: '$batchId', scans: { $sum: 1 } } },
        { $sort: { scans: -1 } },
        { $limit: 10 },
      ]),
      PassportFeedback.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      PassportFeedback.aggregate([
        { $match: { createdAt: { $gte: since }, status: 'Approved' } },
        { $group: { _id: null, averageRating: { $avg: '$rating' }, count: { $sum: 1 } } },
      ]),
      BatchRecall.countDocuments({ status: 'Active' }),
    ]);

    const dailyMap = new Map(dailyScans.map((entry) => [entry._id, entry]));
    const daily = [];
    for (let index = days - 1; index >= 0; index -= 1) {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - index);
      const key = date.toISOString().slice(0, 10);
      const entry = dailyMap.get(key);
      daily.push({ date: key, scans: entry?.scans || 0, warnings: entry?.warnings || 0 });
    }

    return res.status(200).json({
      success: true,
      data: {
        windowDays: days,
        privacy: 'Aggregate scan data only. No consumer identity, raw IP address, precise location, or client hash is returned.',
        scans: {
          total: totalScans,
          found: foundScans,
          unknown: unknownScans,
          uniqueClientHashes: uniqueClients.length,
          daily,
          bySource: sourceBreakdown.map((entry) => ({ source: entry._id || 'unknown', count: entry.count })),
          topBatches: topBatches.map((entry) => ({ batchId: entry._id, scans: entry.scans })),
        },
        feedback: {
          byStatus: feedbackCounts.reduce((result, entry) => {
            result[entry._id || 'Pending'] = entry.count;
            return result;
          }, {}),
          approvedAverageRating: ratingStats[0]?.averageRating
            ? Number(Number(ratingStats[0].averageRating).toFixed(2))
            : null,
          approvedCount: ratingStats[0]?.count || 0,
        },
        recalls: {
          active: activeRecalls,
        },
      },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};
