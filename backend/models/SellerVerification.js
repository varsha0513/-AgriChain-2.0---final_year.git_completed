const mongoose = require('mongoose');

/**
 * Audit trail of seller verification submissions and admin reviews (workflow step 1).
 * Current status is mirrored on User.sellerProfile.verificationStatus.
 */
const sellerVerificationSchema = new mongoose.Schema(
  {
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    businessName: { type: String, trim: true },
    gstNumber: { type: String, trim: true },
    licenseNumber: { type: String, trim: true },
    documents: [
      {
        docType: { type: String, trim: true },
        fileName: String,
        fileType: String,
        fileData: String,
        url: String,
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    status: {
      type: String,
      enum: ['Pending', 'Verified', 'Rejected'],
      default: 'Pending',
      index: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewedByRole: { type: String, default: '' },
    reviewedAt: { type: Date },
    notes: { type: String, default: '' },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('SellerVerification', sellerVerificationSchema);
