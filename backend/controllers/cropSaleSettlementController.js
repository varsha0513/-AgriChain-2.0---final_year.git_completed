const { ethers } = require('ethers');
const CropSale = require('../models/CropSale');
const Batch = require('../models/Batch');
const User = require('../models/User');
const Loan = require('../models/Loan');
const settlementService = require('../services/cropSaleSettlementService');
const microloanService = require('../services/microloanService');
const financeLoanService = require('../services/financeLoanService');
const { assertRecordCurrentDeployment, buildCurrentChainMetadata } = require('../services/deploymentGenerationService');

const {
  SettlementVerificationError,
  normalizeAddress,
  isTxHash,
  matchesIndexedString,
} = settlementService;

const CHAIN_SALE_STATUS = {
  CREATED: 1,
  LOCKED: 2,
  DISPUTED: 3,
  RELEASED: 4,
  REFUNDED: 5,
  CANCELLED: 6,
};

const expectedBuyerRole = {
  Farmer: 'Distributor',
  Distributor: 'Retailer',
};

const fail = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const walletOf = (user) => normalizeAddress(user?.walletAddress);

const requireWallet = (user) => {
  const wallet = walletOf(user);
  if (!wallet) throw fail('A wallet address is required for crop sale settlement', 400);
  return wallet;
};

const requireTxHash = (txHash) => {
  if (!isTxHash(txHash)) throw fail('A valid transaction hash is required', 400);
  return String(txHash).trim();
};

const populateSale = (query) =>
  query
    .populate('batch', 'batchId productName quantity quantitySold unit price currentOwner currentOwnerRole status')
    .populate('seller', 'name organization role walletAddress')
    .populate('buyer', 'name organization role walletAddress');

const getSaleOr404 = async (saleId, { allowHistorical = false } = {}) => {
  const sale = await populateSale(CropSale.findOne({ saleId }));
  if (!sale) throw fail('Crop sale settlement not found', 404);
  if (sale.chain?.historicalState === 'HistoricalUnverified') {
    if (!allowHistorical) {
      throw fail(
        'This crop sale belongs to a retired chain instance. Its historical on-chain state is unverified and cannot be used to submit transactions on the fresh chain.',
        409
      );
    }
  } else {
    const hasChainEvidence = Boolean(sale.chain?.createTxHash || sale.chain?.lockTxHash || sale.chain?.releaseTxHash || sale.chain?.refundTxHash || sale.chain?.cancelTxHash || sale.chain?.disputeTxHash || sale.chain?.resolveTxHash || sale.chain?.linkTxHash);
    if (hasChainEvidence) {
      assertRecordCurrentDeployment({ chain: sale.chain }, { contractName: 'CropSaleSettlement', label: 'crop sale' });
    }
  }
  return sale;
};

const isParticipant = (sale, user) =>
  String(sale.seller?._id || sale.seller) === String(user._id) ||
  String(sale.buyer?._id || sale.buyer) === String(user._id);

const assertParticipant = (sale, user) => {
  if (user.role !== 'Admin' && !isParticipant(sale, user)) {
    throw fail('You are not a participant in this crop sale', 403);
  }
};

const assertChainSale = (chainSale, expected) => {
  if (!chainSale.exists) throw fail('Crop sale does not exist on-chain', 409);
  if (expected.status !== undefined && chainSale.status !== expected.status) {
    throw fail('On-chain crop sale status does not match the expected state', 409);
  }
  if (expected.seller && chainSale.seller !== normalizeAddress(expected.seller)) {
    throw fail('On-chain seller does not match the crop sale', 409);
  }
  if (expected.buyer && chainSale.buyer !== normalizeAddress(expected.buyer)) {
    throw fail('On-chain buyer does not match the crop sale', 409);
  }
  if (expected.batchId && chainSale.batchId !== expected.batchId) {
    throw fail('On-chain batch does not match the crop sale', 409);
  }
  if (
    expected.amountWei !== undefined &&
    BigInt(chainSale.amountWei) !== BigInt(expected.amountWei)
  ) {
    throw fail('On-chain amount does not match the crop sale', 409);
  }
  if (
    expected.quantity !== undefined &&
    BigInt(chainSale.quantity) !== BigInt(expected.quantity)
  ) {
    throw fail('On-chain quantity does not match the crop sale', 409);
  }
};

