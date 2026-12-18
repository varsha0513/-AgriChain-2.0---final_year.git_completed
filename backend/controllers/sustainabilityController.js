const mongoose = require('mongoose');

const Batch = require('../models/Batch');
const EmissionFactor = require('../models/EmissionFactor');
const SustainabilityRecord = require('../models/SustainabilityRecord');
const SustainabilityAssessment = require('../models/SustainabilityAssessment');
const SustainabilityAuditLog = require('../models/SustainabilityAuditLog');
const {
  METHODOLOGY,
  computeAssessment,
  buildPublicSustainability,
  selectFactor,
} = require('../services/sustainabilityCalculationService');
const {
  buildAssessmentCsv,
  buildAssessmentPdf,
} = require('../services/sustainabilityReportService');
const {
  SUSTAINABILITY_CATEGORIES,
  DATA_ORIGINS,
  STAGES,
} = require('../models/SustainabilityRecord');
const { classifyCid } = require('../utils/cid');

const fail = (message, statusCode = 400, extra = {}) => ({
  statusCode,
  body: { success: false, message, ...extra },
});

const sendFail = (res, error) => {
  const statusCode = error.statusCode || 500;
  if (statusCode >= 500) {
    console.error('Sustainability error:', error);
  }
  return res.status(statusCode).json(
    error.body || { success: false, message: 'Unable to process sustainability request' }
  );
};

const safeText = (value, maxLength = 500) => {
  if (value === undefined || value === null) return '';
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
};

const isValidBatchId = (value) => /^[A-Za-z0-9][A-Za-z0-9._:-]{2,63}$/.test(String(value || '').trim());

const logAudit = (req, action, entityType, entityId, batchId, details = {}) =>
  SustainabilityAuditLog.create({
    actor: req.user?._id,
    actorRole: req.user?.role || '',
    action,
    entityType,
    entityId,
    batchId: batchId || '',
    details,
  });

const loadBatch = async (batchId, { withPeople = false } = {}) => {
  if (!isValidBatchId(batchId)) {
    throw fail('Invalid batch identifier', 400);
  }
  const query = Batch.findOne({ batchId: String(batchId).trim() });
  if (withPeople) {
    query
      .populate('farmer', 'name organization role')
      .populate('currentOwner', 'name organization role')
      .populate('shipment.transporter', 'name organization role')
      .populate('shipment.recipient', 'name organization role');
  }
  const batch = await query;
  if (!batch) {
    throw fail('Batch not found', 404);
  }
  return batch;
};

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

const requireManage = (batch, req) => {
  if (!canManageBatch(batch, req.user)) {
    throw fail('You are not authorized to manage sustainability data for this batch', 403);
  }
};

exports.getMethodology = (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      methodology: METHODOLOGY,
      categories: SUSTAINABILITY_CATEGORIES,
      dataOrigins: DATA_ORIGINS,
      stages: STAGES,
    },
  });
};

exports.createEmissionFactor = async (req, res) => {
  try {
    const key = safeText(req.body?.key, 120);
    const category = safeText(req.body?.category, 40).toLowerCase();
    const label = safeText(req.body?.label, 200);
    const source = safeText(req.body?.source, 300);
    const activityUnit = safeText(req.body?.activityUnit, 40);
    const factorValue = Number(req.body?.factorValueKgCo2ePerUnit);

    if (!key || !/^[a-z0-9._-]+$/i.test(key)) {
      throw fail('A valid factor key is required (letters, numbers, dot, underscore, hyphen)', 400);
    }
    if (!SUSTAINABILITY_CATEGORIES.includes(category)) {
      throw fail('Invalid emission factor category', 400);
    }
    if (!label || !source) {
      throw fail('Factor label and documented source are required', 400);
    }
    if (!activityUnit) {
      throw fail('Activity unit is required', 400);
    }
    if (!Number.isFinite(factorValue) || factorValue < 0) {
      throw fail('Emission factor value must be a non-negative number', 400);
    }

    const existing = await EmissionFactor.find({ key }).sort({ version: -1 }).limit(1);
    const nextVersion = existing.length > 0 ? existing[0].version + 1 : 1;
    const requestedVersion = Number(req.body?.version);
    const version = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : nextVersion;

    const verification = req.body?.verification === 'documented-source'
      ? 'documented-source'
      : 'placeholder-needs-review';

    const factor = await EmissionFactor.create({
      key,
      category,
      label,
      factorValueKgCo2ePerUnit: factorValue,
      activityUnit,
      resultUnit: 'kg CO2e',
      source,
      sourceUrl: safeText(req.body?.sourceUrl, 500),
      region: safeText(req.body?.region, 120),
      version,
      effectiveFrom: req.body?.effectiveFrom ? new Date(req.body.effectiveFrom) : new Date(),
      effectiveTo: req.body?.effectiveTo ? new Date(req.body.effectiveTo) : undefined,
      status: 'active',
      verification,
      notes: safeText(req.body?.notes, 1000),
      createdBy: req.user._id,
    });

    await logAudit(req, 'Emission factor created', 'EmissionFactor', factor._id, '', {
      key,
      version,
      category,
    });

    return res.status(201).json({
      success: true,
      message: 'Emission factor registered',
      data: { factor },
    });
  } catch (error) {
    if (error.code === 11000) {
      return sendFail(res, fail('An emission factor with this key and version already exists', 409));
    }
    return sendFail(res, error);
  }
};

