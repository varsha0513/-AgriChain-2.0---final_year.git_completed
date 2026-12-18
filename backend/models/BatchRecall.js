const mongoose = require('mongoose');

const auditEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actorRole: { type: String, default: 'Admin' },
    notes: { type: String, default: '', trim: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const batchRecallSchema = new mongoose.Schema(
  {
    batchId: { type: String, required: true, trim: true, index: true },
    reason: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    severity: {
      type: String,
      enum: ['Low', 'Medium', 'High', 'Critical'],
      required: true,
    },
    status: {
      type: String,
      enum: ['Active', 'Resolved', 'Cancelled'],
      default: 'Active',
      index: true,
    },
    consumerMessage: { type: String, required: true, trim: true },
    publicNote: { type: String, default: '', trim: true },
    internalNotes: { type: String, default: '', trim: true },
    actionTaken: { type: String, default: '', trim: true },
    resolution: { type: String, default: '', trim: true },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    issuedAt: { type: Date, default: Date.now },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    resolvedAt: { type: Date },
    blockchainSnapshot: {
      contractAddress: { type: String, default: '' },
      chainId: { type: String, default: '' },
      registrationTxHash: { type: String, default: '' },
      chainEvents: { type: [mongoose.Schema.Types.Mixed], default: [] },
      capturedAt: { type: Date },
    },
    auditTrail: { type: [auditEntrySchema], default: [] },
  },
  { timestamps: true }
);

batchRecallSchema.index({ batchId: 1, createdAt: -1 });

module.exports = mongoose.model('BatchRecall', batchRecallSchema);
