const Order = require('../models/Order');
const Payment = require('../models/Payment');
const BlockchainTransaction = require('../models/BlockchainTransaction');
const escrowService = require('../services/escrowService');
const { assertRecordCurrentDeployment, buildCurrentChainMetadata, decorateBlockchainTransaction } = require('../services/deploymentGenerationService');

const loadOrderWithSeller = (id) =>
  Order.findById(id).populate('seller', 'name walletAddress role sellerProfile.businessName');

const historicalOrderError = (order) =>
  order?.escrow?.historicalState === 'HistoricalUnverified'
    ? 'This order belongs to a retired chain instance. Its historical escrow state is unverified and cannot be used to submit transactions on the fresh chain.'
    : '';

const isParticipant = async (order, user) => {
  if (user.role === 'Admin') return true;
  return String(order.buyer) === String(user._id) || String(order.seller?._id) === String(user._id);
};

/**
 * @desc  Prepare escrow payment parameters for the buyer's MetaMask transaction
 * @route POST /api/payment/order/:orderId/initiate
 * @access Private (Buyer)
 */
exports.initiatePayment = async (req, res) => {
  try {
    const order = await loadOrderWithSeller(req.params.orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const historicalError = historicalOrderError(order);
    if (historicalError) {
      return res.status(409).json({ success: false, message: historicalError });
    }
    if (String(order.buyer) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Only the buyer can pay for this order' });
    }
    if (['Payment Locked', 'Completed'].includes(order.status)) {
      return res.status(409).json({ success: false, message: 'Payment already locked for this order' });
    }
    if (order.status === 'Cancelled') {
      return res.status(400).json({ success: false, message: 'Order is cancelled' });
    }

    if (!escrowService.isConfigured()) {
      return res.status(503).json({
        success: false,
        message:
          'Escrow contract is not deployed/configured. Deploy MarketplaceEscrow and set escrow-deployment.json (or ESCROW_CONTRACT_ADDRESS).',
      });
    }

    if (!order.seller?.walletAddress) {
      return res.status(400).json({ success: false, message: 'Seller wallet address is missing' });
    }

    const amountWei = req.body?.amountWei || process.env.DEFAULT_ESCROW_WEI || '';
    const escrowCfg = escrowService.getConfig();

    let payment = await Payment.findOne({ order: order._id }).sort({ createdAt: -1 });
    if (!payment) {
      payment = await Payment.create({
        order: order._id,
        orderId: order.orderId,
        escrowOrderId: order.orderId,
        payer: order.buyer,
        payee: order.seller._id,
        amount: order.totalAmount,
        amountWei: amountWei ? String(amountWei) : '',
        currency: order.currency,
        status: 'Initiated',
        contractAddress: escrowCfg.address,
        chainId: escrowCfg.chainId,
        deploymentId: escrowCfg.deploymentId,
      });
    } else {
      payment.contractAddress = escrowCfg.address;
      payment.chainId = escrowCfg.chainId;
      payment.deploymentId = escrowCfg.deploymentId;
      if (amountWei) payment.amountWei = String(amountWei);
      await payment.save();
    }

    return res.status(200).json({
      success: true,
      message: 'Escrow parameters ready. Sign the transaction in MetaMask.',
      data: {
        paymentId: payment._id,
        contractAddress: process.env.ESCROW_CONTRACT_ADDRESS || escrowService.address,
        chainId: escrowService.chainId,
        functionName: 'createOrder',
        escrowOrderId: order.orderId,
        sellerWallet: order.seller.walletAddress,
        amountWei: payment.amountWei,
        amountEthHint: 'Send the escrowed test-ETH value as msg.value (testnet/local only).',
      },
    });
  } catch (error) {
    console.error('Initiate payment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to initiate payment', error: error.message });
  }
};

/**
 * @desc  Verify the on-chain locking transaction and record it
 * @route POST /api/payment/order/:orderId/lock
 * @access Private (Buyer)
 */
