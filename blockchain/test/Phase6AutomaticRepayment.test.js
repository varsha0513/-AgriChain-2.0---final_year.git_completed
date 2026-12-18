const { expect } = require("chai");
const { ethers } = require("hardhat");
const {
  loadFixture,
  impersonateAccount,
  setBalance,
} = require("@nomicfoundation/hardhat-network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

const ROLE = {
  NONE: 0,
  FARMER: 1,
  DISTRIBUTOR: 2,
  TRANSPORT: 3,
  RETAILER: 4,
  CONSUMER: 5,
};

const SALE_STATUS = {
  NONE: 0,
  CREATED: 1,
  LOCKED: 2,
  DISPUTED: 3,
  RELEASED: 4,
  REFUNDED: 5,
  CANCELLED: 6,
};

const LOAN_STATUS = {
  NONE: 0,
  OFFERED: 1,
  ACCEPTED: 2,
  FUNDED: 3,
  ACTIVE: 4,
  COMPLETED: 5,
  CANCELLED: 6,
};

const LOAN_ID = "LN-PHASE6-000001";
const BATCH_ID = "BATCH-PHASE6-001";
const SALE_ID = "SALE-PHASE6-001";
const PRINCIPAL = 5000n;
const TOTAL_REPAYMENT = 6000n;
const SALE_AMOUNT = 10000n;
const AUTO_BPS = 5000;
const TERMS_HASH = ethers.keccak256(ethers.toUtf8Bytes("phase6-terms-v1"));
const IPFS_HASH = "QmPhase6AutomaticRepayment";

async function deployFixture() {
  const [owner, financier, farmer, distributor, transporter, retailer, stranger] =
    await ethers.getSigners();

  const SupplyChain = await ethers.getContractFactory("SupplyChain");
  const supplyChain = await SupplyChain.deploy();
  await supplyChain.waitForDeployment();

  await supplyChain.assignRole(farmer.address, ROLE.FARMER);
  await supplyChain.assignRole(distributor.address, ROLE.DISTRIBUTOR);
  await supplyChain.assignRole(transporter.address, ROLE.TRANSPORT);
  await supplyChain.assignRole(retailer.address, ROLE.RETAILER);

  const Microloan = await ethers.getContractFactory("Microloan");
  const microloan = await Microloan.deploy();
  await microloan.waitForDeployment();

  const CropSaleSettlement = await ethers.getContractFactory("CropSaleSettlement");
  const settlement = await CropSaleSettlement.deploy(await supplyChain.getAddress());
  await settlement.waitForDeployment();

  await microloan.setAuthorizedSettlement(await settlement.getAddress());
  await settlement.setMicroloan(await microloan.getAddress());

  return {
    supplyChain,
    microloan,
    settlement,
    owner,
    financier,
    farmer,
    distributor,
    transporter,
    retailer,
    stranger,
  };
}

async function activeLoanFixture() {
  const context = await deployFixture();
  const { microloan, financier, farmer } = context;

  await microloan.createLoanWithAutoRepayment(
    LOAN_ID,
    financier.address,
    farmer.address,
    PRINCIPAL,
    TOTAL_REPAYMENT,
    TERMS_HASH,
    AUTO_BPS
  );
  await microloan.connect(farmer).acceptLoanAndAuthorizeAutoRepayment(LOAN_ID);
  await microloan.connect(financier).fundLoan(LOAN_ID, { value: PRINCIPAL });
  await microloan.connect(financier).disburseLoan(LOAN_ID);

  return context;
}

async function createReadySale(context, options = {}) {
  const {
    batchId = BATCH_ID,
    saleId = SALE_ID,
    amount = SALE_AMOUNT,
    seller = context.farmer,
    transfer = true,
  } = options;
  const { supplyChain, settlement, distributor } = context;

  await supplyChain.connect(seller).createBatch(batchId, IPFS_HASH);
  await settlement
    .connect(seller)
    .createSale(saleId, batchId, distributor.address, 1n, amount);
  await settlement.connect(distributor).lockPayment(saleId, { value: amount });
  if (transfer) {
    await supplyChain
      .connect(seller)
      .transferBatch(batchId, distributor.address, "Phase 6 sale");
  }
}

async function activeLoanReadySaleFixture() {
  const context = await activeLoanFixture();
  await createReadySale(context);
  return context;
}

describe("Phase 6 automatic crop-sale repayment", function () {
  describe("configuration and authorization", function () {
    it("links only the owner-authorized settlement and microloan", async function () {
      const { microloan, settlement, stranger } = await loadFixture(deployFixture);

      await expect(
        microloan.connect(stranger).setAuthorizedSettlement(stranger.address)
      ).to.be.revertedWithCustomError(microloan, "OwnableUnauthorizedAccount");
      await expect(
        settlement.connect(stranger).setMicroloan(stranger.address)
      ).to.be.revertedWithCustomError(settlement, "OwnableUnauthorizedAccount");

      expect(await microloan.authorizedSettlement()).to.equal(
        await settlement.getAddress()
      );
      expect(await settlement.microloan()).to.equal(await microloan.getAddress());
    });

    it("stores immutable automatic repayment terms and requires farmer funding authorization", async function () {
      const { microloan, financier, farmer } = await loadFixture(deployFixture);

      await expect(
        microloan.createLoanWithAutoRepayment(
          LOAN_ID,
          financier.address,
          farmer.address,
          PRINCIPAL,
          TOTAL_REPAYMENT,
          TERMS_HASH,
          AUTO_BPS
        )
      )
        .to.emit(microloan, "AutoRepaymentTermsConfigured")
        .withArgs(LOAN_ID, AUTO_BPS, anyValue);

      await microloan.connect(farmer).acceptLoan(LOAN_ID);
      await expect(
        microloan.connect(financier).fundLoan(LOAN_ID, { value: PRINCIPAL })
      ).to.be.revertedWith("Auto repayment not authorized");

      await expect(
        microloan.connect(farmer).authorizeAutoRepayment(LOAN_ID)
      )
        .to.emit(microloan, "AutoRepaymentAuthorized")
        .withArgs(LOAN_ID, farmer.address, AUTO_BPS, anyValue);

      await expect(
        microloan.connect(financier).fundLoan(LOAN_ID, { value: PRINCIPAL })
      ).to.emit(microloan, "LoanFunded");
    });

    it("rejects invalid percentages and unauthorized authorization", async function () {
      const { microloan, financier, farmer, stranger } = await loadFixture(deployFixture);

      await expect(
        microloan.createLoanWithAutoRepayment(
          LOAN_ID,
          financier.address,
          farmer.address,
          PRINCIPAL,
          TOTAL_REPAYMENT,
          TERMS_HASH,
          10001
        )
      ).to.be.revertedWith("Auto repayment cannot exceed 100%");

      await expect(
        microloan
          .connect(stranger)
          .acceptLoanAndAuthorizeAutoRepayment(LOAN_ID)
      ).to.be.revertedWith("Loan does not exist");
    });

    it("does not require authorization when the percentage is zero", async function () {
      const { microloan, financier, farmer } = await loadFixture(deployFixture);

      await microloan.createLoan(
        LOAN_ID,
        financier.address,
        farmer.address,
        PRINCIPAL,
        TOTAL_REPAYMENT,
        TERMS_HASH
      );
      await microloan.connect(farmer).acceptLoan(LOAN_ID);

      await expect(
        microloan.connect(financier).fundLoan(LOAN_ID, { value: PRINCIPAL })
      ).to.emit(microloan, "LoanFunded");
    });
  });

  describe("sale linking", function () {
    it("automatically links a farmer sale to the active authorized loan", async function () {
      const context = await activeLoanFixture();
      const { supplyChain, settlement, farmer, distributor } = context;

      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);
      await expect(
        settlement
          .connect(farmer)
          .createSale(SALE_ID, BATCH_ID, distributor.address, 1n, SALE_AMOUNT)
      )
        .to.emit(settlement, "SaleLoanLinked")
        .withArgs(SALE_ID, LOAN_ID, farmer.address, anyValue);

      const saleLoan = await settlement.getSaleLoan(SALE_ID);
      expect(saleLoan.loanId).to.equal(LOAN_ID);
    });

    it("allows the seller to link a locked sale created before the loan became active", async function () {
      const context = await deployFixture();
      const { microloan, financier, settlement, farmer, distributor } = context;

      await createReadySale(context, { transfer: false });
      expect((await settlement.getSaleLoan(SALE_ID)).loanId).to.equal("");

      await microloan.createLoanWithAutoRepayment(
        LOAN_ID,
        financier.address,
        farmer.address,
        PRINCIPAL,
        TOTAL_REPAYMENT,
        TERMS_HASH,
        AUTO_BPS
      );
      await microloan.connect(farmer).acceptLoanAndAuthorizeAutoRepayment(LOAN_ID);
      await microloan.connect(financier).fundLoan(LOAN_ID, { value: PRINCIPAL });
      await microloan.connect(financier).disburseLoan(LOAN_ID);

      await expect(settlement.connect(farmer).linkLoanToSale(SALE_ID, LOAN_ID))
        .to.emit(settlement, "SaleLoanLinked")
        .withArgs(SALE_ID, LOAN_ID, farmer.address, anyValue);

      expect((await settlement.getSaleLoan(SALE_ID)).loanId).to.equal(LOAN_ID);
      await context.supplyChain
        .connect(farmer)
        .transferBatch(BATCH_ID, distributor.address, "Phase 6 sale");

      await expect(
        settlement.connect(distributor).releasePayment(SALE_ID)
      ).to.emit(settlement, "AutomaticRepaymentApplied");
    });

    it("auto-links at release when the sale was locked before the loan became active", async function () {
      const context = await deployFixture();
      const { microloan, financier, settlement, farmer, distributor } = context;

      await createReadySale(context);
      expect((await settlement.getSaleLoan(SALE_ID)).loanId).to.equal("");

      await microloan.createLoanWithAutoRepayment(
        LOAN_ID,
        financier.address,
        farmer.address,
        PRINCIPAL,
        TOTAL_REPAYMENT,
        TERMS_HASH,
        AUTO_BPS
      );
      await microloan.connect(farmer).acceptLoanAndAuthorizeAutoRepayment(LOAN_ID);
      await microloan.connect(financier).fundLoan(LOAN_ID, { value: PRINCIPAL });
      await microloan.connect(financier).disburseLoan(LOAN_ID);

      await expect(settlement.connect(distributor).releasePayment(SALE_ID))
        .to.emit(settlement, "SaleLoanLinked")
        .withArgs(SALE_ID, LOAN_ID, farmer.address, anyValue)
        .and.to.emit(settlement, "AutomaticRepaymentApplied");

      expect((await settlement.getSaleLoan(SALE_ID)).loanId).to.equal(LOAN_ID);
      expect(await microloan.isSettlementRepaymentProcessed(SALE_ID)).to.equal(true);
    });

    it("rejects loan links by anyone other than the sale seller", async function () {
      const context = await activeLoanFixture();
      const { settlement, supplyChain, farmer, distributor, stranger } = context;

      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);
      await settlement
        .connect(farmer)
        .createSale(SALE_ID, BATCH_ID, distributor.address, 1n, SALE_AMOUNT);

      await expect(
        settlement.connect(stranger).linkLoanToSale(SALE_ID, LOAN_ID)
      ).to.be.revertedWith("Only the seller can link a loan");

      await settlement.connect(distributor).lockPayment(SALE_ID, { value: SALE_AMOUNT });
      await expect(
        settlement.connect(distributor).linkLoanToSale(SALE_ID, LOAN_ID)
      ).to.be.revertedWith("Only the seller can link a loan");
    });

    it("rejects distributor sales, missing loans and loans without active terms", async function () {
      const context = await deployFixture();
      const { microloan, settlement, supplyChain, farmer, distributor, retailer } =
        context;

      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);
      await settlement
        .connect(farmer)
        .createSale(SALE_ID, BATCH_ID, distributor.address, 1n, SALE_AMOUNT);
      await expect(
        settlement.connect(farmer).linkLoanToSale(SALE_ID, "missing-loan")
      ).to.be.revertedWith("Loan does not exist");

      await supplyChain
        .connect(farmer)
        .transferBatch(BATCH_ID, distributor.address, "Distributor sale");
      await settlement
        .connect(distributor)
        .createSale("SALE-DISTRIBUTOR-LINK", BATCH_ID, retailer.address, 1n, SALE_AMOUNT);
      await expect(
        settlement
          .connect(distributor)
          .linkLoanToSale("SALE-DISTRIBUTOR-LINK", "any-loan")
      ).to.be.revertedWith("Only farmer sales can be linked");

      await microloan.createLoan(
        "LN-PHASE6-NOAUTH",
        context.financier.address,
        farmer.address,
        PRINCIPAL,
        TOTAL_REPAYMENT,
        TERMS_HASH
      );
      await expect(
        settlement.connect(farmer).linkLoanToSale(SALE_ID, "LN-PHASE6-NOAUTH")
      ).to.be.revertedWith("Loan has no automatic repayment");
    });
  });

  describe("automatic repayment", function () {
    it("splits a partial repayment, pays the financier and sends the remainder to the farmer", async function () {
      const { microloan, settlement, financier, farmer, distributor } =
        await loadFixture(activeLoanReadySaleFixture);

      const expectedRepayment = 5000n;
      const expectedFarmerAmount = 5000n;
      const expectedRemaining = 1000n;

      await expect(settlement.connect(distributor).releasePayment(SALE_ID))
        .to.emit(settlement, "DeliveryConfirmedAndPaymentReleased")
        .withArgs(
          SALE_ID,
          BATCH_ID,
          farmer.address,
          distributor.address,
          expectedFarmerAmount,
          expectedRepayment,
          anyValue
        )
        .and.to.emit(settlement, "AutomaticRepaymentApplied")
        .withArgs(
          SALE_ID,
          LOAN_ID,
          farmer.address,
          financier.address,
          SALE_AMOUNT,
          expectedRepayment,
          expectedFarmerAmount,
          expectedRemaining,
          anyValue
        )
        .and.to.emit(microloan, "SettlementRepaymentRecorded");

      const sale = await settlement.getSale(SALE_ID);
      expect(sale.status).to.equal(SALE_STATUS.RELEASED);
      expect((await settlement.getSaleLoan(SALE_ID)).loanId).to.equal(LOAN_ID);
      expect((await settlement.getSaleLoan(SALE_ID)).repaymentAmountWei).to.equal(
        expectedRepayment
      );
      expect((await settlement.getSaleLoan(SALE_ID)).farmerAmountWei).to.equal(
        expectedFarmerAmount
      );

      const loan = await microloan.getLoan(LOAN_ID);
      expect(loan.interestOutstandingPaise).to.equal(0n);
      expect(loan.principalOutstandingPaise).to.equal(expectedRemaining);
      expect(loan.totalRepaidPaise).to.equal(expectedRepayment);
      expect(loan.status).to.equal(LOAN_STATUS.ACTIVE);
      expect(await microloan.isSettlementRepaymentProcessed(SALE_ID)).to.equal(true);
    });

    it("pays the financier and completes the loan when the repayment clears the balance", async function () {
      const context = await activeLoanFixture();
      const { microloan, settlement, financier, farmer, distributor, supplyChain } =
        context;
      const largeAmount = 20000n;

      await supplyChain.connect(farmer).createBatch("BATCH-PHASE6-FINAL", IPFS_HASH);
      await settlement
        .connect(farmer)
        .createSale("SALE-PHASE6-FINAL", "BATCH-PHASE6-FINAL", distributor.address, 1n, largeAmount);
      await settlement
        .connect(distributor)
        .lockPayment("SALE-PHASE6-FINAL", { value: largeAmount });
      await supplyChain
        .connect(farmer)
        .transferBatch("BATCH-PHASE6-FINAL", distributor.address, "Final sale");

      await expect(settlement.connect(distributor).releasePayment("SALE-PHASE6-FINAL"))
        .to.emit(settlement, "AutomaticRepaymentApplied")
        .withArgs(
          "SALE-PHASE6-FINAL",
          LOAN_ID,
          farmer.address,
          financier.address,
          largeAmount,
          TOTAL_REPAYMENT,
          largeAmount - TOTAL_REPAYMENT,
          0n,
          anyValue
        )
        .and.to.emit(microloan, "LoanCompleted");

      const loan = await microloan.getLoan(LOAN_ID);
      expect(loan.status).to.equal(LOAN_STATUS.COMPLETED);
      expect(loan.principalOutstandingPaise).to.equal(0n);
      expect(loan.interestOutstandingPaise).to.equal(0n);
      expect(await microloan.activeLoanByFarmer(farmer.address)).to.equal("");
    });

    it("does not deduct from a farmer sale when no active loan exists", async function () {
      const context = await deployFixture();
      const { settlement, farmer, distributor } = context;
      await createReadySale(context);

      await expect(
        settlement.connect(distributor).releasePayment(SALE_ID)
      )
        .to.emit(settlement, "DeliveryConfirmedAndPaymentReleased")
        .withArgs(
          SALE_ID,
          BATCH_ID,
          farmer.address,
          distributor.address,
          SALE_AMOUNT,
          0,
          anyValue
        )
        .and.to.not.emit(settlement, "AutomaticRepaymentApplied");

      expect((await settlement.getSaleLoan(SALE_ID)).loanId).to.equal("");
      expect((await settlement.getSaleLoan(SALE_ID)).repaymentAmountWei).to.equal(0n);
      expect((await settlement.getSaleLoan(SALE_ID)).farmerAmountWei).to.equal(
        SALE_AMOUNT
      );
    });

    it("leaves cancelled and refunded sales unpaid without deducting from the loan", async function () {
      const context = await activeLoanFixture();
      const { microloan, settlement, supplyChain, farmer, distributor, owner } =
        context;

      await supplyChain.connect(farmer).createBatch("BATCH-PHASE6-CANCEL", IPFS_HASH);
      await settlement
        .connect(farmer)
        .createSale("SALE-PHASE6-CANCEL", "BATCH-PHASE6-CANCEL", distributor.address, 1n, SALE_AMOUNT);
      await settlement.connect(distributor).cancelSale("SALE-PHASE6-CANCEL");
      expect((await microloan.getLoan(LOAN_ID)).totalRepaidPaise).to.equal(0n);

      await supplyChain.connect(farmer).createBatch("BATCH-PHASE6-REFUND", IPFS_HASH);
      await settlement
        .connect(farmer)
        .createSale("SALE-PHASE6-REFUND", "BATCH-PHASE6-REFUND", distributor.address, 1n, SALE_AMOUNT);
      await settlement
        .connect(distributor)
        .lockPayment("SALE-PHASE6-REFUND", { value: SALE_AMOUNT });
      await settlement.connect(owner).refundBuyer("SALE-PHASE6-REFUND");

      expect((await microloan.getLoan(LOAN_ID)).totalRepaidPaise).to.equal(0n);
      expect(await microloan.isSettlementRepaymentProcessed("SALE-PHASE6-CANCEL")).to.equal(false);
      expect(await microloan.isSettlementRepaymentProcessed("SALE-PHASE6-REFUND")).to.equal(false);
    });
  });

  describe("security and duplicate prevention", function () {
    it("rejects settlement repayments from unauthorized callers", async function () {
      const { microloan, stranger } = await loadFixture(activeLoanFixture);

      await expect(
        microloan
          .connect(stranger)
          .repayFromSettlement(LOAN_ID, "SALE-UNAUTHORIZED", 1000n, { value: 1000n })
      ).to.be.revertedWith("Caller is not the authorized settlement");
    });

    it("prevents the same sale from repaying a loan twice", async function () {
      const { microloan, settlement } = await loadFixture(activeLoanFixture);
      const settlementAddress = await settlement.getAddress();

      await impersonateAccount(settlementAddress);
      await setBalance(settlementAddress, ethers.parseEther("1"));
      const settlementSigner = await ethers.getSigner(settlementAddress);

      await microloan
        .connect(settlementSigner)
        .repayFromSettlement(LOAN_ID, "SALE-REPLAY", 1000n, { value: 1000n });

      await expect(
        microloan
          .connect(settlementSigner)
          .repayFromSettlement(LOAN_ID, "SALE-REPLAY", 1000n, { value: 1000n })
      ).to.be.revertedWith("Settlement repayment already processed");
    });

    it("keeps manual farmer repayment available and interest-first", async function () {
      const { microloan, farmer, financier } = await loadFixture(activeLoanFixture);
      const before = await ethers.provider.getBalance(financier.address);

      await expect(microloan.connect(farmer).repayLoan(LOAN_ID, { value: 1000n }))
        .to.emit(microloan, "RepaymentRecorded")
        .withArgs(
          LOAN_ID,
          farmer.address,
          1000n,
          0n,
          1000n,
          PRINCIPAL,
          0n,
          anyValue
        );

      expect((await ethers.provider.getBalance(financier.address)) - before).to.equal(
        1000n
      );
      const loan = await microloan.getLoan(LOAN_ID);
      expect(loan.interestOutstandingPaise).to.equal(0n);
      expect(loan.principalOutstandingPaise).to.equal(PRINCIPAL);
    });

    it("exposes outstanding terms and blocks overpayment from settlement", async function () {
      const { microloan, settlement, farmer } = await loadFixture(activeLoanFixture);
      const terms = await microloan.getAutoRepaymentTerms(LOAN_ID);
      expect(terms.farmer).to.equal(farmer.address);
      expect(terms.autoRepaymentBps).to.equal(AUTO_BPS);
      expect(terms.autoRepaymentAuthorized).to.equal(true);
      expect(terms.status).to.equal(LOAN_STATUS.ACTIVE);
      expect(terms.totalOutstandingPaise).to.equal(TOTAL_REPAYMENT);

      const settlementAddress = await settlement.getAddress();
      await impersonateAccount(settlementAddress);
      await setBalance(settlementAddress, ethers.parseEther("1"));
      const settlementSigner = await ethers.getSigner(settlementAddress);

      await expect(
        microloan
          .connect(settlementSigner)
          .repayFromSettlement(LOAN_ID, "SALE-OVERPAY", TOTAL_REPAYMENT + 1n, {
            value: TOTAL_REPAYMENT + 1n,
          })
      ).to.be.revertedWith("Repayment exceeds outstanding balance");
    });
  });
});
