const mongoose = require('mongoose');

/**
 * Marketplace product listed by a verified seller.
 * Critical traceability fields are anchored on-chain (see blockchain subdoc);
 * large images are stored off-chain (base64/URL), per workflow step 3.
 */
const productSchema = new mongoose.Schema(
  {
    productId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sellerWallet: {
      type: String,
      lowercase: true,
      trim: true,
    },
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: ['Seeds', 'Fertilizers', 'Pesticides', 'Equipment', 'Other'],
      index: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    price: {
      type: Number,
      required: [true, 'Price is required'],
      min: [0, 'Price cannot be negative'],
    },
    unit: {
      type: String,
      enum: ['kg', 'tons', 'pieces', 'liters', 'packet', 'bag'],
      default: 'kg',
    },
    stock: {
      type: Number,
      required: true,
      min: [0, 'Stock cannot be negative'],
      default: 0,
    },
    images: [
      {
        fileName: String,
        fileType: String,
        fileData: String,
        url: String,
      },
    ],
    isActive: {
      type: Boolean,
      default: true,
    },
    isApproved: {
      type: Boolean,
      default: true,
    },
    averageRating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    ratingCount: {
      type: Number,
      default: 0,
    },
    totalSold: {
      type: Number,
      default: 0,
      min: 0,
    },
    blockchain: {
      txHash: { type: String, default: '' },
      contractAddress: { type: String, default: '' },
      chainId: { type: String, default: '' },
      storedAt: { type: Date },
      isMock: { type: Boolean, default: false },
      status: {
        type: String,
        enum: ['off-chain', 'pending', 'confirmed', 'legacy-demo'],
        default: 'off-chain',
      },
      anchored: { type: Boolean, default: false },
    },
  },
  {
    timestamps: true,
  }
);

productSchema.index({ name: 'text', description: 'text' });
productSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Product', productSchema);
