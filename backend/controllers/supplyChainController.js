const Batch = require('../models/Batch');
const User = require('../models/User');
const qrService = require('../services/qrService');
const blockchainService = require('../services/blockchainService');
const {
  ChainVerificationError,
  normalizeAddress,
  isTxHash,
  getOnChainState,
  verifyChainAction,
  recordVerifiedTransaction,
  findUserByWallet,
  addStatusHistory,
} = require('../services/supplyChainVerificationService');

const BATCH_STATUS = {
  REGISTERED: 1,
  AVAILABLE: 2,
  ASSIGNED: 3,
  IN_TRANSIT: 4,
  DELIVERED: 5,
  RECEIVED: 6,
};

const CUSTODY = {
  FARMER: 1,
  DISTRIBUTOR: 2,
  TRANSPORTER: 3,
  RETAILER: 4,
};

const SHIPMENT_STATUS = {
  ASSIGNED: 1,
  ACCEPTED: 2,
  PICKED_UP: 3,
  IN_TRANSIT: 4,
  DELIVERED: 5,
  RECEIVED: 6,
};

const UNITS = ['kg', 'tons', 'pieces', 'liters'];
const PARTICIPANT_ROLES = ['Farmer', 'Distributor', 'Transport', 'Retailer'];

const fail = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const walletOf = (user) => normalizeAddress(user?.walletAddress);

const requireWallet = (user) => {
  const wallet = walletOf(user);
  if (!wallet) throw fail('A wallet address is required for blockchain actions', 400);
  return wallet;
};

const requireTxHash = (txHash) => {
  if (!isTxHash(txHash)) throw fail('A valid transaction hash is required', 400);
  return String(txHash).trim();
};

const populateBatch = (query) =>
  query
    .populate('farmer', 'name organization walletAddress role')
    .populate('currentOwner', 'name organization walletAddress role')
    .populate('shipment.transporter', 'name organization walletAddress role')
    .populate('shipment.recipient', 'name organization walletAddress role');

const getBatchOr404 = async (batchId) => {
  const batch = await populateBatch(Batch.findOne({ batchId }));
  if (!batch) throw fail('Batch not found', 404);
  return batch;
};

const assertDbOwner = (batch, actor) => {
  const ownerId = batch.currentOwner?._id || batch.currentOwner;
  if (String(ownerId) !== String(actor._id)) {
    throw fail('The database does not show this wallet as the current owner', 409);
  }
};

const assertChainState = (verification, expected) => {
  const state = verification.chainState;
  if (expected.status !== undefined && state.status !== expected.status) {
    throw fail('On-chain batch status does not match the expected state', 409);
  }
  if (expected.custody !== undefined && state.custody !== expected.custody) {
    throw fail('On-chain custody does not match the expected state', 409);
  }
  if (expected.owner && state.currentOwner !== normalizeAddress(expected.owner)) {
    throw fail('On-chain owner does not match the expected account', 409);
  }
  if (expected.shipmentStatus !== undefined && state.shipment.status !== expected.shipmentStatus) {
    throw fail('On-chain shipment status does not match the expected state', 409);
  }
};

const sendVerified = async (res, batch, action, verification, actor, statusCode = 200, message = 'Blockchain action verified') => {
  await recordVerifiedTransaction({ batch, action, verification, actor });
  await batch.save();

  const populatedBatch = (await populateBatch(Batch.findById(batch._id))) || batch;

  res.status(statusCode).json({
    success: true,
    message,
    data: {
      batch: populatedBatch,
      verification: {
        txHash: verification.txHash,
        blockNumber: verification.blockNumber,
        eventName: verification.eventName,
        contractAddress: verification.contractAddress,
        chainId: verification.chainId,
      },
    },
  });
};

const handleControllerError = (res, error, context) => {
  if (error instanceof ChainVerificationError || error.statusCode) {
    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message,
    });
  }

  console.error(`${context}:`, error);
  return res.status(500).json({
    success: false,
    message: 'Unable to process the supply chain action',
    error: process.env.NODE_ENV === 'development' ? error.message : undefined,
  });
};

/**
 * POST /api/supply-chain/batches
 * Farmer registers a crop batch after signing createBatch on-chain.
 */
