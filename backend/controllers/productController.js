const Product = require('../models/Product');
const { generateProductId } = require('../utils/idGenerator');
const qrService = require('../services/qrService');
const { parseVoiceQuery, SUPPORTED_LANGUAGES } = require('../services/voiceSearchService');

const CATEGORIES = ['Seeds', 'Fertilizers', 'Pesticides', 'Equipment', 'Other'];

const sanitizeImages = (images) => {
  if (!Array.isArray(images)) return [];
  return images
    .slice(0, 5)
    .filter((img) => img && typeof img === 'object')
    .map((img) => ({
      fileName: img.fileName ? String(img.fileName).slice(0, 200) : '',
      fileType: img.fileType ? String(img.fileType).slice(0, 100) : '',
      fileData: img.fileData ? String(img.fileData) : '',
      url: img.url ? String(img.url).slice(0, 1000) : '',
    }));
};

const sellerSummary = (seller) => {
  if (!seller) return null;
  const isSeller = seller.role === 'Seller';
  return {
    id: seller._id,
    name: seller.name,
    organization: seller.organization || seller.sellerProfile?.businessName || '',
    walletAddress: seller.walletAddress,
    verificationStatus: isSeller
      ? seller.sellerProfile?.verificationStatus || 'NotSubmitted'
      : 'N/A',
    isVerifiedSeller:
      isSeller && seller.sellerProfile?.verificationStatus === 'Verified',
  };
};

const formatProduct = (product) => ({
  id: product._id,
  productId: product.productId,
  name: product.name,
  category: product.category,
  description: product.description,
  price: product.price,
  unit: product.unit,
  stock: product.stock,
  inStock: product.stock > 0 && product.isActive && product.isApproved,
  images: (product.images || []).map((img) => ({
    fileName: img.fileName,
    fileType: img.fileType,
    url: img.url,
    data: img.fileData,
  })),
  averageRating: product.averageRating,
  ratingCount: product.ratingCount,
  totalSold: product.totalSold,
  isActive: product.isActive,
  isApproved: product.isApproved,
  seller: sellerSummary(product.seller),
  blockchain: product.blockchain,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt,
});

/**
 * @desc  Create a product (verified sellers only)
 * @route POST /api/product
 * @access Private (verified Seller)
 */
exports.createProduct = async (req, res) => {
  try {
    const { name, category, description, price, unit, stock, images } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Product name is required' });
    }
    if (!CATEGORIES.includes(category)) {
      return res
        .status(400)
        .json({ success: false, message: `Category must be one of: ${CATEGORIES.join(', ')}` });
    }
    if (price === undefined || Number.isNaN(Number(price)) || Number(price) < 0) {
      return res.status(400).json({ success: false, message: 'A valid price is required' });
    }
    if (stock === undefined || Number.isNaN(Number(stock)) || Number(stock) < 0) {
      return res.status(400).json({ success: false, message: 'A valid stock quantity is required' });
    }

    const product = await Product.create({
      productId: generateProductId(),
      seller: req.user._id,
      sellerWallet: req.user.walletAddress,
      name: String(name).trim(),
      category,
      description: description ? String(description).trim() : '',
      price: Number(price),
      unit: unit || 'kg',
      stock: Number(stock),
      images: sanitizeImages(images),
      // Products are not anchored on-chain in this phase. Record that
      // explicitly instead of storing a mock transaction as if it were real.
      blockchain: {
        txHash: '',
        contractAddress: '',
        chainId: '',
        storedAt: null,
        isMock: false,
        status: 'off-chain',
        anchored: false,
      },
    });

    const populated = await product.populate('seller', 'name organization walletAddress role sellerProfile.verificationStatus');

    return res.status(201).json({
      success: true,
      message: 'Product created successfully',
      data: formatProduct(populated),
    });
  } catch (error) {
    console.error('Create product error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create product', error: error.message });
  }
};

/**
 * @desc  List approved products (public marketplace) with search/filter/sort/pagination
 * @route GET /api/product
 * @access Public
 */
