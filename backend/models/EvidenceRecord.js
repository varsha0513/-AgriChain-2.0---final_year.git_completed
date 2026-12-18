const mongoose = require('mongoose');

const evidenceRecordSchema = new mongoose.Schema(
  {
    evidenceId: { type: String, required: true, trim: true, unique: true, index: true },
    batchId: { type: String, required: true, trim: true, index: true },
    batchRef: { type: String, default: '', trim: true },
    category: { type: String, required: true, trim: true, index: true },
    categoryHash: { type: String, default: '', trim: true },
    digest: { type: String, required: true, trim: true },
    digestAlgorithm: { type: String, default: 'sha256', trim: true },
    canonicalizationVersion: { type: Number, default: 1 },
    cid: { type: String, default: '', trim: true },
    cidHash: { type: String, default: '', trim: true },
    isPublic: { type: Boolean, default: true },
    version: { type: Number, required: true, min: 1 },
    issuer: { type: String, default: '', trim: true, lowercase: true },
    issuerRole: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['prepared', 'active', 'superseded', 'revoked', 'failed'],
      default: 'prepared',
      index: true,
    },
    chainStatus: {
      type: String,
      enum: ['unknown', 'Active', 'Superseded', 'Revoked'],
      default: 'unknown',
    },
    verificationState: {
      type: String,
      enum: [
        'prepared',
        'chain-verified',
        'chain-unavailable',
        'historical-unverified',
        'digest-mismatch',
        'not-found',
        'revoked',
        'superseded',
        'failed',
      ],
      default: 'prepared',
      index: true,
    },
    historicalUnverifiedAt: { type: Date },
    historicalUnverifiedReason: { type: String, default: '' },
    sourceType: {
      type: String,
      enum: ['quality-document', 'sustainability-assessment', 'manual', ''],
      default: '',
    },
    sourceId: { type: String, default: '', trim: true },
    supersedes: { type: String, default: '', trim: true },
    supersededBy: { type: String, default: '', trim: true },
    txHash: { type: String, trim: true },
    blockNumber: { type: Number, default: 0 },
    chainId: { type: String, default: '', trim: true },
    deploymentId: { type: String, default: '', trim: true },
    contractAddress: { type: String, default: '', trim: true, lowercase: true },
    registeredAt: { type: Date },
    confirmedAt: { type: Date },
    revokedAt: { type: Date },
    revokedBy: { type: String, default: '', trim: true, lowercase: true },
    revocationReasonHash: { type: String, default: '', trim: true },
    preparedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    warnings: [{ type: String }],
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    lastSyncedAt: { type: Date },
  },
  { timestamps: true }
);

evidenceRecordSchema.index({ batchId: 1, category: 1, version: -1 });
evidenceRecordSchema.index({ txHash: 1 }, { unique: true, sparse: true });
evidenceRecordSchema.index({ status: 1, category: 1 });

module.exports = mongoose.model('EvidenceRecord', evidenceRecordSchema);
