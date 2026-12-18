const mongoose = require('mongoose');

const warningSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, trim: true },
    severity: {
      type: String,
      enum: ['info', 'low', 'medium', 'high'],
      default: 'info',
    },
    message: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const passportScanSchema = new mongoose.Schema(
  {
    batchId: { type: String, required: true, trim: true, index: true },
    outcome: {
      type: String,
      enum: ['found', 'unknown-batch'],
      default: 'found',
      index: true,
    },
    source: {
      type: String,
      enum: ['camera', 'upload', 'manual', 'direct', 'unknown'],
      default: 'unknown',
    },
    language: {
      type: String,
      enum: ['en', 'ta'],
      default: 'en',
    },
    deviceType: {
      type: String,
      enum: ['mobile', 'tablet', 'desktop', 'unknown'],
      default: 'unknown',
    },
    clientHash: { type: String, default: '', index: true },
    payloadHash: { type: String, default: '' },
    warnings: { type: [warningSchema], default: [] },
    scanAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

passportScanSchema.index({ batchId: 1, scanAt: -1 });
passportScanSchema.index({ createdAt: -1 });

module.exports = mongoose.model('PassportScan', passportScanSchema);
