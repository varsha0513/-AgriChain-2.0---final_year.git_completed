const mongoose = require('mongoose');

const sustainabilityAssessmentSchema = new mongoose.Schema(
  {
    batchId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    version: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      enum: ['draft', 'final'],
      default: 'draft',
      index: true,
    },
    methodologyVersion: {
      type: String,
      required: true,
    },
    boundary: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    inputRecordIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SustainabilityRecord',
      },
    ],
    factorSnapshot: [
      {
        key: String,
        version: Number,
        category: String,
        label: String,
        activityUnit: String,
        factorValueKgCo2ePerUnit: Number,
        source: String,
        verification: String,
      },
    ],
    breakdown: [
      {
        category: String,
        emissionsKgCo2e: Number,
        recordCount: Number,
      },
    ],
    totals: {
      kgCo2e: { type: Number, default: 0 },
      tCo2e: { type: Number, default: 0 },
    },
    intensity: {
      value: { type: Number, default: null },
      unit: { type: String, default: '' },
    },
    coverage: {
      recordCount: { type: Number, default: 0 },
      accountedRecords: { type: Number, default: 0 },
      unaccountedRecords: { type: Number, default: 0 },
      percent: { type: Number, default: 0 },
      basis: { type: String, default: 'record-count' },
      unaccounted: { type: mongoose.Schema.Types.Mixed, default: [] },
    },
    dataQuality: {
      score: { type: Number, default: 0 },
      confidence: { type: String, default: 'low' },
      originBreakdown: { type: mongoose.Schema.Types.Mixed, default: {} },
      weightsApplied: { type: mongoose.Schema.Types.Mixed, default: {} },
    },
    recommendations: [{ type: String }],
    disclaimers: [{ type: String }],
    warnings: [{ type: String }],
    assessmentHash: {
      type: String,
      default: '',
      index: true,
    },
    blockchain: {
      anchored: { type: Boolean, default: false },
      status: { type: String, default: 'not-anchored' },
      message: { type: String, default: '' },
      note: { type: String, default: '' },
      relatedBatchTxHashes: [{ type: String }],
      evidenceId: { type: String, default: '', trim: true },
      txHash: { type: String, default: '', trim: true },
      chainId: { type: String, default: '', trim: true },
      contractAddress: { type: String, default: '', trim: true },
      digest: { type: String, default: '', trim: true },
      digestAlgorithm: { type: String, default: '', trim: true },
      canonicalizationVersion: { type: Number, default: null },
      evidenceVersion: { type: Number, default: null },
      issuer: { type: String, default: '', trim: true },
      registeredAt: { type: Date },
      verificationState: { type: String, default: '' },
      verifiedAt: { type: Date },
    },
    computedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    computedAt: {
      type: Date,
      default: Date.now,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

sustainabilityAssessmentSchema.index({ batchId: 1, version: 1 }, { unique: true });
sustainabilityAssessmentSchema.index({ batchId: 1, status: 1, version: -1 });

module.exports = mongoose.model('SustainabilityAssessment', sustainabilityAssessmentSchema);
