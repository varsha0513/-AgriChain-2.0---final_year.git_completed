const User = require('../models/User');
const SellerVerification = require('../models/SellerVerification');
const Product = require('../models/Product');
const Order = require('../models/Order');

/**
 * @desc  List sellers, optionally filtered by verification status
 * @route GET /api/admin/sellers?status=Pending
 * @access Private (Admin)
 */
exports.listSellers = async (req, res) => {
  try {
    const { status } = req.query;
    const query = { role: 'Seller' };

    if (status && status !== 'All') {
      query['sellerProfile.verificationStatus'] = status;
    }

    const sellers = await User.find(query)
      .select('-password')
      .sort({ 'sellerProfile.verificationStatus': 1, createdAt: -1 });

    return res.status(200).json({ success: true, count: sellers.length, data: sellers });
  } catch (error) {
    console.error('List sellers error:', error);
    return res.status(500).json({ success: false, message: 'Failed to list sellers', error: error.message });
  }
};

/**
 * @desc  Approve or reject a seller
 * @route PATCH /api/admin/sellers/:sellerId/verify
 * @access Private (Admin)
 */
exports.reviewSeller = async (req, res) => {
  try {
    const { sellerId } = req.params;
    const { status, notes } = req.body;

    if (!['Verified', 'Rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be Verified or Rejected' });
    }

    const seller = await User.findById(sellerId);
    if (!seller || seller.role !== 'Seller') {
      return res.status(404).json({ success: false, message: 'Seller not found' });
    }

    seller.sellerProfile = seller.sellerProfile || {};
    seller.sellerProfile.verificationStatus = status;
    seller.sellerProfile.verificationNotes = notes ? String(notes).slice(0, 1000) : '';
    seller.sellerProfile.verifiedBy = req.user._id;
    seller.sellerProfile.verifiedAt = new Date();
    await seller.save();

    const latest = await SellerVerification.findOne({ seller: seller._id }).sort({ createdAt: -1 });
    if (latest) {
      latest.status = status;
      latest.notes = notes ? String(notes).slice(0, 1000) : '';
      latest.reviewedBy = req.user._id;
      latest.reviewedByRole = req.user.role;
      latest.reviewedAt = new Date();
      await latest.save();
    }

    // Unpublish products immediately if a seller is rejected
    if (status === 'Rejected') {
      await Product.updateMany({ seller: seller._id }, { $set: { isActive: false } });
    }

    return res.status(200).json({
      success: true,
      message: `Seller ${status === 'Verified' ? 'approved' : 'rejected'}`,
      data: {
        id: seller._id,
        verificationStatus: seller.sellerProfile.verificationStatus,
      },
    });
  } catch (error) {
    console.error('Review seller error:', error);
    return res.status(500).json({ success: false, message: 'Failed to review seller', error: error.message });
  }
};

/**
 * @desc  List all orders (admin oversight)
 * @route GET /api/admin/orders
 * @access Private (Admin)
 */
exports.listAllOrders = async (req, res) => {
  try {
    const { status, limit = 100 } = req.query;
    const query = {};
    if (status) query.status = status;

    const orders = await Order.find(query)
      .populate('buyer', 'name email role')
      .populate('seller', 'name email role')
      .populate('product', 'name productId')
      .sort({ createdAt: -1 })
      .limit(Math.min(500, Math.max(1, parseInt(limit, 10) || 100)));

    return res.status(200).json({ success: true, count: orders.length, data: orders });
  } catch (error) {
    console.error('List all orders error:', error);
    return res.status(500).json({ success: false, message: 'Failed to list orders', error: error.message });
  }
};

/**
 * @desc  List orders currently in dispute for administrator review
 * @route GET /api/admin/disputes
 * @access Private (Admin)
 */
exports.listDisputes = async (req, res) => {
  try {
    const orders = await Order.find({ status: 'Disputed' })
      .populate('buyer', 'name email role walletAddress')
      .populate('seller', 'name email role walletAddress organization sellerProfile.businessName')
      .populate('product', 'name productId unit')
      .sort({ 'dispute.raisedAt': -1, createdAt: -1 });

    return res.status(200).json({ success: true, count: orders.length, data: orders });
  } catch (error) {
    console.error('List disputes error:', error);
    return res.status(500).json({ success: false, message: 'Failed to list disputes', error: error.message });
  }
};

/**
 * @desc  Basic marketplace statistics
 * @route GET /api/admin/stats
 * @access Private (Admin)
 */
exports.getStats = async (req, res) => {
  try {
    const [
      pendingSellers,
      verifiedSellers,
      productCount,
      orderCount,
      completedOrders,
    ] = await Promise.all([
      User.countDocuments({ role: 'Seller', 'sellerProfile.verificationStatus': 'Pending' }),
      User.countDocuments({ role: 'Seller', 'sellerProfile.verificationStatus': 'Verified' }),
      Product.countDocuments({ isActive: true, isApproved: true }),
      Order.countDocuments({}),
      Order.countDocuments({ status: 'Completed' }),
    ]);

    return res.status(200).json({
      success: true,
      data: { pendingSellers, verifiedSellers, productCount, orderCount, completedOrders },
    });
  } catch (error) {
    console.error('Get stats error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get stats', error: error.message });
  }
};
