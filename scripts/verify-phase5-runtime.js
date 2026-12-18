const fs = require('fs');
const path = require('path');
const axios = require('axios');
const mongoose = require('mongoose');
const { ethers } = require('ethers');

const ROOT = path.resolve(__dirname, '..');
const RPC_URL = process.env.RPC_URL || 'http://127.0.0.1:8545';
const API_BASE = process.env.API_BASE || 'http://127.0.0.1:5000/api';
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/supply-chain';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'phase5.admin@agrichain.local';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD) {
  throw new Error('ADMIN_PASSWORD is required; set it securely in the environment. Do not commit credentials.');
}
const MNEMONIC =
  process.env.HARDHAT_MNEMONIC ||
  'test test test test test test test test test test test junk';

const User = require(path.join(ROOT, 'backend/models/User'));
const Batch = require(path.join(ROOT, 'backend/models/Batch'));
const CropSale = require(path.join(ROOT, 'backend/models/CropSale'));
const BlockchainTransaction = require(path.join(ROOT, 'backend/models/BlockchainTransaction'));
const Loan = require(path.join(ROOT, 'backend/models/Loan'));
const LoanInstallment = require(path.join(ROOT, 'backend/models/LoanInstallment'));
const FinanceAuditLog = require(path.join(ROOT, 'backend/models/FinanceAuditLog'));

const readJson = (relativePath) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));

const runTag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const startedAt = new Date();
const checks = [];
const workflow = { transactions: {} };
let fatalError = null;

const sanitize = (value) =>
  JSON.parse(
    JSON.stringify(value, (_key, item) =>
      typeof item === 'bigint' ? item.toString() : item
    )
  );

const check = (id, description, passed, details = {}) => {
  checks.push({
    id,
    description,
    passed: Boolean(passed),
    details: sanitize(details),
  });
  return Boolean(passed);
};

const must = (condition, message) => {
  if (!condition) throw new Error(message);
};

const http = axios.create({
  baseURL: API_BASE,
  timeout: 60000,
  validateStatus: () => true,
});

const headersFor = (token) =>
  token ? { Authorization: `Bearer ${token}` } : undefined;

const request = (method, url, { token, data, responseType } = {}) =>
  http.request({ method, url, data, responseType, headers: headersFor(token) });

const dataOf = (response) => response.data && response.data.data;

const expectStatus = async (id, description, requestPromise, expected) => {
  const response = await requestPromise;
  const accepted = Array.isArray(expected) ? expected : [expected];
  const passed = accepted.includes(response.status);
  check(id, description, passed, {
    status: response.status,
    expected: accepted,
    message: response.data && response.data.message,
  });
  must(
    passed,
    `${id} failed: expected HTTP ${accepted.join('/')} but received ${
      response.status
    }${response.data && response.data.message ? ` - ${response.data.message}` : ''}`
  );
  return response;
};

const expectFailure = async (id, description, requestPromise, statuses) => {
  const response = await requestPromise;
  const passed =
    response.status >= 400 && (!statuses || statuses.includes(response.status));
  check(id, description, passed, {
    status: response.status,
    message: response.data && response.data.message,
  });
  return response;
};

const txHashOf = (receipt) => receipt.hash || receipt.transactionHash;