exports.createBatch = async (req, res) => {
  try {
    if (req.user.role !== 'Farmer') throw fail('Only farmers can register crop batches', 403);
    const actorWallet = requireWallet(req.user);
    const {
      batchId,
      productName,
      quantity,
      unit,
      price = 0,
      ipfsHash,
      harvestDate,
      origin,
      qualityGrade,
      description,
      metadata = {},
    } = req.body;

    if (!ipfsHash || !String(ipfsHash).trim()) {
      throw fail('A crop metadata hash is required');
    }

    if (!batchId || !String(batchId).trim()) throw fail('Batch ID is required');
    if (!productName || !String(productName).trim()) throw fail('Product name is required');

    const parsedQuantity = Number(quantity);
    if (!Number.isFinite(parsedQuantity) || parsedQuantity <= 0) {
      throw fail('Quantity must be greater than zero');
    }

    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      throw fail('Price cannot be negative');
    }

    if (!UNITS.includes(unit)) throw fail('Invalid quantity unit');

    const normalizedBatchId = String(batchId).trim();
    const normalizedIpfsHash = String(ipfsHash).trim();

    const existing = await Batch.findOne({ batchId: normalizedBatchId });
    if (existing) throw fail('Batch ID already exists', 409);

    const actor = await User.findById(req.user._id);
    if (!actor) throw fail('Farmer account not found', 404);

    const verification = await verifyChainAction({
      txHash: requireTxHash(req.body.txHash),
      batchId: normalizedBatchId,
      expectedBatchId: normalizedBatchId,
      eventName: 'BatchCreated',
      actorWallet,
      validateEvent: (args) =>
        normalizeAddress(args.farmer) === actorWallet &&
        String(args.ipfsHash) === normalizedIpfsHash,
    });

    assertChainState(verification, {
      status: BATCH_STATUS.REGISTERED,
      custody: CUSTODY.FARMER,
      owner: actorWallet,
    });

    const contractAddress = blockchainService.getContractAddress() || '';
    const qrCode = await qrService.generateBatchQR(normalizedBatchId, contractAddress);

    const batch = new Batch({
      batchId: normalizedBatchId,
      productName: String(productName).trim(),
      quantity: parsedQuantity,
      price: parsedPrice,
      unit,
      farmer: actor._id,
      currentOwner: actor._id,
      currentOwnerRole: 'Farmer',
      ipfsHash: normalizedIpfsHash,
      qrCode,
      qrCodeUrl: qrService.getPassportUrl(normalizedBatchId),
      blockchainTxHash: verification.txHash,
      blockchainStatus: 'confirmed',
      status: 'Created',
      harvestDate: harvestDate ? new Date(harvestDate) : undefined,
      origin: String(origin || '').trim(),
      qualityGrade: String(qualityGrade || '').trim(),
      description: String(description || '').trim(),
      metadata,
      statusHistory: [],
    });

    addStatusHistory(
      batch,
      'Created',
      'Crop batch registered on-chain by farmer',
      actor,
      verification.txHash,
      String(origin || '').trim()
    );

    await sendVerified(
      res,
      batch,
      'batch-registered',
      verification,
      actor,
      201,
      'Crop batch registered successfully'
    );
  } catch (error) {
    handleControllerError(res, error, 'Create supply chain batch error');
  }
};

/**
 * POST /api/supply-chain/batches/:batchId/transfer
 * Current farmer or distributor transfers legal ownership.
 */
exports.transferBatch = async (req, res) => {
  try {
    if (!['Farmer', 'Distributor'].includes(req.user.role)) {
      throw fail('Only farmers or distributors can transfer ownership', 403);
    }

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);
    const batch = await getBatchOr404(req.params.batchId);
    assertDbOwner(batch, actor);

    const toWallet = normalizeAddress(req.body.toWallet);
    if (!toWallet) throw fail('Recipient wallet is required');

    const recipient = await findUserByWallet(toWallet);
    if (!recipient) throw fail('Recipient wallet does not belong to a registered user', 404);

    const expectedRole = actor.role === 'Farmer' ? 'Distributor' : 'Retailer';
    if (recipient.role !== expectedRole) {
      throw fail(`${actor.role} can only transfer ownership to a ${expectedRole}`, 400);
    }

    const updateMessage = String(req.body.updateMessage || '').trim();
    if (!updateMessage) throw fail('A transfer message is required');

    const verification = await verifyChainAction({
      txHash: requireTxHash(req.body.txHash),
      batchId: batch.batchId,
      eventName: 'BatchTransferred',
      actorWallet,
      validateEvent: (args) =>
        normalizeAddress(args.from) === actorWallet &&
        normalizeAddress(args.to) === toWallet &&
        String(args.updateMsg) === updateMessage,
    });

    assertChainState(verification, {
      status: BATCH_STATUS.AVAILABLE,
      custody: expectedRole === 'Distributor' ? CUSTODY.DISTRIBUTOR : CUSTODY.RETAILER,
      owner: toWallet,
    });

    batch.currentOwner = recipient._id;
    batch.currentOwnerRole = recipient.role;
    batch.status = 'Available';
    batch.blockchainTxHash = verification.txHash;
    addStatusHistory(
      batch,
      'Available',
      updateMessage,
      actor,
      verification.txHash,
      batch.location
    );

    await sendVerified(res, batch, 'ownership-transferred', verification, actor);
  } catch (error) {
    handleControllerError(res, error, 'Transfer supply chain batch error');
  }
};

