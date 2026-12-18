const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

const STATUS = {
  NONE: 0,
  OFFERED: 1,
  ACCEPTED: 2,
  FUNDED: 3,
  ACTIVE: 4,
  COMPLETED: 5,
  CANCELLED: 6,
};

const LOAN_ID = "LN-TEST-000001";
const PRINCIPAL = 100000n;
const TOTAL_REPAYMENT = 112000n;
const TERMS_HASH = ethers.keccak256(ethers.toUtf8Bytes("terms-v1"));

async function deployFixture() {
  const [owner, financier, farmer, relayer, stranger] = await ethers.getSigners();
  const Microloan = await ethers.getContractFactory("Microloan");
  const microloan = await Microloan.deploy();
  await microloan.waitForDeployment();
  await microloan.connect(owner).setAuthorizedCreator(relayer.address, true);
  return { microloan, owner, financier, farmer, relayer, stranger };
}

async function offeredFixture() {
  const context = await deployFixture();
  const { microloan, relayer, financier, farmer } = context;
  await microloan
    .connect(relayer)
    .createLoan(
      LOAN_ID,
      financier.address,
      farmer.address,
      PRINCIPAL,
      TOTAL_REPAYMENT,
      TERMS_HASH
    );
  return context;
}

async function acceptedFixture() {
  const context = await offeredFixture();
  await context.microloan.connect(context.farmer).acceptLoan(LOAN_ID);
  return context;
}

async function fundedFixture() {
  const context = await acceptedFixture();
  await context.microloan.connect(context.financier).fundLoan(LOAN_ID, {
    value: PRINCIPAL,
  });
  return context;
}

async function activeFixture() {
  const context = await fundedFixture();
  await context.microloan.connect(context.financier).disburseLoan(LOAN_ID);
  return context;
}

