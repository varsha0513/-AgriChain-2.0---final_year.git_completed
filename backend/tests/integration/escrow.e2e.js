/**
 * End-to-end integration tests for the marketplace escrow + dispute module.
 *
 * Exercises the real backend API, a real MongoDB (in-memory), and a real local
 * Ethereum node with a freshly deployed MarketplaceEscrow contract. Blockchain
 * transactions are signed programmatically with throwaway Hardhat test accounts
 * (standing in for MetaMask) so the backend's on-chain event verification runs
 * exactly as it would in production.
 *
 * Run with: npm run test:integration
 */
const { ethers } = require('ethers');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const { startStack, stopStack, DEFAULT_ESCROW_WEI, TEST_JWT_SECRET } = require('./harness');
const User = require('../../models/User');
const Product = require('../../models/Product');
const Order = require('../../models/Order');
const Payment = require('../../models/Payment');

const AMOUNT_WEI = DEFAULT_ESCROW_WEI; // 0.001 ETH
const AMOUNT_WEI_BN = BigInt(AMOUNT_WEI);

let stack;
let ctx;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const request = async (method, path, { body, token } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${stack.backendUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch (error) {
    json = null;
  }
  return { status: res.status, body: json };
};

const api = {
  get: (p, token) => request('GET', p, { token }),
  post: (p, body, token) => request('POST', p, { body, token }),
  patch: (p, body, token) => request('PATCH', p, { body, token }),
};

const signToken = (user) =>
  jwt.sign({ id: user._id.toString() }, TEST_JWT_SECRET, { expiresIn: '1d' });

const escrowWith = (wallet) =>
  new ethers.Contract(stack.escrowAddress, stack.escrowAbi, wallet);

async function expectRevert(txFactory) {
  try {
    const tx = await txFactory();
    await tx.wait();
  } catch (error) {
    return error;
  }
  throw new Error('Expected transaction to revert, but it succeeded');
}

const register = async (payload) => {
  const res = await api.post('/api/auth/register', payload);
  if (res.status !== 201 || !res.body?.success) {
    throw new Error(`Registration failed for ${payload.email}: ${JSON.stringify(res.body)}`);
  }
  return { user: res.body.data.user, token: res.body.data.token, password: payload.password };
};

const shippingAddress = {
  name: 'Test Buyer',
  phone: '9999999999',
  line1: '1 Test Street',
  city: 'Testville',
  state: 'TestState',
  pincode: '560001',
};

const placeOrder = async (buyerToken, quantity = 2) => {
  const res = await api.post(
    '/api/order',
    { productId: ctx.productId, quantity, shippingAddress, notes: 'integration order' },
    buyerToken
  );
  if (res.status !== 201 || !res.body?.success) {
    throw new Error(`Order creation failed: ${JSON.stringify(res.body)}`);
  }
  return res.body.data;
};

const getOrderApi = async (orderDbId) => {
  const res = await api.get(`/api/order/${orderDbId}`, ctx.adminToken);
  if (res.status !== 200 || !res.body?.success) {
    throw new Error(`Order fetch failed: ${JSON.stringify(res.body)}`);
  }
  return res.body.data;
};

const getPaymentApi = async (orderDbId) => {
  const res = await api.get(`/api/payment/order/${orderDbId}`, ctx.adminToken);
  if (res.status !== 200 || !res.body?.success) {
    throw new Error(`Payment fetch failed: ${JSON.stringify(res.body)}`);
  }
  return res.body.data;
};

/**
 * Place an order and lock its escrow on-chain + in the backend.
 * Returns { order } where order is the fresh backend order document.
 */
const createLockedOrder = async (buyer, quantity = 2) => {
  const created = await placeOrder(buyer.token, quantity);
  const orderDbId = created._id;

  const initRes = await api.post(
    `/api/payment/order/${orderDbId}/initiate`,
    { amountWei: AMOUNT_WEI },
    buyer.token
  );
  if (initRes.status !== 200 || !initRes.body?.success) {
    throw new Error(`Initiate failed: ${JSON.stringify(initRes.body)}`);
  }
  const { escrowOrderId, sellerWallet, contractAddress } = initRes.body.data;
  expect(contractAddress.toLowerCase()).toBe(stack.escrowAddress.toLowerCase());

  const escrowId = escrowOrderId;
  const lockTx = await escrowWith(buyer.wallet).createOrder(escrowId, sellerWallet, {
    value: AMOUNT_WEI_BN,
  });
  const lockReceipt = await lockTx.wait();

  const lockRes = await api.post(
    `/api/payment/order/${orderDbId}/lock`,
    { txHash: lockReceipt.hash, amountWei: AMOUNT_WEI },
    buyer.token
  );
  if (lockRes.status !== 200 || !lockRes.body?.success) {
    throw new Error(`Lock failed: ${JSON.stringify(lockRes.body)}`);
  }

  const order = await getOrderApi(orderDbId);
  expect(order.status).toBe('Payment Locked');
  expect(order.escrow.txHash).toBe(lockReceipt.hash);

  return { order, escrowId, lockTxHash: lockReceipt.hash };
};

const advanceToDelivered = async (orderDbId) => {
  const res = await api.patch(
    `/api/order/${orderDbId}/status`,
    { status: 'Delivered', message: 'Out for delivery (integration test)' },
    ctx.adminToken
  );
  if (res.status !== 200 || !res.body?.success) {
    throw new Error(`Advance status failed: ${JSON.stringify(res.body)}`);
  }
};

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

beforeAll(async () => {
  stack = await startStack();

  const [owner, buyerA, seller, attacker, buyerB, buyerC] = stack.wallets;

  // Admin (owner) - created directly in the isolated DB; no real secret stored.
  const adminUser = await User.create({
    name: 'Integration Admin',
    email: 'admin.integration@agrichain.test',
    password: 'AdminPass123!',
    walletAddress: owner.address,
    role: 'Admin',
    isActive: true,
  });

  const sellerReg = await register({
    name: 'Integration Seller',
    email: 'seller.integration@agrichain.test',
    password: 'SellerPass123!',
    walletAddress: seller.address,
    role: 'Seller',
  });
  // Mark the seller verified so they may list products (mirrors admin approval).
  await User.updateOne(
    { _id: sellerReg.user.id },
    { $set: { 'sellerProfile.verificationStatus': 'Verified' } }
  );

  const productRes = await api.post(
    '/api/product',
    {
      name: 'Integration Test Seeds',
      category: 'Seeds',
      description: 'Isolated integration product',
      price: 100,
      unit: 'kg',
      stock: 1000,
    },
    sellerReg.token
  );
  if (productRes.status !== 201 || !productRes.body?.success) {
    throw new Error(`Product creation failed: ${JSON.stringify(productRes.body)}`);
  }

  const buyerAReg = await register({
    name: 'Buyer A',
    email: 'buyer.a.integration@agrichain.test',
    password: 'BuyerPass123!',
    walletAddress: buyerA.address,
    role: 'Consumer',
  });
  const buyerBReg = await register({
    name: 'Buyer B',
    email: 'buyer.b.integration@agrichain.test',
    password: 'BuyerPass123!',
    walletAddress: buyerB.address,
    role: 'Consumer',
  });
  const buyerCReg = await register({
    name: 'Buyer C',
    email: 'buyer.c.integration@agrichain.test',
    password: 'BuyerPass123!',
    walletAddress: buyerC.address,
    role: 'Consumer',
  });
  const attackerReg = await register({
    name: 'Attacker',
    email: 'attacker.integration@agrichain.test',
    password: 'AttackerPass123!',
    walletAddress: attacker.address,
    role: 'Consumer',
  });

  ctx = {
    adminUser,
    adminToken: signToken(adminUser),
    seller: { ...sellerReg },
    attacker: { ...attackerReg, wallet: attacker },
    buyers: {
      a: { ...buyerAReg, wallet: buyerA },
      b: { ...buyerBReg, wallet: buyerB },
      c: { ...buyerCReg, wallet: buyerC },
    },
    productId: productRes.body.data.id,
    ownerWallet: owner,
  };
}, 300000);

afterAll(async () => {
  await stopStack(stack);
});

// ---------------------------------------------------------------------------
// Scenario A: successful purchase
// ---------------------------------------------------------------------------

describe('Scenario A: successful purchase (lock -> confirm -> release)', () => {
  it('locks escrow, confirms delivery, releases payment to seller, and records all hashes', async () => {
    const buyer = ctx.buyers.a;
    const { order, escrowId, lockTxHash } = await createLockedOrder(buyer, 3);
    const orderDbId = order._id;

    // Backend recorded a locked payment.
    let payment = await getPaymentApi(orderDbId);
    expect(payment.status).toBe('Locked');
    expect(payment.txHash).toBe(lockTxHash);
    expect(payment.amountWei).toBe(AMOUNT_WEI);

    // On-chain state is Locked (enum 1).
    const onchainLocked = await escrowWith(stack.provider).getOrder(escrowId);
    expect(Number(onchainLocked.status)).toBe(1);

    await advanceToDelivered(orderDbId);

    // Buyer confirms delivery on-chain then in the backend.
    const confirmTx = await escrowWith(buyer.wallet).confirmDelivery(escrowId);
    const confirmReceipt = await confirmTx.wait();
    const confirmRes = await api.post(
      `/api/order/${orderDbId}/confirm-delivery`,
      { receivedOk: true },
      buyer.token
    );
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.success).toBe(true);

    // Buyer releases escrow on-chain then records it.
    const sellerAddr = ctx.seller.user.walletAddress;
    const sellerBefore = await stack.provider.getBalance(sellerAddr);
    const releaseTx = await escrowWith(buyer.wallet).releasePayment(escrowId);
    const releaseReceipt = await releaseTx.wait();
    const releaseRes = await api.post(
      `/api/payment/order/${orderDbId}/release`,
      { txHash: releaseReceipt.hash },
      buyer.token
    );
    expect(releaseRes.status).toBe(200);
    expect(releaseRes.body.success).toBe(true);
    const sellerAfter = await stack.provider.getBalance(sellerAddr);

    // Seller received exactly the escrowed amount.
    expect(sellerAfter - sellerBefore).toBe(AMOUNT_WEI_BN);

    // Final backend state.
    const finalOrder = await getOrderApi(orderDbId);
    expect(finalOrder.status).toBe('Completed');
    expect(finalOrder.escrow.releaseTxHash).toBe(releaseReceipt.hash);

    payment = await getPaymentApi(orderDbId);
    expect(payment.status).toBe('Released');
    expect(payment.releaseTxHash).toBe(releaseReceipt.hash);

    // Final on-chain state is Released (enum 3).
    const onchainReleased = await escrowWith(stack.provider).getOrder(escrowId);
    expect(Number(onchainReleased.status)).toBe(3);

    // Sanity: confirm tx hash is well-formed and distinct.
    expect(confirmReceipt.hash).toMatch(/^0x[a-fA-F0-9]{64}$/);
    expect(confirmReceipt.hash).not.toBe(lockTxHash);
  });
});

