const mongoose = require('mongoose');
const Product = require('../models/Product');
const Order = require('../models/Order');
const Shipment = require('../models/Shipment');
const Payment = require('../models/Payment');
const BlockchainTransaction = require('../models/BlockchainTransaction');
const escrowService = require('../services/escrowService');
const { generateOrderId } = require('../utils/idGenerator');
const { assertRecordCurrentDeployment, buildCurrentChainMetadata, decorateBlockchainTransaction } = require('../services/deploymentGenerationService');

const TX_HASH_PATTERN = /^0x[a-fA-F0-9]{64}$/;

const SELLER_TRANSITIONS = {
  Confirmed: ['Shipped'],
  Shipped: ['In Transit'],
  'In Transit': ['Delivered'],
  Delivered: [],
};

const referenceId = (value) => String(value?._id || value || '');

const historicalOrderError = (order) => {
  if (order?.escrow?.historicalState === 'HistoricalUnverified') {
    return 'This order belongs to a retired chain instance. Its historical escrow state is unverified and cannot be used to submit transactions on the fresh chain.';
  }
  const hasChainEvidence = Boolean(order?.escrow?.txHash || order?.escrow?.releaseTxHash || order?.escrow?.refundTxHash || order?.escrow?.disputeTxHash);
  if (hasChainEvidence) {
    try {
      assertRecordCurrentDeployment({ escrow: order.escrow }, { contractName: 'MarketplaceEscrow', label: 'order escrow record' });
    } catch (error) {
      return error.message;
    }
  }
  return '';
};

const isBuyer = (order, user) => referenceId(order.buyer) === String(user._id);

const canViewOrder = async (order, user) => {
  if (user.role === 'Admin') return true;
  if (referenceId(order.buyer) === String(user._id)) return true;
  if (referenceId(order.seller) === String(user._id)) return true;

  if (order.shipment) {
    const shipment = await Shipment.findById(referenceId(order.shipment));
    if (shipment && shipment.carrier && String(shipment.carrier) === String(user._id)) return true;
  }
  return false;
};

const populateOrder = (query) =>
  query
    .populate('buyer', 'name email walletAddress role')
    .populate('seller', 'name email walletAddress role organization sellerProfile.businessName')
    .populate('product', 'name productId unit images');

/**
 * @desc  Place an order for a product
 * @route POST /api/order
 * @access Private (Buyer)
 */
exports.createOrder = async (req, res) => {
  try {
    const { productId, quantity, shippingAddress, clientRequestId, notes } = req.body;

    const qty = Number(quantity);
    if (!productId) {
      return res.status(400).json({ success: false, message: 'productId is required' });
    }
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) {
      return res.status(400).json({ success: false, message: 'Quantity must be a positive whole number' });
    }
    if (!shippingAddress || typeof shippingAddress !== 'object') {
      return res.status(400).json({ success: false, message: 'Shipping address is required' });
    }

    const requiredAddr = ['name', 'phone', 'line1', 'city', 'state', 'pincode'];
    const missing = requiredAddr.filter((f) => !shippingAddress[f] || !String(shippingAddress[f]).trim());
    if (missing.length) {
      return res.status(400).json({ success: false, message: `Missing shipping fields: ${missing.join(', ')}` });
    }

    if (clientRequestId) {
      const existingOrder = await populateOrder(
        Order.findOne({ clientRequestId: String(clientRequestId), buyer: req.user._id })
      );
      if (existingOrder) {
        return res.status(200).json({
          success: true,
          message: 'Order already exists for this checkout request',
          data: existingOrder,
        });
      }
    }

    const product = await Product.findById(productId);
    if (!product || !product.isActive || !product.isApproved) {
      return res.status(404).json({ success: false, message: 'Product not available' });
    }

    if (String(product.seller) === String(req.user._id)) {
      return res.status(400).json({ success: false, message: 'You cannot order your own product' });
    }

    // Atomic stock reservation prevents overselling under concurrency.
    const reserved = await Product.findOneAndUpdate(
      { _id: product._id, isActive: true, isApproved: true, stock: { $gte: qty } },
      { $inc: { stock: -qty, totalSold: qty } },
      { new: true }
    );

    if (!reserved) {
      return res.status(409).json({ success: false, message: 'Insufficient stock for the requested quantity' });
    }

    const totalAmount = Number((product.price * qty).toFixed(2));

    let order;
    try {
      order = await Order.create({
        orderId: generateOrderId(),
        clientRequestId: clientRequestId || undefined,
        buyer: req.user._id,
        seller: product.seller,
        product: product._id,
        productName: product.name,
        quantity: qty,
        unit: product.unit,
        unitPrice: product.price,
        totalAmount,
        currency: 'INR',
        shippingAddress: {
          name: String(shippingAddress.name).trim(),
          phone: String(shippingAddress.phone).trim(),
          line1: String(shippingAddress.line1).trim(),
          line2: shippingAddress.line2 ? String(shippingAddress.line2).trim() : '',
          city: String(shippingAddress.city).trim(),
          state: String(shippingAddress.state).trim(),
          pincode: String(shippingAddress.pincode).trim(),
          country: shippingAddress.country ? String(shippingAddress.country).trim() : 'India',
        },
        notes: notes ? String(notes).slice(0, 500) : undefined,
        status: 'Pending',
        statusHistory: [
          {
            status: 'Pending',
            message: 'Order placed; awaiting escrow payment',
            updatedBy: req.user._id,
            updatedByRole: req.user.role,
          },
        ],
      });
    } catch (createError) {
      // Compensate the stock reservation if order persistence fails (for
      // example, a concurrent duplicate clientRequestId).
      await Product.findByIdAndUpdate(product._id, {
        $inc: { stock: qty, totalSold: -qty },
      });
      throw createError;
    }

    const populated = await populateOrder(Order.findById(order._id));

    return res.status(201).json({
      success: true,
      message: 'Order placed successfully',
      data: populated,
    });
  } catch (error) {
    if (error && error.code === 11000 && error.keyPattern && error.keyPattern.clientRequestId) {
      return res.status(409).json({ success: false, message: 'Duplicate order submission detected' });
    }
    console.error('Create order error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create order', error: error.message });
  }
};

