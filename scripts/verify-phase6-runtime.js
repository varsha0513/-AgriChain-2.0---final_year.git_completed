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
const Loan = require(path.join(ROOT, 'backend/models/Loan'));
const LoanInstallment = require(path.join(ROOT, 'backend/models/LoanInstallment'));
const LoanRepayment = require(path.join(ROOT, 'backend/models/LoanRepayment'));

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

const request = (method, url, { token, data } = {}) =>
  http.request({ method, url, data, headers: headersFor(token) });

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
        registrationNumber: `P6-REG-${runTag}`,
        licenseNumber: `P6-LIC-${runTag}`,
        contactNumber: '+919900000000',
        address: 'Phase 6 runtime address',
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
  const settlementDeployment = readJson('blockchain/crop-sale-settlement-deployment.json');
  const microloanDeployment = readJson('blockchain/microloan-deployment.json');
  const supplyArtifact = readJson('frontend/src/contracts/SupplyChain.json');
  const settlementArtifact = readJson('frontend/src/contracts/CropSaleSettlement.json');
  const microloanArtifact = readJson('frontend/src/contracts/Microloan.json');

  workflow.deployments = {
    supplyChain: supplyDeployment.address,
    cropSaleSettlement: settlementDeployment.address,
    microloan: microloanDeployment.address,
  };

  await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  await waitForHealth();
  check('backend.health', 'Backend health endpoint is available', true, {
    apiBase: API_BASE,
  });

  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const network = await provider.getNetwork();
  check(
    'chain.network',
    'Local chain is reachable with the expected chain ID',
    String(network.chainId) === '31337',
    { rpcUrl: RPC_URL, chainId: String(network.chainId) }
  );
  must(String(network.chainId) === '31337', 'Chain ID is not 31337');

  const supply = new ethers.Contract(supplyDeployment.address, supplyArtifact.abi, provider);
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

  const microloanOnSettlement = await settlement.microloan();
  check(
    'contracts.links',
    'CropSaleSettlement resolves the deployed Microloan contract',
    String(microloanOnSettlement).toLowerCase() ===
      microloanDeployment.address.toLowerCase(),
    { microloanOnSettlement }
  );
  must(
    String(microloanOnSettlement).toLowerCase() ===
      microloanDeployment.address.toLowerCase(),
    'Settlement is not linked to the deployed Microloan contract'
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
  const financierSigner = freshSigner();
  const farmerSigner = freshSigner();
  const distributorSigner = freshSigner();

  for (const actorSigner of [financierSigner, farmerSigner, distributorSigner]) {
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

  const financier = await registerFinancier({
    name: 'Phase Six Capital',
    email: `p6.financier.${runTag}@agrichain.local`,
    password: 'Phase6Fin!2026',
    wallet: (await financierSigner.getAddress()).toLowerCase(),
    organizationName: 'Phase Six Capital',
  });
  const farmer = await registerStandardUser({
    name: 'Phase Six Farmer',
    email: `p6.farmer.${runTag}@agrichain.local`,
    password: 'Phase6Farmer!2026',
    wallet: (await farmerSigner.getAddress()).toLowerCase(),
    role: 'Farmer',
    org: 'Phase Six Farm',
  });
  const distributor = await registerStandardUser({
    name: 'Phase Six Distributor',
    email: `p6.distributor.${runTag}@agrichain.local`,
    password: 'Phase6Dist!2026',
    wallet: (await distributorSigner.getAddress()).toLowerCase(),
    role: 'Distributor',
    org: 'Phase Six Distribution',
  });

  workflow.actors = {
    admin: { id: admin.id, email: admin.email },
    financier: { id: financier.id, wallet: financier.wallet },
    farmer: { id: farmer.id, wallet: farmer.wallet },
    distributor: { id: distributor.id, wallet: distributor.wallet },
  };

  await expectStatus(
    'admin.verify.financier',
    'Administrator verifies the runtime financier',
    request('patch', `/finance/admin/financiers/${financier.id}/verify`, {
      token: admin.token,
      data: { status: 'Verified', notes: 'Phase 6 runtime verification' },
    }),
    200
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
  must(farmerRole === 1 && distributorRole === 2, 'Required on-chain roles missing');

  await expectStatus(
    'consent.grant',
    'Farmer grants financial consent to the verified financier',
    request('post', '/finance/consents', {
      token: farmer.token,
      data: { financierId: financier.id, notes: 'Phase 6 runtime verification' },
    }),
    201
  );

  const application = dataOf(
    await expectStatus(
      'loan.application.create',
      'Farmer submits a loan application for automatic repayment',
      request('post', '/finance/applications', {
        token: farmer.token,
        data: {
          financierId: financier.id,
          requestedAmountPaise: 1000000,
          purpose: 'SeedsAndInputs',
          purposeNotes: 'Phase 6 automatic repayment verification',
          cropSeason: 'Rabi',
          durationMonths: 6,
          repaymentFrequency: 'Monthly',
          expectedSaleDate: '2027-03-01',
        },
      }),
      201
    )
  );
  workflow.application = {
    id: String(application._id),
    applicationId: application.applicationId,
  };

  const offer = dataOf(
    await expectStatus(
      'loan.offer.create',
      'Financier submits an offer with automatic crop-sale repayment',
      request('post', `/finance/applications/${application._id}/offers`, {
        token: financier.token,
        data: {
          amountPaise: 1000000,
          annualInterestRateBps: 1200,
          durationMonths: 6,
          repaymentFrequency: 'Monthly',
          interestMethod: 'ReducingBalance',
          autoRepaymentBps: 2500,
          conditions: 'Phase 6 runtime offer',
        },
      }),
      201
    )
  );
  check(
    'loan.offer.autoRepayment',
    'Offer persists the automatic repayment percentage',
    offer.autoRepaymentBps === 2500,
    { autoRepaymentBps: offer.autoRepaymentBps }
  );
  must(offer.autoRepaymentBps === 2500, 'Offer auto repayment bps was not persisted');

  const accepted = dataOf(
    await expectStatus(
      'loan.offer.accept',
      'Farmer accepts the automatic-repayment offer',
      request('post', `/finance/offers/${offer._id}/accept`, { token: farmer.token }),
      200
    )
  );
  const loan = accepted.loan;
  workflow.loan = {
    id: String(loan._id),
    loanId: loan.loanId,
    principalPaise: loan.principalPaise,
    totalRepaymentPaise: loan.totalRepaymentPaise,
    autoRepaymentBps: loan.autoRepayment && loan.autoRepayment.bps,
  };
  check(
    'loan.created.autoRepayment',
    'Accepted offer creates a loan with automatic repayment required but unauthorized',
    loan.status === 'AwaitingOnChain' &&
      loan.autoRepayment &&
      loan.autoRepayment.bps === 2500 &&
      loan.autoRepayment.required === true &&
      loan.autoRepayment.authorized === false,
    {
      status: loan.status,
      autoRepayment: loan.autoRepayment,
    }
  );

  const createChain = await expectStatus(
    'microloan.create',
    'Financier creates the loan on-chain through the backend relayer',
    request('post', `/finance/loans/${loan._id}/chain/create`, {
      token: financier.token,
    }),
    200
  );
  workflow.transactions.loanCreate = dataOf(createChain).loan.chain.createTxHash;
  must(
    dataOf(createChain).loan.status === 'OfferedOnChain',
    'On-chain loan creation was not recorded'
  );

  const acceptTx = await microloan
    .connect(farmerSigner)
    .acceptLoanAndAuthorizeAutoRepayment(loan.loanId);
  const acceptReceipt = await acceptTx.wait();
  workflow.transactions.loanAccept = txHashOf(acceptReceipt);

  const acceptedChain = await expectStatus(
    'microloan.accept.authorize',
    'Farmer accepts the loan and authorizes automatic repayment on-chain',
    request('post', `/finance/loans/${loan._id}/chain/accept`, {
      token: farmer.token,
      data: { txHash: workflow.transactions.loanAccept },
    }),
    200
  );
  const acceptedLoan = dataOf(acceptedChain).loan;
  check(
    'microloan.accept.autoRepayment',
    'Backend records the on-chain automatic repayment authorization',
    acceptedLoan.status === 'AcceptedOnChain' &&
      acceptedLoan.autoRepayment &&
      acceptedLoan.autoRepayment.authorized === true &&
      acceptedLoan.autoRepayment.authorizedTxHash === workflow.transactions.loanAccept,
    {
      status: acceptedLoan.status,
      autoRepayment: acceptedLoan.autoRepayment,
    }
  );

  const loanBeforeFund = await Loan.findById(loan._id).lean();
  const fundTx = await microloan
    .connect(financierSigner)
    .fundLoan(loan.loanId, { value: BigInt(loanBeforeFund.principalPaise) });
  const fundReceipt = await fundTx.wait();
  workflow.transactions.loanFund = txHashOf(fundReceipt);

  await expectStatus(
    'microloan.fund',
    'Financier funds the on-chain loan',
    request('post', `/finance/loans/${loan._id}/chain/fund`, {
      token: financier.token,
      data: { txHash: workflow.transactions.loanFund },
    }),
    200
  );

  const disburse = await expectStatus(
    'microloan.disburse',
    'Financier disburses the loan through the authorised relayer',
    request('post', `/finance/loans/${loan._id}/chain/disburse`, {
      token: financier.token,
    }),
    200
  );
  check(
    'microloan.disburse.active',
    'Loan is active before the crop sale settlement',
    dataOf(disburse).loan.status === 'Active',
    { status: dataOf(disburse).loan.status }
  );
  must(dataOf(disburse).loan.status === 'Active', 'Loan is not Active');

  const batchId = `P6-${runTag}-B1`;
  const saleId = `P6-${runTag}-S1`;
  const saleQuantity = 100;
  const saleUnitPrice = 1000;
  const saleAmountWei = 2000000n;
  const expectedRepaymentWei = 500000n;
  const expectedFarmerRemainderWei = 1500000n;

  const batchResponse = await expectStatus(
    'batch.create',
    'Farmer creates a crop batch for the settlement sale',
    request('post', '/batch/create', {
      token: farmer.token,
      data: {
        batchId,
        productName: 'Phase 6 Wheat',
        quantity: saleQuantity,
        unit: 'kg',
        price: saleUnitPrice,
        metadata: { season: 'Rabi', phase6Runtime: true },
      },
    }),
    201
  );
  const batchData = dataOf(batchResponse);

  const batchCreateTx = await supply
    .connect(farmerSigner)
    .createBatch(batchId, batchData.batch.ipfsHash);
  workflow.transactions.batchCreate = txHashOf(await batchCreateTx.wait());

  const saleCreateTx = await settlement
    .connect(farmerSigner)
    .createSale(
      saleId,
      batchId,
      distributor.wallet,
      saleQuantity,
      saleAmountWei
    );
  workflow.transactions.saleCreate = txHashOf(await saleCreateTx.wait());

  const [linkedLoanId] = await settlement.getSaleLoan(saleId);
  check(
    'sale.autoLinked',
    'Settlement auto-links the active loan to the new farmer sale',
    String(linkedLoanId) === String(loan.loanId),
    { linkedLoanId: String(linkedLoanId), expected: String(loan.loanId) }
  );
  must(String(linkedLoanId) === String(loan.loanId), 'Sale was not linked to the active loan');

  const saleResponse = await expectStatus(
    'cropSale.create',
    'Farmer records the crop sale settlement linked to the active loan',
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
  const createdSale = dataOf(saleResponse).sale;
  check(
    'cropSale.repayment.pending',
    'Crop sale stores the pending automatic repayment metadata',
    createdSale.repayment &&
      createdSale.repayment.status === 'Pending' &&
      String(createdSale.repayment.loanId) === String(loan.loanId) &&
      createdSale.repayment.autoRepaymentBps === 2500,
    { repayment: createdSale.repayment }
  );

  const lockTx = await settlement
    .connect(distributorSigner)
    .lockPayment(saleId, { value: saleAmountWei });
  workflow.transactions.saleLock = txHashOf(await lockTx.wait());

  await expectStatus(
    'cropSale.lock',
    'Buyer locks the sale amount in the settlement contract',
    request('post', `/crop-sales/${saleId}/confirm-lock`, {
      token: distributor.token,
      data: { txHash: workflow.transactions.saleLock },
    }),
    200
  );

  const transferTx = await supply
    .connect(farmerSigner)
    .transferBatch(batchId, distributor.wallet, 'Phase 6 runtime sale delivery');
  workflow.transactions.batchTransfer = txHashOf(await transferTx.wait());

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
          message: 'Transferred to distributor for Phase 6 runtime sale',
          updatedBy: farmer.id,
          blockchainHash: workflow.transactions.batchTransfer,
        },
      },
    }
  );

  const releaseTx = await settlement.connect(distributorSigner).releasePayment(saleId);
  const releaseReceipt = await releaseTx.wait();
  workflow.transactions.saleRelease = txHashOf(releaseReceipt);
  const releaseBlockNumber = releaseReceipt.blockNumber;
  const farmerBalanceBefore = await provider.getBalance(
    farmer.wallet,
    releaseBlockNumber - 1
  );
  const farmerBalanceAfter = await provider.getBalance(
    farmer.wallet,
    releaseBlockNumber
  );

  const repaymentTopic = microloan.interface.getEvent(
    'SettlementRepaymentRecorded'
  ).topicHash;
  const repaymentLog = releaseReceipt.logs.find(
    (log) =>
      String(log.address).toLowerCase() ===
        microloanDeployment.address.toLowerCase() &&
      String(log.topics[0]).toLowerCase() === repaymentTopic.toLowerCase() &&
      String(log.topics[1]).toLowerCase() ===
        ethers.id(loan.loanId).toLowerCase() &&
      String(log.topics[2]).toLowerCase() === ethers.id(saleId).toLowerCase()
  );
  const repaymentEvent = repaymentLog
    ? microloan.interface.parseLog(repaymentLog)
    : null;
  check(
    'microloan.release.event',
    'Release transaction emits SettlementRepaymentRecorded for the linked loan',
    repaymentEvent &&
      repaymentEvent.args.amountPaise.toString() === expectedRepaymentWei.toString(),
    repaymentEvent
      ? {
          loanTopic: String(repaymentLog.topics[1]),
          saleTopic: String(repaymentLog.topics[2]),
          amountPaise: repaymentEvent.args.amountPaise.toString(),
        }
      : { eventFound: false }
  );
  must(repaymentEvent, 'SettlementRepaymentRecorded event was not emitted');

  const [releasedLoanId, releasedRepaymentWei, releasedFarmerWei] =
    await settlement.getSaleLoan(saleId);
  check(
    'sale.split',
    'Released settlement records the exact repayment and farmer remainder',
    String(releasedLoanId) === String(loan.loanId) &&
      releasedRepaymentWei.toString() === expectedRepaymentWei.toString() &&
      releasedFarmerWei.toString() === expectedFarmerRemainderWei.toString(),
    {
      releasedLoanId: String(releasedLoanId),
      releasedRepaymentWei: releasedRepaymentWei.toString(),
      releasedFarmerWei: releasedFarmerWei.toString(),
    }
  );

  const releaseResponse = await expectStatus(
    'cropSale.release',
    'Buyer releases payment and the backend reconciles automatic repayment',
    request('post', `/crop-sales/${saleId}/confirm-release`, {
      token: distributor.token,
      data: { txHash: workflow.transactions.saleRelease },
    }),
    200
  );
  const releasedSale = dataOf(releaseResponse).sale;
  workflow.sale = {
    saleId,
    amountWei: saleAmountWei.toString(),
    repayment: releasedSale.repayment,
    farmerRemainderWei: releasedSale.farmerRemainderWei,
  };

  check(
    'cropSale.release.recorded',
    'Crop sale is released with the automatic repayment transaction recorded',
    releasedSale.status === 'Released' &&
      releasedSale.chain.releaseTxHash === workflow.transactions.saleRelease,
    {
      status: releasedSale.status,
      releaseTxHash: releasedSale.chain.releaseTxHash,
    }
  );
  check(
    'cropSale.release.repayment',
    'Crop sale repayment is Applied with the exact split',
    releasedSale.repayment &&
      releasedSale.repayment.status === 'Applied' &&
      releasedSale.repayment.amountWei === expectedRepaymentWei.toString() &&
      releasedSale.repayment.farmerRemainderWei ===
        expectedFarmerRemainderWei.toString() &&
      releasedSale.repayment.microloanTxHash === workflow.transactions.saleRelease,
    { repayment: releasedSale.repayment }
  );
  check(
    'cropSale.release.farmerBalance',
    'Farmer wallet receives exactly the post-repayment remainder',
    farmerBalanceAfter - farmerBalanceBefore === expectedFarmerRemainderWei,
    {
      before: farmerBalanceBefore.toString(),
      after: farmerBalanceAfter.toString(),
      delta: (farmerBalanceAfter - farmerBalanceBefore).toString(),
      expected: expectedFarmerRemainderWei.toString(),
    }
  );

  const chainLoan = await microloan.getLoan(loan.loanId);
  workflow.chainLoan = {
    totalRepaidPaise: chainLoan.totalRepaidPaise.toString(),
    outstandingPaise: (
      chainLoan.principalOutstandingPaise + chainLoan.interestOutstandingPaise
    ).toString(),
  };
  check(
    'microloan.balance',
    'On-chain loan ledger records the automatic repayment',
    chainLoan.totalRepaidPaise.toString() === expectedRepaymentWei.toString(),
    workflow.chainLoan
  );

  const dbLoan = await Loan.findById(loan._id).lean();
  check(
    'loan.db.balance',
    'Backend loan balance reflects the automatic repayment',
    Number(dbLoan.balance.totalRepaidPaise) === Number(expectedRepaymentWei) &&
      dbLoan.chain.lastSettlementRepayTxHash === workflow.transactions.saleRelease,
    {
      balance: dbLoan.balance,
      status: dbLoan.status,
      lastSettlementRepayTxHash: dbLoan.chain.lastSettlementRepayTxHash,
    }
  );
  check(
    'loan.db.active',
    'Loan remains active with an outstanding balance after the partial repayment',
    dbLoan.status === 'Active' &&
      Number(dbLoan.balance.principalOutstandingPaise) +
        Number(dbLoan.balance.interestOutstandingPaise) >
        Number(expectedRepaymentWei),
    {
      status: dbLoan.status,
      balance: dbLoan.balance,
    }
  );

  const installments = await LoanInstallment.find({ loan: loan._id })
    .sort({ installmentNumber: 1 })
    .lean();
  const settlementInstallments = installments.filter(
    (installment) => installment.lastPaymentSource === 'Settlement'
  );
  check(
    'loan.installments.settlement',
    'Installments paid from the settlement are marked with the Settlement source',
    settlementInstallments.length > 0 &&
      settlementInstallments.every(
        (installment) => installment.lastSettlementSaleId === saleId
      ),
    {
      count: settlementInstallments.length,
      saleId,
    }
  );

  const repaymentRows = await LoanRepayment.find({ loan: loan._id }).lean();
  check(
    'loan.repayment.ledger',
    'LoanRepayment ledger records the settlement payment exactly once',
    repaymentRows.length === 1 &&
      repaymentRows[0].source === 'Settlement' &&
      String(repaymentRows[0].saleId) === saleId &&
      Number(repaymentRows[0].amountPaise) === Number(expectedRepaymentWei),
    {
      count: repaymentRows.length,
      row: repaymentRows[0] || null,
    }
  );

  const storedSale = await CropSale.findOne({ saleId }).lean();
  check(
    'cropSale.db.repayment',
    'Stored crop sale keeps applied repayment evidence and the linked loan',
    storedSale &&
      storedSale.repayment &&
      storedSale.repayment.status === 'Applied' &&
      String(storedSale.repayment.loanId) === String(loan.loanId) &&
      storedSale.repayment.microloanTxHash === workflow.transactions.saleRelease,
    { repayment: storedSale && storedSale.repayment }
  );

  const replay = await request('post', `/crop-sales/${saleId}/confirm-release`, {
    token: distributor.token,
    data: { txHash: workflow.transactions.saleRelease },
  });
  check(
    'cropSale.release.replay',
    'Replaying the release reconciliation is rejected or safely idempotent',
    replay.status >= 200 && replay.status < 500,
    { status: replay.status, message: replay.data && replay.data.message }
  );
  const repaymentsAfterReplay = await LoanRepayment.countDocuments({ loan: loan._id });
  check(
    'loan.repayment.idempotent',
    'Repayment ledger still contains exactly one settlement payment after replay',
    repaymentsAfterReplay === 1,
    { count: repaymentsAfterReplay }
  );
};

const writeEvidence = () => {
  const finishedAt = new Date();
  const passed = checks.filter((entry) => entry.passed).length;
  const failed = checks.length - passed;
  const evidence = sanitize({
    title: 'AgriChain Phase 6 automatic repayment runtime verification',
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
  const outputPath = path.join(ROOT, 'audit/phase6-runtime-evidence.json');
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