// ---------------------------------------------------------------------------
// Scenario B: buyer dispute and refund
// ---------------------------------------------------------------------------

describe('Scenario B: buyer dispute and refund', () => {
  it('records the dispute on-chain + in backend, refunds the buyer, and blocks duplicates', async () => {
    const buyer = ctx.buyers.b;
    const { order, escrowId } = await createLockedOrder(buyer, 2);
    const orderDbId = order._id;
    await advanceToDelivered(orderDbId);

    // Buyer raises the dispute on-chain, then reports it to the backend.
    const reason = 'Seeds were damaged on arrival';
    const disputeTx = await escrowWith(buyer.wallet).raiseDispute(escrowId, reason);
    const disputeReceipt = await disputeTx.wait();
    const disputeRes = await api.post(
      `/api/order/${orderDbId}/confirm-delivery`,
      { receivedOk: false, notes: reason, disputeTxHash: disputeReceipt.hash },
      buyer.token
    );
    expect(disputeRes.status).toBe(200);
    expect(disputeRes.body.success).toBe(true);

    // Both blockchain and backend record the dispute.
    const onchainDisputed = await escrowWith(stack.provider).getOrder(escrowId);
    expect(Number(onchainDisputed.status)).toBe(4); // Disputed
    const disputedOrder = await getOrderApi(orderDbId);
    expect(disputedOrder.status).toBe('Disputed');
    expect(disputedOrder.dispute.isOpen).toBe(true);
    expect(disputedOrder.dispute.disputeTxHash).toBe(disputeReceipt.hash);
    expect(disputedOrder.dispute.reason).toBe(reason);

    // Admin resolves with a full refund to the buyer.
    const buyerAddr = buyer.wallet.address;
    const buyerBefore = await stack.provider.getBalance(buyerAddr);
    const resolveTx = await escrowWith(ctx.ownerWallet).resolveDispute(escrowId, false);
    const resolveReceipt = await resolveTx.wait();
    const resolveRes = await api.post(
      `/api/order/${orderDbId}/resolve-dispute`,
      { resolution: 'refund', txHash: resolveReceipt.hash, notes: 'Refunded after review' },
      ctx.adminToken
    );
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.success).toBe(true);
    const buyerAfter = await stack.provider.getBalance(buyerAddr);

    // Buyer received the refund (admin paid gas for the resolution tx).
    expect(buyerAfter - buyerBefore).toBe(AMOUNT_WEI_BN);

    // The on-chain event was the DisputeResolved event.
    const parsedLogs = resolveReceipt.logs
      .map((log) => {
        try {
          return escrowWith(ctx.ownerWallet).interface.parseLog(log);
        } catch (error) {
          return null;
        }
      })
      .filter(Boolean);
    expect(parsedLogs.some((l) => l.name === 'DisputeResolved')).toBe(true);

    // Final backend state.
    const finalOrder = await getOrderApi(orderDbId);
    expect(finalOrder.status).toBe('Refunded');
    expect(finalOrder.dispute.isOpen).toBe(false);
    expect(finalOrder.dispute.resolution).toBe('Refunded');
    expect(finalOrder.escrow.refundTxHash).toBe(resolveReceipt.hash);

    const payment = await getPaymentApi(orderDbId);
    expect(payment.status).toBe('Refunded');
    expect(payment.refundTxHash).toBe(resolveReceipt.hash);

    // On-chain final state is Refunded (enum 5).
    const onchainRefunded = await escrowWith(stack.provider).getOrder(escrowId);
    expect(Number(onchainRefunded.status)).toBe(5);

    // Duplicate 1: backend rejects a second resolution (order no longer Disputed).
    const dupRes = await api.post(
      `/api/order/${orderDbId}/resolve-dispute`,
      { resolution: 'refund', txHash: resolveReceipt.hash },
      ctx.adminToken
    );
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.success).toBe(false);

    // Duplicate 2: contract rejects a second on-chain resolution.
    await expectRevert(() => escrowWith(ctx.ownerWallet).resolveDispute(escrowId, true));

    // State is unchanged after the duplicate attempts.
    const afterDupPayment = await getPaymentApi(orderDbId);
    expect(afterDupPayment.status).toBe('Refunded');
  });
});

