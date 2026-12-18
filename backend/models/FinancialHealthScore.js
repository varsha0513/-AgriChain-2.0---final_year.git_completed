const mongoose = require('mongoose');

const HEALTH_BANDS = ['Excellent', 'Good', 'Fair', 'NeedsReview', 'InsufficientData'];
const CONFIDENCE_LEVELS = ['High', 'Medium', 'Low', 'Insufficient'];

const financialHealthScoreSchema = new mongoose.Schema(
  {
    farmer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    score: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    band: {
      type: String,
      enum: HEALTH_BANDS,
      default: 'InsufficientData',
    },
    confidence: {
      type: String,
      enum: CONFIDENCE_LEVELS,
      default: 'Insufficient',
    },
    factors: [
      {
        key: { type: String, required: true },
        label: { type: String, required: true },
        weightBps: { type: Number, required: true },
        effectiveWeightBps: { type: Number, required: true },
        rawValue: { type: mongoose.Schema.Types.Mixed },
        normalizedScore: { type: Number, default: null },
        weightedPoints: { type: Number, default: 0 },
        status: {
          type: String,
          enum: ['Available', 'Partial', 'Insufficient', 'NoHistory'],
          default: 'Available',
        },
        explanation: { type: String, default: '' },
      },
    ],
    inputs: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    dataCoverage: {
      availableFactors: { type: Number, default: 0 },
      totalFactors: { type: Number, default: 5 },
      missingInputs: [{ type: String }],
    },
    riskIndicators: [
      {
        key: String,
        severity: { type: String, enum: ['Low', 'Medium', 'High'], default: 'Low' },
        message: String,
      },
    ],
    strengths: [{ type: String }],
    weaknesses: [{ type: String }],
    eligibility: {
      status: {
        type: String,
        enum: ['Eligible', 'ManualReview', 'InsufficientData'],
        default: 'InsufficientData',
      },
      recommendedMaxPrincipalPaise: { type: Number, default: 0, min: 0 },
      reasons: [{ type: String }],
    },
    modelVersion: {
      type: String,
      default: 'phase5-health-v1',
    },
    computedAt: {
      type: Date,
      default: Date.now,
    },
    computedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    isCurrent: {
      type: Boolean,
      default: true,
      index: true,
    },
    supersededAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

financialHealthScoreSchema.index(
  { farmer: 1, isCurrent: 1 },
  { unique: true, partialFilterExpression: { isCurrent: true } }
);
financialHealthScoreSchema.index({ farmer: 1, computedAt: -1 });

module.exports = mongoose.model('FinancialHealthScore', financialHealthScoreSchema);
module.exports.HEALTH_BANDS = HEALTH_BANDS;
module.exports.CONFIDENCE_LEVELS = CONFIDENCE_LEVELS;
