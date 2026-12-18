/**
 * Phase 3 supply chain end-to-end integration test.
 *
 * Runs against a real isolated Hardhat node, a real isolated MongoDB instance,
 * the real Express API, and the compiled SupplyChain contract. Wallet actions
 * are signed by throwaway Hardhat accounts; the backend verifies every receipt,
 * contract address, sender, event and resulting on-chain state before writing.
 */
const { ethers } = require('ethers');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const { startStack, stopStack, TEST_JWT_SECRET } = require('./phase3Harness');
const User = require('../../models/User');
const Batch = require('../../models/Batch');
const BlockchainTransaction = require('../../models/BlockchainTransaction');

let stack;
let ctx;
let batchId;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
  get: (path, token) => request('GET', path, { token }),
  post: (path, body, token) => request('POST', path, { body, token }),
};

const signToken = (user) => jwt.sign({ id: user._id.toString() }, TEST_JWT_SECRET, { expiresIn: '1d' });

const supplyChainWith = (wallet) =>
  new ethers.Contract(stack.contractAddress, stack.supplyChainAbi, wallet);

const expectOk = (res, status, label) => {
  if (res.status !== status || !res.body?.success) {
    throw new Error(`${label} failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return res.body;
};

beforeAll(async () => {
  stack = await startStack();

  const users = await User.create([
    {
      name: 'Phase 3 Farmer',
      email: 'farmer.phase3@agrichain.test',
      password: 'FarmerPass123!',
      walletAddress: stack.farmerWallet.address,
      role: 'Farmer',
      organization: 'Green Valley Farm',
      isActive: true,
    },
    {
      name: 'Phase 3 Distributor',
      email: 'distributor.phase3@agrichain.test',
      password: 'DistributorPass123!',
      walletAddress: stack.distributorWallet.address,
      role: 'Distributor',
      organization: 'FreshLink Distribution',
      isActive: true,
    },
    {
      name: 'Phase 3 Transport',
      email: 'transport.phase3@agrichain.test',
      password: 'TransportPass123!',
      walletAddress: stack.transporterWallet.address,
      role: 'Transport',
      organization: 'AgriMove Logistics',
      isActive: true,
    },
    {
      name: 'Phase 3 Retailer',
      email: 'retailer.phase3@agrichain.test',
      password: 'RetailerPass123!',
      walletAddress: stack.retailerWallet.address,
      role: 'Retailer',
      organization: 'Harvest Retail Store',
      isActive: true,
    },
  ]);

  const byRole = Object.fromEntries(users.map((user) => [user.role, user]));

  ctx = {
    farmer: byRole.Farmer,
    distributor: byRole.Distributor,
    transport: byRole.Transport,
    retailer: byRole.Retailer,
    farmerToken: signToken(byRole.Farmer),
    distributorToken: signToken(byRole.Distributor),
    transportToken: signToken(byRole.Transport),
    retailerToken: signToken(byRole.Retailer),
  };

  // Give the backend blockchain service time to load the fresh contract ABI.
  await sleep(1500);
});

afterAll(async () => {
  await stopStack(stack);
});

describe('Phase 3 crop supply chain', () => {
  it('registers a farmer crop batch with a real signed transaction', async () => {
    batchId = `BATCH-P3-${Date.now()}`;
    const ipfsHash = 'QmPhase3IntegrationCropMetadataHash';
    const chain = supplyChainWith(stack.farmerWallet);

    const tx = await chain.createBatch(batchId, ipfsHash);
    const receipt = await tx.wait();

    const res = await api.post(
      '/api/supply-chain/batches',
      {
        batchId,
        productName: 'Phase 3 Integration Tomatoes',
        quantity: 250,
        unit: 'kg',
        price: 42,
        ipfsHash,
        harvestDate: '2026-12-01',
        origin: 'Nashik, Maharashtra',
        qualityGrade: 'A',
        description: 'Integration test crop batch',
        txHash: receipt.hash,
      },
      ctx.farmerToken
    );

    const body = expectOk(res, 201, 'Batch registration');
    expect(body.data.batch.batchId).toBe(batchId);
    expect(body.data.batch.blockchainStatus).toBe('confirmed');
    expect(body.data.batch.currentOwnerRole).toBe('Farmer');
    expect(body.data.batch.chainEvents).toHaveLength(1);
    expect(body.data.batch.chainEvents[0].txHash).toBe(receipt.hash);
    expect(body.data.verification.contractAddress.toLowerCase()).toBe(stack.contractAddress.toLowerCase());

    const dbBatch = await Batch.findOne({ batchId });
    expect(dbBatch.blockchainStatus).toBe('confirmed');
    expect(dbBatch.blockchain.registrationTxHash).toBe(receipt.hash);
    expect(dbBatch.status).toBe('Created');

    const audit = await BlockchainTransaction.findOne({ txHash: receipt.hash });
    expect(audit).toBeTruthy();
    expect(audit.status).toBe('Confirmed');
    expect(audit.isMock).toBe(false);
  });

  it('rejects duplicate registration, forged hashes and unauthorized actions', async () => {
    const duplicate = await api.post(
      '/api/supply-chain/batches',
      {
        batchId,
        productName: 'Duplicate',
        quantity: 1,
        unit: 'kg',
        ipfsHash: 'QmDuplicate',
        txHash: `0x${'1'.repeat(64)}`,
      },
      ctx.farmerToken
    );
    expect(duplicate.status).toBe(409);

    const forged = await api.post(
      `/api/supply-chain/batches/${batchId}/transfer`,
      {
        toWallet: stack.distributorWallet.address,
        updateMessage: 'Forged transaction',
        txHash: `0x${'2'.repeat(64)}`,
      },
      ctx.farmerToken
    );
    expect(forged.status).toBe(400);

    const forbidden = await api.post(
      `/api/supply-chain/batches/${batchId}/assign`,
      { txHash: `0x${'3'.repeat(64)}` },
      ctx.farmerToken
    );
    expect(forbidden.status).toBe(403);
  });

  it('transfers legal ownership from farmer to distributor', async () => {
    const chain = supplyChainWith(stack.farmerWallet);
    const updateMessage = 'Farmer dispatched tomatoes to distributor';
    const tx = await chain.transferBatch(
      batchId,
      stack.distributorWallet.address,
      updateMessage
    );
    const receipt = await tx.wait();

    const res = await api.post(
      `/api/supply-chain/batches/${batchId}/transfer`,
      {
        toWallet: stack.distributorWallet.address,
        updateMessage,
        txHash: receipt.hash,
      },
      ctx.farmerToken
    );

    const body = expectOk(res, 200, 'Ownership transfer');
    expect(body.data.batch.currentOwnerRole).toBe('Distributor');
    expect(body.data.batch.currentOwner._id).toBe(ctx.distributor._id.toString());
    expect(body.data.batch.status).toBe('Available');
    expect(body.data.batch.chainEvents).toHaveLength(2);
  });

  it('assigns a transporter and retailer while distributor retains ownership', async () => {
    const chain = supplyChainWith(stack.distributorWallet);
    const tx = await chain.assignShipment(
      batchId,
      stack.transporterWallet.address,
      stack.retailerWallet.address
    );
    const receipt = await tx.wait();

    const res = await api.post(
      `/api/supply-chain/batches/${batchId}/assign`,
      {
        transporterWallet: stack.transporterWallet.address,
        retailerWallet: stack.retailerWallet.address,
        vehicleNumber: 'MH15-PHASE3',
        driverName: 'Integration Driver',
        transportCompany: 'AgriMove Logistics',
        contactNumber: '9999999999',
        pickupLocation: 'Nashik packhouse',
        deliveryAddress: 'Harvest Retail Store, Pune',
        txHash: receipt.hash,
      },
      ctx.distributorToken
    );

    const body = expectOk(res, 200, 'Shipment assignment');
    expect(body.data.batch.currentOwnerRole).toBe('Distributor');
    expect(body.data.batch.status).toBe('Assigned to Transport');
    expect(body.data.batch.shipment.status).toBe('Assigned');
    expect(body.data.batch.shipment.transporter._id).toBe(ctx.transport._id.toString());
    expect(body.data.batch.shipment.recipient._id).toBe(ctx.retailer._id.toString());
    expect(body.data.batch.shipment.vehicleNumber).toBe('MH15-PHASE3');
  });

  it('moves the shipment through acceptance, pickup, transit and delivery', async () => {
    const chain = supplyChainWith(stack.transporterWallet);

    const acceptTx = await chain.acceptTransportAssignment(batchId);
    const acceptReceipt = await acceptTx.wait();
    const acceptRes = await api.post(
      `/api/supply-chain/batches/${batchId}/accept`,
      { txHash: acceptReceipt.hash },
      ctx.transportToken
    );
    expectOk(acceptRes, 200, 'Shipment acceptance');
    expect(acceptRes.body.data.batch.shipment.status).toBe('Accepted');

    const pickupTx = await chain.confirmPickup(batchId, 'Nashik packhouse');
    const pickupReceipt = await pickupTx.wait();
    const pickupRes = await api.post(
      `/api/supply-chain/batches/${batchId}/pickup`,
      { location: 'Nashik packhouse', txHash: pickupReceipt.hash },
      ctx.transportToken
    );
    expectOk(pickupRes, 200, 'Shipment pickup');
    expect(pickupRes.body.data.batch.status).toBe('In Transit');
    expect(pickupRes.body.data.batch.shipment.status).toBe('Picked Up');

    const statusTx = await chain.updateShipmentStatus(
      batchId,
      'In transit',
      'Sinnar highway'
    );
    const statusReceipt = await statusTx.wait();
    const statusRes = await api.post(
      `/api/supply-chain/batches/${batchId}/status`,
      {
        status: 'In transit',
        location: 'Sinnar highway',
        txHash: statusReceipt.hash,
      },
      ctx.transportToken
    );
    expectOk(statusRes, 200, 'Shipment status update');
    expect(statusRes.body.data.batch.shipment.currentLocation).toBe('Sinnar highway');

    const deliveryTx = await chain.confirmDelivery(batchId, 'Retail Store Manager');
    const deliveryReceipt = await deliveryTx.wait();
    const deliveryRes = await api.post(
      `/api/supply-chain/batches/${batchId}/deliver`,
      { recipientName: 'Retail Store Manager', txHash: deliveryReceipt.hash },
      ctx.transportToken
    );
    expectOk(deliveryRes, 200, 'Shipment delivery');
    expect(deliveryRes.body.data.batch.status).toBe('Delivered to Retailer');
    expect(deliveryRes.body.data.batch.shipment.status).toBe('Delivered');
    expect(deliveryRes.body.data.batch.currentOwnerRole).toBe('Distributor');
  });

  it('transfers ownership to the retailer only after receipt confirmation', async () => {
    const chain = supplyChainWith(stack.retailerWallet);
    const tx = await chain.confirmReceipt(batchId, 'Received in good condition');
    const receipt = await tx.wait();

    const res = await api.post(
      `/api/supply-chain/batches/${batchId}/receipt`,
      { notes: 'Received in good condition', txHash: receipt.hash },
      ctx.retailerToken
    );

    const body = expectOk(res, 200, 'Retailer receipt');
    expect(body.data.batch.currentOwnerRole).toBe('Retailer');
    expect(body.data.batch.currentOwner._id).toBe(ctx.retailer._id.toString());
    expect(body.data.batch.status).toBe('Accepted by Retailer');
    expect(body.data.batch.shipment.status).toBe('Received');

    const replay = await api.post(
      `/api/supply-chain/batches/${batchId}/receipt`,
      { notes: 'Replay', txHash: receipt.hash },
      ctx.retailerToken
    );
    expect(replay.status).toBe(409);

    const detail = await api.get(`/api/supply-chain/batches/${batchId}`, ctx.retailerToken);
    expectOk(detail, 200, 'Batch traceability detail');
    expect(detail.body.data.batch.chainEvents).toHaveLength(8);
    expect(detail.body.data.onChain.status).toBe(6);
    expect(detail.body.data.onChain.custody).toBe(4);
  });

  it('records quality evidence and exposes role-scoped lists and summaries', async () => {
    const qualityHash = 'QmPhase3RetailerQualityInspection';
    const chain = supplyChainWith(stack.retailerWallet);
    const tx = await chain.recordQuality(batchId, qualityHash);
    const receipt = await tx.wait();

    const qualityRes = await api.post(
      `/api/supply-chain/batches/${batchId}/quality`,
      { qualityHash, txHash: receipt.hash },
      ctx.retailerToken
    );
    expectOk(qualityRes, 200, 'Quality record');
    expect(qualityRes.body.data.batch.qualityRecords).toHaveLength(1);

    const farmerList = await api.get('/api/supply-chain/batches', ctx.farmerToken);
    expectOk(farmerList, 200, 'Farmer list');
    expect(farmerList.body.data.batches.map((batch) => batch.batchId)).toContain(batchId);

    const transportList = await api.get('/api/supply-chain/batches', ctx.transportToken);
    expectOk(transportList, 200, 'Transport list');
    expect(transportList.body.data.batches.map((batch) => batch.batchId)).toContain(batchId);

    const retailerList = await api.get('/api/supply-chain/batches', ctx.retailerToken);
    expectOk(retailerList, 200, 'Retailer list');
    expect(retailerList.body.data.batches.map((batch) => batch.batchId)).toContain(batchId);

    const summary = await api.get('/api/supply-chain/summary', ctx.retailerToken);
    expectOk(summary, 200, 'Retailer summary');
    expect(summary.body.data.received).toBeGreaterThanOrEqual(1);

    const participants = await api.get(
      '/api/supply-chain/participants?role=Transport',
      ctx.distributorToken
    );
    expectOk(participants, 200, 'Participant list');
    expect(participants.body.data.participants[0].walletAddress).toBe(
      stack.transporterWallet.address.toLowerCase()
    );

    const dbBatch = await Batch.findOne({ batchId });
    expect(dbBatch.currentOwnerRole).toBe('Retailer');
    expect(dbBatch.status).toBe('Accepted by Retailer');
    expect(dbBatch.chainEvents).toHaveLength(9);

    const confirmed = await BlockchainTransaction.countDocuments({
      entityRef: batchId,
      status: 'Confirmed',
      isMock: false,
    });
    expect(confirmed).toBe(9);

    const allConfirmed = await BlockchainTransaction.find({ entityRef: batchId });
    expect(allConfirmed.every((record) => record.isMock === false)).toBe(true);
    expect(allConfirmed.every((record) => record.contractAddress.toLowerCase() === stack.contractAddress.toLowerCase())).toBe(true);
  });
});