const appendVerifiedEvent = (sale, action, verification, actor) => {
  if (sale.events.some((entry) => entry.txHash === verification.txHash)) {
    throw fail('This blockchain transaction has already been recorded', 409);
  }

  sale.events.push({
    action,
    eventName: verification.eventName,
    txHash: verification.txHash,
    blockNumber: verification.blockNumber,
    actor: normalizeAddress(actor.walletAddress),
    actorRole: actor.role,
    timestamp: verification.blockTimestamp,
    details: verification.args,
  });

  sale.chain.contractAddress = verification.contractAddress;
  sale.chain.chainId = verification.chainId;
  sale.chain.blockNumber = verification.blockNumber;
  sale.chain.lastVerifiedAt = new Date();
};

const sendSale = async (
  res,
  sale,
  action,
  verification,
  actor,
  statusCode = 200,
  message = 'Crop sale settlement action verified'
) => {
  await sale.save();
  await settlementService.recordVerifiedTransaction({
    cropSale: sale,
    action,
    verification,
    actor,
  });

  const populatedSale = (await populateSale(CropSale.findById(sale._id))) || sale;

  res.status(statusCode).json({
    success: true,
    message,
    data: {
      sale: populatedSale,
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

const sendExisting = async (res, sale, message) => {
  const populatedSale = (await populateSale(CropSale.findById(sale._id))) || sale;
  res.status(200).json({
    success: true,
    message,
    data: { sale: populatedSale },
  });
};

exports.getConfig = async (req, res) => {
  try {
    const config = settlementService.getConfig();
    res.status(200).json({ success: true, data: config });
  } catch (error) {
    handleControllerError(res, error, 'Get crop sale settlement config error');
  }
};

const handleControllerError = (res, error, context) => {
  if (error instanceof SettlementVerificationError || error.statusCode) {
    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message,
    });
  }

  console.error(`${context}:`, error);
  return res.status(500).json({
    success: false,
    message: 'Unable to process the crop sale settlement action',
    error: process.env.NODE_ENV === 'development' ? error.message : undefined,
  });
};

exports.listSales = async (req, res) => {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const filter = {};

    if (req.user.role !== 'Admin') {
      filter.$or = [{ seller: req.user._id }, { buyer: req.user._id }];
    }
    if (req.query.status) {
      const statuses = String(req.query.status)
        .split(',')
        .map((status) => status.trim())
        .filter(Boolean);
      filter.status = statuses.length > 1 ? { $in: statuses } : statuses[0];
    }
    if (req.query.role && req.user.role !== 'Admin') {
      if (req.query.role === 'seller') filter.seller = req.user._id;
      if (req.query.role === 'buyer') filter.buyer = req.user._id;
      delete filter.$or;
    }
    if (req.query.search) {
      const search = String(req.query.search).trim();
      filter.$and = [
        {
          $or: [
            { saleId: new RegExp(search, 'i') },
            { batchId: new RegExp(search, 'i') },
          ],
        },
      ];
    }

    const [sales, total] = await Promise.all([
      populateSale(CropSale.find(filter))
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      CropSale.countDocuments(filter),
    ]);

    const totals = await CropSale.aggregate([
      { $match: filter },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          amountWei: { $sum: { $toDouble: '$amountWei' } },
        },
      },
    ]);

    res.status(200).json({
      success: true,
      data: {
        sales,
        totals,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (error) {
    handleControllerError(res, error, 'List crop sale settlements error');
  }
};

exports.getSale = async (req, res) => {
  try {
    const sale = await getSaleOr404(req.params.saleId, { allowHistorical: true });
    assertParticipant(sale, req.user);
    res.status(200).json({ success: true, data: { sale } });
  } catch (error) {
    handleControllerError(res, error, 'Get crop sale settlement error');
  }
};

exports.createSale = async (req, res) => {
  try {
    if (!expectedBuyerRole[req.user.role]) {
      throw fail('Only farmers or distributors can create crop sales', 403);
    }

    const actor = await User.findById(req.user._id);
    if (!actor) throw fail('Seller account not found', 404);
    const actorWallet = requireWallet(actor);

    const saleId = String(req.body.saleId || '').trim();
    const batchId = String(req.body.batchId || '').trim();
    const buyerId = String(req.body.buyerId || '').trim();
    const txHash = requireTxHash(req.body.txHash);

    if (!saleId) throw fail('Sale ID is required');
    if (!batchId) throw fail('Batch ID is required');
    if (!buyerId) throw fail('Buyer is required');

    const quantity = Number(req.body.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw fail('Sale quantity must be a positive whole number');
    }

    const unitPrice = Number(req.body.unitPrice);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw fail('Unit price must be greater than zero');
    }

    let amountWei;
    try {
      amountWei = BigInt(String(req.body.amountWei || '')).toString();
    } catch (error) {
      throw fail('A valid test-ETH amount is required');
    }
    if (BigInt(amountWei) <= 0n) throw fail('Sale amount must be greater than zero');

    const batch = await Batch.findOne({ batchId });
    if (!batch) throw fail('Crop batch not found', 404);
    if (batch.blockchain?.historicalState === 'HistoricalUnverified') {
      throw fail(
        'This crop batch belongs to a retired chain instance and cannot be sold on the fresh chain',
        409
      );
    }
    if (String(batch.currentOwner) !== String(actor._id)) {
      throw fail('The database does not show this wallet as the current batch owner', 409);
    }

    const expectedRole = expectedBuyerRole[actor.role];
    if (batch.currentOwnerRole !== actor.role) {
      throw fail('Batch owner role does not match the seller role', 409);
    }
    if (actor.role === 'Farmer' && batch.status !== 'Created') {
      throw fail('Only a newly registered farmer batch can be sold', 409);
    }
    if (actor.role === 'Distributor' && batch.status !== 'Available') {
      throw fail('Only an available distributor batch can be sold', 409);
    }

    const availableQuantity = Number(batch.quantity) - Number(batch.quantitySold || 0);
    if (quantity > availableQuantity) {
      throw fail('Sale quantity exceeds the available batch quantity', 400);
    }

    const buyer = await User.findById(buyerId);
    if (!buyer) throw fail('Buyer account not found', 404);
    if (buyer.role !== expectedRole) {
      throw fail(`${actor.role} can only sell to a ${expectedRole}`, 400);
    }
    const buyerWallet = requireWallet(buyer);

    const existing = await CropSale.findOne({ saleId });
    if (existing) {
      if (existing.chain?.historicalState === 'HistoricalUnverified') {
        throw fail(
          'This crop sale ID belongs to a retired chain instance and cannot be reused on the fresh chain',
          409
        );
      }
      if (existing.chain?.createTxHash?.toLowerCase() === txHash.toLowerCase()) {
        return sendExisting(res, existing, 'Crop sale was already recorded');
      }
      throw fail('Crop sale ID already exists', 409);
    }

    const conflictingSale = await CropSale.findOne({
      batchId,
      status: { $in: ['Created', 'Locked', 'Disputed'] },
      'chain.historicalState': { $ne: 'HistoricalUnverified' },
    });
    if (conflictingSale) {
      throw fail('This batch already has an active crop sale settlement', 409);
    }

    const grossAmountPaise = Math.round(unitPrice * quantity * 100);
    if (!Number.isSafeInteger(grossAmountPaise) || grossAmountPaise <= 0) {
      throw fail('The calculated sale amount is out of range');
    }

    const verification = await settlementService.verifyAction({
      txHash,
      eventName: 'SaleCreated',
      actorWallet,
      validateEvent: (args) =>
        matchesIndexedString(args.saleId, saleId) &&
        matchesIndexedString(args.batchId, batchId) &&
        normalizeAddress(args.seller) === actorWallet &&
        normalizeAddress(args.buyer) === buyerWallet &&
        BigInt(args.quantity) === BigInt(quantity) &&
        BigInt(args.amountWei) === BigInt(amountWei),
    });

    const chainSale = await settlementService.getOnChainSale(saleId);
    assertChainSale(chainSale, {
      status: CHAIN_SALE_STATUS.CREATED,
      seller: actorWallet,
      buyer: buyerWallet,
      batchId,
      amountWei,
      quantity,
    });

    const sale = new CropSale({
      saleId,
      batchId,
      batch: batch._id,
      seller: actor._id,
      buyer: buyer._id,
      sellerWallet: actorWallet,
      buyerWallet,
      quantity,
      unit: batch.unit,
      unitPrice,
      grossAmountPaise,
      amountWei,
      amountEth: ethers.formatEther(amountWei),
      status: 'Created',
      isMock: false,
    });

    const autoLinkedSaleLoan = await settlementService.getOnChainSaleLoan(saleId);
    if (String(autoLinkedSaleLoan.loanId || '').trim()) {
      const linkedLoanId = String(autoLinkedSaleLoan.loanId).trim();
      const linkedLoan = await Loan.findOne({ loanId: linkedLoanId });
      sale.repayment.loanId = linkedLoanId;
      sale.repayment.loan = linkedLoan?._id;
      sale.repayment.autoRepaymentBps = Number(linkedLoan?.autoRepayment?.bps || 0);
      sale.repayment.status = linkedLoan ? 'Pending' : 'Skipped';
      sale.repayment.syncWarning = linkedLoan
        ? ''
        : `Linked loan ${linkedLoanId} was not found in the application database.`;
      sale.chain.linkTxHash = verification.txHash;
    }

    sale.chain = {
      ...(sale.chain?.toObject ? sale.chain.toObject() : sale.chain || {}),
      ...buildCurrentChainMetadata({
        contractName: 'CropSaleSettlement',
        contractAddress: verification.contractAddress,
        chainId: verification.chainId,
      }),
      createTxHash: verification.txHash,
    };
    appendVerifiedEvent(sale, 'crop-sale-created', verification, actor);
    sale.payment = {
      payer: buyer._id,
      payee: actor._id,
    };

    await sendSale(
      res,
      sale,
      'crop-sale-created',
      verification,
      actor,
      201,
      'Crop sale settlement created'
    );
  } catch (error) {
    handleControllerError(res, error, 'Create crop sale settlement error');
  }
};

exports.confirmLock = async (req, res) => {
  try {
    const sale = await getSaleOr404(req.params.saleId);
    if (String(sale.buyer?._id || sale.buyer) !== String(req.user._id)) {
      throw fail('Only the buyer can confirm payment locking', 403);
    }

    const txHash = requireTxHash(req.body.txHash);
    if (sale.chain.lockTxHash) {
      if (sale.chain.lockTxHash.toLowerCase() === txHash.toLowerCase()) {
        return sendExisting(res, sale, 'Payment lock was already recorded');
      }
      throw fail('This crop sale already has a different payment lock transaction', 409);
    }
    if (sale.status !== 'Created') throw fail('Crop sale is not awaiting payment', 409);

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);

    const verification = await settlementService.verifyAction({
      txHash,
      eventName: 'PaymentLocked',
      actorWallet,
      expectedValueWei: sale.amountWei,
      validateEvent: (args) =>
        matchesIndexedString(args.saleId, sale.saleId) &&
        matchesIndexedString(args.batchId, sale.batchId) &&
        normalizeAddress(args.buyer) === actorWallet &&
        BigInt(args.amountWei) === BigInt(sale.amountWei),
    });

    const chainSale = await settlementService.getOnChainSale(sale.saleId);
    assertChainSale(chainSale, {
      status: CHAIN_SALE_STATUS.LOCKED,
      seller: sale.sellerWallet,
      buyer: sale.buyerWallet,
      amountWei: sale.amountWei,
    });

    sale.status = 'Locked';
    sale.chain.lockTxHash = verification.txHash;
    sale.payment.lockedAt = verification.blockTimestamp;
    appendVerifiedEvent(sale, 'crop-sale-payment-locked', verification, actor);

    await sendSale(
      res,
      sale,
      'crop-sale-payment-locked',
      verification,
      actor,
      200,
      'Crop sale payment locked'
    );
  } catch (error) {
    handleControllerError(res, error, 'Confirm crop sale payment lock error');
  }
};

exports.confirmLinkLoan = async (req, res) => {
  try {
    const sale = await getSaleOr404(req.params.saleId);
    if (String(sale.seller?._id || sale.seller) !== String(req.user._id)) {
      throw fail('Only the seller can link a loan to this crop sale', 403);
    }
    if (!['Created', 'Locked'].includes(sale.status)) {
      throw fail('Crop sale can no longer be linked to a loan', 409);
    }

    const loanId = String(req.body.loanId || '').trim();
    if (!loanId) throw fail('Loan id is required');
    const txHash = requireTxHash(req.body.txHash);
    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);

    const loan = await Loan.findOne({ loanId }).populate(
      'farmer financier',
      'name role walletAddress'
    );
    if (!loan) throw fail('Loan not found', 404);
    if (loan.chain?.historicalState === 'HistoricalUnverified') {
      throw fail(
        'The selected loan belongs to a retired chain instance and cannot be linked on the fresh chain',
        409
      );
    }
    if (String(loan.farmer?._id || loan.farmer) !== String(actor._id)) {
      throw fail('The loan does not belong to this farmer', 403);
    }
    if (!['Active', 'Funded'].includes(loan.status)) {
      throw fail('Only an active loan can be linked to a crop sale', 409);
    }
    if (!loan.autoRepayment?.authorized) {
      throw fail('The loan has not authorized automatic crop-sale repayment', 409);
    }

    const verification = await settlementService.verifyAction({
      txHash,
      eventName: 'SaleLoanLinked',
      actorWallet,
      validateEvent: (args) =>
        matchesIndexedString(args.saleId, sale.saleId) &&
        matchesIndexedString(args.loanId, loanId) &&
        normalizeAddress(args.farmer) === actorWallet,
    });

    const saleLoan = await settlementService.getOnChainSaleLoan(sale.saleId);
    if (!matchesIndexedString(saleLoan.loanId, loanId)) {
      throw fail('On-chain sale is not linked to the expected loan', 409);
    }

    sale.chain.linkTxHash = verification.txHash;
    sale.repayment.loanId = loanId;
    sale.repayment.loan = loan._id;
    sale.repayment.autoRepaymentBps = Number(loan.autoRepayment?.bps || 0);
    sale.repayment.status = 'Pending';
    sale.repayment.syncWarning = '';
    appendVerifiedEvent(sale, 'crop-sale-loan-linked', verification, actor);

    await sendSale(
      res,
      sale,
      'crop-sale-loan-linked',
      verification,
      actor,
      200,
      'Loan linked to crop sale for automatic repayment'
    );
  } catch (error) {
    handleControllerError(res, error, 'Link crop sale loan error');
  }
};