exports.listEmissionFactors = async (req, res) => {
  try {
    const query = {};
    if (req.query.category) query.category = String(req.query.category).toLowerCase();
    if (req.query.status) query.status = String(req.query.status);
    if (req.query.key) query.key = String(req.query.key);

    const factors = await EmissionFactor.find(query)
      .sort({ key: 1, version: -1 })
      .limit(500);

    return res.status(200).json({ success: true, count: factors.length, data: { factors } });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.listActiveFactors = async (req, res) => {
  try {
    const factors = await EmissionFactor.find({ status: 'active' })
      .select('key category label activityUnit factorValueKgCo2ePerUnit source sourceUrl version verification region')
      .sort({ category: 1, key: 1, version: -1 });

    return res.status(200).json({ success: true, count: factors.length, data: { factors } });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.retireEmissionFactor = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.factorId)) {
      throw fail('Invalid emission factor identifier', 400);
    }
    const factor = await EmissionFactor.findById(req.params.factorId);
    if (!factor) {
      throw fail('Emission factor not found', 404);
    }
    factor.status = 'retired';
    factor.effectiveTo = new Date();
    await factor.save();

    await logAudit(req, 'Emission factor retired', 'EmissionFactor', factor._id, '', {
      key: factor.key,
      version: factor.version,
    });

    return res.status(200).json({ success: true, message: 'Emission factor retired', data: { factor } });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.createRecord = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId, { withPeople: true });
    requireManage(batch, req);

    const category = safeText(req.body?.category, 40).toLowerCase();
    const factorKey = safeText(req.body?.factorKey, 120);
    const dataOrigin = safeText(req.body?.dataOrigin, 40).toLowerCase();
    const stage = safeText(req.body?.stage, 40).toLowerCase() || 'other';
    const unit = safeText(req.body?.unit, 40);
    const quantity = Number(req.body?.quantity);

    if (!SUSTAINABILITY_CATEGORIES.includes(category)) {
      throw fail('Invalid sustainability category', 400);
    }
    if (!factorKey) {
      throw fail('An emission factor key is required', 400);
    }
    if (!DATA_ORIGINS.includes(dataOrigin)) {
      throw fail('Data origin must be self-reported, estimated, measured, or independently-verified', 400);
    }
    if (stage && !STAGES.includes(stage)) {
      throw fail('Invalid sustainability stage', 400);
    }
    if (!unit) {
      throw fail('Activity unit is required', 400);
    }
    if (!Number.isFinite(quantity) || quantity < 0) {
      throw fail('Activity quantity must be a non-negative number', 400);
    }

    const factor = await EmissionFactor.findOne({ key: factorKey, status: 'active' }).sort({ version: -1 });
    if (!factor) {
      throw fail('No active emission factor exists for the supplied key', 400);
    }

    const distanceKm = req.body?.distanceKm === undefined ? undefined : Number(req.body.distanceKm);
    const weightKg = req.body?.weightKg === undefined ? undefined : Number(req.body.weightKg);
    if (distanceKm !== undefined && (!Number.isFinite(distanceKm) || distanceKm < 0)) {
      throw fail('distanceKm must be a non-negative number', 400);
    }
    if (weightKg !== undefined && (!Number.isFinite(weightKg) || weightKg < 0)) {
      throw fail('weightKg must be a non-negative number', 400);
    }
    const factorUnitNormalized = String(factor.activityUnit || '').trim().toLowerCase();
    if (['tonne-km', 't-km', 'tkm'].includes(factorUnitNormalized)) {
      if (!(distanceKm > 0) || !(weightKg > 0)) {
        throw fail('Transport tonne-km factors require positive distanceKm and weightKg', 400);
      }
    }

    const ipfsHash = safeText(req.body?.evidence?.ipfsHash, 200);
    const documentHash = safeText(req.body?.evidence?.documentHash, 128);
    const validIpfs = classifyCid(ipfsHash).status === 'valid';
    const validDocumentHash = /^[a-f0-9]{64}$/i.test(documentHash);
    if ((ipfsHash && !validIpfs) || (documentHash && !validDocumentHash)) {
      throw fail('Evidence references must be a valid IPFS CID or SHA-256 document hash', 400);
    }

    const record = await SustainabilityRecord.create({
      batchId: batch.batchId,
      category,
      stage,
      factorKey,
      quantity,
      unit,
      distanceKm,
      weightKg,
      dataOrigin,
      occurredAt: req.body?.occurredAt ? new Date(req.body.occurredAt) : new Date(),
      location: safeText(req.body?.location, 200),
      evidence: {
        ipfsHash: validIpfs ? ipfsHash : '',
        documentHash: validDocumentHash ? documentHash.toLowerCase() : '',
        reference: safeText(req.body?.evidence?.reference, 300),
        url: safeText(req.body?.evidence?.url, 500),
      },
      notes: safeText(req.body?.notes, 1000),
      recordedBy: req.user._id,
    });

    await logAudit(req, 'Sustainability record created', 'SustainabilityRecord', record._id, batch.batchId, {
      category,
      factorKey,
      dataOrigin,
    });

    return res.status(201).json({
      success: true,
      message: 'Sustainability record recorded',
      data: { record },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.listRecords = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId, { withPeople: true });
    requireManage(batch, req);

    const query = { batchId: batch.batchId };
    if (req.query.category) query.category = String(req.query.category).toLowerCase();

    const records = await SustainabilityRecord.find(query)
      .populate('recordedBy', 'name organization role')
      .sort({ occurredAt: -1, createdAt: -1 })
      .limit(500);

    const factorKeys = Array.from(new Set(records.map((record) => record.factorKey)));
    const factors = await EmissionFactor.find({ key: { $in: factorKeys } }).sort({ key: 1, version: -1 });

    const projected = records.map((record) => {
      const plain = record.toObject();
      const { factor, reason } = selectFactor(plain, factors);
      return {
        ...plain,
        calculatedFactor: factor
          ? {
              key: factor.key,
              version: factor.version,
              category: factor.category,
              activityUnit: factor.activityUnit,
              factorValueKgCo2ePerUnit: factor.factorValueKgCo2ePerUnit,
              source: factor.source,
              verification: factor.verification,
            }
          : null,
        calculationWarning: factor ? '' : reason,
      };
    });

    return res.status(200).json({ success: true, count: projected.length, data: { records: projected } });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.computeAssessment = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId, { withPeople: true });
    requireManage(batch, req);

    const status = String(req.body?.status || 'final').toLowerCase();
    if (!['draft', 'final'].includes(status)) {
      throw fail('Assessment status must be draft or final', 400);
    }

    const records = await SustainabilityRecord.find({ batchId: batch.batchId }).sort({ occurredAt: 1 });
    if (records.length === 0) {
      throw fail('No sustainability records exist for this batch. Nothing can be calculated.', 400);
    }

    const factorKeys = Array.from(new Set(records.map((record) => record.factorKey)));
    const factors = await EmissionFactor.find({ key: { $in: factorKeys } });

    const computed = computeAssessment({ batch, records, factors, computedAt: new Date() });
    const existingCount = await SustainabilityAssessment.countDocuments({ batchId: batch.batchId });

    const assessment = await SustainabilityAssessment.create({
      ...computed,
      batchId: batch.batchId,
      version: existingCount + 1,
      status,
      notes: safeText(req.body?.notes, 1000),
      computedBy: req.user._id,
    });

    await logAudit(req, 'Sustainability assessment computed', 'SustainabilityAssessment', assessment._id, batch.batchId, {
      version: assessment.version,
      status,
      totalKgCo2e: assessment.totals.kgCo2e,
    });

    return res.status(201).json({
      success: true,
      message: `Sustainability assessment version ${assessment.version} computed (${status})`,
      data: { assessment },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.listAssessments = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId, { withPeople: true });
    requireManage(batch, req);

    const assessments = await SustainabilityAssessment.find({ batchId: batch.batchId })
      .sort({ version: -1 })
      .limit(100);

    return res.status(200).json({ success: true, count: assessments.length, data: { assessments } });
  } catch (error) {
    return sendFail(res, error);
  }
};

