#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const axios = require('axios');
const mongoose = require('mongoose');
const { ethers } = require('ethers');

const ROOT = path.join(__dirname, '..');
const RPC_URL = process.env.BLOCKCHAIN_RPC_URL || 'http://127.0.0.1:8545';
const API_BASE = process.env.PHASE4_API_BASE || 'http://127.0.0.1:5000/api';
const MONGO_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/supply-chain-phase4-runtime';
const ADMIN_EMAIL = process.env.PHASE4_ADMIN_EMAIL || 'phase4-admin@agrichain.local';
const ADMIN_PASSWORD = process.env.PHASE4_ADMIN_PASSWORD;
const USER_PASSWORD = 'password123';
const MNEMONIC = 'test test test test test test test test test test test junk';

const Batch = require('../backend/models/Batch');
const CropSale = require('../backend/models/CropSale');
const User = require('../backend/models/User');

const runTag = Date.now().toString(36);
const checks = [];
const evidence = {
  startedAt: new Date().toISOString(),
  runTag,
  rpcUrl: RPC_URL,
  apiBase: API_BASE,
  mongoDatabase: '',
  chainId: '',
  deployments: {},
  actors: {},
  actions: {},
  checks,
};

function record(name, passed, details = {}) {
  checks.push({ name, passed: Boolean(passed), details });
  if (!passed) {
    const error = new Error(`Check failed: ${name}`);
    error.details = details;
    throw error;
  }
  console.log(`PASS ${name}`);
}

function sameAddress(left, right) {
  return String(left).toLowerCase() === String(right).toLowerCase();
}

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));
}

async function sendAndWait(txPromise) {
  const tx = await txPromise;
  const receipt = await tx.wait();
  return {
    hash: receipt.hash,
    blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed.toString(),
  };
}

async function expectRevert(name, txFactory, expectedText) {
  let reverted = false;
  let message = '';
  try {
    const tx = await txFactory();
    await tx.wait();
  } catch (error) {
    reverted = true;
    message = error.shortMessage || error.message || String(error);
  }
  record(
    name,
    reverted && (!expectedText || message.toLowerCase().includes(expectedText.toLowerCase())),
    { reverted, message }
  );
}

function apiClient(token) {
  return async (method, requestPath, data) => {
    const response = await axios({
      method,
      url: `${API_BASE}${requestPath}`,
      data,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      validateStatus: () => true,
    });
    return { status: response.status, data: response.data };
  };
}

async function login(email, password) {
  const client = apiClient();
  const response = await client('post', '/auth/login', { email, password });
  if (response.status !== 200 || !response.data?.data?.token) {
    throw new Error(`Login failed for ${email}: HTTP ${response.status}`);
  }
  return {
    token: response.data.data.token,
    user: response.data.data.user,
  };
}

async function getChainSale(settlement, saleId) {
  const sale = await settlement.getSale(saleId);
  return {
    batchId: sale[0],
    seller: sale[1],
    buyer: sale[2],
    quantity: sale[3].toString(),
    amountWei: sale[4].toString(),
    status: Number(sale[5]),
    exists: sale[10],
  };
}