exports.confirmRelease = async (req, res) => {
  try {
    const sale = await getSaleOr404(req.params.saleId);
    if (String(sale.buyer?._id || sale.buyer) !== String(req.user._id)) {
      throw fail('Only the buyer can confirm crop sale release', 403);
    }

    const txHash = requireTxHash(req.body.txHash);
    if (sale.chain.releaseTxHash) {
      if (sale.chain.releaseTxHash.toLowerCase() === txHash.toLowerCase()) {
        return sendExisting(res, sale, 'Crop sale release was already recorded');
      }
      throw fail('This crop sale already has a different release transaction', 409);
    }
    if (sale.status !== 'Locked') throw fail('Crop sale is not locked', 409);

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);

    const saleLoan = await settlementService.getOnChainSaleLoan(sale.saleId);
    const linkedLoanId = String(saleLoan.loanId || '').trim();
    const repaymentWei = BigInt(saleLoan.repaymentAmountWei || '0');
    const farmerRemainderWei = BigInt(saleLoan.farmerAmountWei || '0');

    if (repaymentWei + farmerRemainderWei !== BigInt(sale.amountWei)) {
      throw fail(
        'On-chain settlement split does not add up to the crop sale amount',
        409
      );
    }

    const verification = await settlementService.verifyAction({
      txHash,
      eventName: 'DeliveryConfirmedAndPaymentReleased',
      actorWallet,
      validateEvent: (args) =>
        matchesIndexedString(args.saleId, sale.saleId) &&
        matchesIndexedString(args.batchId, sale.batchId) &&
        normalizeAddress(args.seller) === sale.sellerWallet &&
        normalizeAddress(args.buyer) === sale.buyerWallet &&
        BigInt(args.sellerAmountWei) === farmerRemainderWei &&
        BigInt(args.repaymentAmountWei) === repaymentWei,
    });

    const chainSale = await settlementService.getOnChainSale(sale.saleId);
    assertChainSale(chainSale, {
      status: CHAIN_SALE_STATUS.RELEASED,
      seller: sale.sellerWallet,
      buyer: sale.buyerWallet,
      amountWei: sale.amountWei,
    });

    let loan = null;
    let repaymentVerification = null;
    if (linkedLoanId && repaymentWei > 0n) {
      loan = await Loan.findOne({ loanId: linkedLoanId }).populate(
        'farmer financier',
        'name role walletAddress'
      );
      if (!loan) {
        throw fail(
          `Linked loan ${linkedLoanId} was not found in the application database`,
          409
        );
      }
      if (loan.chain?.historicalState === 'HistoricalUnverified') {
        throw fail(
          'The linked loan belongs to a retired chain instance and cannot receive fresh-chain settlement transactions',
          409
        );
      }
      if (!loan.farmer?.walletAddress || !loan.financier?.walletAddress) {
        throw fail('Linked loan is missing farmer or financier wallet details', 409);
      }

      repaymentVerification = await microloanService.verifySettlementRepayment({
        txHash: verification.txHash,
        loanId: linkedLoanId,
        saleId: sale.saleId,
        expectedAmountPaise: repaymentWei.toString(),
        farmerWallet: loan.farmer.walletAddress,
        financierWallet: loan.financier.walletAddress,
      });

      await microloanService.recordVerifiedTransaction({
        loan,
        action: 'SettlementRepayment',
        verification: repaymentVerification,
        actor,
      });

      await financeLoanService.applySettlementRepaymentToLoan({
        loan,
        sale,
        verification: repaymentVerification,
        actor,
      });
    }

    sale.status = 'Released';
    sale.chain.releaseTxHash = verification.txHash;
    sale.payment.releasedAt = verification.blockTimestamp;
    sale.repayment.loanId = linkedLoanId;
    sale.repayment.loan = loan?._id;
    sale.repayment.autoRepaymentBps = loan?.autoRepayment?.bps || 0;
    sale.repayment.amountWei = repaymentWei.toString();
    sale.repayment.farmerRemainderWei = farmerRemainderWei.toString();
    sale.repayment.remainingOutstandingWei = loan
      ? String(
          Number(loan.balance.principalOutstandingPaise || 0) +
            Number(loan.balance.interestOutstandingPaise || 0)
        )
      : '0';
    sale.repayment.microloanTxHash = repaymentVerification?.txHash || '';
    sale.repayment.appliedAt = repaymentVerification?.blockTimestamp;
    sale.repayment.status = linkedLoanId
      ? repaymentWei > 0n
        ? 'Applied'
        : 'Skipped'
      : 'NotApplicable';
    sale.repayment.syncWarning =
      linkedLoanId && repaymentWei === 0n
        ? 'Loan is linked but no repayment was applied by the settlement contract.'
        : '';
    appendVerifiedEvent(sale, 'crop-sale-payment-released', verification, actor);

    await sendSale(
      res,
      sale,
      'crop-sale-payment-released',
      verification,
      actor,
      200,
      'Crop sale payment released to the seller'
    );
  } catch (error) {
    handleControllerError(res, error, 'Confirm crop sale release error');
  }
};