exports.lockPayment = async (req, res) => {
  try {
    const { txHash, amountWei } = req.body;
    if (!txHash || !/^0x[a-fA-F0-9]{64}$/.test(String(txHash))) {
      return res.status(400).json({ success: false, message: 'A valid transaction hash is required' });
    }

    const order = await loadOrderWithSeller(req.params.orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const historicalError = historicalOrderError(order);
    if (historicalError) {
      return res.status(409).json({ success: false, message: historicalError });
    }
    if (String(order.buyer) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Only the buyer can lock escrow for this order' });
    }
    if (order.status === 'Payment Locked' || order.escrow?.txHash) {
      return res.status(409).json({ success: false, message: 'Escrow already locked for this order' });
    }

    if (!escrowService.isConfigured()) {
      return res.status(503).json({ success: false, message: 'Escrow contract is not configured/deployed' });
    }

    let verification;
    try {
      verification = await escrowService.verifyOrderCreated(txHash, {
        orderId: order.orderId,
        buyerAddress: req.user.walletAddress,
        expectedAmountWei: amountWei || undefined,
      });
    } catch (verifyError) {
      return res.status(400).json({ success: false, message: `Escrow lock verification failed: ${verifyError.message}` });
    }

    const escrowCfg = escrowService.getConfig();
    const deploymentId = verification.deploymentId || escrowCfg.deploymentId;
    if (!deploymentId) {
      return res.status(503).json({ success: false, message: 'Escrow deployment generation is not configured for the current chain.' });
    }
    const duplicateLock = await BlockchainTransaction.findOne({
      txHash: String(txHash),
      entityType: 'Order',
      entityRef: order.orderId,
      action: 'escrow-lock',
      deploymentId,
    });
    if (duplicateLock) {
      return res.status(409).json({ success: false, message: 'This escrow lock transaction was already processed for the current deployment' });
    }

    let payment = await Payment.findOne({ order: order._id }).sort({ createdAt: -1 });
    if (!payment) {
      payment = new Payment({
        order: order._id,
        orderId: order.orderId,
        escrowOrderId: order.orderId,
        payer: order.buyer,
        payee: order.seller._id,
        amount: order.totalAmount,
        currency: order.currency,
      });
    }

    payment.status = 'Locked';
    payment.txHash = txHash;
    payment.amountWei = amountWei ? String(amountWei) : payment.amountWei || String(verification.amount);
    payment.contractAddress = verification.contractAddress || process.env.ESCROW_CONTRACT_ADDRESS || escrowService.address;
    payment.chainId = String(verification.chainId || escrowService.chainId || '');
    payment.deploymentId = deploymentId;
    payment.blockNumber = verification.blockNumber;
    payment.gasUsed = verification.gasUsed;
    payment.lockedAt = new Date();
    payment.isMock = false;
    await payment.save();

    order.status = 'Payment Locked';
    order.escrow = {
      escrowOrderId: order.orderId,
      txHash,
      contractAddress: payment.contractAddress,
      chainId: payment.chainId,
      deploymentId,
      lockedAt: new Date(),
      isMock: false,
    };
    order.statusHistory.push({
      status: 'Payment Locked',
      message: `Escrow locked in transaction ${txHash}`,
      updatedBy: req.user._id,
      updatedByRole: req.user.role,
    });
    await order.save();

    await BlockchainTransaction.create(decorateBlockchainTransaction({
      contractName: 'MarketplaceEscrow',
      txHash,
      action: 'escrow-lock',
      entityType: 'Order',
      entityRef: order.orderId,
      actorWallet: req.user.walletAddress || verification.buyer || '',
      status: 'Confirmed',
      contractAddress: verification.contractAddress,
      chainId: verification.chainId,
      blockNumber: verification.blockNumber,
      gasUsed: verification.gasUsed,
      metadata: { amountWei: String(verification.amount || '') },
    }));

    return res.status(200).json({
      success: true,
      message: 'Escrow payment locked',
      data: { payment, orderStatus: order.status },
    });
  } catch (error) {
    console.error('Lock payment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to lock payment', error: error.message });
  }
};

/**
 * @desc  Verify the on-chain release transaction after delivery confirmation
 * @route POST /api/payment/order/:orderId/release
 * @access Private (Buyer/Admin)
 */