async function main() {
  if (!ADMIN_PASSWORD) {
    throw new Error('PHASE4_ADMIN_PASSWORD is required');
  }

  const supplyDeployment = readJson('blockchain/deployment.json');
  const settlementDeployment = readJson('blockchain/crop-sale-settlement-deployment.json');
  const supplyArtifact = readJson(
    'blockchain/artifacts/contracts/SupplyChain.sol/SupplyChain.json'
  );
  const settlementArtifact = readJson(
    'blockchain/artifacts/contracts/CropSaleSettlement.sol/CropSaleSettlement.json'
  );

  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const network = await provider.getNetwork();
  const chainId = network.chainId.toString();
  evidence.chainId = chainId;
  evidence.deployments = {
    supplyChain: supplyDeployment.address,
    settlement: settlementDeployment.address,
    settlementSupplyChain: settlementDeployment.supplyChainAddress,
    settlementBlockNumber: settlementDeployment.blockNumber,
  };

  record('RPC chain ID is 31337', chainId === '31337', { chainId });
  record(
    'Settlement deployment targets the same SupplyChain',
    sameAddress(settlementDeployment.supplyChainAddress, supplyDeployment.address),
    evidence.deployments
  );

  const supplyCode = await provider.getCode(supplyDeployment.address);
  const settlementCode = await provider.getCode(settlementDeployment.address);
  record('SupplyChain bytecode exists at deployment address', supplyCode !== '0x', {
    address: supplyDeployment.address,
    bytes: (supplyCode.length - 2) / 2,
  });
  record('Settlement bytecode exists at deployment address', settlementCode !== '0x', {
    address: settlementDeployment.address,
    bytes: (settlementCode.length - 2) / 2,
  });

  await mongoose.connect(MONGO_URI);
  const dbName = mongoose.connection.name;
  evidence.mongoDatabase = dbName;
  record('Runtime database is isolated from the existing database', dbName.includes('phase4-runtime'), {
    database: dbName,
  });

  const supplyChain = new ethers.Contract(
    supplyDeployment.address,
    supplyArtifact.abi,
    provider
  );
  const settlement = new ethers.Contract(
    settlementDeployment.address,
    settlementArtifact.abi,
    provider
  );

  const base = ethers.HDNodeWallet.fromSeed(
    ethers.Mnemonic.fromPhrase(MNEMONIC).computeSeed()
  );
  const wallet = (index) =>
    new ethers.NonceManager(
      base.derivePath(`m/44'/60'/0'/0/${index}`).connect(provider)
    );
  const adminSigner = wallet(0);
  const johnSigner = wallet(1);
  const dianaSigner = wallet(2);
  const tomSigner = wallet(3);
  const ritaSigner = wallet(4);

  const john = await User.findOne({ email: 'john@example.com' });
  const diana = await User.findOne({ email: 'diana@example.com' });
  const tom = await User.findOne({ email: 'tom@example.com' });
  const rita = await User.findOne({ email: 'rita@example.com' });
  const admin = await User.findOne({ email: ADMIN_EMAIL });

  record('John Farmer account exists', Boolean(john), { id: john?._id?.toString() });
  record('Diana Distributor account exists', Boolean(diana), { id: diana?._id?.toString() });
  record('Tom Transport account exists', Boolean(tom), { id: tom?._id?.toString() });
  record('Rita Retailer account exists', Boolean(rita), { id: rita?._id?.toString() });
  record('Phase 4 admin account exists', Boolean(admin), { id: admin?._id?.toString() });

  const actorWallets = {
    admin: await adminSigner.getAddress(),
    john: await johnSigner.getAddress(),
    diana: await dianaSigner.getAddress(),
    tom: await tomSigner.getAddress(),
    rita: await ritaSigner.getAddress(),
  };
  evidence.actors = {
    admin: { id: admin._id.toString(), wallet: actorWallets.admin, role: admin.role },
    john: { id: john._id.toString(), wallet: actorWallets.john, role: john.role },
    diana: { id: diana._id.toString(), wallet: actorWallets.diana, role: diana.role },
    tom: { id: tom._id.toString(), wallet: actorWallets.tom, role: tom.role },
    rita: { id: rita._id.toString(), wallet: actorWallets.rita, role: rita.role },
  };

  record('Admin database wallet matches contract owner wallet', sameAddress(admin.walletAddress, actorWallets.admin), {
    database: admin.walletAddress,
    signer: actorWallets.admin,
  });
  record('John database wallet matches farmer signer', sameAddress(john.walletAddress, actorWallets.john));
  record('Diana database wallet matches distributor signer', sameAddress(diana.walletAddress, actorWallets.diana));
  record('Tom database wallet matches transport signer', sameAddress(tom.walletAddress, actorWallets.tom));
  record('Rita database wallet matches retailer signer', sameAddress(rita.walletAddress, actorWallets.rita));

  const roleNumbers = {
    john: Number(await supplyChain.getRole(actorWallets.john)),
    diana: Number(await supplyChain.getRole(actorWallets.diana)),
    tom: Number(await supplyChain.getRole(actorWallets.tom)),
    rita: Number(await supplyChain.getRole(actorWallets.rita)),
  };
  record('On-chain roles match Phase 3 actors', roleNumbers.john === 1 && roleNumbers.diana === 2 && roleNumbers.tom === 3 && roleNumbers.rita === 4, roleNumbers);
  record('Admin signer owns the settlement contract', sameAddress(await settlement.owner(), actorWallets.admin), {
    owner: await settlement.owner(),
  });

  const johnLogin = await login('john@example.com', USER_PASSWORD);
  const dianaLogin = await login('diana@example.com', USER_PASSWORD);
  const tomLogin = await login('tom@example.com', USER_PASSWORD);
  const ritaLogin = await login('rita@example.com', USER_PASSWORD);
  const adminLogin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  const johnApi = apiClient(johnLogin.token);
  const dianaApi = apiClient(dianaLogin.token);
  const tomApi = apiClient(tomLogin.token);
  const ritaApi = apiClient(ritaLogin.token);
  const adminApi = apiClient(adminLogin.token);

  const config = await adminApi('get', '/crop-sales/config');
  record('Settlement config endpoint reports the deployed contract', config.status === 200 && sameAddress(config.data?.data?.address, settlementDeployment.address), {
    status: config.status,
    address: config.data?.data?.address,
    chainId: config.data?.data?.chainId,
    abiEntries: config.data?.data?.abi?.length,
  });

  async function createFarmerBatch(label, ownerUser, ownerRole, ownerWallet, status) {
    const batchId = `P4-${runTag}-${label}`;
    const ipfsHash = `QmPhase4${runTag}${label}`;
    const createTx = await sendAndWait(
      supplyChain.connect(johnSigner).createBatch(batchId, ipfsHash)
    );
    let transferTx = null;
    if (ownerUser._id.toString() !== john._id.toString()) {
      if (sameAddress(ownerWallet, actorWallets.diana)) {
        transferTx = await sendAndWait(
          supplyChain
            .connect(johnSigner)
            .transferBatch(batchId, actorWallets.diana, 'Phase 4 distributor batch readiness')
        );
      } else {
        throw new Error(`Unsupported batch owner ${ownerRole}`);
      }
    }
    const batch = await Batch.create({
      batchId,
      productName: `Phase 4 Runtime ${label}`,
      quantity: 100,
      price: 0.02,
      unit: 'kg',
      farmer: john._id,
      currentOwner: ownerUser._id,
      currentOwnerRole: ownerRole,
      ipfsHash,
      harvestDate: new Date(),
      origin: 'Phase 4 Runtime Farm',
      qualityGrade: 'A',
      status,
      blockchain: {
        contractAddress: supplyDeployment.address,
        chainId,
        registrationTxHash: createTx.hash,
        lastVerifiedAt: new Date(),
      },
      chainEvents: [
        {
          action: 'batch-created',
          eventName: 'BatchCreated',
          txHash: createTx.hash,
          blockNumber: createTx.blockNumber,
          actor: actorWallets.john,
          actorRole: 'Farmer',
          timestamp: new Date(),
        },
      ],
    });
    return { batchId, batch, ipfsHash, createTx, transferTx };
  }

  async function createCropSale({
    saleId,
    batchId,
    sellerSigner,
    sellerWallet,
    sellerApi,
    buyerUser,
    buyerWallet,
    quantity,
    amountWei,
    unitPrice,
  }) {
    const createTx = await sendAndWait(
      settlement
        .connect(sellerSigner)
        .createSale(saleId, batchId, buyerWallet, quantity, amountWei)
    );
    const body = {
      saleId,
      batchId,
      buyerId: buyerUser._id.toString(),
      quantity,
      unitPrice,
      amountWei: amountWei.toString(),
      txHash: createTx.hash,
    };
    const response = await sellerApi('post', '/crop-sales', body);
    record(`Crop sale ${saleId} was recorded after on-chain creation`, response.status === 201 && response.data?.data?.sale?.saleId === saleId, {
      status: response.status,
      message: response.data?.message,
      txHash: createTx.hash,
    });
    const duplicate = await sellerApi('post', '/crop-sales', body);
    record(`Crop sale ${saleId} duplicate create is idempotent`, duplicate.status === 200 && duplicate.data?.data?.sale?.saleId === saleId, {
      status: duplicate.status,
      message: duplicate.data?.message,
    });
    return { createTx, sale: response.data.data.sale };
  }

  async function lockPayment(saleId, buyerSigner, buyerApi, amountWei) {
    const lockTx = await sendAndWait(
      settlement.connect(buyerSigner).lockPayment(saleId, { value: amountWei })
    );
    const response = await buyerApi('post', `/crop-sales/${saleId}/confirm-lock`, {
      txHash: lockTx.hash,
    });
    record(`Payment lock ${saleId} was recorded`, response.status === 200 && response.data?.data?.sale?.status === 'Locked', {
      status: response.status,
      message: response.data?.message,
      txHash: lockTx.hash,
    });
    const duplicate = await buyerApi('post', `/crop-sales/${saleId}/confirm-lock`, {
      txHash: lockTx.hash,
    });
    record(`Payment lock ${saleId} duplicate confirmation is idempotent`, duplicate.status === 200, {
      status: duplicate.status,
      message: duplicate.data?.message,
    });
    return lockTx;
  }

  async function releasePayment(saleId, buyerSigner, buyerApi) {
    const releaseTx = await sendAndWait(
      settlement.connect(buyerSigner).releasePayment(saleId)
    );
    const response = await buyerApi('post', `/crop-sales/${saleId}/confirm-release`, {
      txHash: releaseTx.hash,
    });
    record(`Payment release ${saleId} was recorded`, response.status === 200 && response.data?.data?.sale?.status === 'Released', {
      status: response.status,
      message: response.data?.message,
      txHash: releaseTx.hash,
    });
    const duplicate = await buyerApi('post', `/crop-sales/${saleId}/confirm-release`, {
      txHash: releaseTx.hash,
    });
    record(`Payment release ${saleId} duplicate confirmation is idempotent`, duplicate.status === 200, {
      status: duplicate.status,
      message: duplicate.data?.message,
    });
    return releaseTx;
  }

  const amountWei = ethers.parseEther('0.01');
  const quantity = 10;
  const unitPrice = 0.001;

  const batchA = await createFarmerBatch('A', john, 'Farmer', actorWallets.john, 'Created');
  const saleA = `P4S-${runTag}-F2D-A`;
  const createA = await createCropSale({
    saleId: saleA,
    batchId: batchA.batchId,
    sellerSigner: johnSigner,
    sellerWallet: actorWallets.john,
    sellerApi: johnApi,
    buyerUser: diana,
    buyerWallet: actorWallets.diana,
    quantity,
    amountWei,
    unitPrice,
  });

  const unauthorizedCreate = await tomApi('post', '/crop-sales', {
    saleId: `P4S-${runTag}-DENIED`,
    batchId: batchA.batchId,
    buyerId: diana._id.toString(),
    quantity,
    unitPrice,
    amountWei: amountWei.toString(),
    txHash: createA.createTx.hash,
  });
  record('Transport cannot create a crop sale through the API', unauthorizedCreate.status === 403, {
    status: unauthorizedCreate.status,
    message: unauthorizedCreate.data?.message,
  });

  const unauthorizedLockRoute = await johnApi('post', `/crop-sales/${saleA}/confirm-lock`, {
    txHash: createA.createTx.hash,
  });
  record('Farmer cannot call the distributor/retailer lock endpoint', unauthorizedLockRoute.status === 403, {
    status: unauthorizedLockRoute.status,
    message: unauthorizedLockRoute.data?.message,
  });

  await expectRevert(
    'On-chain lock rejects a value that does not match the sale amount',
    () => settlement.connect(dianaSigner).lockPayment(saleA, { value: amountWei - 1n }),
    'Payment amount must match'
  );
  await dianaSigner.reset();

  const lockA = await lockPayment(saleA, dianaSigner, dianaApi, amountWei);

  await expectRevert(
    'On-chain release rejects a buyer who does not own the batch yet',
    () => settlement.connect(dianaSigner).releasePayment(saleA),
    'Buyer does not own the batch yet'
  );
  await dianaSigner.reset();

  const transferATx = await sendAndWait(
    supplyChain
      .connect(johnSigner)
      .transferBatch(batchA.batchId, actorWallets.diana, 'Phase 4 farmer to distributor')
  );
  await Batch.updateOne(
    { _id: batchA.batch._id },
    {
      $set: {
        currentOwner: diana._id,
        currentOwnerRole: 'Distributor',
        status: 'Available',
      },
      $push: {
        statusHistory: {
          status: 'Available',
          message: 'Phase 4 farmer to distributor transfer',
          blockchainHash: transferATx.hash,
          updatedBy: john._id,
          timestamp: new Date(),
        },
      },
    }
  );
  const chainAReady = await supplyChain.getBatchState(batchA.batchId);
  record('Farmer batch ownership moved to Diana before release', sameAddress(chainAReady[2], actorWallets.diana) && Number(chainAReady[0]) === 2, {
    status: Number(chainAReady[0]),
    currentOwner: chainAReady[2],
    transferTxHash: transferATx.hash,
  });
  await new Promise((resolve) => setTimeout(resolve, 500));

  const releaseA = await releasePayment(saleA, dianaSigner, dianaApi);
  const johnBeforeA = await provider.getBalance(actorWallets.john, releaseA.blockNumber - 1);
  const johnAfterA = await provider.getBalance(actorWallets.john, releaseA.blockNumber);
  record('Farmer received exactly the escrowed sale amount', johnAfterA - johnBeforeA === amountWei, {
    beforeWei: johnBeforeA.toString(),
    afterWei: johnAfterA.toString(),
    deltaWei: (johnAfterA - johnBeforeA).toString(),
    expectedWei: amountWei.toString(),
  });
  const chainSaleA = await getChainSale(settlement, saleA);
  record('On-chain farmer sale is Released with expected parties and amount', chainSaleA.status === 4 && sameAddress(chainSaleA.seller, actorWallets.john) && sameAddress(chainSaleA.buyer, actorWallets.diana) && chainSaleA.amountWei === amountWei.toString(), chainSaleA);

  const batchB = await createFarmerBatch('B', diana, 'Distributor', actorWallets.diana, 'Available');
  const saleB = `P4S-${runTag}-D2R-B`;
  const createB = await createCropSale({
    saleId: saleB,
    batchId: batchB.batchId,
    sellerSigner: dianaSigner,
    sellerWallet: actorWallets.diana,
    sellerApi: dianaApi,
    buyerUser: rita,
    buyerWallet: actorWallets.rita,
    quantity,
    amountWei,
    unitPrice,
  });
  record('Distributor sale uses the batch while Diana is the current owner', (await supplyChain.getBatchState(batchB.batchId))[2].toLowerCase() === actorWallets.diana.toLowerCase(), {
    currentOwner: (await supplyChain.getBatchState(batchB.batchId))[2],
  });

  await lockPayment(saleB, ritaSigner, ritaApi, amountWei);

  await expectRevert(
    'On-chain retailer release is blocked before receipt',
    () => settlement.connect(ritaSigner).releasePayment(saleB),
    'Buyer does not own the batch yet'
  );
  await ritaSigner.reset();

  const assignB = await sendAndWait(
    supplyChain
      .connect(dianaSigner)
      .assignShipment(batchB.batchId, actorWallets.tom, actorWallets.rita)
  );
  const acceptB = await sendAndWait(
    supplyChain.connect(tomSigner).acceptTransportAssignment(batchB.batchId)
  );
  const pickupB = await sendAndWait(
    supplyChain.connect(tomSigner).confirmPickup(batchB.batchId, 'Phase 4 farm gate')
  );
  const deliverB = await sendAndWait(
    supplyChain.connect(tomSigner).confirmDelivery(batchB.batchId, 'Rita Retailer')
  );
  const receiptB = await sendAndWait(
    supplyChain.connect(ritaSigner).confirmReceipt(batchB.batchId, 'Received for Phase 4 runtime')
  );
  const chainBReady = await supplyChain.getBatchState(batchB.batchId);
  record('Retailer receipt sets on-chain batch owner to Rita and status Received', sameAddress(chainBReady[2], actorWallets.rita) && Number(chainBReady[0]) === 6, {
    status: Number(chainBReady[0]),
    currentOwner: chainBReady[2],
    transactionHashes: {
      assign: assignB.hash,
      accept: acceptB.hash,
      pickup: pickupB.hash,
      deliver: deliverB.hash,
      receipt: receiptB.hash,
    },
  });
  await Batch.updateOne(
    { _id: batchB.batch._id },
    {
      $set: {
        currentOwner: rita._id,
        currentOwnerRole: 'Retailer',
        status: 'Received',
      },
      $push: {
        statusHistory: {
          status: 'Received',
          message: 'Phase 4 retailer receipt',
          blockchainHash: receiptB.hash,
          updatedBy: rita._id,
          timestamp: new Date(),
        },
      },
    }
  );

  await new Promise((resolve) => setTimeout(resolve, 500));
  const releaseB = await releasePayment(saleB, ritaSigner, ritaApi);
  const johnBeforeB = await provider.getBalance(actorWallets.john, releaseB.blockNumber - 1);
  const tomBeforeB = await provider.getBalance(actorWallets.tom, releaseB.blockNumber - 1);
  const dianaBeforeB = await provider.getBalance(actorWallets.diana, releaseB.blockNumber - 1);
  const dianaAfterB = await provider.getBalance(actorWallets.diana, releaseB.blockNumber);
  const johnAfterB = await provider.getBalance(actorWallets.john, releaseB.blockNumber);
  const tomAfterB = await provider.getBalance(actorWallets.tom, releaseB.blockNumber);
  record('Distributor received exactly the escrowed resale amount', dianaAfterB - dianaBeforeB === amountWei, {
    beforeWei: dianaBeforeB.toString(),
    afterWei: dianaAfterB.toString(),
    deltaWei: (dianaAfterB - dianaBeforeB).toString(),
    expectedWei: amountWei.toString(),
  });
  record('Farmer received no distributor resale revenue', johnAfterB - johnBeforeB === 0n, {
    deltaWei: (johnAfterB - johnBeforeB).toString(),
  });
  record('Transporter received no crop sale revenue', tomAfterB - tomBeforeB === 0n, {
    deltaWei: (tomAfterB - tomBeforeB).toString(),
  });
  const chainSaleB = await getChainSale(settlement, saleB);
  record('On-chain distributor sale is Released with retailer buyer', chainSaleB.status === 4 && sameAddress(chainSaleB.seller, actorWallets.diana) && sameAddress(chainSaleB.buyer, actorWallets.rita), chainSaleB);

  const batchC = await createFarmerBatch('C', john, 'Farmer', actorWallets.john, 'Created');
  const saleC = `P4S-${runTag}-CANCEL-C`;
  await createCropSale({
    saleId: saleC,
    batchId: batchC.batchId,
    sellerSigner: johnSigner,
    sellerWallet: actorWallets.john,
    sellerApi: johnApi,
    buyerUser: diana,
    buyerWallet: actorWallets.diana,
    quantity,
    amountWei,
    unitPrice,
  });
  const cancelTx = await sendAndWait(
    settlement.connect(johnSigner).cancelSale(saleC)
  );
  const cancelResponse = await johnApi('post', `/crop-sales/${saleC}/confirm-cancel`, {
    txHash: cancelTx.hash,
  });
  record('Unlocked farmer sale cancellation was recorded', cancelResponse.status === 200 && cancelResponse.data?.data?.sale?.status === 'Cancelled', {
    status: cancelResponse.status,
    message: cancelResponse.data?.message,
    txHash: cancelTx.hash,
  });

  const batchD = await createFarmerBatch('D', john, 'Farmer', actorWallets.john, 'Created');
  const saleD = `P4S-${runTag}-REFUND-D`;
  await createCropSale({
    saleId: saleD,
    batchId: batchD.batchId,
    sellerSigner: johnSigner,
    sellerWallet: actorWallets.john,
    sellerApi: johnApi,
    buyerUser: diana,
    buyerWallet: actorWallets.diana,
    quantity,
    amountWei,
    unitPrice,
  });
  await lockPayment(saleD, dianaSigner, dianaApi, amountWei);
  const refundTx = await sendAndWait(
    settlement.connect(adminSigner).refundBuyer(saleD)
  );
  const dianaBeforeD = await provider.getBalance(actorWallets.diana, refundTx.blockNumber - 1);
  const johnBeforeD = await provider.getBalance(actorWallets.john, refundTx.blockNumber - 1);
  const dianaAfterD = await provider.getBalance(actorWallets.diana, refundTx.blockNumber);
  const johnAfterD = await provider.getBalance(actorWallets.john, refundTx.blockNumber);
  const refundResponse = await adminApi('post', `/crop-sales/${saleD}/confirm-refund`, {
    txHash: refundTx.hash,
  });
  record('Admin refund was recorded and returned the escrow to the buyer', refundResponse.status === 200 && refundResponse.data?.data?.sale?.status === 'Refunded' && dianaAfterD - dianaBeforeD === amountWei, {
    status: refundResponse.status,
    message: refundResponse.data?.message,
    buyerDeltaWei: (dianaAfterD - dianaBeforeD).toString(),
    txHash: refundTx.hash,
  });
  record('Farmer balance is unchanged by a refund', johnAfterD - johnBeforeD === 0n, {
    deltaWei: (johnAfterD - johnBeforeD).toString(),
  });

  const batchE = await createFarmerBatch('E', john, 'Farmer', actorWallets.john, 'Created');
  const saleE = `P4S-${runTag}-DISPUTE-E`;
  await createCropSale({
    saleId: saleE,
    batchId: batchE.batchId,
    sellerSigner: johnSigner,
    sellerWallet: actorWallets.john,
    sellerApi: johnApi,
    buyerUser: diana,
    buyerWallet: actorWallets.diana,
    quantity,
    amountWei,
    unitPrice,
  });
  await lockPayment(saleE, dianaSigner, dianaApi, amountWei);
  const transferETx = await sendAndWait(
    supplyChain
      .connect(johnSigner)
      .transferBatch(batchE.batchId, actorWallets.diana, 'Phase 4 dispute release readiness')
  );
  await Batch.updateOne(
    { _id: batchE.batch._id },
    {
      $set: {
        currentOwner: diana._id,
        currentOwnerRole: 'Distributor',
        status: 'Available',
      },
      $push: {
        statusHistory: {
          status: 'Available',
          message: 'Phase 4 dispute release readiness',
          blockchainHash: transferETx.hash,
          updatedBy: john._id,
          timestamp: new Date(),
        },
      },
    }
  );
  const disputeTx = await sendAndWait(
    settlement.connect(dianaSigner).raiseDispute(saleE, 'Phase 4 runtime dispute')
  );
  const disputeResponse = await dianaApi('post', `/crop-sales/${saleE}/confirm-dispute`, {
    txHash: disputeTx.hash,
    reason: 'Phase 4 runtime dispute',
  });
  record('Locked sale dispute was recorded by the buyer', disputeResponse.status === 200 && disputeResponse.data?.data?.sale?.status === 'Disputed', {
    status: disputeResponse.status,
    message: disputeResponse.data?.message,
    txHash: disputeTx.hash,
  });
  const resolveTx = await sendAndWait(
    settlement
      .connect(adminSigner)
      .resolveDispute(saleE, true, 'Resolved to seller in Phase 4 runtime')
  );
  const johnBeforeE = await provider.getBalance(actorWallets.john, resolveTx.blockNumber - 1);
  const johnAfterE = await provider.getBalance(actorWallets.john, resolveTx.blockNumber);
  const resolveResponse = await adminApi('post', `/crop-sales/${saleE}/confirm-resolve`, {
    txHash: resolveTx.hash,
    releaseToSeller: true,
    notes: 'Resolved to seller in Phase 4 runtime',
  });
  record('Admin dispute resolution was recorded and paid the seller', resolveResponse.status === 200 && resolveResponse.data?.data?.sale?.status === 'Released' && resolveResponse.data?.data?.sale?.dispute?.resolution === 'ReleaseToSeller' && johnAfterE - johnBeforeE === amountWei, {
    status: resolveResponse.status,
    message: resolveResponse.data?.message,
    sellerDeltaWei: (johnAfterE - johnBeforeE).toString(),
    txHash: resolveTx.hash,
  });

  const finalSaleA = await CropSale.findOne({ saleId: saleA });
  const finalSaleB = await CropSale.findOne({ saleId: saleB });
  const finalSaleC = await CropSale.findOne({ saleId: saleC });
  const finalSaleD = await CropSale.findOne({ saleId: saleD });
  const finalSaleE = await CropSale.findOne({ saleId: saleE });
  record('Database records all five Phase 4 runtime sale outcomes', Boolean(finalSaleA && finalSaleB && finalSaleC && finalSaleD && finalSaleE), {
    statuses: {
      [saleA]: finalSaleA?.status,
      [saleB]: finalSaleB?.status,
      [saleC]: finalSaleC?.status,
      [saleD]: finalSaleD?.status,
      [saleE]: finalSaleE?.status,
    },
  });
  record('Database settlement tx hashes are stored for each verified action', Boolean(
    finalSaleA?.chain?.createTxHash && finalSaleA?.chain?.lockTxHash && finalSaleA?.chain?.releaseTxHash &&
    finalSaleB?.chain?.createTxHash && finalSaleB?.chain?.lockTxHash && finalSaleB?.chain?.releaseTxHash &&
    finalSaleC?.chain?.cancelTxHash &&
    finalSaleD?.chain?.refundTxHash &&
    finalSaleE?.chain?.disputeTxHash && finalSaleE?.chain?.resolveTxHash
  ), {
    [saleA]: finalSaleA?.chain,
    [saleB]: finalSaleB?.chain,
    [saleC]: finalSaleC?.chain,
    [saleD]: finalSaleD?.chain,
    [saleE]: finalSaleE?.chain,
  });

  const releasedFarmerSales = await CropSale.find({
    seller: john._id,
    status: 'Released',
    isMock: false,
    saleId: { $regex: runTag },
  }).lean();
  const farmerRevenueWei = releasedFarmerSales.reduce(
    (total, sale) => total + BigInt(sale.amountWei),
    0n
  );
  const expectedFarmerRevenueWei = amountWei * 2n;
  record('Farmer verified revenue includes only released farmer sales', farmerRevenueWei === expectedFarmerRevenueWei, {
    saleIds: releasedFarmerSales.map((sale) => sale.saleId),
    revenueWei: farmerRevenueWei.toString(),
    expectedWei: expectedFarmerRevenueWei.toString(),
  });
  record('Farmer verified revenue excludes the distributor resale, refund, and cancellation', !releasedFarmerSales.some((sale) => [saleB, saleC, saleD].includes(sale.saleId)), {
    releasedFarmerSaleIds: releasedFarmerSales.map((sale) => sale.saleId),
    excludedSaleIds: [saleB, saleC, saleD],
  });
  record('Distributor resale revenue is not attributed to the farmer', !releasedFarmerSales.some((sale) => sale.saleId === saleB) && finalSaleB?.status === 'Released' && String(finalSaleB.seller) === diana._id.toString(), {
    distributorSaleStatus: finalSaleB?.status,
    distributorSaleSeller: finalSaleB?.seller?.toString(),
  });

  const batchAFinal = await Batch.findById(batchA.batch._id);
  const batchBFinal = await Batch.findById(batchB.batch._id);
  record('Database batch ownership reflects the final on-chain custody', sameAddress(batchAFinal.currentOwner.toString(), diana._id.toString()) && batchAFinal.status === 'Available' && sameAddress(batchBFinal.currentOwner.toString(), rita._id.toString()) && batchBFinal.status === 'Received', {
    batchA: { owner: batchAFinal.currentOwner.toString(), status: batchAFinal.status },
    batchB: { owner: batchBFinal.currentOwner.toString(), status: batchBFinal.status },
  });

  evidence.actions = {
    saleA: {
      batchId: batchA.batchId,
      saleId: saleA,
      createTxHash: createA.createTx.hash,
      lockTxHash: lockA.hash,
      transferTxHash: transferATx.hash,
      releaseTxHash: releaseA.hash,
      finalStatus: finalSaleA?.status,
    },
    saleB: {
      batchId: batchB.batchId,
      saleId: saleB,
      createTxHash: createB.createTx.hash,
      assignTxHash: assignB.hash,
      acceptTxHash: acceptB.hash,
      pickupTxHash: pickupB.hash,
      deliverTxHash: deliverB.hash,
      receiptTxHash: receiptB.hash,
      releaseTxHash: releaseB.hash,
      finalStatus: finalSaleB?.status,
    },
    saleC: {
      batchId: batchC.batchId,
      saleId: saleC,
      cancelTxHash: cancelTx.hash,
      finalStatus: finalSaleC?.status,
    },
    saleD: {
      batchId: batchD.batchId,
      saleId: saleD,
      refundTxHash: refundTx.hash,
      finalStatus: finalSaleD?.status,
    },
    saleE: {
      batchId: batchE.batchId,
      saleId: saleE,
      disputeTxHash: disputeTx.hash,
      resolveTxHash: resolveTx.hash,
      finalStatus: finalSaleE?.status,
    },
    farmerRevenueWei: farmerRevenueWei.toString(),
  };
}

main()
  .then(async () => {
    evidence.completedAt = new Date().toISOString();
    evidence.passed = checks.every((check) => check.passed);
    const evidenceDir = path.join(ROOT, 'audit');
    const evidencePath = path.join(evidenceDir, 'phase4-runtime-evidence.json');
    fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2));
    console.log(`EVIDENCE ${evidencePath}`);
    console.log(`RESULT ${checks.length} checks passed`);
    await mongoose.disconnect();
    process.exit(0);
  })
  .catch(async (error) => {
    evidence.completedAt = new Date().toISOString();
    evidence.passed = false;
    evidence.error = error.message;
    evidence.failureDetails = error.details || null;
    try {
      const evidencePath = path.join(ROOT, 'audit', 'phase4-runtime-evidence.json');
      fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2));
      console.error(`EVIDENCE ${evidencePath}`);
    } catch (writeError) {
      console.error(`Evidence write failed: ${writeError.message}`);
    }
    console.error(`FAILED ${error.message}`);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
