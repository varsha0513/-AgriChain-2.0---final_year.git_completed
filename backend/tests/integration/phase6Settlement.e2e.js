/**
 * Phase 6 settlement reconciliation integration test.
 *
 * Uses an isolated in-memory MongoDB only. On-chain verification itself is
 * covered by the Hardhat Phase 6 suite; here we feed the exact event shape the
 * Microloan contract emits and assert the backend ledger stays consistent.
 */
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const fs = require('fs');
const os = require('os');
const path = require('path');

const User = require('../../models/User');
const Loan = require('../../models/Loan');
const LoanInstallment = require('../../models/LoanInstallment');
const LoanRepayment = require('../../models/LoanRepayment');
const { applySettlementRepaymentToLoan } = require('../../services/financeLoanService');

let mongo;
let farmer;
let financier;
let tmpDir;
let deploymentGenerationId;

const tx = (suffix) => `0x${suffix.toString(16).padStart(64, '0')}`;

const CONTRACT_ADDRESS = '0x322813Fd9A801c5507c9de605d63CEA4f2CE6c44';

const settlementVerification = ({
  txHash,
  amountPaise,
  principalOutstandingPaise,
  interestOutstandingPaise,
  totalRepaidPaise,
  status,
}) => ({
  txHash,
  blockNumber: 42,
  gasUsed: '100000',
  chainId: '31337',
  contractAddress: CONTRACT_ADDRESS,
  eventName: 'SettlementRepaymentRecorded',
  blockTimestamp: new Date('2026-12-08T10:00:00.000Z'),
  transactionValueWei: String(amountPaise),
  args: {
    amountPaise: String(amountPaise),
    principalPortionPaise: String(Math.max(0, amountPaise - interestOutstandingPaise)),
    interestPortionPaise: String(Math.min(amountPaise, interestOutstandingPaise)),
    principalOutstandingPaise: String(principalOutstandingPaise),
    interestOutstandingPaise: String(interestOutstandingPaise),
  },
  onChainLoan: {
    status,
    principalOutstandingPaise: String(principalOutstandingPaise),
    interestOutstandingPaise: String(interestOutstandingPaise),
    totalRepaidPaise: String(totalRepaidPaise),
  },
});

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agrichain-phase6-'));
  deploymentGenerationId = `phase6-itest-${Date.now()}`;
  const manifest = { address: CONTRACT_ADDRESS, chainId: '31337', deploymentGenerationId, deploymentId: deploymentGenerationId, network: 'localhost', isolatedTest: true };
  const microloanPath = path.join(tmpDir, 'microloan-deployment.json');
  const settlementPath = path.join(tmpDir, 'crop-sale-settlement-deployment.json');
  fs.writeFileSync(microloanPath, JSON.stringify(manifest, null, 2));
  fs.writeFileSync(settlementPath, JSON.stringify(manifest, null, 2));
  process.env.CHAIN_DEPLOYMENT_ID = deploymentGenerationId;
  process.env.CHAIN_DEPLOYMENT_GENERATION = deploymentGenerationId;
  process.env.MICROLOAN_DEPLOYMENT_FILE = microloanPath;
  process.env.CROP_SALE_SETTLEMENT_DEPLOYMENT_FILE = settlementPath;
  process.env.MICROLOAN_CONTRACT_ADDRESS = CONTRACT_ADDRESS;
  process.env.CROP_SALE_SETTLEMENT_ADDRESS = CONTRACT_ADDRESS;
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('agrichain_phase6_settlement'));

  [farmer, financier] = await User.create([
    {
      name: 'Phase 6 Farmer',
      email: 'phase6.farmer@agrichain.test',
      password: 'FarmerPass123!',
      walletAddress: '0x00000000000000000000000000000000000000f1',
      role: 'Farmer',
      organization: 'Phase 6 Farm',
      isActive: true,
    },
    {
      name: 'Phase 6 Financier',
      email: 'phase6.financier@agrichain.test',
      password: 'FinancierPass123!',
      walletAddress: '0x00000000000000000000000000000000000000f2',
      role: 'Financier',
      organization: 'Phase 6 Capital',
      isActive: true,
    },
  ]);
});

afterAll(async () => {
  try { await mongoose.disconnect(); } catch (error) { /* ignore */ }
  if (mongo) { try { await mongo.stop(); } catch (error) { /* ignore */ } }
  if (tmpDir) { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (error) { /* ignore */ } }
  delete process.env.CHAIN_DEPLOYMENT_ID;
  delete process.env.CHAIN_DEPLOYMENT_GENERATION;
  delete process.env.MICROLOAN_DEPLOYMENT_FILE;
  delete process.env.CROP_SALE_SETTLEMENT_DEPLOYMENT_FILE;
  delete process.env.MICROLOAN_CONTRACT_ADDRESS;
  delete process.env.CROP_SALE_SETTLEMENT_ADDRESS;
});