const loadLatestAssessment = async (batchId) =>
  SustainabilityAssessment.findOne({ batchId, status: 'final' }).sort({ version: -1 });

exports.getLatestAssessment = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId, { withPeople: true });
    requireManage(batch, req);

    const assessment = await SustainabilityAssessment.findOne({ batchId: batch.batchId }).sort({ version: -1 });
    return res.status(200).json({ success: true, data: { assessment: assessment || null } });
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.downloadReport = async (req, res) => {
  try {
    const batch = await loadBatch(req.params.batchId, { withPeople: true });
    requireManage(batch, req);

    if (!mongoose.Types.ObjectId.isValid(req.params.assessmentId)) {
      throw fail('Invalid assessment identifier', 400);
    }
    const assessment = await SustainabilityAssessment.findOne({
      _id: req.params.assessmentId,
      batchId: batch.batchId,
    });
    if (!assessment) {
      throw fail('Assessment not found', 404);
    }

    const type = String(req.params.type || 'csv').toLowerCase();
    const safeBatchId = batch.batchId.replace(/[^A-Za-z0-9._-]/g, '_');

    await logAudit(req, 'Sustainability report downloaded', 'SustainabilityAssessment', assessment._id, batch.batchId, {
      type,
      version: assessment.version,
    });

    if (type === 'pdf') {
      const buffer = buildAssessmentPdf(assessment, batch);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="agrichain-sustainability-${safeBatchId}-v${assessment.version}.pdf"`
      );
      return res.send(buffer);
    }

    if (type === 'csv') {
      const csv = buildAssessmentCsv(assessment, batch);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="agrichain-sustainability-${safeBatchId}-v${assessment.version}.csv"`
      );
      return res.send(csv);
    }

    throw fail('Report type must be csv or pdf', 400);
  } catch (error) {
    return sendFail(res, error);
  }
};

