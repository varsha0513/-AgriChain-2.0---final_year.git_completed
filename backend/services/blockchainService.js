const { ethers } = require('ethers');
const fs = require('fs');
const path = require('path');
const { assertCurrentDeployment, decorateBlockchainTransaction, getExpectedDeploymentId } = require('./deploymentGenerationService');

/**
 * Blockchain Service - Comprehensive Ethereum Integration
 * Handles all smart contract interactions with error handling and logging
 */
class BlockchainService {
  constructor() {
    this.provider = null;
    this.contract = null;
    this.signer = null;
    this.contractAddress = null;
    this.chainId = null;
    this.deploymentId = null;
    this.initialized = false;
  }

  /**
   * Initialize blockchain connection
   * Connects to Ethereum network and loads smart contract
   */
  async initialize() {
    try {
      // Connect to blockchain network (testnet or local)
      const rpcUrl = process.env.BLOCKCHAIN_RPC_URL ||
                     process.env.RPC_URL ||
                     'http://127.0.0.1:8545';

      this.provider = new ethers.JsonRpcProvider(rpcUrl);

      // Test connection
      const network = await this.provider.getNetwork();
      this.chainId = network.chainId.toString();
      console.log(`Connected to blockchain network: ${network.name} (Chain ID: ${this.chainId})`);

      // Load contract deployment info
      const deploymentEnv = String(process.env.SUPPLYCHAIN_DEPLOYMENT_FILE || '').trim();
      const deploymentPath = deploymentEnv
        ? (path.isAbsolute(deploymentEnv) ? deploymentEnv : path.resolve(deploymentEnv))
        : path.join(__dirname, '../../blockchain/deployment.json');
      
      if (fs.existsSync(deploymentPath)) {
        const deployment = JSON.parse(fs.readFileSync(deploymentPath, 'utf8'));
        this.contractAddress = process.env.CONTRACT_ADDRESS || deployment.address;

        if (deployment.chainId && String(deployment.chainId) !== this.chainId) {
          console.warn(
            `Deployment chain ID ${deployment.chainId} does not match connected chain ${this.chainId}; refusing to use stale contract address`
          );
          this.contractAddress = null;
          return;
        }

        try {
          const current = assertCurrentDeployment({
            contractName: 'SupplyChain',
            contractAddress: this.contractAddress,
            chainId: this.chainId,
          });
          this.deploymentId = current.deploymentId;
        } catch (deploymentError) {
          console.warn(`Blockchain deployment generation check failed: ${deploymentError.message}`);
          this.contractAddress = null;
          return;
        }

        // Load contract ABI
        const artifactPath = path.join(
          __dirname,
          '../../blockchain/artifacts/contracts/SupplyChain.sol/SupplyChain.json'
        );
        
        if (fs.existsSync(artifactPath)) {
          const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
          const abi = artifact.abi;

          // Initialize contract with read-only provider
          this.contract = new ethers.Contract(this.contractAddress, abi, this.provider);
          
          console.log(`âœ… Smart contract loaded at: ${this.contractAddress}`);
          this.initialized = true;
        } else {
          console.warn('âš ï¸  Contract artifact not found. Compile the contract first.');
        }
      } else {
        console.warn('âš ï¸  Deployment file not found. Deploy the contract first.');
      }
    } catch (error) {
      console.error('âŒ Blockchain initialization error:', error.message);
      // Don't throw - allow app to run with mock transactions
    }
  }

  /**
   * Check if blockchain is initialized and ready
   */
  isReady() {
    return this.initialized && this.contract !== null;
  }

  /**
   * A write requires an initialized contract and an explicit signer key.
   * When this is false, callers must record the action as off-chain, never
   * as a fabricated on-chain transaction.
   */
  isWriteConfigured(privateKey) {
    return this.isReady() && Boolean(privateKey) && Boolean(this.deploymentId || getExpectedDeploymentId());
  }

  assertWriteReady() {
    if (!this.isReady()) {
      throw new Error('Blockchain service not initialized');
    }
    const current = assertCurrentDeployment({
      contractName: 'SupplyChain',
      contractAddress: this.contractAddress,
      chainId: this.chainId,
    });
    this.deploymentId = current.deploymentId;
    return current;
  }

