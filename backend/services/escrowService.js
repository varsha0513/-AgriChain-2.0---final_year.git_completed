const { ethers } = require('ethers');
const fs = require('fs');
const path = require('path');
const { assertCurrentDeployment, decorateBlockchainTransaction, getExpectedDeploymentId } = require('./deploymentGenerationService');

const resolveDeploymentPath = () => {
  const envPath = String(process.env.ESCROW_DEPLOYMENT_FILE || '').trim();
  if (envPath) return path.isAbsolute(envPath) ? envPath : path.resolve(envPath);
  return path.join(__dirname, '../../blockchain/escrow-deployment.json');
};

/**
 * EscrowService
 * Read/verify-only helper for the MarketplaceEscrow contract.
 * Buyers and sellers sign transactions in their own wallet (MetaMask); the backend
 * never holds private keys for escrow. It only reads receipts and verifies events.
 */
class EscrowService {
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

      const depPath = resolveDeploymentPath();
      const artifactPath = path.join(
        __dirname,
        '../../blockchain/artifacts/contracts/MarketplaceEscrow.sol/MarketplaceEscrow.json'
      );

      if (!fs.existsSync(depPath) || !fs.existsSync(artifactPath)) {
        return false;
      }

      const deployment = JSON.parse(fs.readFileSync(depPath, 'utf8'));
      const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));

      this.address = process.env.ESCROW_CONTRACT_ADDRESS || deployment.address;
      this.abi = artifact.abi;
      this.chainId = deployment.chainId;
      const current = assertCurrentDeployment({
        contractName: 'MarketplaceEscrow',
        contractAddress: this.address,
        chainId: this.chainId,
      });
      this.deploymentId = current.deploymentId;
      this.ready = true;
      return true;
    } catch (error) {
      console.error('Escrow service load error:', error.message);
      return false;
    }
  }

  isConfigured() {
    return this.load() && Boolean(this.address && this.abi);
  }

  getConfig() {
    if (!this.isConfigured()) {
      throw new Error(
        'Escrow contract is not configured. Deploy MarketplaceEscrow and set escrow-deployment.json / ESCROW_CONTRACT_ADDRESS.'
      );
    }
    const current = assertCurrentDeployment({
      contractName: 'MarketplaceEscrow',
      contractAddress: this.address,
      chainId: this.chainId,
    });
    this.deploymentId = current.deploymentId;
    return {
      address: this.address,
      chainId: String(this.chainId || current.chainId || ''),
      deploymentId: current.deploymentId,
    };
  }

  getReadContract() {
    this.getConfig();
    return new ethers.Contract(this.address, this.abi, this.provider);
  }

  async getOrder(orderId) {
    const contract = this.getReadContract();
    const order = await contract.getOrder(orderId);
    return {
      orderId: order[0],
      buyer: order[1],
      seller: order[2],
      amount: order[3].toString(),
      status: Number(order[4]),
      createdAt: Number(order[5]),
      updatedAt: Number(order[6]),
    };
  }

  async getOwner() {
    const contract = this.getReadContract();
    return String(await contract.owner());
  }

  /**
   * Indexed dynamic event parameters (e.g. `string indexed orderId`) are hashed
   * into the log topic. ethers v6 exposes these as an `Indexed` object with a
   * `hash` field (the keccak256 topic), not the original string. Normalise all
   * the shapes we may see (Indexed object, raw topic hex, or plain string) and
   * compare against both the literal id and its keccak256 hash.
   */
  _matchesOrderId(decodedOrderId, orderId) {
    if (orderId === undefined || orderId === null) return true;

    let decoded = decodedOrderId;
    if (decoded && typeof decoded === 'object' && typeof decoded.hash === 'string') {
      decoded = decoded.hash; // ethers v6 Indexed { hash, _isIndexed }
    }

    const value = String(decoded).toLowerCase();
    const plain = String(orderId).toLowerCase();
    if (value === plain) return true;
    try {
      return value === ethers.id(String(orderId)).toLowerCase();
    } catch (error) {
      return false;
    }
  }

  async _getSuccessfulReceipt(txHash) {
    const receipt = await this.provider.getTransactionReceipt(txHash);
    if (!receipt) {
      throw new Error('Transaction not found or not yet mined');
    }
    if (receipt.status !== 1) {
      throw new Error('Transaction was reverted on-chain');
    }
    return receipt;
  }

  _findEvent(contract, receipt, eventName) {
    for (const log of receipt.logs) {
      if (String(log.address).toLowerCase() !== String(this.address).toLowerCase()) continue;
      try {
        const parsed = contract.interface.parseLog(log);
        if (parsed && parsed.name === eventName) {
          return parsed;
        }
      } catch (error) {
        // Not one of our events; ignore.
      }
    }
    return null;
  }

  async verifyOrderCreated(txHash, { orderId, buyerAddress, expectedAmountWei } = {}) {
    const config = this.getConfig();
    const contract = this.getReadContract();
    const receipt = await this._getSuccessfulReceipt(txHash);
    const event = this._findEvent(contract, receipt, 'OrderCreated');

    if (!event) {
      throw new Error('OrderCreated event not found in the transaction');
    }

    const [eventOrderId, eventBuyer, eventSeller, eventAmount] = event.args;

    if (!this._matchesOrderId(eventOrderId, orderId)) {
      throw new Error('On-chain order ID does not match this order');
    }
    if (
      buyerAddress &&
      String(eventBuyer).toLowerCase() !== String(buyerAddress).toLowerCase()
    ) {
      throw new Error('On-chain buyer does not match the connected wallet');
    }
    if (
      expectedAmountWei !== undefined &&
      expectedAmountWei !== null &&
      expectedAmountWei !== '' &&
      BigInt(eventAmount) !== BigInt(expectedAmountWei)
    ) {
      throw new Error('On-chain escrow amount does not match the order total');
    }

    return {
      buyer: eventBuyer,
      seller: eventSeller,
      amount: eventAmount.toString(),
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed.toString(),
      contractAddress: config.address,
      chainId: config.chainId,
      deploymentId: config.deploymentId,
    };
  }

  async verifyReleased(txHash, { orderId, expectedAmountWei } = {}) {
    const config = this.getConfig();
    const contract = this.getReadContract();
    const receipt = await this._getSuccessfulReceipt(txHash);
    const event = this._findEvent(contract, receipt, 'PaymentReleased');

    if (!event) {
      throw new Error('PaymentReleased event not found in the transaction');
    }

    const [eventOrderId, eventSeller, eventAmount] = event.args;

    if (!this._matchesOrderId(eventOrderId, orderId)) {
      throw new Error('On-chain order ID does not match this order');
    }
    if (
      expectedAmountWei !== undefined &&
      expectedAmountWei !== null &&
      expectedAmountWei !== '' &&
      BigInt(eventAmount) !== BigInt(expectedAmountWei)
    ) {
      throw new Error('On-chain released amount does not match');
    }

    return {
      seller: eventSeller,
      amount: eventAmount.toString(),
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed.toString(),
      contractAddress: config.address,
      chainId: config.chainId,
      deploymentId: config.deploymentId,
    };
  }

  /**
   * Verify an on-chain `raiseDispute` transaction (OrderDisputed event).
   */
  async verifyDisputeRaised(txHash, { orderId } = {}) {
    const config = this.getConfig();
    const contract = this.getReadContract();
    const receipt = await this._getSuccessfulReceipt(txHash);
    const event = this._findEvent(contract, receipt, 'OrderDisputed');

    if (!event) {
      throw new Error('OrderDisputed event not found in the transaction');
    }

    const [eventOrderId, eventBuyer, eventReason] = event.args;

    if (!this._matchesOrderId(eventOrderId, orderId)) {
      throw new Error('On-chain order ID does not match this order');
    }

    return {
      buyer: eventBuyer,
      reason: eventReason,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed.toString(),
      contractAddress: config.address,
      chainId: config.chainId,
      deploymentId: config.deploymentId,
    };
  }

  /**
   * Verify an on-chain `resolveDispute` transaction (DisputeResolved event).
   */
  async verifyDisputeResolved(txHash, { orderId, releaseToSeller, expectedAmountWei } = {}) {
    const config = this.getConfig();
    const contract = this.getReadContract();
    const receipt = await this._getSuccessfulReceipt(txHash);
    const event = this._findEvent(contract, receipt, 'DisputeResolved');

    if (!event) {
      throw new Error('DisputeResolved event not found in the transaction');
    }

    const [eventOrderId, eventReleaseToSeller, eventResolver, eventAmount] = event.args;

    if (!this._matchesOrderId(eventOrderId, orderId)) {
      throw new Error('On-chain order ID does not match this order');
    }
    if (
      releaseToSeller !== undefined &&
      Boolean(eventReleaseToSeller) !== Boolean(releaseToSeller)
    ) {
      throw new Error('On-chain resolution does not match the requested decision');
    }
    if (
      expectedAmountWei !== undefined &&
      expectedAmountWei !== null &&
      expectedAmountWei !== '' &&
      BigInt(eventAmount) !== BigInt(expectedAmountWei)
    ) {
      throw new Error('On-chain resolved amount does not match the escrow amount');
    }

    return {
      resolver: eventResolver,
      releaseToSeller: Boolean(eventReleaseToSeller),
      amount: eventAmount.toString(),
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed.toString(),
      contractAddress: config.address,
      chainId: config.chainId,
      deploymentId: config.deploymentId,
    };
  }
}

module.exports = new EscrowService();