/**
 * @desc  List the current user's orders (as buyer and/or seller)
 * @route GET /api/order/mine
 * @access Private
 */
exports.getMyOrders = async (req, res) => {
  try {
    const { role } = req.query;
    let query = {};

    if (role === 'buyer') {
      query = { buyer: req.user._id };
    } else if (role === 'seller') {
      query = { seller: req.user._id };
    } else {
      query = { $or: [{ buyer: req.user._id }, { seller: req.user._id }] };
    }

    const orders = await populateOrder(Order.find(query).sort({ createdAt: -1 }));

    return res.status(200).json({ success: true, count: orders.length, data: orders });
  } catch (error) {
    console.error('Get my orders error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get orders', error: error.message });
  }
};

/**
 * @desc  Get a single order
 * @route GET /api/order/:id
 * @access Private (participant)
 */
exports.getOrderById = async (req, res) => {
  try {
    const { id } = req.params;
    const isObjectId = mongoose.isValidObjectId(id);
    const order = await populateOrder(Order.findOne(isObjectId ? { _id: id } : { orderId: id }));

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const allowed = await canViewOrder(order, req.user);
    if (!allowed) {
      return res.status(403).json({ success: false, message: 'Not authorized to view this order' });
    }

    return res.status(200).json({ success: true, data: order });
  } catch (error) {
    console.error('Get order error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get order', error: error.message });
  }
};

/**
 * @desc  Seller/carrier/admin updates fulfilment status
 * @route PATCH /api/order/:id/status
 * @access Private (Seller/Transport/Admin)
 */
exports.updateOrderStatus = async (req, res) => {
  try {
    const { status, message } = req.body;
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const historicalError = historicalOrderError(order);
    if (historicalError) {
      return res.status(409).json({ success: false, message: historicalError });
    }
    if (order.escrow?.txHash || order.escrow?.releaseTxHash || order.escrow?.refundTxHash || order.escrow?.disputeTxHash) {
      // ensure escrow-linked order is on current deployment before any further state mutation
      assertRecordCurrentDeployment({ escrow: order.escrow }, { contractName: 'MarketplaceEscrow', label: 'order escrow record' });
    }

    const isSeller = String(order.seller) === String(req.user._id);
    const isAdmin = req.user.role === 'Admin';
    if (!isSeller && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Only the seller or an admin can update order status' });
    }

    if (req.user.role === 'Seller') {
      // Sellers may accept a paid order ('Confirmed') from the early states, and
      // may only progress an order forward afterwards. Validate EVERY seller
      // transition (previously later states were left unvalidated, letting a
      // seller set any arbitrary status once the order was Shipped/Delivered).
      const early = ['Pending', 'Payment Locked', 'Confirmed'].includes(order.status);
      const allowed = early
        ? [...(SELLER_TRANSITIONS[order.status] || []), 'Confirmed']
        : SELLER_TRANSITIONS[order.status] || [];
      if (!allowed.includes(status)) {
        return res.status(400).json({
          success: false,
          message: `Cannot move order from '${order.status}' to '${status}'`,
        });
      }
    }

    order.status = status;
    order.statusHistory.push({
      status,
      message: message ? String(message).slice(0, 300) : `Status updated to ${status}`,
      updatedBy: req.user._id,
      updatedByRole: req.user.role,
    });
    await order.save();

    return res.status(200).json({ success: true, message: 'Order status updated', data: order });
  } catch (error) {
    console.error('Update order status error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update order', error: error.message });
  }
};