  getCurrentChainMetadata() {
    const current = this.isReady()
      ? assertCurrentDeployment({
          contractName: 'SupplyChain',
          contractAddress: this.contractAddress,
          chainId: this.chainId,
        })
      : { deploymentId: getExpectedDeploymentId(), chainId: this.chainId || '', contractAddress: this.contractAddress || '' };
    return {
      contractAddress: current.contractAddress || this.contractAddress || '',
      chainId: current.chainId || this.chainId || '',
      deploymentId: current.deploymentId || '',
    };
  }

  /**
   * Get contract instance with signer
   * @param {string} privateKey - Private key for signing transactions
   * @returns {Contract} Contract instance with signer
   */
  getContractWithSigner(privateKey) {
    if (!this.isReady()) {
      throw new Error('Blockchain service not initialized');
    }
    
    const wallet = new ethers.Wallet(privateKey, this.provider);
    return this.contract.connect(wallet);
  }

  /**
   * Create a new batch on blockchain
   * @param {string} batchId - Unique batch identifier
   * @param {string} ipfsHash - IPFS hash of batch metadata
   * @param {string} privateKey - Farmer's private key
   * @returns {object} Transaction details
   */
  async createBatch(batchId, ipfsHash, privateKey) {
    try {
      this.assertWriteReady();

      const contractWithSigner = this.getContractWithSigner(privateKey);

      console.log(`ðŸ“ Creating batch ${batchId} on blockchain...`);
      const tx = await contractWithSigner.createBatch(batchId, ipfsHash);
      
      console.log(`â³ Transaction submitted: ${tx.hash}`);
      const receipt = await tx.wait();
      
      console.log(`âœ… Batch created on block ${receipt.blockNumber}`);

      return {
        success: true,
        transactionHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        blockHash: receipt.blockHash,
        gasUsed: receipt.gasUsed.toString(),
        timestamp: Date.now(),
      };
    } catch (error) {
      console.error('âŒ Blockchain createBatch error:', error);
      throw new Error(`Blockchain transaction failed: ${error.message}`);
    }
  }

  /**
   * Transfer batch ownership on blockchain
   * @param {string} batchId - Batch identifier
   * @param {string} toAddress - Recipient wallet address
   * @param {string} updateMsg - Status update message
   * @param {string} privateKey - Current owner's private key
   * @returns {object} Transaction details
   */
  async transferBatch(batchId, toAddress, updateMsg, privateKey) {
    try {
      this.assertWriteReady();

      const contractWithSigner = this.getContractWithSigner(privateKey);

      console.log(`ðŸ“ Transferring batch ${batchId} to ${toAddress}...`);
      const tx = await contractWithSigner.transferBatch(batchId, toAddress, updateMsg);
      
      console.log(`â³ Transaction submitted: ${tx.hash}`);
      const receipt = await tx.wait();
      
      console.log(`âœ… Batch transferred on block ${receipt.blockNumber}`);

      return {
        success: true,
        transactionHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        blockHash: receipt.blockHash,
        gasUsed: receipt.gasUsed.toString(),
        timestamp: Date.now(),
      };
    } catch (error) {
      console.error('âŒ Blockchain transferBatch error:', error);
      throw new Error(`Blockchain transaction failed: ${error.message}`);
    }
  }

  /**
   * Assign a transporter to a batch on blockchain
   * @param {string} batchId - Batch identifier
   * @param {string} transporterAddress - Transporter wallet address
   * @param {string} privateKey - Distributor's private key
   * @returns {object} Transaction details
   */
  async assignTransporter(batchId, transporterAddress, privateKey) {
    try {
      this.assertWriteReady();

      const contractWithSigner = this.getContractWithSigner(privateKey);

      console.log(`ðŸ“ Assigning transporter ${transporterAddress} to batch ${batchId}...`);
      const tx = await contractWithSigner.assignTransporter(batchId, transporterAddress);

      console.log(`â³ Transaction submitted: ${tx.hash}`);
      const receipt = await tx.wait();

      console.log(`âœ… Transporter assigned on block ${receipt.blockNumber}`);

      return {
        success: true,
        transactionHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        blockHash: receipt.blockHash,
        gasUsed: receipt.gasUsed.toString(),
        timestamp: Date.now(),
      };
    } catch (error) {
      console.error('âŒ Blockchain assignTransporter error:', error);
      throw new Error(`Blockchain transaction failed: ${error.message}`);
    }
  }

