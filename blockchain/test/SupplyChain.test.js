const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

const ROLE = { NONE: 0, FARMER: 1, DISTRIBUTOR: 2, TRANSPORT: 3, RETAILER: 4, CONSUMER: 5 };
const BATCH_STATUS = {
  NONE: 0,
  REGISTERED: 1,
  AVAILABLE: 2,
  ASSIGNED: 3,
  IN_TRANSIT: 4,
  DELIVERED: 5,
  RECEIVED: 6,
  CANCELLED: 7,
};
const CUSTODY = { NONE: 0, FARMER: 1, DISTRIBUTOR: 2, TRANSPORTER: 3, RETAILER: 4 };
const SHIPMENT = { NONE: 0, ASSIGNED: 1, ACCEPTED: 2, PICKED_UP: 3, IN_TRANSIT: 4, DELIVERED: 5, RECEIVED: 6 };

const BATCH_ID = "BATCH-PHASE3-001";
const IPFS_HASH = "QmPhase3SupplyChainEvidence";

async function deploySupplyChainFixture() {
  const [owner, farmer, distributor, transporter, retailer, stranger] = await ethers.getSigners();
  const SupplyChain = await ethers.getContractFactory("SupplyChain");
  const supplyChain = await SupplyChain.deploy();
  await supplyChain.waitForDeployment();

  await supplyChain.assignRole(farmer.address, ROLE.FARMER);
  await supplyChain.assignRole(distributor.address, ROLE.DISTRIBUTOR);
  await supplyChain.assignRole(transporter.address, ROLE.TRANSPORT);
  await supplyChain.assignRole(retailer.address, ROLE.RETAILER);

  return { supplyChain, owner, farmer, distributor, transporter, retailer, stranger };
}

async function batchMovedToDistributorFixture() {
  const context = await deploySupplyChainFixture();
  const { supplyChain, farmer, distributor } = context;

  await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);
  await supplyChain
    .connect(farmer)
    .transferBatch(BATCH_ID, distributor.address, "Farmer dispatched batch to distributor");

  return context;
}

async function shipmentAssignedFixture() {
  const context = await batchMovedToDistributorFixture();
  const { supplyChain, distributor, transporter, retailer } = context;

  await supplyChain
    .connect(distributor)
    .assignShipment(BATCH_ID, transporter.address, retailer.address);

  return context;
}

async function shipmentPickedUpFixture() {
  const context = await shipmentAssignedFixture();
  const { supplyChain, transporter } = context;

  await supplyChain.connect(transporter).acceptTransportAssignment(BATCH_ID);
  await supplyChain.connect(transporter).confirmPickup(BATCH_ID, "Farm gate, Nashik");

  return context;
}

async function shipmentDeliveredFixture() {
  const context = await shipmentPickedUpFixture();
  const { supplyChain, transporter } = context;

  await supplyChain.connect(transporter).confirmDelivery(BATCH_ID, "Retail Store Manager");

  return context;
}

