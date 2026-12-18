const mongoose = require('mongoose');

const moderationEntrySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      required: true,
    },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    notes: { type: String, default: '', trim: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const passportFeedbackSchema = new mongoose.Schema(
  {
    batchId: { type: String, required: true, trim: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    isAnonymous: { type: Boolean, default: true },
    verifiedPurchase: { type: Boolean, default: false },
    verificationBasis: {
      type: String,
      enum: ['order-account-match', 'unverified', 'none'],
      default: 'unverified',
    },
    orderId: { type: String, default: '', trim: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    freshnessRating: { type: Number, min: 1, max: 5 },
    packagingRating: { type: Number, min: 1, max: 5 },
    issueType: {
      type: String,
      enum: ['none', 'freshness', 'packaging', 'authenticity', 'recall', 'other'],
      default: 'none',
    },
    comment: { type: String, default: '', trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: 'Pending',
      index: true,
    },
    moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    moderatedAt: { type: Date },
    moderationNotes: { type: String, default: '', trim: true },
    moderationHistory: { type: [moderationEntrySchema], default: [] },
    clientHash: { type: String, default: '', index: true },
  },
  { timestamps: true }
);

passportFeedbackSchema.index({ batchId: 1, status: 1, createdAt: -1 });
passportFeedbackSchema.index({ batchId: 1, clientHash: 1, createdAt: -1 });

module.exports = mongoose.model('PassportFeedback', passportFeedbackSchema);
