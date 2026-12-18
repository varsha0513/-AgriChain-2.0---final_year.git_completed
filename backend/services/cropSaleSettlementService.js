const { ethers } = require('ethers');
const fs = require('fs');
const path = require('path');
const BlockchainTransaction = require('../models/BlockchainTransaction');
const { assertCurrentDeployment, decorateBlockchainTransaction, getExpectedDeploymentId } = require('./deploymentGenerationService');

const resolveDeploymentPath = () => {
  const envPath = String(process.env.CROP_SALE_SETTLEMENT_DEPLOYMENT_FILE || '').trim();
  if (envPath) return path.isAbsolute(envPath) ? envPath : path.resolve(envPath);
  return path.join(__dirname, '../../blockchain/crop-sale-settlement-deployment.json');
};

class SettlementVerificationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'SettlementVerificationError';
    this.statusCode = statusCode;
  }
}

const normalizeAddress = (value) => String(value || '').trim().toLowerCase();

const isTxHash = (value) => /^0x[0-9a-fA-F]{64}$/.test(String(value || '').trim());

const indexedStringHash = (value) =>
  ethers.keccak256(ethers.toUtf8Bytes(String(value || ''))).toLowerCase();

const matchesIndexedString = (decoded, expected) => {
  let value = decoded;
  if (value && typeof value === 'object' && typeof value.hash === 'string') {
    value = value.hash;
  }
  const actual = String(value || '').toLowerCase();
  const plain = String(expected || '').toLowerCase();
  return actual === plain || actual === indexedStringHash(expected);
};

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

class CropSaleSettlementService {
  constructor() {
    this.provider = null;
    this.address = null;
    this.abi = null;
    this.chainId = null;
    this.deploymentId = null;
    this.ready = false;
  }

  load() {
    if (this.ready) return true;

    try {
      const rpcUrl =
        process.env.BLOCKCHAIN_RPC_URL ||
        process.env.RPC_URL ||
        'http://127.0.0.1:8545';
      this.provider = new ethers.JsonRpcProvider(rpcUrl);

      const deploymentPath = resolveDeploymentPath();
      const artifactPath = path.join(
        __dirname,
        '../../blockchain/artifacts/contracts/CropSaleSettlement.sol/CropSaleSettlement.json'
      );

      if (!fs.existsSync(deploymentPath) || !fs.existsSync(artifactPath)) {
        return false;
      }

      const deployment = JSON.parse(fs.readFileSync(deploymentPath, 'utf8'));
      const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));

      this.address =
        process.env.CROP_SALE_SETTLEMENT_ADDRESS || deployment.address || '';
      this.chainId = String(deployment.chainId || '');
      this.abi = artifact.abi;

