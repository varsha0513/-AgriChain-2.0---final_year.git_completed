// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title MarketplaceEscrow
 * @dev Holds buyer funds in escrow for agricultural marketplace orders and
 *      releases them to the seller only after the buyer confirms delivery.
 *      Deployed separately from SupplyChain so existing traceability data is untouched.
 */
contract MarketplaceEscrow is ReentrancyGuard {
    enum OrderStatus { None, Locked, Delivered, Released, Disputed, Refunded }

    struct EscrowOrder {
        string orderId;
        address buyer;
        address seller;
        uint256 amount;
        OrderStatus status;
        uint256 createdAt;
        uint256 updatedAt;
    }

    address public owner;

    mapping(string => EscrowOrder) private orders;
    string[] public orderIds;

    event OrderCreated(
        string indexed orderId,
        address indexed buyer,
        address indexed seller,
        uint256 amount,
        uint256 timestamp
    );
    event DeliveryConfirmed(string indexed orderId, address indexed buyer, uint256 timestamp);
    event PaymentReleased(string indexed orderId, address indexed seller, uint256 amount, uint256 timestamp);
    event OrderDisputed(string indexed orderId, address indexed buyer, string reason, uint256 timestamp);
    event OrderRefunded(string indexed orderId, address indexed buyer, uint256 amount, uint256 timestamp);
    event DisputeResolved(
        string indexed orderId,
        bool releaseToSeller,
        address indexed resolver,
        uint256 amount,
        uint256 timestamp
    );

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can perform this action");
        _;
    }

    modifier orderExists(string memory _orderId) {
        require(orders[_orderId].status != OrderStatus.None, "Order does not exist");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    /**
     * @dev Buyer locks the payment for an order.
     * @param _orderId Off-chain order identifier (unique).
     * @param _seller  Seller wallet that will receive funds on release.
     */
    function createOrder(string memory _orderId, address _seller) external payable nonReentrant {
        require(bytes(_orderId).length > 0, "Order ID required");
        require(_seller != address(0), "Invalid seller");
        require(_seller != msg.sender, "Seller cannot be buyer");
        require(msg.value > 0, "Payment amount required");
        require(orders[_orderId].status == OrderStatus.None, "Order already exists");

        orders[_orderId] = EscrowOrder({
            orderId: _orderId,
            buyer: msg.sender,
            seller: _seller,
            amount: msg.value,
            status: OrderStatus.Locked,
            createdAt: block.timestamp,
            updatedAt: block.timestamp
        });
        orderIds.push(_orderId);

        emit OrderCreated(_orderId, msg.sender, _seller, msg.value, block.timestamp);
    }

    /**
     * @dev Buyer confirms receipt of the product.
     */
    function confirmDelivery(string memory _orderId) external orderExists(_orderId) {
        EscrowOrder storage order = orders[_orderId];
        require(msg.sender == order.buyer, "Only buyer can confirm delivery");
        require(order.status == OrderStatus.Locked, "Order not in locked state");

        order.status = OrderStatus.Delivered;
        order.updatedAt = block.timestamp;

        emit DeliveryConfirmed(_orderId, msg.sender, block.timestamp);
    }

    /**
     * @dev Releases escrowed funds to the seller. Only permitted after delivery is confirmed.
     */
    function releasePayment(string memory _orderId) external nonReentrant orderExists(_orderId) {
        EscrowOrder storage order = orders[_orderId];
        require(order.status == OrderStatus.Delivered, "Delivery not confirmed");
        require(msg.sender == order.buyer || msg.sender == owner, "Not authorized to release");

        order.status = OrderStatus.Released;
        order.updatedAt = block.timestamp;

        (bool ok, ) = payable(order.seller).call{value: order.amount}("");
        require(ok, "Payment transfer failed");

        emit PaymentReleased(_orderId, order.seller, order.amount, block.timestamp);
    }

    /**
     * @dev Buyer raises a dispute, blocking release.
     */
    function raiseDispute(string memory _orderId, string memory _reason) external orderExists(_orderId) {
        EscrowOrder storage order = orders[_orderId];
        require(msg.sender == order.buyer, "Only buyer can dispute");
        require(order.status == OrderStatus.Locked, "Order not in locked state");

        order.status = OrderStatus.Disputed;
        order.updatedAt = block.timestamp;

        emit OrderDisputed(_orderId, msg.sender, _reason, block.timestamp);
    }

    /**
     * @dev Owner refunds a disputed order back to the buyer.
     */
    function refund(string memory _orderId) external nonReentrant orderExists(_orderId) {
        EscrowOrder storage order = orders[_orderId];
        require(msg.sender == owner, "Only owner can refund");
        require(order.status == OrderStatus.Disputed, "Only disputed orders can be refunded");

        order.status = OrderStatus.Refunded;
        order.updatedAt = block.timestamp;

        (bool ok, ) = payable(order.buyer).call{value: order.amount}("");
        require(ok, "Refund failed");

        emit OrderRefunded(_orderId, order.buyer, order.amount, block.timestamp);
    }

    /**
     * @dev Owner resolves a disputed order by either refunding the buyer or
     *      releasing the escrowed funds to the seller. Only the contract owner
     *      (the authorized administrator) may call this, and only while the
     *      order is in the Disputed state, which prevents duplicate refunds
     *      and duplicate releases.
     * @param _orderId         Off-chain order identifier.
     * @param _releaseToSeller true to pay the seller, false to refund the buyer.
     */
    function resolveDispute(string memory _orderId, bool _releaseToSeller)
        external
        nonReentrant
        orderExists(_orderId)
    {
        EscrowOrder storage order = orders[_orderId];
        require(msg.sender == owner, "Only owner can resolve");
        require(order.status == OrderStatus.Disputed, "Order not disputed");

        address payable recipient = _releaseToSeller ? payable(order.seller) : payable(order.buyer);

        // Checks-effects-interactions: finalize state before transferring.
        order.status = _releaseToSeller ? OrderStatus.Released : OrderStatus.Refunded;
        order.updatedAt = block.timestamp;

        (bool ok, ) = recipient.call{value: order.amount}("");
        require(ok, "Transfer failed");

        emit DisputeResolved(_orderId, _releaseToSeller, msg.sender, order.amount, block.timestamp);
    }

    function getOrder(string memory _orderId)
        external
        view
        orderExists(_orderId)
        returns (
            string memory orderId,
            address buyer,
            address seller,
            uint256 amount,
            OrderStatus status,
            uint256 createdAt,
            uint256 updatedAt
        )
    {
        EscrowOrder storage order = orders[_orderId];
        return (
            order.orderId,
            order.buyer,
            order.seller,
            order.amount,
            order.status,
            order.createdAt,
            order.updatedAt
        );
    }

    function getOrderCount() external view returns (uint256) {
        return orderIds.length;
    }

    function transferOwnership(address _newOwner) external onlyOwner {
        require(_newOwner != address(0), "Invalid owner address");
        owner = _newOwner;
    }
}