describe("Microloan", function () {
  describe("deployment and authorization", function () {
    it("sets the deployer as owner and starts unpaused", async function () {
      const { microloan, owner } = await loadFixture(deployFixture);
      expect(await microloan.owner()).to.equal(owner.address);
      expect(await microloan.paused()).to.equal(false);
    });

    it("allows only the owner to authorize loan creators", async function () {
      const { microloan, relayer, stranger } = await loadFixture(deployFixture);
      await expect(
        microloan.connect(stranger).setAuthorizedCreator(stranger.address, true)
      ).to.be.revertedWithCustomError(microloan, "OwnableUnauthorizedAccount");
      expect(await microloan.authorizedCreators(relayer.address)).to.equal(true);
    });

    it("rejects a zero authorized creator address", async function () {
      const { microloan } = await loadFixture(deployFixture);
      await expect(
        microloan.setAuthorizedCreator(ethers.ZeroAddress, true)
      ).to.be.revertedWith("Account is required");
    });
  });

  describe("loan creation", function () {
    it("creates an offered loan with principal and interest outstanding", async function () {
      const { microloan, financier, farmer, relayer } = await loadFixture(deployFixture);

      await expect(
        microloan
          .connect(relayer)
          .createLoan(
            LOAN_ID,
            financier.address,
            farmer.address,
            PRINCIPAL,
            TOTAL_REPAYMENT,
            TERMS_HASH
          )
      )
        .to.emit(microloan, "LoanCreated")
        .withArgs(
          LOAN_ID,
          financier.address,
          farmer.address,
          PRINCIPAL,
          TOTAL_REPAYMENT,
          TERMS_HASH,
          anyValue
        );

      const loan = await microloan.getLoan(LOAN_ID);
      expect(loan.loanId).to.equal(LOAN_ID);
      expect(loan.financier).to.equal(financier.address);
      expect(loan.farmer).to.equal(farmer.address);
      expect(loan.principalPaise).to.equal(PRINCIPAL);
      expect(loan.totalInterestPaise).to.equal(TOTAL_REPAYMENT - PRINCIPAL);
      expect(loan.principalOutstandingPaise).to.equal(PRINCIPAL);
      expect(loan.interestOutstandingPaise).to.equal(TOTAL_REPAYMENT - PRINCIPAL);
      expect(loan.termsHash).to.equal(TERMS_HASH);
      expect(loan.status).to.equal(STATUS.OFFERED);
      expect(await microloan.activeLoanByFarmer(farmer.address)).to.equal(LOAN_ID);
      expect(await microloan.isLoanIdUsed(LOAN_ID)).to.equal(true);
    });

    it("lets the owner create a loan directly", async function () {
      const { microloan, financier, farmer } = await loadFixture(deployFixture);
      await expect(
        microloan
          .connect(await ethers.getSigner(await microloan.owner()))
          .createLoan(
            LOAN_ID,
            financier.address,
            farmer.address,
            PRINCIPAL,
            TOTAL_REPAYMENT,
            TERMS_HASH
          )
      ).to.emit(microloan, "LoanCreated");
    });

    it("rejects unauthorized creators", async function () {
      const { microloan, stranger, financier, farmer } = await loadFixture(deployFixture);
      await expect(
        microloan
          .connect(stranger)
          .createLoan(
            LOAN_ID,
            financier.address,
            farmer.address,
            PRINCIPAL,
            TOTAL_REPAYMENT,
            TERMS_HASH
          )
      ).to.be.revertedWith("Caller is not an authorized loan creator");
    });

    it("rejects duplicate loan ids", async function () {
      const { microloan, relayer, financier, farmer } = await loadFixture(offeredFixture);
      await expect(
        microloan
          .connect(relayer)
          .createLoan(
            LOAN_ID,
            financier.address,
            farmer.address,
            PRINCIPAL,
            TOTAL_REPAYMENT,
            TERMS_HASH
          )
      ).to.be.revertedWith("Loan id already exists");
    });

    it("prevents a farmer from having two active loans", async function () {
      const { microloan, relayer, financier, farmer } = await loadFixture(offeredFixture);
      await expect(
        microloan
          .connect(relayer)
          .createLoan(
            "LN-TEST-000002",
            financier.address,
            farmer.address,
            PRINCIPAL,
            TOTAL_REPAYMENT,
            TERMS_HASH
          )
      ).to.be.revertedWith("Farmer already has an active loan");
    });

    it("validates zero addresses, zero principal and invalid repayment", async function () {
      const { microloan, relayer, financier, farmer } = await loadFixture(deployFixture);

      await expect(
        microloan
          .connect(relayer)
          .createLoan(LOAN_ID, ethers.ZeroAddress, farmer.address, PRINCIPAL, TOTAL_REPAYMENT, TERMS_HASH)
      ).to.be.revertedWith("Financier address is required");

      await expect(
        microloan
          .connect(relayer)
          .createLoan(LOAN_ID, financier.address, ethers.ZeroAddress, PRINCIPAL, TOTAL_REPAYMENT, TERMS_HASH)
      ).to.be.revertedWith("Farmer address is required");

      await expect(
        microloan
          .connect(relayer)
          .createLoan(LOAN_ID, financier.address, financier.address, PRINCIPAL, TOTAL_REPAYMENT, TERMS_HASH)
      ).to.be.revertedWith("Financier and farmer must differ");

      await expect(
        microloan
          .connect(relayer)
          .createLoan(LOAN_ID, financier.address, farmer.address, 0, TOTAL_REPAYMENT, TERMS_HASH)
      ).to.be.revertedWith("Principal is required");

      await expect(
        microloan
          .connect(relayer)
          .createLoan(LOAN_ID, financier.address, farmer.address, PRINCIPAL, PRINCIPAL - 1n, TERMS_HASH)
      ).to.be.revertedWith("Repayment cannot be below principal");

      await expect(
        microloan
          .connect(relayer)
          .createLoan(LOAN_ID, financier.address, farmer.address, PRINCIPAL, TOTAL_REPAYMENT, ethers.ZeroHash)
      ).to.be.revertedWith("Terms hash is required");
    });
  });

  describe("acceptance, funding and disbursement", function () {
    it("allows only the assigned farmer to accept", async function () {
      const { microloan, stranger } = await loadFixture(offeredFixture);
      await expect(microloan.connect(stranger).acceptLoan(LOAN_ID)).to.be.revertedWith(
        "Caller is not the farmer"
      );
    });

    it("accepts an offered loan and records the timestamp", async function () {
      const { microloan, farmer } = await loadFixture(offeredFixture);
      await expect(microloan.connect(farmer).acceptLoan(LOAN_ID))
        .to.emit(microloan, "LoanAccepted")
        .withArgs(LOAN_ID, farmer.address, anyValue);
      const loan = await microloan.getLoan(LOAN_ID);
      expect(loan.status).to.equal(STATUS.ACCEPTED);
      expect(loan.acceptedAt).to.be.greaterThan(0);
    });

    it("rejects acceptance by a stranger and duplicate acceptance", async function () {
      const { microloan, farmer } = await loadFixture(acceptedFixture);
      await expect(microloan.connect(farmer).acceptLoan(LOAN_ID)).to.be.revertedWith(
        "Loan is not awaiting acceptance"
      );
    });

    it("requires the exact principal from the assigned financier", async function () {
      const { microloan, financier, stranger } = await loadFixture(acceptedFixture);

      await expect(
        microloan.connect(stranger).fundLoan(LOAN_ID, { value: PRINCIPAL })
      ).to.be.revertedWith("Caller is not the financier");

      await expect(
        microloan.connect(financier).fundLoan(LOAN_ID, { value: PRINCIPAL - 1n })
      ).to.be.revertedWith("Funding must equal principal");

      await expect(
        microloan.connect(financier).fundLoan(LOAN_ID, { value: PRINCIPAL + 1n })
      ).to.be.revertedWith("Funding must equal principal");
    });

    it("holds the funded principal until disbursement", async function () {
      const { microloan, financier } = await loadFixture(acceptedFixture);
      await expect(
        microloan.connect(financier).fundLoan(LOAN_ID, { value: PRINCIPAL })
      )
        .to.emit(microloan, "LoanFunded")
        .withArgs(LOAN_ID, financier.address, PRINCIPAL, anyValue);
      expect(await ethers.provider.getBalance(await microloan.getAddress())).to.equal(
        PRINCIPAL
      );
      expect((await microloan.getLoan(LOAN_ID)).status).to.equal(STATUS.FUNDED);
    });

    it("only lets the financier or owner disburse a funded loan", async function () {
      const { microloan, farmer, stranger, financier } = await loadFixture(fundedFixture);

      await expect(microloan.connect(farmer).disburseLoan(LOAN_ID)).to.be.revertedWith(
        "Caller is not the financier or owner"
      );
      await expect(microloan.connect(stranger).disburseLoan(LOAN_ID)).to.be.revertedWith(
        "Caller is not the financier or owner"
      );

      const before = await ethers.provider.getBalance(farmer.address);
      await expect(microloan.connect(financier).disburseLoan(LOAN_ID))
        .to.emit(microloan, "LoanDisbursed")
        .withArgs(LOAN_ID, farmer.address, PRINCIPAL, anyValue);
      const after = await ethers.provider.getBalance(farmer.address);
      expect(after - before).to.equal(PRINCIPAL);
      expect(await ethers.provider.getBalance(await microloan.getAddress())).to.equal(0);
    });

    it("allows the owner to disburse and rejects double disbursement", async function () {
      const { microloan, owner } = await loadFixture(fundedFixture);
      await microloan.connect(owner).disburseLoan(LOAN_ID);
      await expect(microloan.connect(owner).disburseLoan(LOAN_ID)).to.be.revertedWith(
        "Loan is not funded"
      );
    });
  });

  describe("repayment", function () {
    it("allows only the farmer to repay", async function () {
      const { microloan, stranger } = await loadFixture(activeFixture);
      await expect(
        microloan.connect(stranger).repayLoan(LOAN_ID, { value: 1000n })
      ).to.be.revertedWith("Caller is not the farmer");
    });

    it("allocates partial repayment to interest before principal", async function () {
      const { microloan, farmer, financier } = await loadFixture(activeFixture);
      const interest = TOTAL_REPAYMENT - PRINCIPAL;
      const payment = interest + 1000n;
      const before = await ethers.provider.getBalance(financier.address);

      await expect(microloan.connect(farmer).repayLoan(LOAN_ID, { value: payment }))
        .to.emit(microloan, "RepaymentRecorded")
        .withArgs(
          LOAN_ID,
          farmer.address,
          payment,
          1000n,
          interest,
          PRINCIPAL - 1000n,
          0n,
          anyValue
        );

      const after = await ethers.provider.getBalance(financier.address);
      expect(after - before).to.equal(payment);

      const loan = await microloan.getLoan(LOAN_ID);
      expect(loan.totalRepaidPaise).to.equal(payment);
      expect(loan.principalOutstandingPaise).to.equal(PRINCIPAL - 1000n);
      expect(loan.interestOutstandingPaise).to.equal(0);
    });

    it("completes the loan and frees the farmer on full repayment", async function () {
      const { microloan, farmer, financier, relayer } = await loadFixture(activeFixture);

      await expect(
        microloan.connect(farmer).repayLoan(LOAN_ID, { value: TOTAL_REPAYMENT })
      ).to.emit(microloan, "LoanCompleted");

      const loan = await microloan.getLoan(LOAN_ID);
      expect(loan.status).to.equal(STATUS.COMPLETED);
      expect(loan.completedAt).to.be.greaterThan(0);
      expect(loan.principalOutstandingPaise).to.equal(0);
      expect(loan.interestOutstandingPaise).to.equal(0);
      expect(loan.totalRepaidPaise).to.equal(TOTAL_REPAYMENT);
      expect(await microloan.activeLoanByFarmer(farmer.address)).to.equal("");

      await expect(
        microloan
          .connect(relayer)
          .createLoan(
            "LN-TEST-000002",
            financier.address,
            farmer.address,
            PRINCIPAL,
            TOTAL_REPAYMENT,
            TERMS_HASH
          )
      ).to.emit(microloan, "LoanCreated");
    });

    it("rejects overpayment and repayment before disbursement", async function () {
      const { microloan, farmer } = await loadFixture(activeFixture);
      await expect(
        microloan.connect(farmer).repayLoan(LOAN_ID, { value: TOTAL_REPAYMENT + 1n })
      ).to.be.revertedWith("Repayment exceeds outstanding balance");

      const funded = await loadFixture(fundedFixture);
      await expect(
        funded.microloan.connect(funded.farmer).repayLoan(LOAN_ID, { value: 1000n })
      ).to.be.revertedWith("Loan is not active");
    });

    it("handles multiple repayments before completion", async function () {
      const { microloan, farmer } = await loadFixture(activeFixture);
      await microloan.connect(farmer).repayLoan(LOAN_ID, { value: 5000n });
      let loan = await microloan.getLoan(LOAN_ID);
      expect(loan.status).to.equal(STATUS.ACTIVE);
      expect(loan.interestOutstandingPaise).to.equal(TOTAL_REPAYMENT - PRINCIPAL - 5000n);

      await microloan
        .connect(farmer)
        .repayLoan(LOAN_ID, { value: TOTAL_REPAYMENT - 5000n });
      loan = await microloan.getLoan(LOAN_ID);
      expect(loan.status).to.equal(STATUS.COMPLETED);
    });

    it("reports outstanding balances", async function () {
      const { microloan, farmer } = await loadFixture(activeFixture);
      await microloan.connect(farmer).repayLoan(LOAN_ID, { value: 5000n });
      const [principal, interest, total] = await microloan.getOutstanding(LOAN_ID);
      expect(principal).to.equal(PRINCIPAL);
      expect(interest).to.equal(TOTAL_REPAYMENT - PRINCIPAL - 5000n);
      expect(total).to.equal(TOTAL_REPAYMENT - 5000n);
    });
  });

  describe("cancellation and pausing", function () {
    it("cancels an offered loan and frees the farmer", async function () {
      const { microloan, financier, farmer, relayer } = await loadFixture(offeredFixture);
      await expect(microloan.connect(financier).cancelLoan(LOAN_ID))
        .to.emit(microloan, "LoanCancelled")
        .withArgs(LOAN_ID, financier.address, anyValue);

      expect((await microloan.getLoan(LOAN_ID)).status).to.equal(STATUS.CANCELLED);
      expect(await microloan.activeLoanByFarmer(farmer.address)).to.equal("");

      await expect(
        microloan
          .connect(relayer)
          .createLoan(
            "LN-TEST-000002",
            financier.address,
            farmer.address,
            PRINCIPAL,
            TOTAL_REPAYMENT,
            TERMS_HASH
          )
      ).to.emit(microloan, "LoanCreated");
    });

    it("cancels an accepted loan by the owner", async function () {
      const { microloan, owner } = await loadFixture(acceptedFixture);
      await expect(microloan.connect(owner).cancelLoan(LOAN_ID)).to.emit(
        microloan,
        "LoanCancelled"
      );
    });

    it("rejects cancellation after funding and by strangers", async function () {
      const { microloan, financier } = await loadFixture(fundedFixture);
      await expect(microloan.connect(financier).cancelLoan(LOAN_ID)).to.be.revertedWith(
        "Loan can only be cancelled before funding"
      );

      const offered = await loadFixture(offeredFixture);
      await expect(
        offered.microloan.connect(offered.stranger).cancelLoan(LOAN_ID)
      ).to.be.revertedWith("Caller is not the financier or owner");
    });

    it("blocks actions while paused and allows them after unpausing", async function () {
      const { microloan, owner, farmer, financier } = await loadFixture(offeredFixture);
      await microloan.connect(owner).pause();
      expect(await microloan.paused()).to.equal(true);

      await expect(microloan.connect(farmer).acceptLoan(LOAN_ID)).to.be.revertedWithCustomError(
        microloan,
        "EnforcedPause"
      );
      await expect(
        microloan
          .connect(owner)
          .createLoan(
            "LN-TEST-PAUSED",
            financier.address,
            farmer.address,
            PRINCIPAL,
            TOTAL_REPAYMENT,
            TERMS_HASH
          )
      ).to.be.revertedWithCustomError(microloan, "EnforcedPause");

      await microloan.connect(owner).unpause();
      await expect(microloan.connect(farmer).acceptLoan(LOAN_ID)).to.emit(
        microloan,
        "LoanAccepted"
      );
    });

    it("allows only the owner to pause", async function () {
      const { microloan, stranger } = await loadFixture(deployFixture);
      await expect(microloan.connect(stranger).pause()).to.be.revertedWithCustomError(
        microloan,
        "OwnableUnauthorizedAccount"
      );
    });
  });

  describe("lookups", function () {
    it("reverts for unknown loan ids", async function () {
      const { microloan } = await loadFixture(deployFixture);
      await expect(microloan.getLoan("missing")).to.be.revertedWith("Loan does not exist");
      await expect(microloan.getOutstanding("missing")).to.be.revertedWith(
        "Loan does not exist"
      );
    });
  });
});