/**
 * POST /api/supply-chain/batches/:batchId/assign
 * Distributor assigns transporter and retailer recipient.
 */
exports.assignShipment = async (req, res) => {
  try {
    if (req.user.role !== 'Distributor') throw fail('Only distributors can assign shipments', 403);

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);
    const batch = await getBatchOr404(req.params.batchId);
    assertDbOwner(batch, actor);

    const transporterWallet = normalizeAddress(req.body.transporterWallet);
    const retailerWallet = normalizeAddress(req.body.retailerWallet);
    if (!transporterWallet || !retailerWallet) {
      throw fail('Transporter and retailer wallets are required');
    }

    const [transporter, retailer] = await Promise.all([
      findUserByWallet(transporterWallet),
      findUserByWallet(retailerWallet),
    ]);

    if (!transporter || transporter.role !== 'Transport') {
      throw fail('Transporter wallet is not tied to a transport account', 400);
    }
    if (!retailer || retailer.role !== 'Retailer') {
      throw fail('Retailer wallet is not tied to a retailer account', 400);
    }

    const verification = await verifyChainAction({
      txHash: requireTxHash(req.body.txHash),
      batchId: batch.batchId,
      eventName: 'ShipmentAssigned',
      actorWallet,
      validateEvent: (args) =>
        normalizeAddress(args.distributor) === actorWallet &&
        normalizeAddress(args.transporter) === transporterWallet &&
        normalizeAddress(args.recipient) === retailerWallet,
    });

    assertChainState(verification, {
      status: BATCH_STATUS.ASSIGNED,
      owner: actorWallet,
      shipmentStatus: SHIPMENT_STATUS.ASSIGNED,
    });

    const vehicleNumber = String(req.body.vehicleNumber || '').trim();
    const driverName = String(req.body.driverName || '').trim();
    const transportCompany = String(req.body.transportCompany || '').trim();
    const contactNumber = String(req.body.contactNumber || '').trim();

    batch.shipment = {
      transporter: transporter._id,
      transporterAddress: transporterWallet,
      recipient: retailer._id,
      recipientAddress: retailerWallet,
      status: 'Assigned',
      vehicleNumber,
      driverName,
      transportCompany,
      contactNumber,
      pickupLocation: String(req.body.pickupLocation || '').trim(),
      assignedAt: verification.blockTimestamp,
      assignmentTxHash: verification.txHash,
    };

    batch.transportAssignment = {
      transporter: transporter._id,
      transporterAddress: transporterWallet,
      transporterName: transporter.name,
      assignedBy: actor._id,
      assignedByRole: 'Distributor',
      deliveryAddress: String(req.body.deliveryAddress || '').trim(),
      transactionHash: verification.txHash,
      assignedAt: verification.blockTimestamp,
      exists: true,
    };

    batch.transportDetails = {
      vehicleNumber,
      driverName,
      transportCompany,
      contactNumber,
    };

    batch.status = 'Assigned to Transport';
    batch.blockchainTxHash = verification.txHash;
    addStatusHistory(
      batch,
      'Assigned to Transport',
      `Shipment assigned to ${transporter.name} for delivery to ${retailer.name}`,
      actor,
      verification.txHash,
      batch.shipment.pickupLocation
    );

    await sendVerified(res, batch, 'shipment-assigned', verification, actor);
  } catch (error) {
    handleControllerError(res, error, 'Assign supply chain shipment error');
  }
};

/**
 * POST /api/supply-chain/batches/:batchId/accept
 */
