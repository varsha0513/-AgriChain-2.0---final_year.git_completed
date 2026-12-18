const mongoose = require('mongoose');

const qualityDocumentSchema = new mongoose.Schema(
  {
    batchId: { type: String, required: true, trim: true, index: true },
    documentType: {
      type: String,
      enum: ['lab-report', 'certificate', 'inspection', 'other'],
      default: 'other',
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    fileName: { type: String, default: '', trim: true, maxlength: 255 },
    mimeType: { type: String, default: '', trim: true, maxlength: 120 },
    fileSize: { type: Number, default: 0, min: 0 },
    ipfsHash: { type: String, default: '', trim: true },
    documentHash: { type: String, default: '', trim: true },
    cidVersion: { type: Number, default: null },
    digestAlgorithm: { type: String, default: 'sha256', trim: true },
    canonicalizationVersion: { type: Number, default: 1 },
    pinned: { type: Boolean, default: false },
    isPublic: { type: Boolean, default: true },
    ipfsVerifiedAt: { type: Date },
    storageStatus: {
      type: String,
      enum: ['ipfs-reference', 'not-stored', 'ipfs-verified', 'ipfs-unavailable', 'legacy-mock'],
      default: 'not-stored',
    },
    verificationStatus: {
      type: String,
      enum: ['Uploaded', 'Self-reported', 'On-chain verified', 'Rejected'],
      default: 'Uploaded',
    },
    verificationBasis: { type: String, default: '', trim: true },
    txHash: { type: String, default: '', trim: true },
    evidenceId: { type: String, default: '', trim: true },
    evidenceTxHash: { type: String, default: '', trim: true },
    anchoredAt: { type: Date },
    anchoredDigest: { type: String, default: '', trim: true },
    anchoredDigestAlgorithm: { type: String, default: '', trim: true },
    anchoredCanonicalizationVersion: { type: Number, default: null },
    evidenceStatus: {
      type: String,
      enum: ['', 'prepared', 'active', 'superseded', 'revoked'],
      default: '',
    },
    notes: { type: String, default: '', trim: true, maxlength: 1000 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    recordedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

qualityDocumentSchema.index({ batchId: 1, recordedAt: -1 });

module.exports = mongoose.model('QualityDocument', qualityDocumentSchema);
