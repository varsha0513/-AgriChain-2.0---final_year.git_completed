import { ethers } from 'ethers';

/**
 * Minimal ABI for the MarketplaceEscrow contract calls performed from the browser.
 * The buyer/seller signs these transactions in their own wallet (MetaMask).
 */
export const ESCROW_ABI = [
  'function createOrder(string orderId, address seller) payable',
  'function confirmDelivery(string orderId)',
  'function releasePayment(string orderId)',
  'function raiseDispute(string orderId, string reason)',
  'function resolveDispute(string orderId, bool releaseToSeller)',
  'function owner() view returns (address)',
  'function getOrder(string orderId) view returns (string orderId, address buyer, address seller, uint256 amount, uint8 status, uint256 createdAt, uint256 updatedAt)',
];

const getSigner = async () => {
  if (!window.ethereum) {
    throw new Error('MetaMask is not installed. Please install MetaMask to pay with escrow.');
  }
  const provider = new ethers.BrowserProvider(window.ethereum);
  await provider.send('eth_requestAccounts', []);
  return { provider, signer: await provider.getSigner() };
};

/**
 * Read the read-only provider/contract, used for public getters such as `owner`.
 */
const getReadContract = (contractAddress) => {
  if (!contractAddress) throw new Error('Escrow contract address is not configured');
  const provider = window.ethereum
    ? new ethers.BrowserProvider(window.ethereum)
    : new ethers.JsonRpcProvider(process.env.REACT_APP_RPC_URL || 'http://127.0.0.1:8545');
  return new ethers.Contract(contractAddress, ESCROW_ABI, provider);
};

/**
 * Buyer locks the order amount into escrow. Returns the transaction hash.
 */
export const lockEscrow = async ({ contractAddress, escrowOrderId, sellerWallet, amountWei }) => {
  if (!contractAddress) throw new Error('Escrow contract address is not configured');
  if (!sellerWallet) throw new Error('Seller wallet address is missing');
  if (!amountWei) throw new Error('Escrow amount (in wei) is required');

  const { signer } = await getSigner();
  const contract = new ethers.Contract(contractAddress, ESCROW_ABI, signer);
  const tx = await contract.createOrder(escrowOrderId, sellerWallet, { value: ethers.getBigInt(amountWei) });
  const receipt = await tx.wait();
  return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
};

/**
 * Buyer (or admin) releases escrowed funds after delivery is confirmed.
 */
export const releaseEscrow = async ({ contractAddress, escrowOrderId }) => {
  if (!contractAddress) throw new Error('Escrow contract address is not configured');
  const { signer } = await getSigner();
  const contract = new ethers.Contract(contractAddress, ESCROW_ABI, signer);
  const tx = await contract.releasePayment(escrowOrderId);
  const receipt = await tx.wait();
  return { txHash: receipt.hash };
};

/**
 * Buyer confirms receipt on-chain, moving the escrow order to `Delivered`
 * so the funds can subsequently be released.
 */
export const confirmDeliveryOnChain = async ({ contractAddress, escrowOrderId }) => {
  if (!contractAddress) throw new Error('Escrow contract address is not configured');
  if (!escrowOrderId) throw new Error('Escrow order ID is missing');
  const { signer } = await getSigner();
  const contract = new ethers.Contract(contractAddress, ESCROW_ABI, signer);
  const tx = await contract.confirmDelivery(escrowOrderId);
  const receipt = await tx.wait();
  return { txHash: receipt.hash };
};

/**
 * Buyer raises an on-chain dispute for a locked escrow order. The buyer must
 * sign this in their own wallet, mirroring lock/confirm/release.
 */
export const raiseDisputeOnChain = async ({ contractAddress, escrowOrderId, reason }) => {
  if (!contractAddress) throw new Error('Escrow contract address is not configured');
  if (!escrowOrderId) throw new Error('Escrow order ID is missing');
  const { signer } = await getSigner();
  const contract = new ethers.Contract(contractAddress, ESCROW_ABI, signer);
  const tx = await contract.raiseDispute(escrowOrderId, reason || 'Product issue reported');
  const receipt = await tx.wait();
  return { txHash: receipt.hash };
};

/**
 * Administrator (contract owner) resolves a disputed escrow order, either
 * refunding the buyer or releasing the funds to the seller. Must be signed by
 * the wallet that owns the escrow contract; the contract enforces `onlyOwner`.
 */
export const resolveDisputeEscrow = async ({ contractAddress, escrowOrderId, releaseToSeller }) => {
  if (!contractAddress) throw new Error('Escrow contract address is not configured');
  if (!escrowOrderId) throw new Error('Escrow order ID is missing');
  const { signer } = await getSigner();
  const contract = new ethers.Contract(contractAddress, ESCROW_ABI, signer);
  const tx = await contract.resolveDispute(escrowOrderId, Boolean(releaseToSeller));
  const receipt = await tx.wait();
  return { txHash: receipt.hash };
};

/**
 * Read the escrow contract owner address (public on-chain data).
 */
export const getEscrowOwner = async ({ contractAddress }) => {
  const contract = getReadContract(contractAddress);
  return String(await contract.owner());
};