describe("SupplyChain Phase 3 lifecycle", function () {
  describe("roles and batch registration", function () {
    it("assigns farmer, distributor, transporter and retailer roles", async function () {
      const { supplyChain, farmer, distributor, transporter, retailer } = await loadFixture(deploySupplyChainFixture);

      expect(await supplyChain.getRole(farmer.address)).to.equal(ROLE.FARMER);
      expect(await supplyChain.getRole(distributor.address)).to.equal(ROLE.DISTRIBUTOR);
      expect(await supplyChain.getRole(transporter.address)).to.equal(ROLE.TRANSPORT);
      expect(await supplyChain.getRole(retailer.address)).to.equal(ROLE.RETAILER);
    });

    it("records a farmer batch with registered status and farmer custody", async function () {
      const { supplyChain, farmer } = await loadFixture(deploySupplyChainFixture);

      await expect(supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH))
        .to.emit(supplyChain, "BatchCreated")
        .withArgs(BATCH_ID, farmer.address, IPFS_HASH, anyValue);

      const batch = await supplyChain.getBatch(BATCH_ID);
      expect(batch.batchId).to.equal(BATCH_ID);
      expect(batch.farmer).to.equal(farmer.address);
      expect(batch.currentOwner).to.equal(farmer.address);

      const state = await supplyChain.getBatchState(BATCH_ID);
      expect(state.status).to.equal(BATCH_STATUS.REGISTERED);
      expect(state.custody).to.equal(CUSTODY.FARMER);
      expect(state.currentOwner).to.equal(farmer.address);
    });

    it("rejects duplicate batches and non-farmer creation", async function () {
      const { supplyChain, farmer, distributor } = await loadFixture(deploySupplyChainFixture);

      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);

      await expect(
        supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH)
      ).to.be.revertedWith("Batch already exists");

      await expect(
        supplyChain.connect(distributor).createBatch("BATCH-UNAUTHORIZED", IPFS_HASH)
      ).to.be.revertedWith("Only farmers can perform this action");
    });
  });

  describe("farmer to distributor ownership transfer", function () {
    it("transfers ownership to the distributor and records history", async function () {
      const { supplyChain, farmer, distributor } = await loadFixture(deploySupplyChainFixture);

      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);

      await expect(
        supplyChain
          .connect(farmer)
          .transferBatch(BATCH_ID, distributor.address, "Batch transferred to distributor")
      )
        .to.emit(supplyChain, "BatchTransferred")
        .withArgs(
          BATCH_ID,
          farmer.address,
          distributor.address,
          "Batch transferred to distributor",
          anyValue
        );

      const state = await supplyChain.getBatchState(BATCH_ID);
      expect(state.currentOwner).to.equal(distributor.address);
      expect(state.status).to.equal(BATCH_STATUS.AVAILABLE);
      expect(state.custody).to.equal(CUSTODY.DISTRIBUTOR);
      expect(await supplyChain.getBatchHistory(BATCH_ID)).to.deep.equal([
        farmer.address,
        distributor.address,
      ]);
    });

    it("rejects transfer by a non-owner or to an invalid role", async function () {
      const { supplyChain, farmer, distributor, transporter, stranger } = await loadFixture(deploySupplyChainFixture);

      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);

      await expect(
        supplyChain
          .connect(stranger)
          .transferBatch(BATCH_ID, distributor.address, "Unauthorized transfer")
      ).to.be.revertedWith("You are not the current owner");

      await expect(
        supplyChain
          .connect(farmer)
          .transferBatch(BATCH_ID, transporter.address, "Wrong recipient role")
      ).to.be.revertedWith("Farmer can only transfer to a distributor");
    });

    it("prevents a distributor from transferring while a shipment is active", async function () {
      const { supplyChain, distributor, transporter, retailer } = await loadFixture(shipmentAssignedFixture);

      await expect(
        supplyChain
          .connect(distributor)
          .transferBatch(BATCH_ID, retailer.address, "Attempted transfer during shipment")
      ).to.be.revertedWith("Batch is in transporter custody");
    });
  });

  describe("transporter assignment and shipment lifecycle", function () {
    it("allows only the current distributor owner to assign a valid transporter and retailer", async function () {
      const { supplyChain, farmer, distributor, transporter, retailer, stranger } = await loadFixture(
        batchMovedToDistributorFixture
      );

      await expect(
        supplyChain
          .connect(farmer)
          .assignShipment(BATCH_ID, transporter.address, retailer.address)
      ).to.be.revertedWith("Only distributors can assign a transporter");

      await expect(
        supplyChain
          .connect(distributor)
          .assignShipment(BATCH_ID, stranger.address, retailer.address)
      ).to.be.revertedWith("Transporter must have transport role");

      await expect(
        supplyChain
          .connect(distributor)
          .assignShipment(BATCH_ID, transporter.address, stranger.address)
      ).to.be.revertedWith("Recipient must be a retailer");

      await expect(
        supplyChain
          .connect(distributor)
          .assignShipment(BATCH_ID, transporter.address, retailer.address)
      )
        .to.emit(supplyChain, "ShipmentAssigned")
        .withArgs(
          BATCH_ID,
          distributor.address,
          transporter.address,
          retailer.address,
          anyValue
        );

      const shipment = await supplyChain.getShipment(BATCH_ID);
      expect(shipment.transporter).to.equal(transporter.address);
      expect(shipment.recipient).to.equal(retailer.address);
      expect(shipment.status).to.equal(SHIPMENT.ASSIGNED);
      expect(shipment.exists).to.equal(true);

      const state = await supplyChain.getBatchState(BATCH_ID);
      expect(state.currentOwner).to.equal(distributor.address);
      expect(state.status).to.equal(BATCH_STATUS.ASSIGNED);
      expect(state.custody).to.equal(CUSTODY.DISTRIBUTOR);
    });

    it("tracks acceptance, pickup, transit and delivery without changing ownership", async function () {
      const { supplyChain, distributor, transporter, retailer } = await loadFixture(shipmentAssignedFixture);

      await expect(
        supplyChain.connect(transporter).acceptTransportAssignment(BATCH_ID)
      ).to.emit(supplyChain, "TransportAssignmentAccepted");

      await expect(
        supplyChain.connect(transporter).confirmPickup(BATCH_ID, "Farm gate, Nashik")
      ).to.emit(supplyChain, "ShipmentPickedUp");

      let state = await supplyChain.getBatchState(BATCH_ID);
      expect(state.currentOwner).to.equal(distributor.address);
      expect(state.status).to.equal(BATCH_STATUS.IN_TRANSIT);
      expect(state.custody).to.equal(CUSTODY.TRANSPORTER);

      await expect(
        supplyChain
          .connect(transporter)
          .updateShipmentStatus(BATCH_ID, "In transit", "Nashik bypass")
      ).to.emit(supplyChain, "StatusUpdated");

      await expect(
        supplyChain.connect(transporter).confirmDelivery(BATCH_ID, "Retail Store Manager")
      )
        .to.emit(supplyChain, "ShipmentDelivered")
        .withArgs(
          BATCH_ID,
          transporter.address,
          retailer.address,
          "Retail Store Manager",
          anyValue
        );

      state = await supplyChain.getBatchState(BATCH_ID);
      expect(state.currentOwner).to.equal(distributor.address);
      expect(state.status).to.equal(BATCH_STATUS.DELIVERED);
      expect(state.custody).to.equal(CUSTODY.TRANSPORTER);

      const shipment = await supplyChain.getShipment(BATCH_ID);
      expect(shipment.status).to.equal(SHIPMENT.DELIVERED);
      expect(shipment.acceptedAt).to.be.greaterThan(0);
      expect(shipment.pickedUpAt).to.be.greaterThan(0);
      expect(shipment.deliveredAt).to.be.greaterThan(0);
    });

    it("rejects shipment actions from the wrong account or out of order", async function () {
      const { supplyChain, distributor, retailer, stranger } = await loadFixture(shipmentAssignedFixture);

      await expect(
        supplyChain.connect(stranger).acceptTransportAssignment(BATCH_ID)
      ).to.be.revertedWith("Only the assigned transporter can accept");

      await expect(
        supplyChain.connect(distributor).confirmDelivery(BATCH_ID, "Retail Store Manager")
      ).to.be.revertedWith("Only the assigned transporter can confirm delivery");

      await expect(
        supplyChain.connect(retailer).confirmReceipt(BATCH_ID, "Too early")
      ).to.be.revertedWith("Shipment is not delivered");
    });
  });

  describe("retailer receipt and ownership transfer", function () {
    it("transfers ownership to the assigned retailer only after receipt confirmation", async function () {
      const { supplyChain, farmer, distributor, retailer } = await loadFixture(shipmentDeliveredFixture);

      await expect(
        supplyChain.connect(retailer).confirmReceipt(BATCH_ID, "Received in good condition")
      )
        .to.emit(supplyChain, "RetailerReceiptConfirmed")
        .withArgs(
          BATCH_ID,
          retailer.address,
          distributor.address,
          "Received in good condition",
          anyValue
        );

      const state = await supplyChain.getBatchState(BATCH_ID);
      expect(state.currentOwner).to.equal(retailer.address);
      expect(state.status).to.equal(BATCH_STATUS.RECEIVED);
      expect(state.custody).to.equal(CUSTODY.RETAILER);

      const shipment = await supplyChain.getShipment(BATCH_ID);
      expect(shipment.status).to.equal(SHIPMENT.RECEIVED);
      expect(shipment.receivedAt).to.be.greaterThan(0);

      const history = await supplyChain.getBatchHistory(BATCH_ID);
      expect(history).to.deep.equal([farmer.address, distributor.address, retailer.address]);
    });

    it("rejects receipt confirmation from an account other than the assigned retailer", async function () {
      const { supplyChain, distributor, transporter, retailer, stranger } = await loadFixture(shipmentDeliveredFixture);

      await expect(
        supplyChain.connect(stranger).confirmReceipt(BATCH_ID, "Unauthorized receipt")
      ).to.be.revertedWith("Only the assigned retailer can confirm receipt");

      await expect(
        supplyChain.connect(distributor).confirmReceipt(BATCH_ID, "Distributor receipt")
      ).to.be.revertedWith("Only the assigned retailer can confirm receipt");

      await expect(
        supplyChain.connect(transporter).confirmReceipt(BATCH_ID, "Transporter receipt")
      ).to.be.revertedWith("Only the assigned retailer can confirm receipt");

      expect((await supplyChain.getBatchState(BATCH_ID)).currentOwner).to.equal(distributor.address);
      expect(await supplyChain.getRole(retailer.address)).to.equal(ROLE.RETAILER);
    });

    it("prevents duplicate receipt confirmation", async function () {
      const { supplyChain, retailer } = await loadFixture(shipmentDeliveredFixture);

      await supplyChain.connect(retailer).confirmReceipt(BATCH_ID, "First receipt");
      await expect(
        supplyChain.connect(retailer).confirmReceipt(BATCH_ID, "Second receipt")
      ).to.be.revertedWith("Shipment is not delivered");
    });
  });

  describe("quality and legacy status controls", function () {
    it("allows the current owner to record quality and blocks unrelated accounts", async function () {
      const { supplyChain, farmer, stranger } = await loadFixture(deploySupplyChainFixture);

      await supplyChain.connect(farmer).createBatch(BATCH_ID, IPFS_HASH);

      await expect(
        supplyChain.connect(farmer).recordQuality(BATCH_ID, "QmQualityOwnerRecord")
      ).to.emit(supplyChain, "QualityRecorded");

      await expect(
        supplyChain.connect(stranger).recordQuality(BATCH_ID, "QmUnauthorizedQuality")
      ).to.be.revertedWith("Unauthorized to record quality");
    });

    it("allows the assigned transporter to record quality after pickup", async function () {
      const { supplyChain, transporter } = await loadFixture(shipmentPickedUpFixture);

      await expect(
        supplyChain.connect(transporter).recordQuality(BATCH_ID, "QmTransporterQualityRecord")
      ).to.emit(supplyChain, "QualityRecorded");

      const records = await supplyChain.getQualityRecords(BATCH_ID);
      expect(records).to.have.lengthOf(1);
      expect(records[0].recordedBy).to.equal(transporter.address);
    });

    it("restricts legacy status updates to the current owner or assigned transporter", async function () {
      const { supplyChain, distributor, stranger } = await loadFixture(batchMovedToDistributorFixture);

      await expect(
        supplyChain.connect(stranger).updateStatus(BATCH_ID, "In transit", "Unknown")
      ).to.be.revertedWith("Unauthorized to update status");

      await expect(
        supplyChain.connect(distributor).updateStatus(BATCH_ID, "Inventory checked", "Distribution hub")
      ).to.emit(supplyChain, "StatusUpdated");
    });
  });
});