  /**
   * Get transport assignment details from blockchain
   * @param {string} batchId - Batch identifier
   * @returns {object|null} Transport assignment details
   */
  async getTransportAssignment(batchId) {
    try {
      if (!this.isReady()) {
        return null;
      }

      if (typeof this.contract.getTransportAssignment !== 'function') {
        return null;
      }

      const assignment = await this.contract.getTransportAssignment(batchId);
      return {
        transporter: assignment[0],
        assignedBy: assignment[1],
        assignedAt: Number(assignment[2]),
        exists: assignment[3],
      };
    } catch (error) {
      console.error('âŒ Blockchain getTransportAssignment error:', error);
      return null;
    }
  }

  /**
   * Update batch status on blockchain
   * @param {string} batchId - Batch identifier
   * @param {string} status - New status
   * @param {string} location - Current location
   * @param {string} privateKey - Updater's private key
   * @returns {object} Transaction details
   */
  async updateBatchStatus(batchId, status, location, privateKey) {
    try {
      this.assertWriteReady();

      const contractWithSigner = this.getContractWithSigner(privateKey);

      console.log(`ðŸ“ Updating status for batch ${batchId}: ${status}...`);
      const tx = await contractWithSigner.updateStatus(batchId, status, location);
      
      console.log(`â³ Transaction submitted: ${tx.hash}`);
      const receipt = await tx.wait();
      
      console.log(`âœ… Status updated on block ${receipt.blockNumber}`);

      return {
        success: true,
        transactionHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        blockHash: receipt.blockHash,
        gasUsed: receipt.gasUsed.toString(),
        timestamp: Date.now(),
      };
    } catch (error) {
      console.error('âŒ Blockchain updateStatus error:', error);
      throw new Error(`Blockchain transaction failed: ${error.message}`);
    }
  }

  /**
   * Confirm delivery on blockchain
   * @param {string} batchId - Batch identifier
   * @param {string} recipientName - Name of recipient
   * @param {string} privateKey - Transport's private key
   * @returns {object} Transaction details
   */
  async confirmDelivery(batchId, recipientName, privateKey) {
    try {
      this.assertWriteReady();

      const contractWithSigner = this.getContractWithSigner(privateKey);

      console.log(`ðŸ“ Confirming delivery for batch ${batchId}...`);
      const tx = await contractWithSigner.confirmDelivery(batchId, recipientName);
      
      console.log(`â³ Transaction submitted: ${tx.hash}`);
      const receipt = await tx.wait();
      
      console.log(`âœ… Delivery confirmed on block ${receipt.blockNumber}`);

      return {
        success: true,
        transactionHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        blockHash: receipt.blockHash,
        gasUsed: receipt.gasUsed.toString(),
        timestamp: Date.now(),
      };
    } catch (error) {
      console.error('âŒ Blockchain confirmDelivery error:', error);
      throw new Error(`Blockchain transaction failed: ${error.message}`);
    }
  }

  /**
   * Record quality inspection on blockchain
   * @param {string} batchId - Batch identifier
   * @param {string} qualityHash - IPFS hash of quality document
   * @param {string} privateKey - Inspector's private key
   * @returns {object} Transaction details
   */
  async recordQuality(batchId, qualityHash, privateKey) {
    try {
      this.assertWriteReady();

      const contractWithSigner = this.getContractWithSigner(privateKey);

      console.log(`ðŸ“ Recording quality for batch ${batchId}...`);
      const tx = await contractWithSigner.recordQuality(batchId, qualityHash);
      
      console.log(`â³ Transaction submitted: ${tx.hash}`);
      const receipt = await tx.wait();
      
      console.log(`âœ… Quality recorded on block ${receipt.blockNumber}`);

      return {
        success: true,
        transactionHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        blockHash: receipt.blockHash,
        gasUsed: receipt.gasUsed.toString(),
        timestamp: Date.now(),
      };
    } catch (error) {
      console.error('âŒ Blockchain recordQuality error:', error);
      throw new Error(`Blockchain transaction failed: ${error.message}`);
    }
  }

