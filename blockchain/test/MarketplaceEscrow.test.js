const { expect } = require("chai");
const { ethers } = require("hardhat");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

describe("MarketplaceEscrow", function () {
  let escrow;
  let owner;
  let buyer;
  let seller;
  let attacker;

  const orderId = "ORD-TEST-1";
  const amount = ethers.parseEther("1");

  beforeEach(async function () {
    [owner, buyer, seller, attacker] = await ethers.getSigners();
    const MarketplaceEscrow = await ethers.getContractFactory("MarketplaceEscrow");
    escrow = await MarketplaceEscrow.deploy();
    await escrow.waitForDeployment();
  });

  it("locks the buyer payment when an order is created", async function () {
    await expect(
      escrow.connect(buyer).createOrder(orderId, seller.address, { value: amount })
    )
      .to.emit(escrow, "OrderCreated")
      .withArgs(orderId, buyer.address, seller.address, amount, anyValue);

    const order = await escrow.getOrder(orderId);
    expect(order.amount).to.equal(amount);
    expect(order.buyer).to.equal(buyer.address);
    expect(order.seller).to.equal(seller.address);
  });

  it("rejects zero-value orders and duplicate order IDs", async function () {
    await expect(
      escrow.connect(buyer).createOrder(orderId, seller.address, { value: 0 })
    ).to.be.revertedWith("Payment amount required");

    await escrow.connect(buyer).createOrder(orderId, seller.address, { value: amount });
    await expect(
      escrow.connect(attacker).createOrder(orderId, seller.address, { value: amount })
    ).to.be.revertedWith("Order already exists");
  });

  it("prevents premature release before delivery confirmation", async function () {
    await escrow.connect(buyer).createOrder(orderId, seller.address, { value: amount });
    await expect(escrow.connect(buyer).releasePayment(orderId)).to.be.revertedWith(
      "Delivery not confirmed"
    );
  });

  it("only allows the buyer to confirm delivery", async function () {
    await escrow.connect(buyer).createOrder(orderId, seller.address, { value: amount });
    await expect(
      escrow.connect(attacker).confirmDelivery(orderId)
    ).to.be.revertedWith("Only buyer can confirm delivery");
  });

  it("releases funds to the seller after delivery is confirmed", async function () {
    await escrow.connect(buyer).createOrder(orderId, seller.address, { value: amount });
    await escrow.connect(buyer).confirmDelivery(orderId);

    const before = await ethers.provider.getBalance(seller.address);
    await expect(escrow.connect(buyer).releasePayment(orderId))
      .to.emit(escrow, "PaymentReleased")
      .withArgs(orderId, seller.address, amount, anyValue);
    const after = await ethers.provider.getBalance(seller.address);

    expect(after - before).to.equal(amount);

    const order = await escrow.getOrder(orderId);
    expect(order.status).to.equal(3); // Released
  });

  it("blocks release when the order is disputed and lets the owner refund", async function () {
    await escrow.connect(buyer).createOrder(orderId, seller.address, { value: amount });
    await escrow.connect(buyer).raiseDispute(orderId, "Damaged goods");

    await expect(escrow.connect(buyer).releasePayment(orderId)).to.be.revertedWith(
      "Delivery not confirmed"
    );

    const before = await ethers.provider.getBalance(buyer.address);
    await escrow.connect(owner).refund(orderId);
    const after = await ethers.provider.getBalance(buyer.address);

    expect(after - before).to.equal(amount);
  });

  it("prevents non-buyers from disputing", async function () {
    await escrow.connect(buyer).createOrder(orderId, seller.address, { value: amount });
    await expect(
      escrow.connect(attacker).raiseDispute(orderId, "not mine")
    ).to.be.revertedWith("Only buyer can dispute");
  });

  it("lets the owner resolve a dispute with a full refund to the buyer", async function () {
    await escrow.connect(buyer).createOrder(orderId, seller.address, { value: amount });
    await escrow.connect(buyer).raiseDispute(orderId, "Damaged goods");

    const before = await ethers.provider.getBalance(buyer.address);
    await expect(escrow.connect(owner).resolveDispute(orderId, false))
      .to.emit(escrow, "DisputeResolved")
      .withArgs(orderId, false, owner.address, amount, anyValue);
    const after = await ethers.provider.getBalance(buyer.address);

    expect(after - before).to.equal(amount);

    const order = await escrow.getOrder(orderId);
    expect(order.status).to.equal(5); // Refunded
  });

  it("lets the owner resolve a dispute by releasing funds to the seller", async function () {
    await escrow.connect(buyer).createOrder(orderId, seller.address, { value: amount });
    await escrow.connect(buyer).raiseDispute(orderId, "Late delivery");

    const before = await ethers.provider.getBalance(seller.address);
    await expect(escrow.connect(owner).resolveDispute(orderId, true))
      .to.emit(escrow, "DisputeResolved")
      .withArgs(orderId, true, owner.address, amount, anyValue);
    const after = await ethers.provider.getBalance(seller.address);

    expect(after - before).to.equal(amount);

    const order = await escrow.getOrder(orderId);
    expect(order.status).to.equal(3); // Released
  });

  it("rejects dispute resolution from non-owners and for non-disputed orders", async function () {
    await escrow.connect(buyer).createOrder(orderId, seller.address, { value: amount });

    // Not disputed yet -> even the owner cannot resolve.
    await expect(
      escrow.connect(owner).resolveDispute(orderId, false)
    ).to.be.revertedWith("Order not disputed");

    await escrow.connect(buyer).raiseDispute(orderId, "Issue");

    // Only the owner may resolve.
    await expect(
      escrow.connect(attacker).resolveDispute(orderId, false)
    ).to.be.revertedWith("Only owner can resolve");
  });

  it("prevents a duplicate refund/release after resolution", async function () {
    await escrow.connect(buyer).createOrder(orderId, seller.address, { value: amount });
    await escrow.connect(buyer).raiseDispute(orderId, "Issue");

    await escrow.connect(owner).resolveDispute(orderId, false);

    // Second resolution attempt must fail (status is no longer Disputed).
    await expect(
      escrow.connect(owner).resolveDispute(orderId, true)
    ).to.be.revertedWith("Order not disputed");
  });
});