exports.confirmCancel = async (req, res) => {
  try {
    const sale = await getSaleOr404(req.params.saleId);
    if (!isParticipant(sale, req.user)) {
      throw fail('Only a sale participant can confirm cancellation', 403);
    }

    const txHash = requireTxHash(req.body.txHash);
    if (sale.chain.cancelTxHash) {
      if (sale.chain.cancelTxHash.toLowerCase() === txHash.toLowerCase()) {
        return sendExisting(res, sale, 'Crop sale cancellation was already recorded');
      }
      throw fail('This crop sale already has a different cancellation transaction', 409);
    }
    if (sale.status !== 'Created') throw fail('Only an unlocked crop sale can be cancelled', 409);

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);

    const verification = await settlementService.verifyAction({
      txHash,
      eventName: 'SaleCancelled',
      actorWallet,
      validateEvent: (args) =>
        matchesIndexedString(args.saleId, sale.saleId) &&
        matchesIndexedString(args.batchId, sale.batchId) &&
        normalizeAddress(args.cancelledBy) === actorWallet,
    });

    const chainSale = await settlementService.getOnChainSale(sale.saleId);
    assertChainSale(chainSale, { status: CHAIN_SALE_STATUS.CANCELLED });

    sale.status = 'Cancelled';
    sale.chain.cancelTxHash = verification.txHash;
    appendVerifiedEvent(sale, 'crop-sale-cancelled', verification, actor);

    await sendSale(
      res,
      sale,
      'crop-sale-cancelled',
      verification,
      actor,
      200,
      'Crop sale cancelled'
    );
  } catch (error) {
    handleControllerError(res, error, 'Confirm crop sale cancellation error');
  }
};

