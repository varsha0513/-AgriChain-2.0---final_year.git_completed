const { ethers } = require('ethers');
const blockchainService = require('./blockchainService');
const BlockchainTransaction = require('../models/BlockchainTransaction');
const { decorateBlockchainTransaction, assertRecordCurrentDeployment, getExpectedDeploymentId } = require('./deploymentGenerationService');

class ChainVerificationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'ChainVerificationError';
    this.statusCode = statusCode;
  }
}

const normalizeAddress = (value) => String(value || '').trim().toLowerCase();

const isTxHash = (value) => /^0x[0-9a-fA-F]{64}$/.test(String(value || '').trim());

const indexedStringHash = (value) =>
  ethers.keccak256(ethers.toUtf8Bytes(String(value || ''))).toLowerCase();

const serializeArg = (value) => {
  if (typeof value === 'bigint') return value.toString();
  if (value && value._isIndexed) return value.hash;
  if (Array.isArray(value)) return value.map(serializeArg);
  if (value && typeof value === 'object') {
    const result = {};
    Object.keys(value).forEach((key) => {
      if (!/^\d+$/.test(key)) result[key] = serializeArg(value[key]);
    });
    return result;
  }
  return value;
};

const getOnChainState = async (batchId) => {
  if (!blockchainService.isReady()) {
    throw new ChainVerificationError('Blockchain is not available', 503);
  }

  const [batchState, shipment] = await Promise.all([
    blockchainService.contract.getBatchState(batchId),
    blockchainService.contract.getShipment(batchId),
  ]);

  return {
    status: Number(batchState.status),
    custody: Number(batchState.custody),
    currentOwner: normalizeAddress(batchState.currentOwner),
    shipment: {
      transporter: normalizeAddress(shipment.transporter),
      assignedBy: normalizeAddress(shipment.assignedBy),
      recipient: normalizeAddress(shipment.recipient),
      status: Number(shipment.status),
      assignedAt: Number(shipment.assignedAt),
      acceptedAt: Number(shipment.acceptedAt),
      pickedUpAt: Number(shipment.pickedUpAt),
      deliveredAt: Number(shipment.deliveredAt),
      receivedAt: Number(shipment.receivedAt),
      exists: Boolean(shipment.exists),
    },
  };
};

const verifyChainAction = async ({
  txHash,
  batchId,
  eventName,
  actorWallet,
  expectedBatchId,
  validateEvent,
}) => {
  if (!isTxHash(txHash)) {
    throw new ChainVerificationError('A valid transaction hash is required');
  }

  if (!blockchainService.isReady()) {
    throw new ChainVerificationError('Blockchain is not available', 503);
  }

  const expectedContract = normalizeAddress(blockchainService.getContractAddress());
  if (!expectedContract) {
    throw new ChainVerificationError('Supply chain contract is not configured', 503);
  }

  const [receipt, transaction] = await Promise.all([
    blockchainService.provider.getTransactionReceipt(txHash),
    blockchainService.provider.getTransaction(txHash),
  ]);

  if (!receipt || !transaction) {
    throw new ChainVerificationError('Transaction has not been mined yet');
  }

  if (receipt.status !== 1) {
    throw new ChainVerificationError('Transaction reverted on-chain');
  }

  if (normalizeAddress(receipt.to) !== expectedContract) {
    throw new ChainVerificationError('Transaction was not sent to the supply chain contract');
  }

  if (normalizeAddress(transaction.from) !== normalizeAddress(actorWallet)) {
    throw new ChainVerificationError('Transaction sender does not match the authenticated wallet', 403);
  }

  const contractInterface = blockchainService.contract.interface;
  let decoded = null;

  for (const log of receipt.logs) {
    if (normalizeAddress(log.address) !== expectedContract) continue;
    try {
      const parsed = contractInterface.parseLog(log);
      if (parsed && parsed.name === eventName) {
        decoded = parsed;
        break;
      }
    } catch (error) {
      // Logs from other contracts or non-matching events are ignored.
    }
  }

  if (!decoded) {
    throw new ChainVerificationError(`Expected ${eventName} event was not found in the transaction`);
  }

  const args = {};
  decoded.fragment.inputs.forEach((input, index) => {
    args[input.name] = serializeArg(decoded.args[index]);
  });
  const eventBatchId = args.batchId;
  const requiredBatchId = expectedBatchId || batchId;

  if (requiredBatchId) {
    const expectedHash = indexedStringHash(requiredBatchId);
    const actualBatchId = String(eventBatchId || '').toLowerCase();
    if (actualBatchId !== expectedHash && actualBatchId !== String(requiredBatchId).toLowerCase()) {
      throw new ChainVerificationError(
        `Transaction event does not match the requested batch (event=${actualBatchId}, expected=${expectedHash})`
      );
    }
  }

  if (validateEvent && !validateEvent(args)) {
    throw new ChainVerificationError('Transaction event details do not match the requested action');
  }

  const block = await blockchainService.provider.getBlock(receipt.blockNumber);
  const chainState = await getOnChainState(requiredBatchId);
  const blockTimestamp = block ? new Date(Number(block.timestamp) * 1000) : new Date();

  return {
    txHash: transaction.hash,
    blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed.toString(),
    chainId: String(blockchainService.chainId),
    contractAddress: blockchainService.getContractAddress(),
    deploymentId: getExpectedDeploymentId(),
    eventName,
    args,
    blockTimestamp,
    chainState,
  };
};

