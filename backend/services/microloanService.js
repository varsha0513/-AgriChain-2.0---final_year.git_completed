const { ethers } = require('ethers');
const fs = require('fs');
const path = require('path');
const BlockchainTransaction = require('../models/BlockchainTransaction');
const { assertCurrentDeployment, decorateBlockchainTransaction, getExpectedDeploymentId } = require('./deploymentGenerationService');

const resolveDeploymentPath = () => {
  const envPath = String(process.env.MICROLOAN_DEPLOYMENT_FILE || '').trim();
  if (envPath) return path.isAbsolute(envPath) ? envPath : path.resolve(envPath);
  return path.join(__dirname, '../../blockchain/microloan-deployment.json');
};

class MicroloanVerificationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'MicroloanVerificationError';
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

const toBytes32TermsHash = (termsHash) => {
  const raw = String(termsHash || '').trim();
  if (!/^(0x)?[0-9a-fA-F]{64}$/.test(raw)) {
    throw new MicroloanVerificationError('Loan terms hash is invalid');
  }
  return raw.startsWith('0x') ? raw : `0x${raw}`;
};

class MicroloanService {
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
        '../../blockchain/artifacts/contracts/Microloan.sol/Microloan.json'
      );

      if (!fs.existsSync(deploymentPath) || !fs.existsSync(artifactPath)) {
        return false;
      }

      const deployment = JSON.parse(fs.readFileSync(deploymentPath, 'utf8'));
      const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));

      this.address = process.env.MICROLOAN_CONTRACT_ADDRESS || deployment.address || '';
      this.chainId = String(deployment.chainId || '');
      this.abi = artifact.abi;

      if (!this.address || !this.chainId || !this.abi?.length) {
        return false;
      }
      const current = assertCurrentDeployment({
        contractName: 'Microloan',
        contractAddress: this.address,
        chainId: this.chainId,
      });
      this.deploymentId = current.deploymentId;
      this.ready = true;
      return true;
    } catch (error) {
      console.error('Microloan service load error:', error.message);
      return false;
    }
  }

  isConfigured() {
    return this.load();
  }

  getConfig() {
    if (!this.isConfigured()) {
      throw new MicroloanVerificationError(
        'Microloan contract is not configured. Deploy Microloan and set its deployment file / MICROLOAN_CONTRACT_ADDRESS.',
        503
      );
    }
    const current = assertCurrentDeployment({
      contractName: 'Microloan',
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

  getSigner() {
    const key =
      process.env.MICROLOAN_RELAYER_PRIVATE_KEY || process.env.BLOCKCHAIN_PRIVATE_KEY;
    if (!key) {
      throw new MicroloanVerificationError(
        'Microloan relayer key is not configured',
        503
      );
    }
    return new ethers.Wallet(key, this.provider);
  }

  getWriteContract() {
    this.getConfig();
    return new ethers.Contract(this.address, this.abi, this.getSigner());
  }

  async assertNetwork() {
    this.getConfig();
    const network = await this.provider.getNetwork();
    if (network.chainId.toString() !== this.chainId) {
      throw new MicroloanVerificationError(
        `Microloan deployment chain ${this.chainId} does not match connected chain ${network.chainId}`,
        503
      );
    }
  }

  async getOnChainLoan(loanId) {
    await this.assertNetwork();
    const contract = this.getReadContract();
    const loan = await contract.getLoan(loanId);

    return {
      loanId: String(loan.loanId),
      financier: normalizeAddress(loan.financier),
      farmer: normalizeAddress(loan.farmer),
      principalPaise: loan.principalPaise.toString(),
      totalRepaymentPaise: loan.totalRepaymentPaise.toString(),
      totalInterestPaise: loan.totalInterestPaise.toString(),
      principalOutstandingPaise: loan.principalOutstandingPaise.toString(),
      interestOutstandingPaise: loan.interestOutstandingPaise.toString(),
      totalRepaidPaise: loan.totalRepaidPaise.toString(),
      termsHash: String(loan.termsHash).toLowerCase(),
      status: Number(loan.status),
      autoRepaymentBps: Number(loan.autoRepaymentBps),
      autoRepaymentAuthorized: Boolean(loan.autoRepaymentAuthorized),
      createdAt: Number(loan.createdAt),
      acceptedAt: Number(loan.acceptedAt),
      fundedAt: Number(loan.fundedAt),
      disbursedAt: Number(loan.disbursedAt),
      completedAt: Number(loan.completedAt),
      exists: Boolean(loan.exists),
    };
  }

  async createLoanOnChain({ loan }) {
    await this.assertNetwork();
    const contract = this.getWriteContract();

    if (!loan.farmer?.walletAddress || !loan.financier?.walletAddress) {
      throw new MicroloanVerificationError(
        'Both the farmer and financier must have a connected wallet address'
      );
    }

    const termsHash = toBytes32TermsHash(loan.terms?.termsHash);
    const autoRepaymentBps = Number(loan.autoRepayment?.bps || loan.terms?.snapshot?.autoRepaymentBps || 0);
    const tx =
      autoRepaymentBps > 0
        ? await contract.createLoanWithAutoRepayment(
            loan.loanId,
            loan.financier.walletAddress,
            loan.farmer.walletAddress,
            BigInt(loan.principalPaise),
            BigInt(loan.totalRepaymentPaise),
            termsHash,
            autoRepaymentBps
          )
        : await contract.createLoan(
            loan.loanId,
            loan.financier.walletAddress,
            loan.farmer.walletAddress,
            BigInt(loan.principalPaise),
            BigInt(loan.totalRepaymentPaise),
            termsHash
          );
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) {
      throw new MicroloanVerificationError('On-chain loan creation failed');
    }

    const verification = await this.verifyAction({
      txHash: receipt.hash,
      eventName: 'LoanCreated',
      validateEvent: (args) =>
        matchesIndexedString(args.loanId, loan.loanId) &&
        normalizeAddress(args.financier) ===
          normalizeAddress(loan.financier.walletAddress) &&
        normalizeAddress(args.farmer) === normalizeAddress(loan.farmer.walletAddress) &&
        String(args.principalPaise) === String(loan.principalPaise) &&
        String(args.totalRepaymentPaise) === String(loan.totalRepaymentPaise) &&
        String(args.termsHash).toLowerCase() === termsHash.toLowerCase(),
      validate: async (onChainLoan) =>
        onChainLoan.exists &&
        onChainLoan.loanId === loan.loanId &&
        normalizeAddress(onChainLoan.financier) ===
          normalizeAddress(loan.financier.walletAddress) &&
        normalizeAddress(onChainLoan.farmer) ===
          normalizeAddress(loan.farmer.walletAddress) &&
        onChainLoan.principalPaise === String(loan.principalPaise) &&
        onChainLoan.totalRepaymentPaise === String(loan.totalRepaymentPaise) &&
        onChainLoan.termsHash === termsHash.toLowerCase() &&
        onChainLoan.autoRepaymentBps === autoRepaymentBps,
      loanId: loan.loanId,
    });

    return { verification, onChainLoan: await this.getOnChainLoan(loan.loanId) };
  }

  async disburseLoanOnChain({ loan, loanId }) {
    await this.assertNetwork();
    const contract = this.getWriteContract();
    const tx = await contract.disburseLoan(loanId);
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) {
      throw new MicroloanVerificationError('On-chain loan disbursement failed');
    }
    const verification = await this.verifyAction({
      txHash: receipt.hash,
      eventName: 'LoanDisbursed',
      validateEvent: (args) =>
        matchesIndexedString(args.loanId, loanId) &&
        normalizeAddress(args.farmer) === normalizeAddress(loan.farmer.walletAddress) &&
        String(args.amountPaise) === String(loan.principalPaise),
      validate: async (onChainLoan) => onChainLoan.status === 4,
      loanId,
    });
    return { verification, onChainLoan: await this.getOnChainLoan(loanId) };
  }

  async cancelLoanOnChain({ loanId }) {
    await this.assertNetwork();
    const contract = this.getWriteContract();
    const tx = await contract.cancelLoan(loanId);
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) {
      throw new MicroloanVerificationError('On-chain loan cancellation failed');
    }
    const verification = await this.verifyAction({
      txHash: receipt.hash,
      eventName: 'LoanCancelled',
      validateEvent: (args) => matchesIndexedString(args.loanId, loanId),
      loanId,
    });
    return { verification, onChainLoan: await this.getOnChainLoan(loanId) };
  }

  async verifyAction({ txHash, eventName, actorWallet, expectedValuePaise, validateEvent, validate, loanId }) {
    if (!isTxHash(txHash)) {
      throw new MicroloanVerificationError('A valid transaction hash is required');
    }

    await this.assertNetwork();
    const contract = this.getReadContract();
    const expectedContract = normalizeAddress(this.address);

    const [receipt, transaction] = await Promise.all([
      this.provider.getTransactionReceipt(txHash),
      this.provider.getTransaction(txHash),
    ]);

    if (!receipt || !transaction) {
      throw new MicroloanVerificationError('Transaction has not been mined yet');
    }

    if (receipt.status !== 1) {
      throw new MicroloanVerificationError('Transaction reverted on-chain');
    }

    if (normalizeAddress(receipt.to) !== expectedContract) {
      throw new MicroloanVerificationError(
        'Transaction was not sent to the microloan contract'
      );
    }

    if (
      actorWallet &&
      normalizeAddress(transaction.from) !== normalizeAddress(actorWallet)
    ) {
      throw new MicroloanVerificationError(
        'Transaction sender does not match the authenticated wallet',
        403
      );
    }

    if (
      expectedValuePaise !== undefined &&
      expectedValuePaise !== null &&
      BigInt(transaction.value) !== BigInt(expectedValuePaise)
    ) {
      throw new MicroloanVerificationError(
        'Transaction value does not match the expected loan amount'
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
      throw new MicroloanVerificationError(
        `Expected ${eventName} event was not found in the transaction`
      );
    }

    const args = {};
    decoded.fragment.inputs.forEach((input, index) => {
      args[input.name] = serializeArg(decoded.args[index]);
    });

    if (loanId && args.loanId && !matchesIndexedString(args.loanId, loanId)) {
      throw new MicroloanVerificationError(
        'Transaction event loan id does not match the requested loan'
      );
    }

    if (validateEvent && !validateEvent(args)) {
      throw new MicroloanVerificationError(
        'Transaction event details do not match the requested loan action'
      );
    }

    const onChainLoan = loanId ? await this.getOnChainLoan(loanId) : null;
    if (validate && !(await validate(onChainLoan))) {
      throw new MicroloanVerificationError(
        'On-chain loan state does not match the requested loan action'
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
      deploymentId: this.deploymentId || getExpectedDeploymentId(),
      eventName,
      args,
      blockTimestamp,
      transactionValueWei: transaction.value.toString(),
      onChainLoan,
    };
  }

  async verifySettlementRepayment({
    txHash,
    loanId,
    saleId,
    expectedAmountPaise,
    farmerWallet,
    financierWallet,
  }) {
    if (!isTxHash(txHash)) {
      throw new MicroloanVerificationError('A valid transaction hash is required');
    }
    if (!loanId || !saleId) {
      throw new MicroloanVerificationError('Loan id and sale id are required');
    }

    await this.assertNetwork();
    const contract = this.getReadContract();
    const expectedContract = normalizeAddress(this.address);

    const [receipt, transaction] = await Promise.all([
      this.provider.getTransactionReceipt(txHash),
      this.provider.getTransaction(txHash),
    ]);

    if (!receipt || !transaction) {
      throw new MicroloanVerificationError('Transaction has not been mined yet');
    }
    if (receipt.status !== 1) {
      throw new MicroloanVerificationError('Transaction reverted on-chain');
    }

    let decoded = null;
    for (const log of receipt.logs) {
      if (normalizeAddress(log.address) !== expectedContract) continue;
      try {
        const parsed = contract.interface.parseLog(log);
        if (parsed && parsed.name === 'SettlementRepaymentRecorded') {
          decoded = parsed;
          break;
        }
      } catch (error) {
        continue;
      }
    }

    if (!decoded) {
      throw new MicroloanVerificationError(
        'SettlementRepaymentRecorded event was not found in the transaction'
      );
    }

    const args = {};
    decoded.fragment.inputs.forEach((input, index) => {
      args[input.name] = serializeArg(decoded.args[index]);
    });

    if (!matchesIndexedString(args.loanId, loanId)) {
      throw new MicroloanVerificationError(
        'Settlement repayment loan id does not match the requested loan'
      );
    }
    if (!matchesIndexedString(args.saleId, saleId)) {
      throw new MicroloanVerificationError(
        'Settlement repayment sale id does not match the requested sale'
      );
    }
    if (
      farmerWallet &&
      normalizeAddress(args.farmer) !== normalizeAddress(farmerWallet)
    ) {
      throw new MicroloanVerificationError(
        'Settlement repayment farmer does not match the crop sale seller'
      );
    }
    if (
      financierWallet &&
      normalizeAddress(args.financier) !== normalizeAddress(financierWallet)
    ) {
      throw new MicroloanVerificationError(
        'Settlement repayment financier does not match the loan financier'
      );
    }
    if (
      expectedAmountPaise !== undefined &&
      expectedAmountPaise !== null &&
      String(args.amountPaise) !== String(expectedAmountPaise)
    ) {
      throw new MicroloanVerificationError(
        'Settlement repayment amount does not match the crop sale repayment'
      );
    }

    const onChainLoan = await this.getOnChainLoan(loanId);
    if (
      onChainLoan.principalOutstandingPaise !== String(args.principalOutstandingPaise) ||
      onChainLoan.interestOutstandingPaise !== String(args.interestOutstandingPaise)
    ) {
      throw new MicroloanVerificationError(
        'On-chain loan balance does not match the settlement repayment event'
      );
    }
    if (financierWallet && onChainLoan.financier !== normalizeAddress(financierWallet)) {
      throw new MicroloanVerificationError(
        'On-chain loan financier does not match the expected financier'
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
      eventName: 'SettlementRepaymentRecorded',
      args,
      blockTimestamp,
      transactionValueWei: transaction.value.toString(),
      onChainLoan,
    };
  }

  async recordVerifiedTransaction({ loan, action, verification, actor }) {
    const currentDeploymentId = verification.deploymentId || this.deploymentId || getExpectedDeploymentId();
    const existingRecord = await BlockchainTransaction.findOne({
      txHash: verification.txHash,
      entityType: 'Loan',
      entityId: loan._id,
      deploymentId: currentDeploymentId,
    });

    if (existingRecord) {
      throw new MicroloanVerificationError(
        'This blockchain transaction has already been processed',
        409
      );
    }

    return BlockchainTransaction.create(decorateBlockchainTransaction({
      contractName: 'Microloan',
      contractAddress: verification.contractAddress,
      chainId: verification.chainId,
      entityType: 'Loan',
      entityId: loan._id,
      entityRef: loan.loanId,
      action,
      txHash: verification.txHash,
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

module.exports = new MicroloanService();
module.exports.MicroloanVerificationError = MicroloanVerificationError;
module.exports.normalizeAddress = normalizeAddress;
module.exports.isTxHash = isTxHash;
module.exports.matchesIndexedString = matchesIndexedString;
module.exports.toBytes32TermsHash = toBytes32TermsHash;