exports.confirmDispute = async (req, res) => {
  try {
    const sale = await getSaleOr404(req.params.saleId);
    if (!isParticipant(sale, req.user)) {
      throw fail('Only a sale participant can confirm a dispute', 403);
    }

    const txHash = requireTxHash(req.body.txHash);
    const reason = String(req.body.reason || '').trim();
    if (!reason) throw fail('Dispute reason is required');

    if (sale.chain.disputeTxHash) {
      if (sale.chain.disputeTxHash.toLowerCase() === txHash.toLowerCase()) {
        return sendExisting(res, sale, 'Crop sale dispute was already recorded');
      }
      throw fail('This crop sale already has a different dispute transaction', 409);
    }
    if (sale.status !== 'Locked') throw fail('Only a locked crop sale can be disputed', 409);

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);

    const verification = await settlementService.verifyAction({
      txHash,
      eventName: 'SaleDisputed',
      actorWallet,
      validateEvent: (args) =>
        matchesIndexedString(args.saleId, sale.saleId) &&
        matchesIndexedString(args.batchId, sale.batchId) &&
        normalizeAddress(args.raisedBy) === actorWallet &&
        String(args.reason) === reason,
    });

    const chainSale = await settlementService.getOnChainSale(sale.saleId);
    assertChainSale(chainSale, { status: CHAIN_SALE_STATUS.DISPUTED });

    sale.status = 'Disputed';
    sale.chain.disputeTxHash = verification.txHash;
    sale.dispute.reason = reason;
    sale.dispute.raisedBy = actor._id;
    sale.dispute.raisedAt = verification.blockTimestamp;
    appendVerifiedEvent(sale, 'crop-sale-disputed', verification, actor);

    await sendSale(
      res,
      sale,
      'crop-sale-disputed',
      verification,
      actor,
      200,
      'Crop sale dispute recorded'
    );
  } catch (error) {
    handleControllerError(res, error, 'Confirm crop sale dispute error');
  }
};