exports.acceptShipment = async (req, res) => {
  try {
    if (req.user.role !== 'Transport') throw fail('Only transporters can accept shipments', 403);

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);
    const batch = await getBatchOr404(req.params.batchId);

    if (normalizeAddress(batch.shipment?.transporterAddress) !== actorWallet) {
      throw fail('This shipment is not assigned to your wallet', 403);
    }

    const verification = await verifyChainAction({
      txHash: requireTxHash(req.body.txHash),
      batchId: batch.batchId,
      eventName: 'TransportAssignmentAccepted',
      actorWallet,
      validateEvent: (args) => normalizeAddress(args.transporter) === actorWallet,
    });

    assertChainState(verification, {
      owner: batch.currentOwner?.walletAddress,
      shipmentStatus: SHIPMENT_STATUS.ACCEPTED,
    });

    batch.shipment.status = 'Accepted';
    batch.shipment.acceptedAt = verification.blockTimestamp;
    batch.shipment.acceptanceTxHash = verification.txHash;
    batch.blockchainTxHash = verification.txHash;
    addStatusHistory(
      batch,
      'Assigned to Transport',
      'Transporter accepted the shipment assignment',
      actor,
      verification.txHash,
      batch.shipment.pickupLocation
    );

    await sendVerified(res, batch, 'shipment-accepted', verification, actor);
  } catch (error) {
    handleControllerError(res, error, 'Accept supply chain shipment error');
  }
};

/**
 * POST /api/supply-chain/batches/:batchId/pickup
 */
exports.confirmPickup = async (req, res) => {
  try {
    if (req.user.role !== 'Transport') throw fail('Only transporters can confirm pickup', 403);

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);
    const batch = await getBatchOr404(req.params.batchId);
    const location = String(req.body.location || '').trim();
    if (!location) throw fail('Pickup location is required');

    const verification = await verifyChainAction({
      txHash: requireTxHash(req.body.txHash),
      batchId: batch.batchId,
      eventName: 'ShipmentPickedUp',
      actorWallet,
      validateEvent: (args) =>
        normalizeAddress(args.transporter) === actorWallet && String(args.location) === location,
    });

    assertChainState(verification, {
      status: BATCH_STATUS.IN_TRANSIT,
      custody: CUSTODY.TRANSPORTER,
      owner: batch.currentOwner?.walletAddress,
      shipmentStatus: SHIPMENT_STATUS.PICKED_UP,
    });

    batch.shipment.status = 'Picked Up';
    batch.shipment.pickedUpAt = verification.blockTimestamp;
    batch.shipment.pickupLocation = location;
    batch.shipment.currentLocation = location;
    batch.shipment.pickupTxHash = verification.txHash;
    batch.status = 'In Transit';
    batch.location = location;
    batch.blockchainTxHash = verification.txHash;
    addStatusHistory(batch, 'In Transit', 'Crop batch picked up by transporter', actor, verification.txHash, location);

    await sendVerified(res, batch, 'shipment-picked-up', verification, actor);
  } catch (error) {
    handleControllerError(res, error, 'Confirm supply chain pickup error');
  }
};

/**
 * POST /api/supply-chain/batches/:batchId/status
 */
exports.updateShipmentStatus = async (req, res) => {
  try {
    if (req.user.role !== 'Transport') throw fail('Only transporters can update shipment status', 403);

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);
    const batch = await getBatchOr404(req.params.batchId);
    const status = String(req.body.status || '').trim();
    const location = String(req.body.location || '').trim();
    if (!status || !location) throw fail('Status and location are required');

    const verification = await verifyChainAction({
      txHash: requireTxHash(req.body.txHash),
      batchId: batch.batchId,
      eventName: 'StatusUpdated',
      actorWallet,
      validateEvent: (args) =>
        normalizeAddress(args.updatedBy) === actorWallet &&
        String(args.status) === status &&
        String(args.location) === location,
    });

    assertChainState(verification, {
      status: BATCH_STATUS.IN_TRANSIT,
      custody: CUSTODY.TRANSPORTER,
      owner: batch.currentOwner?.walletAddress,
      shipmentStatus: SHIPMENT_STATUS.IN_TRANSIT,
    });

    batch.shipment.status = 'In Transit';
    batch.shipment.currentLocation = location;
    batch.status = 'In Transit';
    batch.location = location;
    batch.blockchainTxHash = verification.txHash;
    addStatusHistory(batch, 'In Transit', `${status} at ${location}`, actor, verification.txHash, location);

    await sendVerified(res, batch, 'shipment-status-updated', verification, actor);
  } catch (error) {
    handleControllerError(res, error, 'Update supply chain shipment status error');
  }
};

/**
 * POST /api/supply-chain/batches/:batchId/deliver
 */