const waitForHealth = async () => {
  const deadline = Date.now() + 60000;
  let lastStatus = 0;
  while (Date.now() < deadline) {
    try {
      const response = await request('get', '/health');
      lastStatus = response.status;
      if (response.status === 200) return response;
    } catch (_error) {
      lastStatus = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`Backend health check did not become ready (last ${lastStatus})`);
};

const registerStandardUser = async ({ name, email, password, wallet, role, org }) => {
  const response = await expectStatus(
    `auth.register.${role.toLowerCase()}`,
    `Register runtime ${role.toLowerCase()} account`,
    request('post', '/auth/register', {
      data: { name, email, password, walletAddress: wallet, role, organization: org },
    }),
    201
  );
  const data = dataOf(response);
  return { id: data.user.id, email, password, wallet, token: data.token, role, name };
};

const registerFinancier = async ({ name, email, password, wallet, organizationName }) => {
  const response = await expectStatus(
    'finance.register.financier',
    `Register financier ${organizationName}`,
    request('post', '/finance/auth/register', {
      data: {
        name,
        email,
        password,
        walletAddress: wallet,
        organizationName,
        registrationNumber: `REG-${runTag}-${name.replace(/\s+/g, '')}`,
        licenseNumber: `LIC-${runTag}-${name.replace(/\s+/g, '')}`,
        contactNumber: '+919900000000',
        address: 'Runtime verification address',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
      },
    }),
    201
  );
  const data = dataOf(response);
  return {
    id: data.user.id,
    email,
    password,
    wallet,
    token: data.token,
    name,
    organizationName,
  };
};

const main = async () => {
  const supplyDeployment = readJson('blockchain/deployment.json');
  const escrowDeployment = readJson('blockchain/escrow-deployment.json');
  const settlementDeployment = readJson('blockchain/crop-sale-settlement-deployment.json');
  const microloanDeployment = readJson('blockchain/microloan-deployment.json');
  const supplyArtifact = readJson('frontend/src/contracts/SupplyChain.json');
  const settlementArtifact = readJson('frontend/src/contracts/CropSaleSettlement.json');
  const microloanArtifact = readJson('frontend/src/contracts/Microloan.json');

  workflow.deployments = {
    supplyChain: supplyDeployment,
    marketplaceEscrow: escrowDeployment,
    cropSaleSettlement: settlementDeployment,
    microloan: microloanDeployment,
  };

  await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 15000 });

  await waitForHealth();
  check('backend.health', 'Backend health endpoint is available', true, {
    apiBase: API_BASE,
  });

  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const network = await provider.getNetwork();
  check('chain.network', 'Local chain is reachable with the expected chain ID', String(network.chainId) === '31337', {
    rpcUrl: RPC_URL,
    chainId: String(network.chainId),
  });
  must(String(network.chainId) === '31337', 'Chain ID is not 31337');

  const supply = new ethers.Contract(
    supplyDeployment.address,
    supplyArtifact.abi,
    provider
  );
  const settlement = new ethers.Contract(
    settlementDeployment.address,
    settlementArtifact.abi,
    provider
  );
  const microloan = new ethers.Contract(
    microloanDeployment.address,
    microloanArtifact.abi,
    provider
  );

  const deploymentAddresses = [
    supplyDeployment.address,
    escrowDeployment.address,
    settlementDeployment.address,
    microloanDeployment.address,
  ];
  const codeResults = await Promise.all(
    deploymentAddresses.map((address) => provider.getCode(address))
  );
  check(
    'contracts.bytecode',
    'All four deployed contracts have bytecode on the local chain',
    codeResults.every((code) => code && code !== '0x'),
    deploymentAddresses
  );

  const owners = await Promise.all([
    supply.owner(),
    settlement.owner(),
    microloan.owner(),
  ]);
  check(
    'contracts.owner',
    'SupplyChain, CropSaleSettlement, and Microloan are owned by the local deployer',
    owners.every(
      (owner) =>
        owner.toLowerCase() === supplyDeployment.deployer.toLowerCase()
    ),
    { owners, deployer: supplyDeployment.deployer }
  );

  const settlementSupply = await settlement.supplyChain();
  check(
    'contracts.links',
    'CropSaleSettlement is linked to the deployed SupplyChain contract',
    settlementSupply.toLowerCase() === supplyDeployment.address.toLowerCase(),
    { settlementSupply, supplyChain: supplyDeployment.address }
  );

  const mnemonic = ethers.Mnemonic.fromPhrase(MNEMONIC);
  const signerAt = (index) =>
    ethers.HDNodeWallet.fromMnemonic(
      mnemonic,
      `m/44'/60'/0'/0/${index}`
    ).connect(provider);

  const freshSigner = () =>
    new ethers.NonceManager(ethers.Wallet.createRandom().connect(provider));
  const deployerSigner = new ethers.NonceManager(signerAt(0));
  const financierASigner = freshSigner();
  const financierBSigner = freshSigner();
  const farmerSigner = freshSigner();
  const distributorSigner = freshSigner();

  for (const actorSigner of [
    financierASigner,
    financierBSigner,
    farmerSigner,
    distributorSigner,
  ]) {
    await (
      await deployerSigner.sendTransaction({
        to: await actorSigner.getAddress(),
        value: ethers.parseEther('10'),
      })
    ).wait();
  }

  const adminLogin = await expectStatus(
    'admin.login',
    'Runtime administrator can authenticate',
    request('post', '/finance/auth/login', {
      data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
    }),
    200
  );
  const admin = { ...dataOf(adminLogin).user, token: dataOf(adminLogin).token };

  const financierA = await registerFinancier({
    name: 'Phase Five Capital A',
    email: `p5.financier.a.${runTag}@agrichain.local`,
    password: 'Phase5FinA!2026',
    wallet: (await financierASigner.getAddress()).toLowerCase(),
    organizationName: 'Phase Five Capital A',
  });
  const financierB = await registerFinancier({
    name: 'Phase Five Capital B',
    email: `p5.financier.b.${runTag}@agrichain.local`,
    password: 'Phase5FinB!2026',
    wallet: (await financierBSigner.getAddress()).toLowerCase(),
    organizationName: 'Phase Five Capital B',
  });
  const farmer = await registerStandardUser({
    name: 'Phase Five Farmer',
    email: `p5.farmer.${runTag}@agrichain.local`,
    password: 'Phase5Farmer!2026',
    wallet: (await farmerSigner.getAddress()).toLowerCase(),
    role: 'Farmer',
    org: 'Phase Five Farm',
  });
  const distributor = await registerStandardUser({
    name: 'Phase Five Distributor',
    email: `p5.distributor.${runTag}@agrichain.local`,
    password: 'Phase5Dist!2026',
    wallet: (await distributorSigner.getAddress()).toLowerCase(),
    role: 'Distributor',
    org: 'Phase Five Distribution',
  });

  workflow.actors = {
    admin: { id: admin.id, email: admin.email, wallet: admin.walletAddress },
    financierA: {
      id: financierA.id,
      wallet: financierA.wallet,
      organization: financierA.organizationName,
    },
    financierB: {
      id: financierB.id,
      wallet: financierB.wallet,
      organization: financierB.organizationName,
    },
    farmer: { id: farmer.id, wallet: farmer.wallet, email: farmer.email },
    distributor: {
      id: distributor.id,
      wallet: distributor.wallet,
      email: distributor.email,
    },
  };

  const unverifiedList = await expectFailure(
    'financier.unverified.list',
    'Pending financier cannot access the farmer marketplace',
    request('get', '/finance/farmers', { token: financierA.token }),
    [403]
  );
  must(unverifiedList.status === 403, 'Pending financier access was not blocked');

  expectFailure(
    'consent.unverified.financier',
    'Farmer cannot grant financial consent to an unverified financier',
    request('post', '/finance/consents', {
      token: farmer.token,
      data: { financierId: financierA.id },
    })
  );

  const pending = await expectStatus(
    'admin.pending.financiers',
    'Administrator sees both financiers awaiting verification',
    request('get', '/finance/admin/financiers?status=Pending', {
      token: admin.token,
    }),
    200
  );
  const pendingIds = dataOf(pending).map((user) => String(user._id || user.id));
  check(
    'admin.pending.contains',
    'Both runtime financiers are present in the pending queue',
    pendingIds.includes(String(financierA.id)) &&
      pendingIds.includes(String(financierB.id)),
    { pendingIds }
  );

  for (const financier of [financierA, financierB]) {
    const review = await expectStatus(
      `admin.verify.${financier.name}`,
      `Administrator verifies ${financier.organizationName}`,
      request(
        'patch',
        `/finance/admin/financiers/${financier.id}/verify`,
        {
          token: admin.token,
          data: { status: 'Verified', notes: 'Phase 5 runtime verification' },
        }
      ),
      200
    );
    check(
      `admin.verify.status.${financier.name}`,
      'Financier verification status is persisted',
      dataOf(review).verificationStatus === 'Verified',
      dataOf(review)
    );
  }

  const farmerProfileUpdate = await expectStatus(
    'farmer.profile.update',
    'Farmer can submit a complete farm profile',
    request('put', '/user/profile', {
      token: farmer.token,
      data: {
        name: farmer.name,
        phoneNumber: '+919811112222',
        farmerProfile: {
          fullName: farmer.name,
          mobileNumber: '+919811112222',
          aadhaarNumber: '123456789012',
          licenseNumber: `P5-LIC-${runTag}`,
          issuingAuthority: 'Phase 5 Agriculture Office',
          issueDate: '2025-01-01',
          expiryDate: '2030-01-01',
          farmLocation: 'Baramati, Maharashtra',
          landArea: '4.5 acres',
          cropType: 'Wheat',
          licenseStatus: 'Pending',
          licenseDocument: {
            fileName: 'license.txt',
            fileType: 'text/plain',
            fileData: 'cGhhc2UgNSBydW50aW1lIGxpY2Vuc2U=',
          },
        },
      },
    }),
    200
  );
  const updatedProfile = dataOf(farmerProfileUpdate).farmerProfile;
  check(
    'farmer.profile.completion',
    'Farmer profile reaches full completion without falsely marking identity verified',
    updatedProfile.completionPercentage === 100 &&
      updatedProfile.licenseStatus === 'Pending',
    {
      completionPercentage: updatedProfile.completionPercentage,
      licenseStatus: updatedProfile.licenseStatus,
    }
  );

  for (const actor of [farmer, distributor]) {
    const currentRole = Number(await supply.getRole(actor.wallet));
    if (currentRole === 0) {
      const role = actor.role === 'Farmer' ? 1 : 2;
      const tx = await supply.connect(deployerSigner).assignRole(actor.wallet, role);
      const receipt = await tx.wait();
      workflow.transactions[`assignRole.${actor.role}`] = txHashOf(receipt);
    }
  }
  const farmerRole = Number(await supply.getRole(farmer.wallet));
  const distributorRole = Number(await supply.getRole(distributor.wallet));
  check(
    'chain.roles',
    'Runtime farmer and distributor have the required on-chain roles',
    farmerRole === 1 && distributorRole === 2,
    { farmerRole, distributorRole }
  );

  const verifiedFinanciers = await expectStatus(
    'farmer.verified.financiers',
    'Farmer can list verified financiers',
    request('get', '/finance/verified-financiers', { token: farmer.token }),
    200
  );
  const verifiedIds = dataOf(verifiedFinanciers).map((entry) => String(entry.id || entry._id));
  check(
    'farmer.verified.financiers.contains',
    'Both runtime financiers appear in the verified list',
    verifiedIds.includes(String(financierA.id)) &&
      verifiedIds.includes(String(financierB.id)),
    { verifiedIds }
  );

  for (const financier of [financierA, financierB]) {
    await expectStatus(
      `consent.grant.${financier.name}`,
      `Farmer grants all consent scopes to ${financier.organizationName}`,
      request('post', '/finance/consents', {
        token: farmer.token,
        data: {
          financierId: financier.id,
          notes: 'Phase 5 runtime verification',
        },
      }),
      201
    );
  }

  const consents = await expectStatus(
    'consent.list',
    'Both active consents are visible to the farmer',
    request('get', '/finance/consents', { token: farmer.token }),
    200
  );
  check(
    'consent.count',
    'Two active consent records exist',
    dataOf(consents).length >= 2,
    { count: dataOf(consents).length }
  );

  const farmerList = await expectStatus(
    'financier.list.farmers',
    'Verified financier can list consented farmers',
    request('get', '/finance/farmers', { token: financierA.token }),
    200
  );
  const listedFarmer = dataOf(farmerList).find(
    (entry) => String(entry.id) === String(farmer.id)
  );
  check(
    'financier.list.farmers.contains',
    'Runtime farmer appears in the financier marketplace',
    Boolean(listedFarmer),
    listedFarmer || {}
  );

  const sharedProfile = await expectStatus(
    'farmer.profile.shared',
    'Financier can view the consented farmer profile with masked contact details',
    request('get', `/finance/farmers/${farmer.id}/profile`, {
      token: financierA.token,
    }),
    200
  );
  const shared = dataOf(sharedProfile);
  check(
    'farmer.profile.masking',
    'Contact phone and email are masked in the financier view',
    String(shared.contact.phone).includes('*') &&
      String(shared.contact.email).includes('*'),
    shared.contact
  );

  const calculatorFlat = await expectStatus(
    'calculator.flat',
    'Loan calculator computes flat interest correctly',
    request('post', '/finance/calculator', {
      data: {
        principalPaise: 5000000,
        annualInterestRateBps: 1200,
        durationMonths: 12,
        repaymentFrequency: 'Monthly',
        interestMethod: 'Flat',
        monthlyIncomePaise: 10000000,
        monthlyExpensesPaise: 3000000,
      },
    }),
    200
  );
  const flatQuote = dataOf(calculatorFlat).quote;
  check(
    'calculator.flat.value',
    'Flat interest quote equals the expected 600000 paise',
    flatQuote.totalInterestPaise === 600000 &&
      flatQuote.totalRepaymentPaise === 5600000,
    flatQuote
  );

  const calculatorReducing = await expectStatus(
    'calculator.reducing',
    'Loan calculator computes reducing-balance interest correctly',
    request('post', '/finance/calculator', {
      data: {
        principalPaise: 5000000,
        annualInterestRateBps: 1200,
        durationMonths: 12,
        repaymentFrequency: 'Monthly',
        interestMethod: 'ReducingBalance',
      },
    }),
    200
  );
  const reducingQuote = dataOf(calculatorReducing).quote;
  check(
    'calculator.reducing.value',
    'Reducing-balance quote equals the expected 325000 paise',
    reducingQuote.totalInterestPaise === 325000 &&
      reducingQuote.totalRepaymentPaise === 5325000,
    reducingQuote
  );

  const batchId = `P5-${runTag}-B1`;
  const saleId = `P5-${runTag}-S1`;
  const saleQuantity = 100;
  const saleUnitPrice = 1000;
  const grossAmountPaise = saleQuantity * saleUnitPrice * 100;
  const saleAmountWei = ethers.parseEther('0.01');

  const batchResponse = await expectStatus(
    'batch.create',
    'Farmer creates a new crop batch in the database',
    request('post', '/batch/create', {
      token: farmer.token,
      data: {
        batchId,
        productName: 'Phase 5 Wheat',
        quantity: saleQuantity,
        unit: 'kg',
        price: saleUnitPrice,
        metadata: { season: 'Rabi', runtimeVerification: true },
      },
    }),
    201
  );
  const batchData = dataOf(batchResponse);
  workflow.batch = {
    batchId,
    ipfsHash: batchData.batch.ipfsHash,
    grossAmountPaise,
    saleId,
    saleAmountWei: saleAmountWei.toString(),
  };
  const batchCreateTx = await supply
    .connect(farmerSigner)
    .createBatch(batchId, batchData.batch.ipfsHash);
  const batchCreateReceipt = await batchCreateTx.wait();
  workflow.transactions.batchCreate = txHashOf(batchCreateReceipt);

  const chainBatch = await supply.getBatchState(batchId);
  check(
    'batch.chain.created',
    'Batch is registered on-chain and owned by the farmer',
    Number(chainBatch.status) === 1 &&
      chainBatch.currentOwner.toLowerCase() === farmer.wallet.toLowerCase(),
    {
      status: Number(chainBatch.status),
      currentOwner: chainBatch.currentOwner,
    }
  );

  const saleCreateTx = await settlement
    .connect(farmerSigner)
    .createSale(
      saleId,
      batchId,
      distributor.wallet,
      saleQuantity,
      saleAmountWei
    );
  const saleCreateReceipt = await saleCreateTx.wait();
  workflow.transactions.saleCreate = txHashOf(saleCreateReceipt);

  const saleResponse = await expectStatus(
    'cropSale.create',
    'Farmer records a crop sale settlement for the on-chain sale',
    request('post', '/crop-sales', {
      token: farmer.token,
      data: {
        saleId,
        batchId,
        buyerId: distributor.id,
        txHash: workflow.transactions.saleCreate,
        quantity: saleQuantity,
        unitPrice: saleUnitPrice,
        amountWei: saleAmountWei.toString(),
      },
    }),
    201
  );
  check(
    'cropSale.create.recorded',
    'Crop sale settlement is stored with real chain evidence',
    dataOf(saleResponse).sale.status === 'Created' &&
      /^0x[0-9a-fA-F]{64}$/.test(dataOf(saleResponse).sale.chain.createTxHash),
    {
      status: dataOf(saleResponse).sale.status,
      createTxHash: dataOf(saleResponse).sale.chain.createTxHash,
    }
  );

  const lockTx = await settlement
    .connect(distributorSigner)
    .lockPayment(saleId, { value: saleAmountWei });
  const lockReceipt = await lockTx.wait();
  workflow.transactions.saleLock = txHashOf(lockReceipt);

  const lockResponse = await expectStatus(
    'cropSale.lock',
    'Buyer locks payment in the crop sale settlement contract',
    request('post', `/crop-sales/${saleId}/confirm-lock`, {
      token: distributor.token,
      data: { txHash: workflow.transactions.saleLock },
    }),
    200
  );
  check(
    'cropSale.lock.recorded',
    'Crop sale status moves to Locked',
    dataOf(lockResponse).sale.status === 'Locked',
    { status: dataOf(lockResponse).sale.status }
  );

  const transferTx = await supply
    .connect(farmerSigner)
    .transferBatch(batchId, distributor.wallet, 'Phase 5 runtime sale delivery');
  const transferReceipt = await transferTx.wait();
  workflow.transactions.batchTransfer = txHashOf(transferReceipt);

  await Batch.updateOne(
    { batchId },
    {
      $set: {
        currentOwner: distributor.id,
        currentOwnerRole: 'Distributor',
        status: 'Available',
      },
      $push: {
        statusHistory: {
          status: 'Available',
          message: 'Transferred to distributor for Phase 5 runtime sale',
          updatedBy: farmer.id,
          blockchainHash: workflow.transactions.batchTransfer,
        },
      },
    }
  );

  const chainBatchAfterTransfer = await supply.getBatchState(batchId);
  const dbBatchAfterTransfer = await Batch.findOne({ batchId }).lean();
  check(
    'batch.transfer.consistency',
    'On-chain and database batch ownership match after delivery transfer',
    Number(chainBatchAfterTransfer.status) === 2 &&
      chainBatchAfterTransfer.currentOwner.toLowerCase() ===
        distributor.wallet.toLowerCase() &&
      String(dbBatchAfterTransfer.currentOwner) === String(distributor.id),
    {
      chainStatus: Number(chainBatchAfterTransfer.status),
      chainOwner: chainBatchAfterTransfer.currentOwner,
      dbOwner: String(dbBatchAfterTransfer.currentOwner),
    }
  );

  const releaseTx = await settlement.connect(distributorSigner).releasePayment(saleId);
  const releaseReceipt = await releaseTx.wait();
  workflow.transactions.saleRelease = txHashOf(releaseReceipt);

  const releaseResponse = await expectStatus(
    'cropSale.release',
    'Buyer releases escrowed payment to the farmer',
    request('post', `/crop-sales/${saleId}/confirm-release`, {
      token: distributor.token,
      data: { txHash: workflow.transactions.saleRelease },
    }),
    200
  );
  const releasedSale = dataOf(releaseResponse).sale;
  check(
    'cropSale.release.recorded',
    'Crop sale status moves to Released with a release transaction',
    releasedSale.status === 'Released' &&
      /^0x[0-9a-fA-F]{64}$/.test(releasedSale.chain.releaseTxHash),
    {
      status: releasedSale.status,
      releaseTxHash: releasedSale.chain.releaseTxHash,
    }
  );

  const chainSale = await settlement.getSale(saleId);
  check(
    'cropSale.chain.consistency',
    'On-chain crop sale is Released with the expected amount and buyer',
    Number(chainSale.status) === 4 &&
      BigInt(chainSale.amountWei) === saleAmountWei &&
      chainSale.buyer.toLowerCase() === distributor.wallet.toLowerCase(),
    {
      status: Number(chainSale.status),
      amountWei: chainSale.amountWei.toString(),
      buyer: chainSale.buyer,
    }
  );

  const today = new Date().toISOString().slice(0, 10);
  for (const expense of [
    {
      category: 'InputPurchase',
      description: 'Certified seed and fertiliser',
      amountPaise: 2000000,
    },
    {
        category: 'Operational',
      description: 'Irrigation and labour',
      amountPaise: 1000000,
    },
  ]) {
    await expectStatus(
      `expense.create.${expense.category}`,
      `Farmer records ${expense.category} expense`,
      request('post', '/finance/expenses', {
        token: farmer.token,
        data: {
          ...expense,
          expenseDate: today,
          source: 'SelfReported',
          notes: 'Phase 5 runtime verification',
        },
      }),
      201
    );
  }

  const financialProfileResponse = await expectStatus(
    'finance.profile',
    'Farmer financial profile recomputes with verified revenue and expenses',
    request('get', '/finance/me/financial-profile', { token: farmer.token }),
    200
  );
  const financialProfile = dataOf(financialProfileResponse);
  check(
    'finance.profile.revenue',
    'Verified revenue equals the released crop sale value',
    financialProfile.financials.verifiedRevenuePaise === grossAmountPaise,
    {
      expected: grossAmountPaise,
      actual: financialProfile.financials.verifiedRevenuePaise,
    }
  );
  check(
    'finance.profile.margin',
    'Expense totals and profit margin are computed correctly',
    financialProfile.financials.totalExpensePaise === 3000000 &&
      financialProfile.financials.netIncomePaise === grossAmountPaise - 3000000 &&
      financialProfile.financials.profitMarginPct === 70,
    financialProfile.financials
  );
  check(
    'finance.profile.health',
    'Health score is computed with weighted factors and a confidence value',
    financialProfile.health &&
      Number.isFinite(Number(financialProfile.health.score)) &&
      Array.isArray(financialProfile.health.factors) &&
      financialProfile.health.factors.length >= 5,
    {
      score: financialProfile.health && financialProfile.health.score,
      band: financialProfile.health && financialProfile.health.band,
      confidence: financialProfile.health && financialProfile.health.confidence,
    }
  );

  const healthScoreResponse = await expectStatus(
    'finance.health.score',
    'Farmer current health-score snapshot is retrievable',
    request('get', '/finance/health-score', { token: farmer.token }),
    200
  );
  check(
    'finance.health.score.value',
    'Current health score is stored and within the valid range',
    dataOf(healthScoreResponse) &&
      Number(dataOf(healthScoreResponse).score) >= 0 &&
      Number(dataOf(healthScoreResponse).score) <= 100,
    {
      score: dataOf(healthScoreResponse) && dataOf(healthScoreResponse).score,
      band: dataOf(healthScoreResponse) && dataOf(healthScoreResponse).band,
    }
  );

  const financierHealth = await expectStatus(
    'finance.health.consent',
    'Verified financier can retrieve the consented health score',
    request('get', `/finance/farmers/${farmer.id}/health-score`, {
      token: financierB.token,
    }),
    200
  );
  check(
    'finance.health.consent.value',
    'Financier health-score view matches the farmer score',
    String(dataOf(financierHealth).score) === String(dataOf(healthScoreResponse).score),
    {
      farmer: dataOf(healthScoreResponse).score,
      financier: dataOf(financierHealth).score,
    }
  );

  const applicationResponse = await expectStatus(
    'loan.application.create',
    'Farmer submits a loan application with a health-score snapshot',
    request('post', '/finance/applications', {
      token: farmer.token,
      data: {
        financierId: financierA.id,
        requestedAmountPaise: 5000000,
        purpose: 'SeedsAndInputs',
        purposeNotes: 'Phase 5 runtime verification',
        cropSeason: 'Rabi',
        durationMonths: 6,
        repaymentFrequency: 'Monthly',
        expectedSaleDate: '2027-03-01',
      },
    }),
    201
  );
  const application = dataOf(applicationResponse);
  workflow.application = {
    id: String(application._id),
    applicationId: application.applicationId,
    requestedAmountPaise: application.requestedAmountPaise,
    healthScore: application.healthScore && application.healthScore.score,
  };
  must(application.status === 'Submitted', 'Application was not submitted');
  check(
    'loan.application.health',
    'Loan application stores the health score snapshot',
    application.healthScore && application.healthScore.score !== undefined,
    application.healthScore || {}
  );

  for (const financier of [financierA, financierB]) {
    const requests = await expectStatus(
      `loan.application.visible.${financier.name}`,
      `${financier.organizationName} sees the consented application`,
      request('get', '/finance/applications', { token: financier.token }),
      200
    );
    check(
      `loan.application.visible.contains.${financier.name}`,
      'Application appears in the financier request list',
      dataOf(requests).some(
        (entry) => String(entry._id) === String(application._id)
      ),
      { count: dataOf(requests).length }
    );
  }

  const offerA = dataOf(
    await expectStatus(
      'loan.offer.a',
      'Financier A submits a 15% reducing-balance offer',
      request('post', `/finance/applications/${application._id}/offers`, {
        token: financierA.token,
        data: {
          amountPaise: 5000000,
          annualInterestRateBps: 1500,
          durationMonths: 6,
          repaymentFrequency: 'Monthly',
          interestMethod: 'ReducingBalance',
          conditions: 'Phase 5 runtime offer A',
        },
      }),
      201
    )
  );

  expectFailure(
    'loan.offer.duplicate',
    'Financier cannot create a second pending offer for the same application',
    request('post', `/finance/applications/${application._id}/offers`, {
      token: financierA.token,
      data: {
        amountPaise: 5000000,
        annualInterestRateBps: 1400,
        durationMonths: 6,
      },
    }),
    [409]
  );

  const offerB = dataOf(
    await expectStatus(
      'loan.offer.b',
      'Financier B submits a lower-cost 12% reducing-balance offer',
      request('post', `/finance/applications/${application._id}/offers`, {
        token: financierB.token,
        data: {
          amountPaise: 5000000,
          annualInterestRateBps: 1200,
          durationMonths: 6,
          repaymentFrequency: 'Monthly',
          interestMethod: 'ReducingBalance',
          conditions: 'Phase 5 runtime offer B',
        },
      }),
      201
    )
  );

  check(
    'loan.offers.compare',
    'Two offers are available and the lower-total-repayment offer is selected',
    offerA.quote.totalRepaymentPaise > offerB.quote.totalRepaymentPaise,
    {
      offerATotal: offerA.quote.totalRepaymentPaise,
      offerBTotal: offerB.quote.totalRepaymentPaise,
    }
  );

  const offerList = await expectStatus(
    'loan.offers.list',
    'Farmer can list both competing offers for comparison',
    request('get', '/finance/offers', { token: farmer.token }),
    200
  );
  check(
    'loan.offers.count',
    'Both pending offers are returned to the farmer',
    dataOf(offerList).filter(
      (entry) =>
        String(entry.application._id) === String(application._id) &&
        entry.status === 'Pending'
    ).length === 2,
    { count: dataOf(offerList).length }
  );

  const accepted = dataOf(
    await expectStatus(
      'loan.offer.accept',
      'Farmer accepts the lower-cost offer',
      request('post', `/finance/offers/${offerB._id}/accept`, {
        token: farmer.token,
      }),
      200
    )
  );
  const loan = accepted.loan;
  workflow.loan = {
    id: String(loan._id),
    loanId: loan.loanId,
    principalPaise: loan.principalPaise,
    totalInterestPaise: loan.totalInterestPaise,
    totalRepaymentPaise: loan.totalRepaymentPaise,
    termsHash: loan.terms.termsHash,
  };
  check(
    'loan.created.terms',
    'Accepted offer creates an AwaitingOnChain loan with a terms hash',
    loan.status === 'AwaitingOnChain' &&
      /^[0-9a-fA-F]{64}$/.test(loan.terms.termsHash),
    { status: loan.status, termsHash: loan.terms.termsHash }
  );

  const offersAfter = await expectStatus(
    'loan.offers.afterAccept',
    'Offer statuses update after acceptance',
    request('get', '/finance/offers', { token: farmer.token }),
    200
  );
  const offerStatus = (id) => {
    const found = dataOf(offersAfter).find((entry) => String(entry._id) === String(id));
    return found && found.status;
  };
  check(
    'loan.offers.statuses',
    'Accepted offer and competing offer have the expected statuses',
    offerStatus(offerB._id) === 'Accepted' && offerStatus(offerA._id) === 'Withdrawn',
    {
      accepted: offerStatus(offerB._id),
      competing: offerStatus(offerA._id),
    }
  );

  const createChain = await expectStatus(
    'microloan.create',
    'Financier creates the loan on-chain through the backend relayer',
    request('post', `/finance/loans/${loan._id}/chain/create`, {
      token: financierB.token,
    }),
    200
  );
  const createdLoan = dataOf(createChain).loan;
  workflow.transactions.loanCreate = createdLoan.chain.createTxHash;
  check(
    'microloan.create.recorded',
    'Loan moves to OfferedOnChain with a verified creation transaction',
    createdLoan.status === 'OfferedOnChain' &&
      /^0x[0-9a-fA-F]{64}$/.test(createdLoan.chain.createTxHash),
    {
      status: createdLoan.status,
      createTxHash: createdLoan.chain.createTxHash,
    }
  );

  const chainConfig = await expectStatus(
    'microloan.configured',
    'Backend Microloan configuration resolves to the deployed contract',
    request('get', `/finance/loans/${loan._id}/chain/status`, {
      token: financierB.token,
    }),
    200
  );
  check(
    'microloan.configured.value',
    'Microloan contract address and chain ID match the deployment',
    dataOf(chainConfig).configured === true &&
      dataOf(chainConfig).contractAddress.toLowerCase() ===
        microloanDeployment.address.toLowerCase() &&
      String(dataOf(chainConfig).chainId) === '31337',
    {
      configured: dataOf(chainConfig).configured,
      contractAddress: dataOf(chainConfig).contractAddress,
      chainId: dataOf(chainConfig).chainId,
    }
  );

  const acceptTx = await microloan.connect(farmerSigner).acceptLoan(loan.loanId);
  const acceptReceipt = await acceptTx.wait();
  workflow.transactions.loanAccept = txHashOf(acceptReceipt);

  const acceptedChain = await expectStatus(
    'microloan.accept',
    'Farmer signs and records on-chain loan acceptance',
    request('post', `/finance/loans/${loan._id}/chain/accept`, {
      token: farmer.token,
      data: { txHash: workflow.transactions.loanAccept },
    }),
    200
  );
  check(
    'microloan.accept.recorded',
    'Loan moves to AcceptedOnChain',
    dataOf(acceptedChain).loan.status === 'AcceptedOnChain',
    { status: dataOf(acceptedChain).loan.status }
  );

  expectFailure(
    'microloan.accept.duplicate',
    'Replaying the acceptance transaction is rejected',
    request('post', `/finance/loans/${loan._id}/chain/accept`, {
      token: farmer.token,
      data: { txHash: workflow.transactions.loanAccept },
    })
  );

  expectFailure(
    'loan.access.financierA',
    'A non-participating financier cannot read the loan',
    request('get', `/finance/loans/${loan._id}`, { token: financierA.token }),
    [403]
  );

  await expectStatus(
    'admin.loan.read',
    'Administrator can read the loan for oversight',
    request('get', `/finance/loans/${loan._id}`, { token: admin.token }),
    200
  );

  const loanBeforeFund = await Loan.findById(loan._id).lean();
  const fundTx = await microloan
    .connect(financierBSigner)
    .fundLoan(loan.loanId, { value: BigInt(loanBeforeFund.principalPaise) });
  const fundReceipt = await fundTx.wait();
  workflow.transactions.loanFund = txHashOf(fundReceipt);

  const funded = await expectStatus(
    'microloan.fund',
    'Financier funds the loan from their connected wallet',
    request('post', `/finance/loans/${loan._id}/chain/fund`, {
      token: financierB.token,
      data: { txHash: workflow.transactions.loanFund },
    }),
    200
  );
  check(
    'microloan.fund.recorded',
    'Loan moves to Funded with the exact principal escrowed',
    dataOf(funded).loan.status === 'Funded',
    { status: dataOf(funded).loan.status }
  );

  expectFailure(
    'microloan.fund.duplicate',
    'Replaying the funding transaction is rejected',
    request('post', `/finance/loans/${loan._id}/chain/fund`, {
      token: financierB.token,
      data: { txHash: workflow.transactions.loanFund },
    })
  );

  const farmerBalanceBefore = await provider.getBalance(farmer.wallet);
  const disburse = await expectStatus(
    'microloan.disburse',
    'Financier disburses the loan through the authorised relayer',
    request('post', `/finance/loans/${loan._id}/chain/disburse`, {
      token: financierB.token,
    }),
    200
  );
  const disbursedLoan = dataOf(disburse).loan;
  const farmerBalanceAfter = await provider.getBalance(farmer.wallet);
  check(
    'microloan.disburse.balance',
    'Farmer wallet receives the exact principal on disbursement',
    farmerBalanceAfter - farmerBalanceBefore === BigInt(loan.principalPaise),
    {
      before: farmerBalanceBefore.toString(),
      after: farmerBalanceAfter.toString(),
      principal: String(loan.principalPaise),
    }
  );
  check(
    'microloan.disburse.recorded',
    'Loan moves to Active after disbursement',
    disbursedLoan.status === 'Active',
    { status: disbursedLoan.status }
  );

  const installmentsBefore = await LoanInstallment.find({ loan: loan._id })
    .sort({ installmentNumber: 1 })
    .lean();
  check(
    'loan.schedule.count',
    'Repayment schedule contains the expected number of installments',
    installmentsBefore.length === 6,
    { count: installmentsBefore.length }
  );
  const scheduleTotal = installmentsBefore.reduce(
    (sum, installment) => sum + Number(installment.amountPaise),
    0
  );
  check(
    'loan.schedule.total',
    'Installment totals equal the loan total repayment',
    scheduleTotal === Number(loan.totalRepaymentPaise),
    { scheduleTotal, totalRepaymentPaise: loan.totalRepaymentPaise }
  );

  const partialAmount = Math.floor(installmentsBefore[0].amountPaise / 2);
  const partialTx = await microloan
    .connect(farmerSigner)
    .repayLoan(loan.loanId, { value: BigInt(partialAmount) });
  const partialReceipt = await partialTx.wait();
  workflow.transactions.repaymentPartial = txHashOf(partialReceipt);

  const partialResponse = await expectStatus(
    'loan.repay.partial',
    'Farmer makes a partial repayment that is applied to the schedule',
    request('post', `/finance/loans/${loan._id}/chain/repay`, {
      token: farmer.token,
      data: { txHash: workflow.transactions.repaymentPartial },
    }),
    200
  );
  const partialLoan = dataOf(partialResponse).loan;
  const partialInstallment = await LoanInstallment.findOne({
    loan: loan._id,
    installmentNumber: 1,
  }).lean();
  check(
    'loan.repay.partial.recorded',
    'Loan remains Active with the first installment marked Partial',
    partialLoan.status === 'Active' &&
      partialInstallment.status === 'Partial' &&
      Number(partialLoan.balance.totalRepaidPaise) === partialAmount,
    {
      status: partialLoan.status,
      installmentStatus: partialInstallment.status,
      totalRepaidPaise: partialLoan.balance.totalRepaidPaise,
    }
  );

  const outstandingAfterPartial =
    Number(partialLoan.balance.principalOutstandingPaise) +
    Number(partialLoan.balance.interestOutstandingPaise);
  check(
    'loan.repay.partial.outstanding',
    'Outstanding balance decreases by the partial repayment amount',
    outstandingAfterPartial === Number(loan.totalRepaymentPaise) - partialAmount,
    {
      outstandingAfterPartial,
      expected: Number(loan.totalRepaymentPaise) - partialAmount,
    }
  );

  const payoffTx = await microloan
    .connect(farmerSigner)
    .repayLoan(loan.loanId, { value: BigInt(outstandingAfterPartial) });
  const payoffReceipt = await payoffTx.wait();
  workflow.transactions.repaymentEarlyPayoff = txHashOf(payoffReceipt);

  const payoffResponse = await expectStatus(
    'loan.repay.earlyPayoff',
    'Farmer repays the remaining balance early',
    request('post', `/finance/loans/${loan._id}/chain/repay`, {
      token: farmer.token,
      data: { txHash: workflow.transactions.repaymentEarlyPayoff },
    }),
    200
  );
  check(
    'loan.repay.earlyPayoff.recorded',
    'Loan moves to Completed after early payoff',
    dataOf(payoffResponse).loan.status === 'Completed',
    { status: dataOf(payoffResponse).loan.status }
  );

  const installmentsAfter = await LoanInstallment.find({ loan: loan._id })
    .sort({ installmentNumber: 1 })
    .lean();
  const paidTotal = installmentsAfter.reduce(
    (sum, installment) => sum + Number(installment.paidAmountPaise || 0),
    0
  );
  check(
    'loan.installments.completed',
    'All installments are Paid and total paid equals the full repayment',
    installmentsAfter.every((installment) => installment.status === 'Paid') &&
      paidTotal === Number(loan.totalRepaymentPaise),
    {
      statuses: installmentsAfter.map((installment) => installment.status),
      paidTotal,
      totalRepaymentPaise: loan.totalRepaymentPaise,
    }
  );

  expectFailure(
    'loan.repay.duplicate',
    'Replaying a completed repayment is rejected',
    request('post', `/finance/loans/${loan._id}/chain/repay`, {
      token: farmer.token,
      data: { txHash: workflow.transactions.repaymentEarlyPayoff },
    })
  );

  const chainLoan = await microloan.getLoan(loan.loanId);
  const dbLoan = await Loan.findById(loan._id).lean();
  check(
    'loan.chain.db.consistency',
    'Database loan status, balances, and totals match the on-chain loan',
    Number(chainLoan.status) === 5 &&
      String(chainLoan.principalOutstandingPaise) ===
        String(dbLoan.balance.principalOutstandingPaise) &&
      String(chainLoan.interestOutstandingPaise) ===
        String(dbLoan.balance.interestOutstandingPaise) &&
      String(chainLoan.totalRepaidPaise) === String(dbLoan.balance.totalRepaidPaise) &&
      dbLoan.status === 'Completed',
    {
      chainStatus: Number(chainLoan.status),
      dbStatus: dbLoan.status,
      chainTotalRepaid: chainLoan.totalRepaidPaise.toString(),
      dbTotalRepaid: dbLoan.balance.totalRepaidPaise,
    }
  );

  const loanTransactions = await BlockchainTransaction.find({
    entityType: 'Loan',
    entityId: dbLoan._id,
  }).lean();
  const expectedActions = [
    'LoanCreated',
    'LoanAccepted',
    'LoanFunded',
    'LoanDisbursed',
    'LoanRepayment',
    'LoanRepayment',
  ];
  const actualActions = loanTransactions.map((entry) => entry.action).sort();
  check(
    'loan.transactions.count',
    'Six verified microloan transactions are recorded in the database',
    loanTransactions.length === 6 &&
      JSON.stringify(actualActions) === JSON.stringify(expectedActions.sort()),
    { actions: actualActions }
  );
  check(
    'loan.transactions.verified',
    'All microloan transactions are verified, non-mock, and target the contract',
    loanTransactions.every(
      (entry) =>
        entry.verificationState === 'Verified' &&
        entry.isMock === false &&
        String(entry.chainId) === '31337' &&
        String(entry.contractAddress).toLowerCase() ===
          microloanDeployment.address.toLowerCase() &&
        /^0x[0-9a-fA-F]{64}$/.test(entry.txHash)
    ),
    {
      states: loanTransactions.map((entry) => entry.verificationState),
      contracts: loanTransactions.map((entry) => entry.contractAddress),
    }
  );

  const portfolio = await expectStatus(
    'analytics.dashboard',
    'Financier dashboard reflects the completed loan',
    request('get', '/finance/dashboard', { token: financierB.token }),
    200
  );
  check(
    'analytics.dashboard.values',
    'Financier dashboard reports one completed loan and full repayment',
    dataOf(portfolio).kpis.completedLoans >= 1 &&
      dataOf(portfolio).kpis.totalRepaidPaise >= Number(loan.totalRepaymentPaise),
    {
      completedLoans: dataOf(portfolio).kpis.completedLoans,
      totalRepaidPaise: dataOf(portfolio).kpis.totalRepaidPaise,
    }
  );

  const analytics = await expectStatus(
    'analytics.detail',
    'Financier analytics endpoint returns portfolio breakdowns',
    request('get', '/finance/analytics', { token: financierB.token }),
    200
  );
  check(
    'analytics.detail.values',
    'Analytics includes repayment series and completion metrics',
    Array.isArray(dataOf(analytics).repaymentSeries) &&
      dataOf(analytics).rates.completionRatePct !== null,
    {
      completionRatePct: dataOf(analytics).rates.completionRatePct,
    }
  );

  const farmerDashboard = await expectStatus(
    'analytics.farmerDashboard',
    'Farmer dashboard reflects the completed loan',
    request('get', '/finance/farmer-dashboard', { token: farmer.token }),
    200
  );
  check(
    'analytics.farmerDashboard.values',
    'Farmer dashboard shows completed loan and no upcoming installments',
    dataOf(farmerDashboard).loans.some(
      (entry) => String(entry._id) === String(loan._id) && entry.status === 'Completed'
    ) && dataOf(farmerDashboard).upcomingInstallments.length === 0,
    {
      loans: dataOf(farmerDashboard).loans.map((entry) => entry.status),
      upcoming: dataOf(farmerDashboard).upcomingInstallments.length,
    }
  );

  const repayments = await expectStatus(
    'repayments.list',
    'Repayment history shows all installments as paid',
    request('get', '/finance/repayments', { token: farmer.token }),
    200
  );
  const runtimeRepayments = dataOf(repayments).filter(
    (entry) => String(entry.loan._id) === String(loan._id)
  );
  check(
    'repayments.list.paid',
    'All runtime installments appear paid with repayment transaction evidence',
    runtimeRepayments.length === 6 &&
      runtimeRepayments.every(
        (entry) => entry.status === 'Paid' && /^0x[0-9a-fA-F]{64}$/.test(entry.txHash)
      ),
    { count: runtimeRepayments.length }
  );

  const calendar = await expectStatus(
    'repayments.calendar',
    'Repayment calendar endpoint responds for the farmer',
    request('get', '/finance/calendar', { token: farmer.token }),
    200
  );
  check(
    'repayments.calendar.completed',
    'No upcoming installments remain after early payoff',
    Array.isArray(dataOf(calendar)) &&
      dataOf(calendar).every(
        (entry) => entry.status === 'Paid' || String(entry.loan._id) !== String(loan._id)
      ),
    { count: dataOf(calendar).length }
  );

  const transactions = await expectStatus(
    'transactions.list',
    'Farmer transaction list includes on-chain loan evidence',
    request('get', '/finance/transactions', { token: farmer.token }),
    200
  );
  check(
    'transactions.list.count',
    'All six verified loan transactions are exposed through the API',
    dataOf(transactions).filter(
      (entry) => String(entry.entityId) === String(loan._id)
    ).length === 6,
    { count: dataOf(transactions).length }
  );

  const notifications = await expectStatus(
    'notifications.list',
    'Farmer receives finance notifications across the lifecycle',
    request('get', '/finance/notifications', { token: farmer.token }),
    200
  );
  check(
    'notifications.list.count',
    'Farmer notifications include offers, acceptance, disbursement, and repayment',
    notifications.data.unread >= 1 && dataOf(notifications).length >= 4,
    {
      unread: notifications.data.unread,
      count: dataOf(notifications).length,
    }
  );

  const firstNotification = dataOf(notifications)[0];
  await expectStatus(
    'notifications.markRead',
    'Farmer can mark an individual notification as read',
    request(
      'patch',
      `/finance/notifications/${firstNotification._id}/read`,
      { token: farmer.token }
    ),
    200
  );
  await expectStatus(
    'notifications.markAll',
    'Farmer can mark all notifications as read',
    request('post', '/finance/notifications/read-all', { token: farmer.token }),
    200
  );
  const unreadAfter = await expectStatus(
    'notifications.unread',
    'Unread notification count reaches zero after read-all',
    request('get', '/finance/notifications?unread=true', { token: farmer.token }),
    200
  );
  check(
    'notifications.unread.zero',
    'No unread farmer notifications remain',
    dataOf(unreadAfter).length === 0,
    { count: dataOf(unreadAfter).length }
  );

  const financierNotifications = await expectStatus(
    'notifications.financier',
    'Financier receives application, acceptance, and repayment notifications',
    request('get', '/finance/notifications', { token: financierB.token }),
    200
  );
  check(
    'notifications.financier.count',
    'Financier notification list is populated',
    dataOf(financierNotifications).length >= 3,
    { count: dataOf(financierNotifications).length }
  );

  const portfolioCsv = await expectStatus(
    'reports.portfolio.csv',
    'Financier can download a portfolio CSV report',
    request('get', '/finance/reports/portfolio?format=csv', {
      token: financierB.token,
    }),
    200
  );
  check(
    'reports.portfolio.csv.content',
    'Portfolio CSV has the expected content type and includes the loan',
    String(portfolioCsv.headers['content-type']).includes('text/csv') &&
      String(portfolioCsv.data).includes(loan.loanId),
    {
      contentType: portfolioCsv.headers['content-type'],
      containsLoan: String(portfolioCsv.data).includes(loan.loanId),
    }
  );

  const repaymentPdf = await expectStatus(
    'reports.repayments.pdf',
    'Farmer can download a repayment PDF report',
    request('get', '/finance/reports/repayments?format=pdf', {
      token: farmer.token,
      responseType: 'arraybuffer',
    }),
    200
  );
  const pdfBuffer = Buffer.from(repaymentPdf.data);
  check(
    'reports.repayments.pdf.content',
    'Repayment PDF is a valid PDF document',
    String(repaymentPdf.headers['content-type']).includes('application/pdf') &&
      pdfBuffer.slice(0, 4).toString() === '%PDF',
    {
      contentType: repaymentPdf.headers['content-type'],
      size: pdfBuffer.length,
    }
  );

  const healthReport = await expectStatus(
    'reports.health.csv',
    'Farmer can download a financial-health CSV report',
    request('get', '/finance/reports/health?format=csv', {
      token: farmer.token,
    }),
    200
  );
  check(
    'reports.health.csv.content',
    'Health report CSV includes the runtime farmer',
    String(healthReport.data).includes(farmer.name),
    { contentType: healthReport.headers['content-type'] }
  );

  expectFailure(
    'reports.invalid.type',
    'Unsupported report type is rejected',
    request('get', '/finance/reports/unknown?format=csv', {
      token: farmer.token,
    }),
    [400]
  );

  expectFailure(
    'rbac.financier.application',
    'Financier cannot submit a farmer loan application',
    request('post', '/finance/applications', {
      token: financierB.token,
      data: { requestedAmountPaise: 1000000, purpose: 'Invalid role test', durationMonths: 3 },
    }),
    [403]
  );

  expectFailure(
    'rbac.farmer.dashboard',
    'Farmer cannot access the financier dashboard',
    request('get', '/finance/dashboard', { token: farmer.token }),
    [403]
  );

  const johnLogin = await expectStatus(
    'historical.john.login',
    'Legacy farmer account can authenticate for historical-evidence checks',
    request('post', '/auth/login', {
      data: { email: 'john@example.com', password: 'password123' },
    }),
    200
  );
  const john = dataOf(johnLogin);
  const johnProfile = await expectStatus(
    'historical.revenue.excluded',
    'Legacy chain sales are excluded from verified revenue after marking',
    request('get', '/finance/me/financial-profile', {
      token: john.token,
    }),
    200
  );
  check(
    'historical.revenue.zero',
    'Legacy farmer verified revenue is zero on the fresh chain',
    dataOf(johnProfile).financials.verifiedRevenuePaise === 0,
    {
      verifiedRevenuePaise: dataOf(johnProfile).financials.verifiedRevenuePaise,
    }
  );

  const historicalTransactions = await BlockchainTransaction.countDocuments({
    verificationState: 'HistoricalUnverified',
  });
  const historicalSales = await CropSale.countDocuments({
    'chain.historicalState': 'HistoricalUnverified',
  });
  const newSale = await CropSale.findOne({ saleId }).lean();
  check(
    'historical.marked',
    'Old-chain transactions and crop sales are marked historical/unverified',
    historicalTransactions > 0 &&
      historicalSales > 0 &&
      newSale.chain.historicalState !== 'HistoricalUnverified',
    {
      historicalTransactions,
      historicalSales,
      newSaleHistoricalState: newSale.chain.historicalState,
    }
  );

  const auditActions = await FinanceAuditLog.find({
    action: {
      $in: [
        'FinancierVerified',
        'LoanApplicationSubmitted',
        'LoanOfferCreated',
        'LoanOfferAccepted',
      ],
    },
  })
    .select('action')
    .lean();
  const auditSet = new Set(auditActions.map((entry) => entry.action));
  check(
    'audit.trail',
    'Finance audit log captures registration, offer, acceptance, and verification events',
    auditSet.has('FinancierVerified') &&
      auditSet.has('LoanApplicationSubmitted') &&
      auditSet.has('LoanOfferCreated') &&
      auditSet.has('LoanOfferAccepted'),
    { actions: Array.from(auditSet) }
  );

  const dbSale = await CropSale.findOne({ saleId }).lean();
  check(
    'cropSale.db.evidence',
    'Crop sale record contains verified creation, lock, and release evidence',
    dbSale.status === 'Released' &&
      /^0x[0-9a-fA-F]{64}$/.test(dbSale.chain.createTxHash) &&
      /^0x[0-9a-fA-F]{64}$/.test(dbSale.chain.lockTxHash) &&
      /^0x[0-9a-fA-F]{64}$/.test(dbSale.chain.releaseTxHash) &&
      dbSale.isMock === false,
    {
      status: dbSale.status,
      create: dbSale.chain.createTxHash,
      lock: dbSale.chain.lockTxHash,
      release: dbSale.chain.releaseTxHash,
    }
  );

  workflow.chainFinal = {
    cropSaleStatus: Number(chainSale.status),
    microloanStatus: Number(chainLoan.status),
    farmerBalanceDeltaWei: (farmerBalanceAfter - farmerBalanceBefore).toString(),
    totalRepaidPaise: chainLoan.totalRepaidPaise.toString(),
  };
};

