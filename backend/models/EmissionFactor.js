const mongoose = require('mongoose');

const EMISSION_CATEGORIES = [
  'transport',
  'energy',
  'packaging',
  'waste',
  'water',
  'fertilizer',
  'processing',
  'other',
];

const emissionFactorSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    category: {
      type: String,
      required: true,
      enum: EMISSION_CATEGORIES,
      index: true,
    },
    label: {
      type: String,
      required: true,
      trim: true,
    },
    factorValueKgCo2ePerUnit: {
      type: Number,
      required: true,
      min: 0,
    },
    activityUnit: {
      type: String,
      required: true,
      trim: true,
    },
    resultUnit: {
      type: String,
      default: 'kg CO2e',
      trim: true,
    },
    source: {
      type: String,
      required: true,
      trim: true,
    },
    sourceUrl: {
      type: String,
      default: '',
      trim: true,
    },
    region: {
      type: String,
      default: '',
      trim: true,
    },
    version: {
      type: Number,
      required: true,
      min: 1,
    },
    effectiveFrom: {
      type: Date,
      default: Date.now,
    },
    effectiveTo: {
      type: Date,
    },
    status: {
      type: String,
      enum: ['active', 'retired'],
      default: 'active',
      index: true,
    },
    verification: {
      type: String,
      enum: ['documented-source', 'placeholder-needs-review'],
      default: 'placeholder-needs-review',
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true }
);

emissionFactorSchema.index({ key: 1, version: 1 }, { unique: true });
emissionFactorSchema.index({ category: 1, status: 1 });

emissionFactorSchema.statics.CATEGORIES = EMISSION_CATEGORIES;

module.exports = mongoose.model('EmissionFactor', emissionFactorSchema);
module.exports.EMISSION_CATEGORIES = EMISSION_CATEGORIES;