  /**
   * Get batch details from blockchain
   * @param {string} batchId - Batch identifier
   * @returns {object} Batch details with verification
   */
  async getBatch(batchId) {
    try {
      if (!this.isReady()) {
        return null;
      }

      const batch = await this.contract.getBatch(batchId);
      let transportAssignment = null;

      try {
        if (typeof this.contract.getTransportAssignment === 'function') {
          const assignment = await this.contract.getTransportAssignment(batchId);
          transportAssignment = {
            transporter: assignment[0],
            assignedBy: assignment[1],
            assignedAt: Number(assignment[2]),
            exists: assignment[3],
          };
        }
      } catch (error) {
        console.warn('âš ï¸  Could not load transport assignment:', error.message);
      }

      return {
        batchId: batch[0],
        farmer: batch[1],
        currentOwner: batch[2],
        ipfsHash: batch[3],
        statusUpdates: batch[4],
        createdAt: Number(batch[5]),
        updatedAt: Number(batch[6]),
        transportAssignment,
        verified: true,
      };
    } catch (error) {
      console.error('âŒ Blockchain getBatch error:', error);
      return null;
    }
  }

  /**
   * Get batch ownership history from blockchain
   * @param {string} batchId - Batch identifier
   * @returns {array} Array of owner addresses
   */
  async getBatchHistory(batchId) {
    try {
      if (!this.isReady()) {
        return [];
      }

      const history = await this.contract.getBatchHistory(batchId);
      return history;
    } catch (error) {
      console.error('âŒ Blockchain getBatchHistory error:', error);
      return [];
    }
  }

  /**
   * Get quality inspection records from blockchain
   * @param {string} batchId - Batch identifier
   * @returns {array} Quality records
   */
  async getQualityRecords(batchId) {
    try {
      if (!this.isReady()) {
        return [];
      }

      const records = await this.contract.getQualityRecords(batchId);
      return records.map((record) => ({
        qualityHash: record.qualityHash,
        recordedBy: record.recordedBy,
        timestamp: Number(record.timestamp),
      }));
    } catch (error) {
      console.error('âŒ Blockchain getQualityRecords error:', error);
      return [];
    }
  }

  /**
   * Verify batch exists on blockchain
   * @param {string} batchId - Batch identifier
   * @returns {boolean} True if batch exists
   */
  async verifyBatch(batchId) {
    try {
      if (!this.isReady()) {
        return false;
      }

      return await this.contract.batchExistsCheck(batchId);
    } catch (error) {
      console.error('âŒ Blockchain verifyBatch error:', error);
      return false;
    }
  }

  /**
   * Get transaction details from blockchain
   * @param {string} txHash - Transaction hash
   * @returns {object} Transaction details
   */
  async getTransaction(txHash) {
    try {
      if (!this.isReady()) {
        return null;
      }

      const tx = await this.provider.getTransaction(txHash);
      const receipt = await this.provider.getTransactionReceipt(txHash);

      if (!tx || !receipt) {
        return null;
      }

      return {
        hash: tx.hash,
        from: tx.from,
        to: tx.to,
        blockNumber: receipt.blockNumber,
        blockHash: receipt.blockHash,
        gasUsed: receipt.gasUsed.toString(),
        status: receipt.status,
        timestamp: (await this.provider.getBlock(receipt.blockNumber)).timestamp,
      };
    } catch (error) {
      console.error('âŒ Get transaction error:', error);
      return null;
    }
  }

  /**
   * Deprecated: mock transactions are never returned. Callers must treat an
   * unconfigured or failed chain write as off-chain/failed, not as success.
   */
  mockTransaction(operation) {
    throw new Error(`Refusing to fabricate a mock blockchain transaction for ${operation}`);
  }

  /**
   * Get contract address
   * @returns {string} Contract address
   */
  getContractAddress() {
    return this.contractAddress;
  }

  /**
   * Get network information
   * @returns {object} Network details
   */
  async getNetworkInfo() {
    try {
      if (!this.provider) {
        return null;
      }

      const network = await this.provider.getNetwork();
      return {
        name: network.name,
        chainId: network.chainId.toString(),
        contractAddress: this.contractAddress,
        initialized: this.initialized,
      };
    } catch (error) {
      console.error('âŒ Get network info error:', error);
      return null;
    }
  }
}

module.exports = new BlockchainService();