// ---------------------------------------------------------------------------
// Scenario C: buyer dispute and seller payment
// ---------------------------------------------------------------------------

describe('Scenario C: buyer dispute resolved in favour of the seller', () => {
  it('releases the escrow to the seller and completes the order', async () => {
    const buyer = ctx.buyers.c;
    const { order, escrowId } = await createLockedOrder(buyer, 1);
    const orderDbId = order._id;
    await advanceToDelivered(orderDbId);

    const disputeTx = await escrowWith(buyer.wallet).raiseDispute(escrowId, 'Buyer claim (later rejected)');
    const disputeReceipt = await disputeTx.wait();
    const disputeRes = await api.post(
      `/api/order/${orderDbId}/confirm-delivery`,
      { receivedOk: false, notes: 'Buyer claim (later rejected)', disputeTxHash: disputeReceipt.hash },
      buyer.token
    );
    expect(disputeRes.body.success).toBe(true);

    const sellerAddr = ctx.seller.user.walletAddress;
    const sellerBefore = await stack.provider.getBalance(sellerAddr);
    const resolveTx = await escrowWith(ctx.ownerWallet).resolveDispute(escrowId, true);
    const resolveReceipt = await resolveTx.wait();
    const resolveRes = await api.post(
      `/api/order/${orderDbId}/resolve-dispute`,
      { resolution: 'release', txHash: resolveReceipt.hash, notes: 'Claim rejected; paying seller' },
      ctx.adminToken
    );
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.success).toBe(true);
    const sellerAfter = await stack.provider.getBalance(sellerAddr);

    expect(sellerAfter - sellerBefore).toBe(AMOUNT_WEI_BN);

    const finalOrder = await getOrderApi(orderDbId);
    expect(finalOrder.status).toBe('Completed');
    expect(finalOrder.dispute.isOpen).toBe(false);
    expect(finalOrder.dispute.resolution).toBe('ReleasedToSeller');
    expect(finalOrder.escrow.releaseTxHash).toBe(resolveReceipt.hash);

    const payment = await getPaymentApi(orderDbId);
    expect(payment.status).toBe('Released');
    expect(payment.releaseTxHash).toBe(resolveReceipt.hash);

    const onchainReleased = await escrowWith(stack.provider).getOrder(escrowId);
    expect(Number(onchainReleased.status)).toBe(3); // Released
  });
});