exports.confirmDelivery = async (req, res) => {
  try {
    if (req.user.role !== 'Transport') throw fail('Only transporters can confirm delivery', 403);

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);
    const batch = await getBatchOr404(req.params.batchId);
    const recipientName = String(req.body.recipientName || '').trim();
    if (!recipientName) throw fail('Recipient name is required');

    const verification = await verifyChainAction({
      txHash: requireTxHash(req.body.txHash),
      batchId: batch.batchId,
      eventName: 'ShipmentDelivered',
      actorWallet,
      validateEvent: (args) =>
        normalizeAddress(args.transporter) === actorWallet &&
        normalizeAddress(args.recipient) === normalizeAddress(batch.shipment?.recipientAddress) &&
        String(args.recipientName) === recipientName,
    });

    assertChainState(verification, {
      status: BATCH_STATUS.DELIVERED,
      owner: batch.currentOwner?.walletAddress,
      shipmentStatus: SHIPMENT_STATUS.DELIVERED,
    });

    batch.shipment.status = 'Delivered';
    batch.shipment.recipientName = recipientName;
    batch.shipment.deliveredAt = verification.blockTimestamp;
    batch.shipment.deliveryTxHash = verification.txHash;
    batch.deliveredAt = verification.blockTimestamp;
    batch.deliveryProof = {
      recipientName,
      notes: String(req.body.notes || '').trim(),
      deliveredBy: actor._id,
      deliveredAt: verification.blockTimestamp,
    };
    batch.status = 'Delivered to Retailer';
    batch.blockchainTxHash = verification.txHash;
    addStatusHistory(
      batch,
      'Delivered to Retailer',
      `Shipment delivered to ${recipientName}`,
      actor,
      verification.txHash,
      batch.shipment.currentLocation
    );

    await sendVerified(res, batch, 'shipment-delivered', verification, actor);
  } catch (error) {
    handleControllerError(res, error, 'Confirm supply chain delivery error');
  }
};

/**
 * POST /api/supply-chain/batches/:batchId/receipt
 */
exports.confirmReceipt = async (req, res) => {
  try {
    if (req.user.role !== 'Retailer') throw fail('Only retailers can confirm receipt', 403);

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);
    const batch = await getBatchOr404(req.params.batchId);
    const notes = String(req.body.notes || '').trim();

    if (normalizeAddress(batch.shipment?.recipientAddress) !== actorWallet) {
      throw fail('This shipment is not assigned to your retail wallet', 403);
    }

    const verification = await verifyChainAction({
      txHash: requireTxHash(req.body.txHash),
      batchId: batch.batchId,
      eventName: 'RetailerReceiptConfirmed',
      actorWallet,
      validateEvent: (args) => normalizeAddress(args.retailer) === actorWallet,
    });

    assertChainState(verification, {
      status: BATCH_STATUS.RECEIVED,
      custody: CUSTODY.RETAILER,
      owner: actorWallet,
      shipmentStatus: SHIPMENT_STATUS.RECEIVED,
    });

    batch.currentOwner = actor._id;
    batch.currentOwnerRole = 'Retailer';
    batch.shipment.status = 'Received';
    batch.shipment.receiptNotes = notes;
    batch.shipment.receivedAt = verification.blockTimestamp;
    batch.shipment.receiptTxHash = verification.txHash;
    batch.status = 'Accepted by Retailer';
    batch.blockchainTxHash = verification.txHash;
    addStatusHistory(
      batch,
      'Accepted by Retailer',
      notes || 'Retailer confirmed receipt',
      actor,
      verification.txHash,
      batch.shipment.currentLocation
    );

    await sendVerified(res, batch, 'retailer-receipt-confirmed', verification, actor);
  } catch (error) {
    handleControllerError(res, error, 'Confirm supply chain receipt error');
  }
};

/**
 * POST /api/supply-chain/batches/:batchId/quality
 */