/**
 * @desc  Buyer confirms receipt (or reports a problem)
 * @route POST /api/order/:id/confirm-delivery
 * @access Private (Buyer)
 */
exports.confirmDelivery = async (req, res) => {
  try {
    const { receivedOk = true, notes, evidence, disputeTxHash } = req.body;
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const historicalError = historicalOrderError(order);
    if (historicalError) {
      return res.status(409).json({ success: false, message: historicalError });
    }
    if (!isBuyer(order, req.user)) {
      return res.status(403).json({ success: false, message: 'Only the buyer can confirm delivery' });
    }
    if (order.escrow?.txHash || order.escrow?.releaseTxHash || order.escrow?.refundTxHash || order.escrow?.disputeTxHash) {
      assertRecordCurrentDeployment({ escrow: order.escrow }, { contractName: 'MarketplaceEscrow', label: 'order escrow record' });
    }
    if (order.delivery?.confirmedAt) {
      return res.status(409).json({ success: false, message: 'Delivery already confirmed' });
    }
    if (!['Delivered', 'In Transit'].includes(order.status)) {
      return res.status(400).json({ success: false, message: 'Order is not out for delivery yet' });
    }

    // Reporting an issue escalates the order into a dispute and must be backed
    // by a verified on-chain `raiseDispute` transaction.
    if (!receivedOk) {
      const reason = notes ? String(notes).trim() : '';
      if (!reason) {
        return res.status(400).json({ success: false, message: 'A dispute reason is required' });
      }
      if (!order.escrow?.txHash) {
        return res.status(400).json({
          success: false,
          message: 'Only orders with a locked escrow can be disputed',
        });
      }
      if (!escrowService.isConfigured()) {
        return res.status(503).json({
          success: false,
          message: 'Escrow contract is not configured/deployed',
        });
      }
      if (!disputeTxHash || !TX_HASH_PATTERN.test(String(disputeTxHash))) {
        return res.status(400).json({
          success: false,
          message: 'A valid on-chain dispute transaction hash is required',
        });
      }
      let disputeVerification;
      try {
        disputeVerification = await escrowService.verifyDisputeRaised(disputeTxHash, { orderId: order.orderId });
      } catch (verifyError) {
        return res.status(400).json({
          success: false,
          message: `Dispute verification failed: ${verifyError.message}`,
        });
      }
      const duplicateDisputeTx = await BlockchainTransaction.findOne({ txHash: String(disputeTxHash), entityType: 'Order', entityRef: order.orderId, action: 'escrow-dispute', deploymentId: disputeVerification.deploymentId });
      if (duplicateDisputeTx) {
        return res.status(409).json({ success: false, message: 'This dispute transaction was already processed for the current deployment' });
      }

      order.dispute = {
        isOpen: true,
        reason: reason.slice(0, 300),
        evidence: evidence ? String(evidence).slice(0, 5000) : '',
        raisedBy: req.user._id,
        raisedAt: new Date(),
        disputeTxHash: String(disputeTxHash),
        resolution: '',
        resolutionTxHash: '',
        resolvedBy: undefined,
        resolvedAt: undefined,
        resolutionNotes: '',
      };
    }

    order.delivery = {
      confirmedAt: new Date(),
      confirmedBy: req.user._id,
      receivedOk: Boolean(receivedOk),
      notes: notes ? String(notes).slice(0, 500) : '',
      evidence: evidence ? String(evidence).slice(0, 5000) : '',
      isDisputed: !receivedOk,
      disputeReason: !receivedOk ? String(notes).trim().slice(0, 300) : '',
    };
    order.status = receivedOk ? 'Delivery Confirmed' : 'Disputed';
    order.statusHistory.push({
      status: order.status,
      message: receivedOk
        ? 'Buyer confirmed receipt'
        : `Buyer reported an issue: ${order.delivery.disputeReason}`,
      updatedBy: req.user._id,
      updatedByRole: req.user.role,
    });
    await order.save();
    if (!receivedOk) {
      const dv = typeof disputeVerification !== 'undefined' ? disputeVerification : {};
      await BlockchainTransaction.create(decorateBlockchainTransaction({
        contractName: 'MarketplaceEscrow',
        contractAddress: dv.contractAddress || order.escrow?.contractAddress || '',
        chainId: dv.chainId || order.escrow?.chainId || '',
        entityType: 'Order',
        entityId: order._id,
        entityRef: order.orderId,
        action: 'escrow-dispute',
        txHash: String(disputeTxHash),
        blockNumber: dv.blockNumber,
        status: 'Confirmed',
        isMock: false,
        gasUsed: dv.gasUsed,
        payload: { buyer: dv.buyer, reason: dv.reason },
      }));
    }

    return res.status(200).json({
      success: true,
      message: receivedOk
        ? 'Delivery confirmed'
        : 'Issue reported; escrow release is blocked pending administrator resolution',
      data: order,
    });
  } catch (error) {
    console.error('Confirm delivery error:', error);
    return res.status(500).json({ success: false, message: 'Failed to confirm delivery', error: error.message });
  }
};

