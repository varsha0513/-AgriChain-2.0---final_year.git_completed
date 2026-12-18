const Rating = require('../models/Rating');
const Order = require('../models/Order');
const Product = require('../models/Product');

const recomputeProductRating = async (productId) => {
  if (!productId) return;
  const agg = await Rating.aggregate([
    { $match: { product: productId } },
    { $group: { _id: '$product', avg: { $avg: '$score' }, count: { $sum: 1 } } },
  ]);

  if (agg.length) {
    await Product.updateOne(
      { _id: productId },
      { $set: { averageRating: Number(agg[0].avg.toFixed(2)), ratingCount: agg[0].count } }
    );
  }
};

/**
 * @desc  Submit a rating for a completed order
 * @route POST /api/rating
 * @access Private (participant: buyer or seller)
 */
exports.createRating = async (req, res) => {
  try {
    const { orderId, score, comment } = req.body;
    const numericScore = Number(score);

    if (!orderId) {
      return res.status(400).json({ success: false, message: 'orderId is required' });
    }
    if (!Number.isInteger(numericScore) || numericScore < 1 || numericScore > 5) {
      return res.status(400).json({ success: false, message: 'Rating must be an integer between 1 and 5' });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (!['Delivered', 'Delivery Confirmed', 'Payment Released', 'Completed'].includes(order.status)) {
      return res.status(400).json({ success: false, message: 'You can only rate after delivery' });
    }

    const isBuyerUser = String(order.buyer) === String(req.user._id);
    const isSellerUser = String(order.seller) === String(req.user._id);
    if (!isBuyerUser && !isSellerUser) {
      return res.status(403).json({ success: false, message: 'Only order participants can rate' });
    }

    const ratee = isBuyerUser ? order.seller : order.buyer;

    const rating = await Rating.create({
      order: order._id,
      product: order.product,
      rater: req.user._id,
      ratee,
      raterRole: isBuyerUser ? 'buyer' : 'seller',
      score: numericScore,
      comment: comment ? String(comment).slice(0, 500) : '',
    });

    if (isBuyerUser && order.product) {
      await recomputeProductRating(order.product);
    }

    return res.status(201).json({ success: true, message: 'Rating submitted', data: rating });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({ success: false, message: 'You have already rated this order' });
    }
    console.error('Create rating error:', error);
    return res.status(500).json({ success: false, message: 'Failed to submit rating', error: error.message });
  }
};

/**
 * @desc  List ratings for a product
 * @route GET /api/rating/product/:productId
 * @access Public
 */
exports.listProductRatings = async (req, res) => {
  try {
    const ratings = await Rating.find({ product: req.params.productId })
      .populate('rater', 'name role')
      .sort({ createdAt: -1 })
      .limit(100);

    const average = ratings.length
      ? ratings.reduce((sum, r) => sum + r.score, 0) / ratings.length
      : 0;

    return res.status(200).json({
      success: true,
      count: ratings.length,
      average: Number(average.toFixed(2)),
      data: ratings,
    });
  } catch (error) {
    console.error('List product ratings error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get ratings', error: error.message });
  }
};

/**
 * @desc  List ratings + reputation for a seller
 * @route GET /api/rating/seller/:sellerId
 * @access Public
 */
exports.listSellerRatings = async (req, res) => {
  try {
    const ratings = await Rating.find({ ratee: req.params.sellerId })
      .populate('rater', 'name role')
      .sort({ createdAt: -1 })
      .limit(100);

    const average = ratings.length
      ? ratings.reduce((sum, r) => sum + r.score, 0) / ratings.length
      : 0;

    return res.status(200).json({
      success: true,
      count: ratings.length,
      average: Number(average.toFixed(2)),
      data: ratings,
    });
  } catch (error) {
    console.error('List seller ratings error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get ratings', error: error.message });
  }
};