const recordVerifiedTransaction = async ({
  batch,
  action,
  verification,
  actor,
}) => {
  const txHash = verification.txHash;
  const deploymentId = verification.deploymentId || getExpectedDeploymentId();
  const duplicate = (batch.chainEvents || []).some((entry) => entry.txHash === txHash);
  const existingRecord = await BlockchainTransaction.findOne({ txHash, action, deploymentId: deploymentId || undefined });
  if (duplicate || existingRecord) {
    throw new ChainVerificationError('This blockchain transaction has already been processed', 409);
  }

  batch.chainEvents.push({
    action,
    eventName: verification.eventName,
    txHash,
    blockNumber: verification.blockNumber,
    actor: normalizeAddress(actor.walletAddress),
    actorRole: actor.role,
    timestamp: verification.blockTimestamp,
    details: verification.args,
  });

  batch.blockchain = {
    ...(batch.blockchain?.toObject ? batch.blockchain.toObject() : batch.blockchain || {}),
    contractAddress: verification.contractAddress,
    chainId: verification.chainId,
    deploymentId: deploymentId || batch.blockchain?.deploymentId || '',
    registrationTxHash: batch.blockchain?.registrationTxHash || txHash,
    lastVerifiedAt: new Date(),
  };

  const transactionRecord = await BlockchainTransaction.create(decorateBlockchainTransaction({
    contractName: 'SupplyChain',
    entityType: 'Batch',
    entityId: batch._id,
    entityRef: batch.batchId,
    action,
    txHash,
    contractAddress: verification.contractAddress,
    chainId: verification.chainId,
    blockNumber: verification.blockNumber,
    status: 'Confirmed',
    isMock: false,
    gasUsed: verification.gasUsed,
    payload: {
      event: verification.eventName,
      args: verification.args,
      actor: normalizeAddress(actor.walletAddress),
      actorRole: actor.role,
    },
  }));

  return transactionRecord;
};

const findUserByWallet = async (walletAddress) => {
  const User = require('../models/User');
  return User.findOne({ walletAddress: normalizeAddress(walletAddress) });
};

const addStatusHistory = (batch, status, message, actor, txHash, location = '') => {
  batch.statusHistory.push({
    status,
    message,
    location,
    blockchainHash: txHash,
    updatedBy: actor._id,
    timestamp: new Date(),
  });
};

module.exports = {
  ChainVerificationError,
  normalizeAddress,
  isTxHash,
  getOnChainState,
  verifyChainAction,
  recordVerifiedTransaction,
  findUserByWallet,
  addStatusHistory,
};
