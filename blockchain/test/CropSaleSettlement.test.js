const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

const ROLE = { NONE: 0, FARMER: 1, DISTRIBUTOR: 2, TRANSPORT: 3, RETAILER: 4, CONSUMER: 5 };
const SALE_STATUS = {
  NONE: 0,
  CREATED: 1,
  LOCKED: 2,
  DISPUTED: 3,
  RELEASED: 4,
  REFUNDED: 5,
  CANCELLED: 6,
};

const BATCH_ID = "BATCH-SETTLEMENT-001";
const SALE_ID = "SALE-SETTLEMENT-001";
const IPFS_HASH = "QmCropSaleSettlementEvidence";
const QUANTITY = 100n;
const AMOUNT = ethers.parseEther("1");

async function deployFixture() {
  const [owner, farmer, distributor, transporter, retailer, stranger] = await ethers.getSigners();
  const SupplyChain = await ethers.getContractFactory("SupplyChain");
  const supplyChain = await SupplyChain.deploy();
  await supplyChain.waitForDeployment();

  await supplyChain.assignRole(farmer.address, ROLE.FARMER);
  await supplyChain.assignRole(distributor.address, ROLE.DISTRIBUTOR);
  await supplyChain.assignRole(transporter.address, ROLE.TRANSPORT);
  await supplyChain.assignRole(retailer.address, ROLE.RETAILER);

  const CropSaleSettlement = await ethers.getContractFactory("CropSaleSettlement");
  const settlement = await CropSaleSettlement.deploy(await supplyChain.getAddress());
  await settlement.waitForDeployment();

  return { supplyChain, settlement, owner, farmer, distributor, transporter, retailer, stranger };
}

async function farmerSaleLockedFixture() {
  const context = await deployFixture();
  const { supplyChain, settlement, farmer, distributor } = context;

  await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);
  await settlement.connect(farmer).createSale(
    SALE_ID,
    BATCH_ID,
    distributor.address,
    QUANTITY,
    AMOUNT
  );
  await settlement.connect(distributor).lockPayment(SALE_ID, { value: AMOUNT });

  return context;
}

async function farmerSaleReadyFixture() {
  const context = await farmerSaleLockedFixture();
  const { supplyChain, farmer, distributor } = context;
  await supplyChain
    .connect(farmer)
    .transferBatch(BATCH_ID, distributor.address, "Crop sold to distributor");
  return context;
}

async function retailerSaleLockedFixture() {
  const context = await deployFixture();
  const { supplyChain, settlement, farmer, distributor, retailer } = context;

  await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);
  await supplyChain
    .connect(farmer)
    .transferBatch(BATCH_ID, distributor.address, "Crop supplied to distributor");
  await settlement
    .connect(distributor)
    .createSale(SALE_ID, BATCH_ID, retailer.address, QUANTITY, AMOUNT);
  await settlement.connect(retailer).lockPayment(SALE_ID, { value: AMOUNT });

  return context;
}

async function retailerSaleReadyFixture() {
  const context = await retailerSaleLockedFixture();
  const { supplyChain, distributor, transporter, retailer } = context;

  await supplyChain
    .connect(distributor)
    .assignShipment(BATCH_ID, transporter.address, retailer.address);
  await supplyChain.connect(transporter).acceptTransportAssignment(BATCH_ID);
  await supplyChain.connect(transporter).confirmPickup(BATCH_ID, "Farm gate");
  await supplyChain.connect(transporter).confirmDelivery(BATCH_ID, "Retail Store Manager");
  await supplyChain.connect(retailer).confirmReceipt(BATCH_ID, "Received in good condition");

  return context;
}