      if (!this.address || !this.chainId || !this.abi?.length) {
        return false;
      }
      const current = assertCurrentDeployment({
        contractName: 'CropSaleSettlement',
        contractAddress: this.address,
        chainId: this.chainId,
      });
      this.deploymentId = current.deploymentId;
      this.ready = true;
      return true;
    } catch (error) {
      console.error('Crop sale settlement service load error:', error.message);
      return false;
    }
  }

  isConfigured() {
    return this.load();
  }

  getConfig() {
    if (!this.isConfigured()) {
      throw new SettlementVerificationError(
        'Crop sale settlement contract is not configured. Deploy CropSaleSettlement and set its deployment file / CROP_SALE_SETTLEMENT_ADDRESS.',
        503
      );
    }
    const current = assertCurrentDeployment({
      contractName: 'CropSaleSettlement',
      contractAddress: this.address,
      chainId: this.chainId,
    });
    this.deploymentId = current.deploymentId;
    return {
      address: this.address,
      chainId: this.chainId,
      abi: this.abi,
      deploymentId: current.deploymentId,
    };
  }

  getReadContract() {
    this.getConfig();
    return new ethers.Contract(this.address, this.abi, this.provider);
  }

  async assertNetwork() {
    this.getConfig();
    const network = await this.provider.getNetwork();
    if (network.chainId.toString() !== this.chainId) {
      throw new SettlementVerificationError(
        `Crop sale settlement deployment chain ${this.chainId} does not match connected chain ${network.chainId}`,
        503
      );
    }
  }

  async getOnChainSale(saleId) {
    await this.assertNetwork();
    const contract = this.getReadContract();
    const sale = await contract.getSale(saleId);

    return {
      batchId: String(sale.batchId),
      seller: normalizeAddress(sale.seller),
      buyer: normalizeAddress(sale.buyer),
      quantity: sale.quantity.toString(),
      amountWei: sale.amountWei.toString(),
      status: Number(sale.status),
      createdAt: Number(sale.createdAt),
      lockedAt: Number(sale.lockedAt),
      releasedAt: Number(sale.releasedAt),
      refundedAt: Number(sale.refundedAt),
      exists: Boolean(sale.exists),
    };
  }

  async getOnChainSaleLoan(saleId) {
    await this.assertNetwork();
    const contract = this.getReadContract();
    const saleLoan = await contract.getSaleLoan(saleId);
    return {
      loanId: String(saleLoan.loanId),
      repaymentAmountWei: saleLoan.repaymentAmountWei.toString(),
      farmerAmountWei: saleLoan.farmerAmountWei.toString(),
    };
  }

  async verifyAction({
    txHash,
    eventName,
    actorWallet,
    expectedValueWei,
    validateEvent,
  }) {
    if (!isTxHash(txHash)) {
      throw new SettlementVerificationError('A valid transaction hash is required');
    }

    await this.assertNetwork();
    const contract = this.getReadContract();
    const expectedContract = normalizeAddress(this.address);

    const [receipt, transaction] = await Promise.all([
      this.provider.getTransactionReceipt(txHash),
      this.provider.getTransaction(txHash),
    ]);

    if (!receipt || !transaction) {
      throw new SettlementVerificationError('Transaction has not been mined yet');
    }

    if (receipt.status !== 1) {
      throw new SettlementVerificationError('Transaction reverted on-chain');
    }

    if (normalizeAddress(receipt.to) !== expectedContract) {
      throw new SettlementVerificationError(
        'Transaction was not sent to the crop sale settlement contract'
      );
    }

    if (normalizeAddress(transaction.from) !== normalizeAddress(actorWallet)) {
      throw new SettlementVerificationError(
        'Transaction sender does not match the authenticated wallet',
        403
      );
    }

    if (
      expectedValueWei !== undefined &&
      expectedValueWei !== null &&
      BigInt(transaction.value) !== BigInt(expectedValueWei)
    ) {
      throw new SettlementVerificationError(
        'Transaction value does not match the crop sale amount'
      );
    }

    let decoded = null;
    for (const log of receipt.logs) {
      if (normalizeAddress(log.address) !== expectedContract) continue;
      try {
        const parsed = contract.interface.parseLog(log);
        if (parsed && parsed.name === eventName) {
          decoded = parsed;
          break;
        }
      } catch (error) {
        continue;
      }
    }

    if (!decoded) {
      throw new SettlementVerificationError(
        `Expected ${eventName} event was not found in the transaction`
      );
    }

    const args = {};
    decoded.fragment.inputs.forEach((input, index) => {
      args[input.name] = serializeArg(decoded.args[index]);
    });

    if (validateEvent && !validateEvent(args)) {
      throw new SettlementVerificationError(
        'Transaction event details do not match the requested crop sale action'
      );
    }

    const block = await this.provider.getBlock(receipt.blockNumber);
    const blockTimestamp = block
      ? new Date(Number(block.timestamp) * 1000)
      : new Date();

    return {
      txHash: transaction.hash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed.toString(),
      chainId: String(this.chainId),
      contractAddress: this.address,
      deploymentId: this.getConfig().deploymentId,
      eventName,
      args,
      blockTimestamp,
      transactionValueWei: transaction.value.toString(),
    };
  }

  async recordVerifiedTransaction({ cropSale, action, verification, actor }) {
    const deploymentId = verification.deploymentId || (this.isConfigured() ? this.getConfig().deploymentId : '');
    const existingRecord = await BlockchainTransaction.findOne({
      txHash: verification.txHash,
      entityType: 'CropSale',
      entityId: cropSale._id,
      ...(deploymentId ? { deploymentId } : {}),
    });

    if (existingRecord) {
      throw new SettlementVerificationError(
        'This blockchain transaction has already been processed',
        409
      );
    }

    return BlockchainTransaction.create(decorateBlockchainTransaction({
      contractName: 'CropSaleSettlement',
      entityType: 'CropSale',
      entityId: cropSale._id,
      entityRef: cropSale.saleId,
      action,
      txHash: verification.txHash,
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
  }
}

module.exports = new CropSaleSettlementService();
module.exports.SettlementVerificationError = SettlementVerificationError;
module.exports.normalizeAddress = normalizeAddress;
module.exports.isTxHash = isTxHash;
module.exports.matchesIndexedString = matchesIndexedString;