/**
 * @desc  Administrator resolves a disputed order by refunding the buyer or
 *        releasing the escrowed funds to the seller. The on-chain resolution
 *        (owner-only `resolveDispute`) must be signed by the administrator and
 *        is verified here via its emitted event before the database is updated.
 * @route POST /api/order/:id/resolve-dispute
 * @access Private (Admin)
 */
exports.resolveDispute = async (req, res) => {
  try {
    const { resolution, txHash, notes } = req.body;

    if (!['refund', 'release'].includes(resolution)) {
      return res.status(400).json({
        success: false,
        message: "Resolution must be either 'refund' or 'release'",
      });
    }
    if (!txHash || !TX_HASH_PATTERN.test(String(txHash))) {
      return res.status(400).json({
        success: false,
        message: 'A valid on-chain resolution transaction hash is required',
      });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const historicalError = historicalOrderError(order);
    if (historicalError) {
      return res.status(409).json({ success: false, message: historicalError });
    }

    if (order.status !== 'Disputed') {
      return res.status(409).json({
        success: false,
        message: `Order is not in a disputed state (current status: ${order.status})`,
      });
    }
    if (!order.escrow?.txHash) {
      return res.status(400).json({
        success: false,
        message: 'Order does not have a locked escrow to resolve',
      });
    }

    const payment = await Payment.findOne({ order: order._id }).sort({ createdAt: -1 });
    if (!payment || payment.status !== 'Locked') {
      return res.status(400).json({
        success: false,
        message: 'No locked escrow payment found for this order',
      });
    }
    if (!escrowService.isConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Escrow contract is not configured/deployed',
      });
    }

    const releaseToSeller = resolution === 'release';

    let verification;
    try {
      verification = await escrowService.verifyDisputeResolved(txHash, {
        orderId: order.orderId,
        releaseToSeller,
        expectedAmountWei: payment.amountWei || undefined,
      });
    } catch (verifyError) {
      return res.status(400).json({
        success: false,
        message: `Resolution verification failed: ${verifyError.message}`,
      });
    }

    // The on-chain transaction is confirmed. Persist the outcome. If this write
    // fails, the same txHash can be re-submitted to reconcile (the guard above
    // only clears once the database reflects the resolution).
    try {
      const duplicateResolveTx = await BlockchainTransaction.findOne({ txHash: String(txHash), entityType: 'Order', entityRef: order.orderId, action: releaseToSeller ? 'escrow-release' : 'escrow-refund', deploymentId: verification.deploymentId });
      if (duplicateResolveTx) {
        return res.status(409).json({ success: false, message: 'This dispute resolution transaction was already processed for the current deployment' });
      }
      payment.status = releaseToSeller ? 'Released' : 'Refunded';
      payment.resolution = releaseToSeller ? 'Released' : 'Refunded';
      if (releaseToSeller) {
        payment.releaseTxHash = String(txHash);
      } else {
        payment.refundTxHash = String(txHash);
      }
      payment.resolvedAt = new Date();
      payment.resolvedBy = req.user._id;
      payment.blockNumber = verification.blockNumber;
      payment.chainId = verification.chainId || payment.chainId;
      payment.deploymentId = verification.deploymentId || payment.deploymentId;
      payment.contractAddress = verification.contractAddress || payment.contractAddress;
      await payment.save();

      if (!order.dispute) order.dispute = {};
      order.dispute.isOpen = false;
      order.dispute.resolution = releaseToSeller ? 'ReleasedToSeller' : 'Refunded';
      order.dispute.resolutionTxHash = String(txHash);
      order.dispute.resolvedBy = req.user._id;
      order.dispute.resolvedAt = new Date();
      order.dispute.resolutionNotes = notes ? String(notes).slice(0, 500) : '';

      if (!order.escrow) order.escrow = {};
      if (releaseToSeller) {
        order.status = 'Completed';
        order.escrow.releaseTxHash = String(txHash);
        order.escrow.releasedAt = new Date();
      } else {
        order.status = 'Refunded';
        order.escrow = {
        ...(order.escrow?.toObject ? order.escrow.toObject() : order.escrow || {}),
        ...buildCurrentChainMetadata({
          contractName: 'MarketplaceEscrow',
          contractAddress: payment.contractAddress || order.escrow?.contractAddress || '',
          chainId: payment.chainId || order.escrow?.chainId || '',
        }),
        refundTxHash: String(txHash),
      };
      }

      order.statusHistory.push({
        status: releaseToSeller ? 'Payment Released' : 'Refunded',
        message: releaseToSeller
          ? `Dispute resolved: escrow released to seller in transaction ${txHash}`
          : `Dispute resolved: escrow refunded to buyer in transaction ${txHash}`,
        updatedBy: req.user._id,
        updatedByRole: req.user.role,
      });
      if (releaseToSeller) {
        order.statusHistory.push({
          status: 'Completed',
          message: 'Order completed after dispute resolution',
          updatedBy: req.user._id,
          updatedByRole: req.user.role,
        });
      }
      await order.save();
      await BlockchainTransaction.create(decorateBlockchainTransaction({
        contractName: 'MarketplaceEscrow',
        contractAddress: verification.contractAddress,
        chainId: verification.chainId,
        entityType: 'Order',
        entityId: order._id,
        entityRef: order.orderId,
        action: releaseToSeller ? 'escrow-release' : 'escrow-refund',
        txHash: String(txHash),
        blockNumber: verification.blockNumber,
        status: 'Confirmed',
        isMock: false,
        gasUsed: verification.gasUsed,
        payload: { releaseToSeller, amount: verification.amount, resolver: verification.resolver },
      }));
    } catch (persistError) {
      console.error('Resolve dispute persistence error:', persistError);
      return res.status(500).json({
        success: false,
        message:
          'The on-chain resolution succeeded, but the database update failed. Re-submit the same transaction hash to reconcile.',
        error: persistError.message,
      });
    }

    return res.status(200).json({
      success: true,
      message: releaseToSeller
        ? 'Dispute resolved: escrow released to seller'
        : 'Dispute resolved: escrow refunded to buyer',
      data: { order, payment },
    });
  } catch (error) {
    console.error('Resolve dispute error:', error);
    return res.status(500).json({ success: false, message: 'Failed to resolve dispute', error: error.message });
  }
};

