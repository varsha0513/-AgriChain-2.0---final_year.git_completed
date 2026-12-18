const mongoose = require('mongoose');

const SUSTAINABILITY_CATEGORIES = [
  'transport',
  'energy',
  'packaging',
  'waste',
  'water',
  'fertilizer',
  'processing',
  'other',
];

const DATA_ORIGINS = ['self-reported', 'estimated', 'measured', 'independently-verified'];

const STAGES = ['production', 'processing', 'transport', 'storage', 'retail', 'waste', 'other'];

const sustainabilityRecordSchema = new mongoose.Schema(
  {
    batchId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    category: {
      type: String,
      required: true,
      enum: SUSTAINABILITY_CATEGORIES,
      index: true,
    },
    stage: {
      type: String,
      enum: STAGES,
      default: 'other',
    },
    factorKey: {
      type: String,
      required: true,
      trim: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 0,
    },
    unit: {
      type: String,
      required: true,
      trim: true,
    },
    distanceKm: {
      type: Number,
      min: 0,
    },
    weightKg: {
      type: Number,
      min: 0,
    },
    dataOrigin: {
      type: String,
      required: true,
      enum: DATA_ORIGINS,
      index: true,
    },
    occurredAt: {
      type: Date,
      default: Date.now,
    },
    location: {
      type: String,
      default: '',
      trim: true,
    },
    evidence: {
      ipfsHash: { type: String, default: '', trim: true },
      documentHash: { type: String, default: '', trim: true },
      reference: { type: String, default: '', trim: true },
      url: { type: String, default: '', trim: true },
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true }
);

sustainabilityRecordSchema.index({ batchId: 1, category: 1 });
sustainabilityRecordSchema.index({ batchId: 1, createdAt: -1 });

module.exports = mongoose.model('SustainabilityRecord', sustainabilityRecordSchema);
module.exports.SUSTAINABILITY_CATEGORIES = SUSTAINABILITY_CATEGORIES;
module.exports.DATA_ORIGINS = DATA_ORIGINS;
module.exports.STAGES = STAGES;