exports.getPublicSummary = async (req, res) => {
  try {
    if (!isValidBatchId(req.params.batchId)) {
      throw fail('Invalid batch identifier', 400);
    }
    const batchId = String(req.params.batchId).trim();
    const batch = await Batch.findOne({ batchId }).select(
      'batchId productName unit quantity blockchainTxHash blockchain statusHistory'
    );
    if (!batch) {
      throw fail('Batch not found', 404);
    }

    const assessment = await loadLatestAssessment(batchId);
    return res.status(200).json({
      success: true,
      data: { sustainability: buildPublicSustainability(assessment) },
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

    const [factorCount, activeFactorCount, recordCount, assessmentCount, finalCount, categoryTotals, latest] =
      await Promise.all([
        EmissionFactor.countDocuments(),
        EmissionFactor.countDocuments({ status: 'active' }),
        SustainabilityRecord.countDocuments(),
        SustainabilityAssessment.countDocuments(),
        SustainabilityAssessment.countDocuments({ status: 'final' }),
        SustainabilityRecord.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
        SustainabilityAssessment.find({ status: 'final' })
          .sort({ computedAt: -1 })
          .limit(10)
          .select('batchId version totals coverage dataQuality computedAt'),
      ]);

    const recentAssessments = await SustainabilityAssessment.countDocuments({
      status: 'final',
      computedAt: { $gte: since },
    });

    return res.status(200).json({
      success: true,
      data: {
        windowDays: days,
        privacy:
          'Aggregate sustainability data only. No user identity, wallet, or precise location is returned.',
        factors: { total: factorCount, active: activeFactorCount },
        records: {
          total: recordCount,
          byCategory: categoryTotals.map((entry) => ({ category: entry._id, count: entry.count })),
        },
        assessments: {
          total: assessmentCount,
          final: finalCount,
          finalizedInWindow: recentAssessments,
          latest: latest.map((entry) => ({
            batchId: entry.batchId,
            version: entry.version,
            totalKgCo2e: entry.totals?.kgCo2e ?? null,
            coveragePercent: entry.coverage?.percent ?? null,
            dataQualityScore: entry.dataQuality?.score ?? null,
            computedAt: entry.computedAt,
          })),
        },
      },
    });
  } catch (error) {
    return sendFail(res, error);
  }
};

module.exports.loadLatestAssessment = loadLatestAssessment;