exports.confirmResolve = async (req, res) => {
  try {
    const sale = await getSaleOr404(req.params.saleId);
    const txHash = requireTxHash(req.body.txHash);
    const releaseToSeller = Boolean(req.body.releaseToSeller);
    const notes = String(req.body.notes || '').trim();

    if (sale.chain.resolveTxHash) {
      if (sale.chain.resolveTxHash.toLowerCase() === txHash.toLowerCase()) {
        return sendExisting(res, sale, 'Crop sale dispute resolution was already recorded');
      }
      throw fail('This crop sale already has a different resolution transaction', 409);
    }
    if (sale.status !== 'Disputed') throw fail('Crop sale is not disputed', 409);

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);

    const verification = await settlementService.verifyAction({
      txHash,
      eventName: 'DisputeResolved',
      actorWallet,
      validateEvent: (args) =>
        matchesIndexedString(args.saleId, sale.saleId) &&
        matchesIndexedString(args.batchId, sale.batchId) &&
        normalizeAddress(args.resolver) === actorWallet &&
        Boolean(args.releaseToSeller) === releaseToSeller &&
        BigInt(args.amountWei) === BigInt(sale.amountWei) &&
        String(args.notes) === notes,
    });

    const chainSale = await settlementService.getOnChainSale(sale.saleId);
    assertChainSale(chainSale, {
      status: releaseToSeller
        ? CHAIN_SALE_STATUS.RELEASED
        : CHAIN_SALE_STATUS.REFUNDED,
    });

    sale.status = releaseToSeller ? 'Released' : 'Refunded';
    sale.chain.resolveTxHash = verification.txHash;
    if (releaseToSeller) {
      sale.chain.releaseTxHash = verification.txHash;
      sale.payment.releasedAt = verification.blockTimestamp;
      sale.repayment.farmerRemainderWei = sale.amountWei;
    } else {
      sale.chain.refundTxHash = verification.txHash;
      sale.payment.refundedAt = verification.blockTimestamp;
    }
    sale.repayment.status = 'NotApplicable';
    sale.dispute.resolution = releaseToSeller ? 'ReleaseToSeller' : 'RefundToBuyer';
    sale.dispute.notes = notes;
    sale.dispute.resolvedBy = actor._id;
    sale.dispute.resolvedAt = verification.blockTimestamp;
    appendVerifiedEvent(sale, 'crop-sale-dispute-resolved', verification, actor);

    await sendSale(
      res,
      sale,
      'crop-sale-dispute-resolved',
      verification,
      actor,
      200,
      'Crop sale dispute resolved'
    );
  } catch (error) {
    handleControllerError(res, error, 'Confirm crop sale dispute resolution error');
  }
};