const writeEvidence = () => {
  const finishedAt = new Date();
  const passed = checks.filter((entry) => entry.passed).length;
  const failed = checks.length - passed;
  const evidence = sanitize({
    title: 'AgriChain Phase 5 runtime verification',
    generatedAt: finishedAt.toISOString(),
    startedAt: startedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    runTag,
    environment: {
      root: ROOT,
      rpcUrl: RPC_URL,
      apiBase: API_BASE,
      mongoUri: MONGO_URI,
      chainId: '31337',
    },
    workflow,
    checks,
    summary: {
      total: checks.length,
      passed,
      failed,
      status: failed === 0 && !fatalError ? 'PASSED' : 'FAILED',
    },
    fatalError: fatalError
      ? { message: fatalError.message, stack: fatalError.stack }
      : null,
  });
  const outputPath = path.join(ROOT, 'audit/phase5-runtime-evidence.json');
  fs.writeFileSync(outputPath, JSON.stringify(evidence, null, 2));
  return { outputPath, evidence };
};

main()
  .then(async () => {
    const { outputPath, evidence } = writeEvidence();
    console.log(
      JSON.stringify(
        {
          status: evidence.summary.status,
          checks: evidence.summary.total,
          passed: evidence.summary.passed,
          failed: evidence.summary.failed,
          evidence: outputPath,
        },
        null,
        2
      )
    );
    await mongoose.disconnect();
    if (evidence.summary.status !== 'PASSED') process.exitCode = 1;
  })
  .catch(async (error) => {
    fatalError = error;
    check('runtime.fatal', 'Runtime verification completed without fatal errors', false, {
      message: error.message,
    });
    const { outputPath, evidence } = writeEvidence();
    console.error(
      JSON.stringify(
        {
          status: evidence.summary.status,
          fatalError: error.message,
          evidence: outputPath,
        },
        null,
        2
      )
    );
    try {
      await mongoose.disconnect();
    } catch (_error) {}
    process.exitCode = 1;
  });