// ---------------------------------------------------------------------------
// Scenario D: security and failure cases
// ---------------------------------------------------------------------------

describe('Scenario D: security and failure cases', () => {
  it('rejects unauthorized dispute resolution (API role + on-chain owner check)', async () => {
    const buyer = ctx.buyers.a;
    const { order, escrowId } = await createLockedOrder(buyer, 1);
    const orderDbId = order._id;
    await advanceToDelivered(orderDbId);

    const dTx = await escrowWith(buyer.wallet).raiseDispute(escrowId, 'Security test dispute');
    const dReceipt = await dTx.wait();
    await api.post(
      `/api/order/${orderDbId}/confirm-delivery`,
      { receivedOk: false, notes: 'Security test dispute', disputeTxHash: dReceipt.hash },
      buyer.token
    );

    // API: non-admins cannot resolve.
    const buyerAttempt = await api.post(
      `/api/order/${orderDbId}/resolve-dispute`,
      { resolution: 'refund', txHash: dReceipt.hash },
      buyer.token
    );
    expect(buyerAttempt.status).toBe(403);
    const attackerAttempt = await api.post(
      `/api/order/${orderDbId}/resolve-dispute`,
      { resolution: 'refund', txHash: dReceipt.hash },
      ctx.attacker.token
    );
    expect(attackerAttempt.status).toBe(403);

    // On-chain: non-owner cannot resolve.
    await expectRevert(() =>
      escrowWith(ctx.attacker.wallet).resolveDispute(escrowId, false)
    );

    // Order remains disputed and unresolved.
    const stillDisputed = await getOrderApi(orderDbId);
    expect(stillDisputed.status).toBe('Disputed');

    // Cleanup: owner resolves so later scenarios are unaffected.
    const okTx = await escrowWith(ctx.ownerWallet).resolveDispute(escrowId, false);
    const okReceipt = await okTx.wait();
    await api.post(
      `/api/order/${orderDbId}/resolve-dispute`,
      { resolution: 'refund', txHash: okReceipt.hash },
      ctx.adminToken
    );
  });

  it("rejects a buyer disputing another buyer's order", async () => {
    const buyer = ctx.buyers.a;
    const { order, escrowId } = await createLockedOrder(buyer, 1);
    const orderDbId = order._id;
    await advanceToDelivered(orderDbId);

    // On-chain: attacker is not the buyer of this escrow order.
    await expectRevert(() =>
      escrowWith(ctx.attacker.wallet).raiseDispute(escrowId, 'not my order')
    );

    // Backend: a non-buyer cannot report an issue on this order.
    const fakeHash = '0x' + '11'.repeat(32);
    const res = await api.post(
      `/api/order/${orderDbId}/confirm-delivery`,
      { receivedOk: false, notes: 'not my order', disputeTxHash: fakeHash },
      ctx.attacker.token
    );
    expect(res.status).toBe(403);

    const orderStillOk = await getOrderApi(orderDbId);
    expect(orderStillOk.status).not.toBe('Disputed');
  });

  it('rejects duplicate payment releases (backend + on-chain)', async () => {
    const buyer = ctx.buyers.b;
    const { order, escrowId } = await createLockedOrder(buyer, 1);
    const orderDbId = order._id;
    await advanceToDelivered(orderDbId);

    await escrowWith(buyer.wallet).confirmDelivery(escrowId);
    await api.post(`/api/order/${orderDbId}/confirm-delivery`, { receivedOk: true }, buyer.token);

    const releaseTx = await escrowWith(buyer.wallet).releasePayment(escrowId);
    const releaseReceipt = await releaseTx.wait();
    const firstRelease = await api.post(
      `/api/payment/order/${orderDbId}/release`,
      { txHash: releaseReceipt.hash },
      buyer.token
    );
    expect(firstRelease.status).toBe(200);

    // Second on-chain release reverts.
    await expectRevert(() => escrowWith(buyer.wallet).releasePayment(escrowId));

    // Second backend release is rejected and does not double-pay.
    const secondRelease = await api.post(
      `/api/payment/order/${orderDbId}/release`,
      { txHash: releaseReceipt.hash },
      buyer.token
    );
    expect(secondRelease.status).toBeGreaterThanOrEqual(400);

    const payment = await getPaymentApi(orderDbId);
    expect(payment.status).toBe('Released');
    expect(payment.releaseTxHash).toBe(releaseReceipt.hash);
  });

  it('rejects invalid order IDs and incorrect escrow states', async () => {
    const buyer = ctx.buyers.a;
    const bogusId = new mongoose.Types.ObjectId().toString(); // valid ObjectId shape, nonexistent

    const initiate404 = await api.post(
      `/api/payment/order/${bogusId}/initiate`,
      { amountWei: AMOUNT_WEI },
      buyer.token
    );
    expect(initiate404.status).toBe(404);

    const lock404 = await api.post(
      `/api/payment/order/${bogusId}/lock`,
      { txHash: '0x' + '22'.repeat(32), amountWei: AMOUNT_WEI },
      buyer.token
    );
    expect(lock404.status).toBe(404);

    const confirm404 = await api.post(
      `/api/order/${bogusId}/confirm-delivery`,
      { receivedOk: true },
      buyer.token
    );
    expect(confirm404.status).toBe(404);

    // On-chain: unknown order ID reverts.
    await expectRevert(() => escrowWith(stack.provider).getOrder('ORD-DOES-NOT-EXIST'));

    // Incorrect state: release before delivery confirmation is rejected.
    const { order, escrowId } = await createLockedOrder(buyer, 1);
    const orderDbId = order._id;

    const prematureRelease = await api.post(
      `/api/payment/order/${orderDbId}/release`,
      { txHash: '0x' + '33'.repeat(32) },
      buyer.token
    );
    expect(prematureRelease.status).toBe(400);

    // On-chain: releasePayment before confirmDelivery reverts.
    await expectRevert(() => escrowWith(buyer.wallet).releasePayment(escrowId));

    // On-chain: confirmDelivery by a non-buyer reverts.
    await expectRevert(() => escrowWith(ctx.attacker.wallet).confirmDelivery(escrowId));

    // On-chain: refunding an order that is not disputed reverts.
    await expectRevert(() => escrowWith(ctx.ownerWallet).refund(escrowId));
  });

  it('enforces forward-only seller status transitions', async () => {
    const buyer = ctx.buyers.a;
    const { order } = await createLockedOrder(buyer, 1);
    const orderDbId = order._id;

    // Valid: the seller accepts a paid order.
    const accept = await api.patch(
      `/api/order/${orderDbId}/status`,
      { status: 'Confirmed' },
      ctx.seller.token
    );
    expect(accept.status).toBe(200);

    // Invalid: cannot skip ahead or jump to an unrelated status.
    const skip = await api.patch(
      `/api/order/${orderDbId}/status`,
      { status: 'Delivered' },
      ctx.seller.token
    );
    expect(skip.status).toBe(400);

    const bogus = await api.patch(
      `/api/order/${orderDbId}/status`,
      { status: 'Cancelled' },
      ctx.seller.token
    );
    expect(bogus.status).toBe(400);

    // Valid: forward progression.
    const ship = await api.patch(
      `/api/order/${orderDbId}/status`,
      { status: 'Shipped' },
      ctx.seller.token
    );
    expect(ship.status).toBe(200);

    // Invalid: backwards transition from a later state (the previously
    // unvalidated gap).
    const back = await api.patch(
      `/api/order/${orderDbId}/status`,
      { status: 'Confirmed' },
      ctx.seller.token
    );
    expect(back.status).toBe(400);

    const finalOrder = await getOrderApi(orderDbId);
    expect(finalOrder.status).toBe('Shipped');
  });

  it('does not mark a payment completed when the blockchain transaction failed/reverted', async () => {
    const buyer = ctx.buyers.c;
    const created = await placeOrder(buyer.token, 1);
    const orderDbId = created._id;

    // Build a transaction that is guaranteed to revert: creating an order with
    // an ID that already exists.
    const existing = await createLockedOrder(ctx.buyers.a, 1);
    // Explicit gasLimit so the (reverting) transaction is actually broadcast and
    // mined with status 0 rather than failing during gas estimation. The
    // integration Hardhat node is configured to mine failed txs, so we get a
    // real reverted tx hash to feed to the backend.
    const dupTx = await escrowWith(buyer.wallet).createOrder(
      existing.escrowId,
      ctx.seller.user.walletAddress,
      { value: AMOUNT_WEI_BN, gasLimit: 300000 }
    );
    // ethers' tx.wait() throws on a failed receipt, so read it directly.
    const dupReceipt = await stack.provider.getTransactionReceipt(dupTx.hash);
    expect(dupReceipt.status).toBe(0); // mined but reverted on-chain

    // Submitting the reverted hash must be rejected and leave the DB untouched.
    const lockWithReverted = await api.post(
      `/api/payment/order/${orderDbId}/lock`,
      { txHash: dupTx.hash, amountWei: AMOUNT_WEI },
      buyer.token
    );
    expect(lockWithReverted.status).toBe(400);
    expect(String(lockWithReverted.body.message)).toMatch(/reverted/i);

    const freshOrder = await getOrderApi(orderDbId);
    expect(freshOrder.status).toBe('Pending');

    const paymentDoc = await Payment.findOne({ order: orderDbId });
    expect(paymentDoc).toBeNull();
  });

  it('rejects resolution evidence that does not match the requested decision', async () => {
    const buyer = ctx.buyers.a;
    const { order, escrowId } = await createLockedOrder(buyer, 1);
    const orderDbId = order._id;
    await advanceToDelivered(orderDbId);

    const dTx = await escrowWith(buyer.wallet).raiseDispute(escrowId, 'Mismatch test');
    const dReceipt = await dTx.wait();
    await api.post(
      `/api/order/${orderDbId}/confirm-delivery`,
      { receivedOk: false, notes: 'Mismatch test', disputeTxHash: dReceipt.hash },
      buyer.token
    );

    // Owner releases to seller on-chain...
    const resolveTx = await escrowWith(ctx.ownerWallet).resolveDispute(escrowId, true);
    const resolveReceipt = await resolveTx.wait();

    // ...but the backend is asked to record a refund. It must reject the mismatch.
    const mismatch = await api.post(
      `/api/order/${orderDbId}/resolve-dispute`,
      { resolution: 'refund', txHash: resolveReceipt.hash },
      ctx.adminToken
    );
    expect(mismatch.status).toBe(400);
    expect(String(mismatch.body.message)).toMatch(/match the requested decision/i);

    // DB is untouched (no false completion from mismatched evidence).
    const untouchedOrder = await getOrderApi(orderDbId);
    expect(untouchedOrder.status).toBe('Disputed');
    const untouchedPayment = await getPaymentApi(orderDbId);
    expect(untouchedPayment.status).toBe('Locked');

    // Reconciliation path: the already-mined resolution tx can be recorded
    // later by re-submitting it with the correct decision.
    const reconcile = await api.post(
      `/api/order/${orderDbId}/resolve-dispute`,
      { resolution: 'release', txHash: resolveReceipt.hash, notes: 'Recorded after mismatch' },
      ctx.adminToken
    );
    expect(reconcile.status).toBe(200);
    const reconciledOrder = await getOrderApi(orderDbId);
    expect(reconciledOrder.status).toBe('Completed');
    expect(reconciledOrder.escrow.releaseTxHash).toBe(resolveReceipt.hash);
  });

  it('rejects non-resolution transactions as resolution evidence', async () => {
    const buyer = ctx.buyers.b;
    const { order, escrowId, lockTxHash } = await createLockedOrder(buyer, 1);
    const orderDbId = order._id;
    await advanceToDelivered(orderDbId);

    const dTx = await escrowWith(buyer.wallet).raiseDispute(escrowId, 'Wrong evidence test');
    const dReceipt = await dTx.wait();
    await api.post(
      `/api/order/${orderDbId}/confirm-delivery`,
      { receivedOk: false, notes: 'Wrong evidence test', disputeTxHash: dReceipt.hash },
      buyer.token
    );

    // The lock transaction contains an OrderCreated event, not DisputeResolved.
    const wrongEvidence = await api.post(
      `/api/order/${orderDbId}/resolve-dispute`,
      { resolution: 'refund', txHash: lockTxHash },
      ctx.adminToken
    );
    expect(wrongEvidence.status).toBe(400);
    expect(String(wrongEvidence.body.message)).toMatch(/DisputeResolved event not found/i);

    const untouchedOrder = await getOrderApi(orderDbId);
    expect(untouchedOrder.status).toBe('Disputed');
    const untouchedPayment = await getPaymentApi(orderDbId);
    expect(untouchedPayment.status).toBe('Locked');
  });

  it('exposes the escrow config with owner = deployer and requires auth', async () => {
    const unauth = await request('GET', '/api/payment/escrow/config', {});
    expect(unauth.status).toBe(401);

    const res = await api.get('/api/payment/escrow/config', ctx.adminToken);
    expect(res.status).toBe(200);
    expect(res.body.data.configured).toBe(true);
    expect(res.body.data.address.toLowerCase()).toBe(stack.escrowAddress.toLowerCase());
    expect(res.body.data.owner.toLowerCase()).toBe(ctx.ownerWallet.address.toLowerCase());
  });
});