describe("CropSaleSettlement", function () {
  describe("deployment and sale creation", function () {
    it("deploys with a supply chain address and owner", async function () {
      const { settlement, supplyChain, owner } = await loadFixture(deployFixture);

      expect(await settlement.owner()).to.equal(owner.address);
      expect(await settlement.supplyChain()).to.equal(await supplyChain.getAddress());
    });

    it("rejects a zero supply chain address", async function () {
      const CropSaleSettlement = await ethers.getContractFactory("CropSaleSettlement");
      await expect(CropSaleSettlement.deploy(ethers.ZeroAddress)).to.be.revertedWith(
        "Supply chain address is required"
      );
    });

    it("creates a farmer sale bound to the seller, buyer, batch, quantity and amount", async function () {
      const { supplyChain, settlement, farmer, distributor } = await loadFixture(deployFixture);
      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);

      await expect(
        settlement
          .connect(farmer)
          .createSale(SALE_ID, BATCH_ID, distributor.address, QUANTITY, AMOUNT)
      )
        .to.emit(settlement, "SaleCreated")
        .withArgs(
          SALE_ID,
          BATCH_ID,
          farmer.address,
          distributor.address,
          QUANTITY,
          AMOUNT,
          anyValue
        );

      const sale = await settlement.getSale(SALE_ID);
      expect(sale.batchId).to.equal(BATCH_ID);
      expect(sale.seller).to.equal(farmer.address);
      expect(sale.buyer).to.equal(distributor.address);
      expect(sale.quantity).to.equal(QUANTITY);
      expect(sale.amountWei).to.equal(AMOUNT);
      expect(sale.status).to.equal(SALE_STATUS.CREATED);
      expect(sale.exists).to.equal(true);
    });

    it("rejects duplicate sales, invalid buyers and non-owners", async function () {
      const { supplyChain, settlement, farmer, distributor, retailer } = await loadFixture(deployFixture);
      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);
      await settlement
        .connect(farmer)
        .createSale(SALE_ID, BATCH_ID, distributor.address, QUANTITY, AMOUNT);

      await expect(
        settlement
          .connect(farmer)
          .createSale(SALE_ID, BATCH_ID, distributor.address, QUANTITY, AMOUNT)
      ).to.be.revertedWith("Sale ID already exists");

      await expect(
        settlement
          .connect(farmer)
          .createSale("SALE-BAD-BUYER", BATCH_ID, retailer.address, QUANTITY, AMOUNT)
      ).to.be.revertedWith("Farmer sales require a distributor buyer");

      await expect(
        settlement
          .connect(distributor)
          .createSale("SALE-NOT-OWNER", BATCH_ID, retailer.address, QUANTITY, AMOUNT)
      ).to.be.revertedWith("Seller is not the current batch owner");
    });

    it("requires positive quantity and amount plus a distinct buyer", async function () {
      const { supplyChain, settlement, farmer, distributor } = await loadFixture(deployFixture);
      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);

      await expect(
        settlement.connect(farmer).createSale("SALE-ZERO-QTY", BATCH_ID, distributor.address, 0, AMOUNT)
      ).to.be.revertedWith("Quantity must be greater than zero");

      await expect(
        settlement.connect(farmer).createSale("SALE-ZERO-AMOUNT", BATCH_ID, distributor.address, QUANTITY, 0)
      ).to.be.revertedWith("Amount must be greater than zero");

      await expect(
        settlement
          .connect(farmer)
          .createSale("SALE-SELF", BATCH_ID, farmer.address, QUANTITY, AMOUNT)
      ).to.be.revertedWith("Buyer and seller must differ");
    });
  });

  describe("payment locking", function () {
    it("locks exactly the sale amount and records the active batch sale", async function () {
      const { settlement, distributor } = await loadFixture(farmerSaleLockedFixture);
      const sale = await settlement.getSale(SALE_ID);

      expect(sale.status).to.equal(SALE_STATUS.LOCKED);
      expect(await settlement.activeSaleByBatch(BATCH_ID)).to.equal(SALE_ID);
      expect(await ethers.provider.getBalance(await settlement.getAddress())).to.equal(AMOUNT);
      expect(sale.lockedAt).to.be.greaterThan(0);
      expect(distributor.address).to.equal(sale.buyer);
    });

    it("rejects non-buyers and partial or excessive payments", async function () {
      const { supplyChain, settlement, farmer, distributor, stranger } = await loadFixture(deployFixture);
      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);
      await settlement
        .connect(farmer)
        .createSale(SALE_ID, BATCH_ID, distributor.address, QUANTITY, AMOUNT);

      await expect(
        settlement.connect(stranger).lockPayment(SALE_ID, { value: AMOUNT })
      ).to.be.revertedWith("Only the buyer can lock payment");

      await expect(
        settlement.connect(distributor).lockPayment(SALE_ID, { value: AMOUNT - 1n })
      ).to.be.revertedWith("Payment amount must match the sale amount");

      await expect(
        settlement.connect(distributor).lockPayment(SALE_ID, { value: AMOUNT + 1n })
      ).to.be.revertedWith("Payment amount must match the sale amount");
    });

    it("blocks a second locked sale for the same batch", async function () {
      const { supplyChain, settlement, farmer, distributor, retailer } = await loadFixture(deployFixture);
      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);
      await settlement
        .connect(farmer)
        .createSale(SALE_ID, BATCH_ID, distributor.address, QUANTITY, AMOUNT);
      await settlement.connect(distributor).lockPayment(SALE_ID, { value: AMOUNT });

      await settlement
        .connect(farmer)
        .createSale("SALE-SECOND", BATCH_ID, distributor.address, QUANTITY, AMOUNT);
      await expect(
        settlement.connect(distributor).lockPayment("SALE-SECOND", { value: AMOUNT })
      ).to.be.revertedWith("Batch already has a locked sale");

      expect(retailer.address).to.not.equal(ethers.ZeroAddress);
    });
  });

  describe("farmer to distributor settlement", function () {
    it("releases to the farmer only after the distributor owns the batch", async function () {
      const { settlement, distributor } = await loadFixture(farmerSaleLockedFixture);

      await expect(settlement.connect(distributor).releasePayment(SALE_ID)).to.be.revertedWith(
        "Buyer does not own the batch yet"
      );

      const readyContext = await loadFixture(farmerSaleReadyFixture);
      await expect(
        readyContext.settlement.connect(readyContext.distributor).releasePayment(SALE_ID)
      )
        .to.emit(readyContext.settlement, "DeliveryConfirmedAndPaymentReleased")
        .withArgs(
          SALE_ID,
          BATCH_ID,
          readyContext.farmer.address,
          readyContext.distributor.address,
          AMOUNT,
          0,
          anyValue
        );

      const sale = await readyContext.settlement.getSale(SALE_ID);
      expect(sale.status).to.equal(SALE_STATUS.RELEASED);
      expect(await readyContext.settlement.activeSaleByBatch(BATCH_ID)).to.equal("");
      expect(await ethers.provider.getBalance(await readyContext.settlement.getAddress())).to.equal(0);
    });

    it("pays the full sale amount to the farmer and prevents duplicate release", async function () {
      const { settlement, farmer, distributor } = await loadFixture(farmerSaleReadyFixture);

      await expect(
        settlement.connect(distributor).releasePayment(SALE_ID)
      ).to.changeEtherBalances([farmer, settlement], [AMOUNT, -AMOUNT]);

      await expect(settlement.connect(distributor).releasePayment(SALE_ID)).to.be.revertedWith(
        "Sale is not locked"
      );
    });

    it("rejects release by a non-buyer", async function () {
      const { settlement, stranger } = await loadFixture(farmerSaleReadyFixture);
      await expect(settlement.connect(stranger).releasePayment(SALE_ID)).to.be.revertedWith(
        "Only the buyer can release payment"
      );
    });
  });

  describe("distributor to retailer settlement", function () {
    it("requires retailer receipt before release", async function () {
      const { settlement, retailer } = await loadFixture(retailerSaleLockedFixture);

      await expect(settlement.connect(retailer).releasePayment(SALE_ID)).to.be.revertedWith(
        "Buyer does not own the batch yet"
      );
    });

    it("releases to the distributor after verified retailer receipt", async function () {
      const { settlement, distributor, retailer } = await loadFixture(retailerSaleReadyFixture);

      await expect(
        settlement.connect(retailer).releasePayment(SALE_ID)
      ).to.emit(settlement, "DeliveryConfirmedAndPaymentReleased");

      const sale = await settlement.getSale(SALE_ID);
      expect(sale.status).to.equal(SALE_STATUS.RELEASED);
      expect(sale.seller).to.equal(distributor.address);
      expect(sale.buyer).to.equal(retailer.address);
    });
  });

  describe("cancellation, disputes and refunds", function () {
    it("allows either participant to cancel before payment is locked", async function () {
      const { supplyChain, settlement, farmer, distributor } = await loadFixture(deployFixture);
      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);
      await settlement
        .connect(farmer)
        .createSale(SALE_ID, BATCH_ID, distributor.address, QUANTITY, AMOUNT);

      await expect(settlement.connect(distributor).cancelSale(SALE_ID))
        .to.emit(settlement, "SaleCancelled")
        .withArgs(SALE_ID, BATCH_ID, distributor.address, anyValue);

      expect((await settlement.getSale(SALE_ID)).status).to.equal(SALE_STATUS.CANCELLED);
    });

    it("does not allow cancellation after payment is locked", async function () {
      const { settlement, distributor } = await loadFixture(farmerSaleLockedFixture);
      await expect(settlement.connect(distributor).cancelSale(SALE_ID)).to.be.revertedWith(
        "Only an unlocked sale can be cancelled"
      );
    });

    it("allows a participant to dispute a locked sale", async function () {
      const { settlement, distributor, stranger } = await loadFixture(farmerSaleLockedFixture);

      await expect(settlement.connect(stranger).raiseDispute(SALE_ID, "Not a participant")).to.be.revertedWith(
        "Only a sale participant can dispute"
      );

      await expect(settlement.connect(distributor).raiseDispute(SALE_ID, "Quantity mismatch"))
        .to.emit(settlement, "SaleDisputed")
        .withArgs(SALE_ID, BATCH_ID, distributor.address, "Quantity mismatch", anyValue);

      expect((await settlement.getSale(SALE_ID)).status).to.equal(SALE_STATUS.DISPUTED);
    });

    it("lets only the owner resolve a dispute and refunds the buyer", async function () {
      const { settlement, owner, distributor, stranger } = await loadFixture(farmerSaleLockedFixture);
      await settlement.connect(distributor).raiseDispute(SALE_ID, "Damaged goods");

      await expect(
        settlement.connect(stranger).resolveDispute(SALE_ID, false, "Unauthorized")
      ).to.be.revertedWithCustomError(settlement, "OwnableUnauthorizedAccount");

      await expect(
        settlement.connect(owner).resolveDispute(SALE_ID, false, "Refund approved")
      )
        .to.emit(settlement, "DisputeResolved")
        .withArgs(SALE_ID, BATCH_ID, owner.address, false, AMOUNT, "Refund approved", anyValue);

      const sale = await settlement.getSale(SALE_ID);
      expect(sale.status).to.equal(SALE_STATUS.REFUNDED);
      expect(await ethers.provider.getBalance(await settlement.getAddress())).to.equal(0);
    });

    it("lets the owner refund a locked sale without a dispute", async function () {
      const { settlement, owner, distributor } = await loadFixture(farmerSaleLockedFixture);

      await expect(settlement.connect(owner).refundBuyer(SALE_ID))
        .to.emit(settlement, "SaleRefunded")
        .withArgs(SALE_ID, BATCH_ID, distributor.address, AMOUNT, anyValue);

      expect((await settlement.getSale(SALE_ID)).status).to.equal(SALE_STATUS.REFUNDED);
    });
  });

  describe("pause and direct ETH", function () {
    it("pauses and unpauses sale actions", async function () {
      const { supplyChain, settlement, owner, farmer, distributor } = await loadFixture(deployFixture);
      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);

      await settlement.connect(owner).pause();
      await expect(
        settlement
          .connect(farmer)
          .createSale(SALE_ID, BATCH_ID, distributor.address, QUANTITY, AMOUNT)
      ).to.be.revertedWithCustomError(settlement, "EnforcedPause");

      await settlement.connect(owner).unpause();
      await settlement
        .connect(farmer)
        .createSale(SALE_ID, BATCH_ID, distributor.address, QUANTITY, AMOUNT);
      expect((await settlement.getSale(SALE_ID)).status).to.equal(SALE_STATUS.CREATED);
    });

    it("rejects direct ETH transfers", async function () {
      const { settlement, stranger } = await loadFixture(deployFixture);
      await expect(
        stranger.sendTransaction({ to: await settlement.getAddress(), value: 1n })
      ).to.be.revertedWith("Direct payments are not accepted");
    });
  });
});