exports.recordQuality = async (req, res) => {
  try {
    if (!PARTICIPANT_ROLES.includes(req.user.role)) {
      throw fail('This role cannot record crop quality', 403);
    }

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);
    const batch = await getBatchOr404(req.params.batchId);
    const qualityHash = String(req.body.qualityHash || '').trim();
    if (!qualityHash) throw fail('Quality evidence hash is required');

    const verification = await verifyChainAction({
      txHash: requireTxHash(req.body.txHash),
      batchId: batch.batchId,
      eventName: 'QualityRecorded',
      actorWallet,
      validateEvent: (args) =>
        normalizeAddress(args.recordedBy) === actorWallet && String(args.qualityHash) === qualityHash,
    });

    batch.qualityRecords.push({
      ipfsHash: qualityHash,
      recordedBy: actor._id,
      timestamp: verification.blockTimestamp,
    });
    batch.blockchainTxHash = verification.txHash;
    addStatusHistory(
      batch,
      batch.status,
      'Quality inspection evidence recorded on-chain',
      actor,
      verification.txHash,
      batch.location
    );

    await sendVerified(res, batch, 'quality-recorded', verification, actor);
  } catch (error) {
    handleControllerError(res, error, 'Record supply chain quality error');
  }
};

/**
 * GET /api/supply-chain/batches
 */
exports.listBatches = async (req, res) => {
  try {
    const role = req.user.role;
    const view = String(req.query.view || '').trim();
    let query = {};

    if (role === 'Farmer') {
      query = { farmer: req.user._id };
    } else if (role === 'Distributor') {
      query = view === 'available'
        ? { currentOwnerRole: 'Farmer' }
        : {
            $or: [
              { currentOwner: req.user._id },
              { currentOwnerRole: 'Farmer', status: 'Created' },
            ],
          };
    } else if (role === 'Transport') {
      query = { 'shipment.transporter': req.user._id };
    } else if (role === 'Retailer') {
      query = {
        $or: [
          { currentOwner: req.user._id },
          { 'shipment.recipient': req.user._id },
        ],
      };
    } else if (role === 'Admin') {
      query = {};
    } else {
      return res.status(403).json({ success: false, message: 'This role cannot access supply chain batches' });
    }

    const batches = await populateBatch(
      Batch.find(query).sort({ createdAt: -1 }).limit(200)
    );

    res.status(200).json({ success: true, count: batches.length, data: { batches } });
  } catch (error) {
    handleControllerError(res, error, 'List supply chain batches error');
  }
};

/**
 * GET /api/supply-chain/batches/:batchId
 */
exports.getBatch = async (req, res) => {
  try {
    const batch = await getBatchOr404(req.params.batchId);
    let onChain = null;

    try {
      onChain = await getOnChainState(batch.batchId);
    } catch (error) {
      onChain = {
        available: false,
        message: error.message,
      };
    }

    res.status(200).json({ success: true, data: { batch, onChain } });
  } catch (error) {
    handleControllerError(res, error, 'Get supply chain batch error');
  }
};

/**
 * GET /api/supply-chain/participants?role=Transport
 */
exports.listParticipants = async (req, res) => {
  try {
    const role = String(req.query.role || '').trim();
    if (!PARTICIPANT_ROLES.includes(role)) throw fail('A valid participant role is required');

    const users = await User.find({ role, isActive: true })
      .select('name organization walletAddress role')
      .sort({ name: 1 })
      .limit(200);

    res.status(200).json({ success: true, count: users.length, data: { participants: users } });
  } catch (error) {
    handleControllerError(res, error, 'List supply chain participants error');
  }
};

/**
 * GET /api/supply-chain/summary
 */
exports.getSummary = async (req, res) => {
  try {
    const role = req.user.role;
    let query = {};

    if (role === 'Farmer') query = { farmer: req.user._id };
    else if (role === 'Distributor') {
      query = { $or: [{ currentOwner: req.user._id }, { currentOwnerRole: 'Farmer' }] };
    } else if (role === 'Transport') query = { 'shipment.transporter': req.user._id };
    else if (role === 'Retailer') {
      query = { $or: [{ currentOwner: req.user._id }, { 'shipment.recipient': req.user._id }] };
    } else if (role !== 'Admin') {
      return res.status(403).json({ success: false, message: 'This role cannot access supply chain summary' });
    }

    const [total, registered, inTransit, delivered, received] = await Promise.all([
      Batch.countDocuments(query),
      Batch.countDocuments({ ...query, status: 'Created' }),
      Batch.countDocuments({ ...query, status: 'In Transit' }),
      Batch.countDocuments({ ...query, status: 'Delivered to Retailer' }),
      Batch.countDocuments({ ...query, status: 'Accepted by Retailer' }),
    ]);

    res.status(200).json({
      success: true,
      data: {
        total,
        registered,
        inTransit,
        delivered,
        received,
        available: role === 'Distributor' ? await Batch.countDocuments({ currentOwnerRole: 'Farmer' }) : undefined,
      },
    });
  } catch (error) {
    handleControllerError(res, error, 'Get supply chain summary error');
  }
};