exports.confirmRefund = async (req, res) => {
  try {
    const sale = await getSaleOr404(req.params.saleId);
    const txHash = requireTxHash(req.body.txHash);

    if (sale.chain.refundTxHash) {
      if (sale.chain.refundTxHash.toLowerCase() === txHash.toLowerCase()) {
        return sendExisting(res, sale, 'Crop sale refund was already recorded');
      }
      throw fail('This crop sale already has a different refund transaction', 409);
    }
    if (!['Locked', 'Disputed'].includes(sale.status)) {
      throw fail('Crop sale cannot be refunded', 409);
    }

    const actor = await User.findById(req.user._id);
    const actorWallet = requireWallet(actor);

    const verification = await settlementService.verifyAction({
      txHash,
      eventName: 'SaleRefunded',
      actorWallet,
      validateEvent: (args) =>
        matchesIndexedString(args.saleId, sale.saleId) &&
        matchesIndexedString(args.batchId, sale.batchId) &&
        normalizeAddress(args.buyer) === sale.buyerWallet &&
        BigInt(args.amountWei) === BigInt(sale.amountWei),
    });

    const chainSale = await settlementService.getOnChainSale(sale.saleId);
    assertChainSale(chainSale, { status: CHAIN_SALE_STATUS.REFUNDED });

    const wasDisputed = sale.status === 'Disputed';
    sale.status = 'Refunded';
    sale.chain.refundTxHash = verification.txHash;
    sale.payment.refundedAt = verification.blockTimestamp;
    sale.repayment.status = 'NotApplicable';
    if (wasDisputed) {
      sale.dispute.resolution = 'RefundToBuyer';
      sale.dispute.resolvedBy = actor._id;
      sale.dispute.resolvedAt = verification.blockTimestamp;
    }
    appendVerifiedEvent(sale, 'crop-sale-refunded', verification, actor);

    await sendSale(
      res,
      sale,
      'crop-sale-refunded',
      verification,
      actor,
      200,
      'Crop sale refunded to the buyer'
    );
  } catch (error) {
    handleControllerError(res, error, 'Confirm crop sale refund error');
  }
};