exports.getProducts = async (req, res) => {
  try {
    const {
      search = '',
      category,
      minPrice,
      maxPrice,
      seller,
      inStock,
      minRating,
      sort = 'newest',
      page = 1,
      limit = 12,
    } = req.query;

    const query = { isActive: true, isApproved: true };

    if (search && String(search).trim()) {
      const term = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { name: { $regex: term, $options: 'i' } },
        { description: { $regex: term, $options: 'i' } },
      ];
    }
    if (category && CATEGORIES.includes(category)) query.category = category;
    if (seller) query.seller = seller;
    if (minPrice !== undefined || maxPrice !== undefined) {
      query.price = {};
      if (minPrice !== undefined && minPrice !== '') query.price.$gte = Number(minPrice);
      if (maxPrice !== undefined && maxPrice !== '') query.price.$lte = Number(maxPrice);
    }
    if (String(inStock) === 'true') query.stock = { $gt: 0 };
    if (minRating) query.averageRating = { $gte: Number(minRating) };

    const sortMap = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      price_asc: { price: 1 },
      price_desc: { price: -1 },
      rating: { averageRating: -1 },
    };
    const sortBy = sortMap[sort] || sortMap.newest;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(50, Math.max(1, parseInt(limit, 10) || 12));

    const [products, total] = await Promise.all([
      Product.find(query)
        .populate('seller', 'name organization walletAddress role sellerProfile.verificationStatus')
        .sort(sortBy)
        .skip((pageNum - 1) * pageSize)
        .limit(pageSize),
      Product.countDocuments(query),
    ]);

    return res.status(200).json({
      success: true,
      count: products.length,
      total,
      page: pageNum,
      pages: Math.ceil(total / pageSize) || 1,
      data: products.map(formatProduct),
    });
  } catch (error) {
    console.error('Get products error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get products', error: error.message });
  }
};

/**
 * @desc  Get a single product
 * @route GET /api/product/:id
 * @access Public
 */
exports.getProductById = async (req, res) => {
  try {
    const { id } = req.params;
    const isObjectId = /^[a-fA-F0-9]{24}$/.test(id);
    const product = await Product.findOne(
      isObjectId ? { _id: id } : { productId: id }
    ).populate('seller', 'name organization walletAddress role sellerProfile.verificationStatus');

    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    return res.status(200).json({ success: true, data: formatProduct(product) });
  } catch (error) {
    console.error('Get product error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get product', error: error.message });
  }
};

/**
 * @desc  List the logged-in seller's products
 * @route GET /api/product/mine
 * @access Private (Seller)
 */
exports.getMyProducts = async (req, res) => {
  try {
    const products = await Product.find({ seller: req.user._id })
      .populate('seller', 'name organization walletAddress role sellerProfile.verificationStatus')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: products.length,
      data: products.map(formatProduct),
    });
  } catch (error) {
    console.error('Get my products error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get products', error: error.message });
  }
};

/**
 * @desc  Update a product
 * @route PUT /api/product/:id
 * @access Private (verified Seller, owner)
 */
exports.updateProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }
    if (String(product.seller) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'You can only edit your own products' });
    }

    const { name, category, description, price, unit, stock, images, isActive } = req.body;

    if (name !== undefined) {
      if (!String(name).trim()) return res.status(400).json({ success: false, message: 'Product name cannot be empty' });
      product.name = String(name).trim();
    }
    if (category !== undefined) {
      if (!CATEGORIES.includes(category)) return res.status(400).json({ success: false, message: 'Invalid category' });
      product.category = category;
    }
    if (description !== undefined) product.description = String(description).trim();
    if (price !== undefined) {
      if (Number.isNaN(Number(price)) || Number(price) < 0) return res.status(400).json({ success: false, message: 'Invalid price' });
      product.price = Number(price);
    }
    if (unit !== undefined) product.unit = unit;
    if (stock !== undefined) {
      if (Number.isNaN(Number(stock)) || Number(stock) < 0) return res.status(400).json({ success: false, message: 'Invalid stock' });
      product.stock = Number(stock);
    }
    if (images !== undefined) product.images = sanitizeImages(images);
    if (isActive !== undefined) product.isActive = Boolean(isActive);

    await product.save();
    const populated = await product.populate('seller', 'name organization walletAddress role sellerProfile.verificationStatus');

    return res.status(200).json({ success: true, message: 'Product updated', data: formatProduct(populated) });
  } catch (error) {
    console.error('Update product error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update product', error: error.message });
  }
};

/**
 * @desc  Update stock (absolute value or delta)
 * @route PATCH /api/product/:id/stock
 * @access Private (verified Seller, owner)
 */