/**
 * @desc  Buyer cancels a pending order
 * @route POST /api/order/:id/cancel
 * @access Private (Buyer)
 */
exports.cancelOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const historicalError = historicalOrderError(order);
    if (historicalError) {
      return res.status(409).json({ success: false, message: historicalError });
    }
    if (!isBuyer(order, req.user)) {
      return res.status(403).json({ success: false, message: 'Only the buyer can cancel this order' });
    }
    if (order.status !== 'Pending') {
      return res.status(400).json({ success: false, message: 'Only pending (unpaid) orders can be cancelled' });
    }

    // Restore reserved stock
    await Product.updateOne(
      { _id: order.product },
      { $inc: { stock: order.quantity, totalSold: -order.quantity } }
    );

    order.status = 'Cancelled';
    order.statusHistory.push({
      status: 'Cancelled',
      message: req.body?.reason ? String(req.body.reason).slice(0, 300) : 'Order cancelled by buyer',
      updatedBy: req.user._id,
      updatedByRole: req.user.role,
    });
    await order.save();

    return res.status(200).json({ success: true, message: 'Order cancelled', data: order });
  } catch (error) {
    console.error('Cancel order error:', error);
    return res.status(500).json({ success: false, message: 'Failed to cancel order', error: error.message });
  }
};