exports.releasePayment = async (req, res) => {
  try {
    const { txHash } = req.body;
    if (!txHash || !/^0x[a-fA-F0-9]{64}$/.test(String(txHash))) {
      return res.status(400).json({ success: false, message: 'A valid transaction hash is required' });
    }

    const order = await loadOrderWithSeller(req.params.orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const historicalError = historicalOrderError(order);
    if (historicalError) {
      return res.status(409).json({ success: false, message: historicalError });
    }

    const isBuyerUser = String(order.buyer) === String(req.user._id);
    if (!isBuyerUser && req.user.role !== 'Admin') {
      return res.status(403).json({ success: false, message: 'Only the buyer or an admin can release escrow' });
    }
    if (order.status !== 'Delivery Confirmed') {
      return res.status(400).json({ success: false, message: 'Delivery must be confirmed before releasing payment' });
    }
    if (order.status === 'Payment Released' || order.status === 'Completed') {
      return res.status(409).json({ success: false, message: 'Payment already released' });
    }

    const payment = await Payment.findOne({ order: order._id }).sort({ createdAt: -1 });
    if (!payment || payment.status !== 'Locked') {
      return res.status(400).json({ success: false, message: 'No locked escrow payment found for this order' });
    }
    if (!escrowService.isConfigured()) {
      return res.status(503).json({ success: false, message: 'Escrow contract is not configured/deployed' });
    }

    let verification;
    try {
      verification = await escrowService.verifyReleased(txHash, {
        orderId: order.orderId,
        expectedAmountWei: payment.amountWei || undefined,
      });
    } catch (verifyError) {
      return res.status(400).json({ success: false, message: `Release verification failed: ${verifyError.message}` });
    }
    const deploymentId = verification.deploymentId || escrowService.getConfig().deploymentId;
    if (!deploymentId) {
      return res.status(503).json({ success: false, message: 'Escrow deployment generation is not configured for the current chain.' });
    }
    const duplicateTx = await BlockchainTransaction.findOne({
      txHash,
      entityType: 'Order',
      entityRef: order.orderId,
      action: 'escrow-release',
      deploymentId,
    });
    if (duplicateTx) {
      return res.status(409).json({ success: false, message: 'This escrow release transaction was already processed for the current deployment' });
    }

    payment.status = 'Released';
    payment.releaseTxHash = txHash;
    payment.releasedAt = new Date();
    payment.blockNumber = verification.blockNumber;
    payment.chainId = verification.chainId || payment.chainId;
    payment.deploymentId = verification.deploymentId || payment.deploymentId;
    payment.contractAddress = verification.contractAddress || payment.contractAddress;
    await payment.save();

    order.status = 'Completed';
    order.escrow = {
      ...(order.escrow?.toObject ? order.escrow.toObject() : order.escrow || {}),
      ...buildCurrentChainMetadata({ contractName: 'MarketplaceEscrow', contractAddress: verification.contractAddress, chainId: verification.chainId }),
      releaseTxHash: txHash,
      releasedAt: new Date(),
    };
    order.statusHistory.push({
      status: 'Payment Released',
      message: `Escrow released to seller in transaction ${txHash}`,
      updatedBy: req.user._id,
      updatedByRole: req.user.role,
    });
    order.statusHistory.push({
      status: 'Completed',
      message: 'Order completed successfully',
      updatedBy: req.user._id,
      updatedByRole: req.user.role,
    });
    await order.save();
    await BlockchainTransaction.create(decorateBlockchainTransaction({
      contractName: 'MarketplaceEscrow',
      contractAddress: verification.contractAddress,
      chainId: verification.chainId,
      entityType: 'Order',
      entityId: order._id,
      entityRef: order.orderId,
      action: 'escrow-release',
      txHash,
      blockNumber: verification.blockNumber,
      status: 'Confirmed',
      isMock: false,
      gasUsed: verification.gasUsed,
      payload: { seller: verification.seller, amount: verification.amount },
    }));

    return res.status(200).json({
      success: true,
      message: 'Payment released and order completed',
      data: { payment, orderStatus: order.status },
    });
  } catch (error) {
    console.error('Release payment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to release payment', error: error.message });
  }
};

/**
 * @desc  Get escrow contract configuration info (for admin resolution UI)
 * @route GET /api/payment/escrow/config
 * @access Private
 */
exports.getEscrowConfig = async (req, res) => {
  try {
    if (!escrowService.isConfigured()) {
      return res.status(200).json({
        success: true,
        data: { configured: false, address: '', chainId: '', owner: '' },
      });
    }

    let owner = '';
    try {
      owner = await escrowService.getOwner();
    } catch (ownerError) {
      console.error('Read escrow owner error:', ownerError.message);
    }

    return res.status(200).json({
      success: true,
      data: {
        configured: true,
        address: escrowService.address,
        chainId: escrowService.chainId,
        owner,
      },
    });
  } catch (error) {
    console.error('Get escrow config error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get escrow config', error: error.message });
  }
};

/**
 * @desc  Get the payment record for an order
 * @route GET /api/payment/order/:orderId
 * @access Private (participant)
 */
exports.getPaymentByOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId).select('buyer seller');
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (!(await isParticipant(order, req.user))) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const payment = await Payment.findOne({ order: order._id }).sort({ createdAt: -1 });
    return res.status(200).json({ success: true, data: payment });
  } catch (error) {
    console.error('Get payment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get payment', error: error.message });
  }
};
