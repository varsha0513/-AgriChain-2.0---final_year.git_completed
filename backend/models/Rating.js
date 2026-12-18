const mongoose = require('mongoose');

const ratingSchema = new mongoose.Schema(
  {
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      index: true,
    },
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      index: true,
    },
    rater: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    ratee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    raterRole: { type: String, default: 'buyer' },
    score: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    comment: { type: String, trim: true, default: '' },
  },
  {
    timestamps: true,
  }
);

// One rating per order per rater
ratingSchema.index({ order: 1, rater: 1 }, { unique: true });

module.exports = mongoose.model('Rating', ratingSchema);