test('settlement repayment is idempotent and completes the loan ledger', async () => {
  const loan = await Loan.create({
    loanId: 'LOAN-P6-INTEGRATION-1',
    application: new mongoose.Types.ObjectId(),
    offer: new mongoose.Types.ObjectId(),
    farmer: farmer._id,
    financier: financier._id,
    principalPaise: 100000,
    annualInterestRateBps: 1200,
    durationMonths: 2,
    repaymentFrequency: 'Monthly',
    interestMethod: 'Flat',
    periods: 2,
    totalInterestPaise: 2000,
    totalRepaymentPaise: 102000,
    status: 'Active',
    terms: {
      acceptedAt: new Date('2026-12-01T00:00:00.000Z'),
      termsVersion: '2.0',
      termsHash: 'phase6-integration-terms-hash',
      snapshot: { autoRepaymentBps: 2500 },
    },
    autoRepayment: { bps: 2500, required: true, authorized: true },
    balance: {
      principalOutstandingPaise: 100000,
      interestOutstandingPaise: 2000,
      totalRepaidPaise: 0,
    },
  });

  await LoanInstallment.create({
    loan: loan._id,
    farmer: farmer._id,
    financier: financier._id,
    installmentNumber: 1,
    dueDate: new Date('2027-01-01T00:00:00.000Z'),
    principalPaise: 50000,
    interestPaise: 1000,
    amountPaise: 51000,
  });
  await LoanInstallment.create({
    loan: loan._id,
    farmer: farmer._id,
    financier: financier._id,
    installmentNumber: 2,
    dueDate: new Date('2027-02-01T00:00:00.000Z'),
    principalPaise: 50000,
    interestPaise: 1000,
    amountPaise: 51000,
  });

  const sale = { _id: new mongoose.Types.ObjectId(), saleId: 'SALE-P6-INTEGRATION-1' };
  const firstTx = tx(601);

  const first = await applySettlementRepaymentToLoan({
    loan,
    sale,
    verification: settlementVerification({
      txHash: firstTx,
      amountPaise: 25000,
      principalOutstandingPaise: 77000,
      interestOutstandingPaise: 0,
      totalRepaidPaise: 25000,
      status: 4,
    }),
  });

  expect(first.alreadyProcessed).toBe(false);
  expect(first.amountPaise).toBe(25000);

  const firstInstallment = await LoanInstallment.findOne({
    loan: loan._id,
    installmentNumber: 1,
  });
  expect(firstInstallment.paidAmountPaise).toBe(25000);
  expect(firstInstallment.status).toBe('Partial');
  expect(firstInstallment.lastPaymentSource).toBe('Settlement');
  expect(firstInstallment.lastSettlementSaleId).toBe('SALE-P6-INTEGRATION-1');

  let storedLoan = await Loan.findById(loan._id);
  expect(storedLoan.status).toBe('Active');
  expect(storedLoan.balance.principalOutstandingPaise).toBe(77000);
  expect(storedLoan.balance.interestOutstandingPaise).toBe(0);
  expect(storedLoan.balance.totalRepaidPaise).toBe(25000);
  expect(storedLoan.chain.lastSettlementRepayTxHash).toBe(firstTx);

  let repayment = await LoanRepayment.findOne({ txHash: firstTx });
  expect(repayment.source).toBe('Settlement');
  expect(repayment.amountPaise).toBe(25000);
  expect(repayment.saleId).toBe('SALE-P6-INTEGRATION-1');
  expect(repayment.cropSale.toString()).toBe(sale._id.toString());

  const replay = await applySettlementRepaymentToLoan({
    loan: storedLoan,
    sale,
    verification: settlementVerification({
      txHash: firstTx,
      amountPaise: 25000,
      principalOutstandingPaise: 77000,
      interestOutstandingPaise: 0,
      totalRepaidPaise: 25000,
      status: 4,
    }),
  });
  expect(replay.alreadyProcessed).toBe(true);
  expect(await LoanRepayment.countDocuments({ txHash: firstTx })).toBe(1);
  const replayInstallment = await LoanInstallment.findOne({
    loan: loan._id,
    installmentNumber: 1,
  });
  expect(replayInstallment.paidAmountPaise).toBe(25000);

  const finalTx = tx(602);
  const finalSale = { _id: new mongoose.Types.ObjectId(), saleId: 'SALE-P6-INTEGRATION-2' };
  await applySettlementRepaymentToLoan({
    loan: storedLoan,
    sale: finalSale,
    verification: settlementVerification({
      txHash: finalTx,
      amountPaise: 77000,
      principalOutstandingPaise: 0,
      interestOutstandingPaise: 0,
      totalRepaidPaise: 102000,
      status: 5,
    }),
  });

  storedLoan = await Loan.findById(loan._id);
  expect(storedLoan.status).toBe('Completed');
  expect(storedLoan.balance.principalOutstandingPaise).toBe(0);
  expect(storedLoan.balance.interestOutstandingPaise).toBe(0);
  expect(storedLoan.chain.lastSettlementRepayTxHash).toBe(finalTx);

  const installments = await LoanInstallment.find({ loan: loan._id }).sort({
    installmentNumber: 1,
  });
  expect(installments.every((row) => row.status === 'Paid')).toBe(true);
  expect(await LoanRepayment.countDocuments({ loan: loan._id })).toBe(2);
});