exports.updateStock = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }
    if (String(product.seller) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'You can only update your own products' });
    }

    const { stock, delta } = req.body;
    let newStock = product.stock;

    if (stock !== undefined) {
      newStock = Number(stock);
    } else if (delta !== undefined) {
      newStock = product.stock + Number(delta);
    } else {
      return res.status(400).json({ success: false, message: 'Provide stock or delta' });
    }

    if (Number.isNaN(newStock) || newStock < 0) {
      return res.status(400).json({ success: false, message: 'Stock cannot be negative' });
    }

    product.stock = newStock;
    await product.save();

    return res.status(200).json({
      success: true,
      message: 'Stock updated',
      data: { productId: product.productId, stock: product.stock },
    });
  } catch (error) {
    console.error('Update stock error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update stock', error: error.message });
  }
};

/**
 * @desc  Soft-delete (unpublish) a product
 * @route DELETE /api/product/:id
 * @access Private (verified Seller, owner)
 */
exports.removeProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }
    if (String(product.seller) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'You can only delete your own products' });
    }

    product.isActive = false;
    await product.save();

    return res.status(200).json({ success: true, message: 'Product unpublished' });
  } catch (error) {
    console.error('Delete product error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete product', error: error.message });
  }
};

/**
 * @desc  Parse an English or Tamil voice transcript into marketplace filters.
 *        Deterministic rules only; never performs an order or transaction.
 * @route POST /api/product/voice-parse
 * @access Public
 */
exports.voiceParse = async (req, res) => {
  try {
    const transcript = String(req.body?.transcript || '').slice(0, 500);
    if (!transcript.trim()) {
      return res.status(400).json({ success: false, message: 'A transcript is required' });
    }

    const parsed = parseVoiceQuery({
      transcript,
      language: req.body?.language,
    });
    const limit = Math.min(Math.max(Number(req.body?.limit) || 10, 1), 50);

    const query = { isActive: true, isApproved: true };
    if (parsed.filters.category) query.category = parsed.filters.category;
    if (parsed.filters.minPrice !== null && parsed.filters.minPrice !== undefined) {
      query.price = { ...(query.price || {}), $gte: parsed.filters.minPrice };
    }
    if (parsed.filters.maxPrice !== null && parsed.filters.maxPrice !== undefined) {
      query.price = { ...(query.price || {}), $lte: parsed.filters.maxPrice };
    }
    if (parsed.filters.unit) query.unit = parsed.filters.unit;
    if (parsed.filters.text) {
      const escaped = parsed.filters.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 80);
      query.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { description: { $regex: escaped, $options: 'i' } },
      ];
    }

    const sort =
      parsed.sort === 'price_asc'
        ? { price: 1, createdAt: -1 }
        : parsed.sort === 'newest'
          ? { createdAt: -1 }
          : { averageRating: -1, totalSold: -1, createdAt: -1 };

    const products = await Product.find(query)
      .sort(sort)
      .limit(limit)
      .populate('seller', 'name organization walletAddress role sellerProfile.verificationStatus');

    return res.status(200).json({
      success: true,
      message: 'Voice transcript parsed. Review the filters before applying them.',
      data: {
        query: parsed,
        products: products.map(formatProduct),
        supportedLanguages: SUPPORTED_LANGUAGES,
        requiresConfirmation: true,
        actionsPerformed: [],
      },
    });
  } catch (error) {
    console.error('Voice parse error:', error);
    return res.status(500).json({ success: false, message: 'Failed to parse voice query', error: error.message });
  }
};
exports.getProductQR = async (req, res) => {
  try {
    const { id } = req.params;
    const isObjectId = /^[a-fA-F0-9]{24}$/.test(id);
    const product = await Product.findOne(isObjectId ? { _id: id } : { productId: id }).select(
      'productId name blockchain'
    );

    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    const payload = {
      type: 'product',
      productId: product.productId,
      contractAddress: product.blockchain?.contractAddress || '',
      txHash: product.blockchain?.txHash || '',
      url: `${frontendUrl}/product/${product.productId}`,
      timestamp: new Date().toISOString(),
    };

    const qrCode = await qrService.generateQRBase64(JSON.stringify(payload));

    return res.status(200).json({
      success: true,
      data: { payload, qrCode, note: 'A QR code alone is not proof of authenticity. Verify on-chain.' },
    });
  } catch (error) {
    console.error('Get product QR error:', error);
    return res.status(500).json({ success: false, message: 'Failed to generate QR', error: error.message });
  }
};
