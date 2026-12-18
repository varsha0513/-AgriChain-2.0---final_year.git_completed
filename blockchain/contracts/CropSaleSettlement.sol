// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";

interface ISupplyChain {
    function getBatchState(
        string calldata batchId
    ) external view returns (uint8 status, uint8 custody, address currentOwner);

    function getRole(address user) external view returns (uint8 role);
}

interface IMicroloan {
    function activeLoanByFarmer(address farmer) external view returns (string memory);

    function getAutoRepaymentTerms(
        string calldata loanId
    )
        external
        view
        returns (
            address farmer,
            address financier,
            uint16 autoRepaymentBps,
            bool autoRepaymentAuthorized,
            uint8 status,
            uint256 totalOutstandingPaise
        );

    function repayFromSettlement(
        string calldata loanId,
        string calldata saleId,
        uint256 amountPaise
    ) external payable returns (uint256 principalPortionPaise, uint256 interestPortionPaise);
}

contract CropSaleSettlement is Ownable, Pausable, ReentrancyGuard {
    enum SaleStatus {
        None,
        Created,
        Locked,
        Disputed,
        Released,
        Refunded,
        Cancelled
    }

    struct Sale {
        string saleId;
        string batchId;
        address seller;
        address buyer;
        uint256 quantity;
        uint256 amountWei;
        SaleStatus status;
        uint256 createdAt;
        uint256 lockedAt;
        uint256 releasedAt;
        uint256 refundedAt;
        string loanId;
        uint256 repaymentAmountWei;
        uint256 farmerAmountWei;
        bool exists;
    }

    uint8 private constant ROLE_FARMER = 1;
    uint8 private constant ROLE_DISTRIBUTOR = 2;
    uint8 private constant ROLE_RETAILER = 4;

    uint8 private constant BATCH_REGISTERED = 1;
    uint8 private constant BATCH_AVAILABLE = 2;
    uint8 private constant BATCH_RECEIVED = 6;

    uint8 private constant LOAN_STATUS_ACTIVE = 4;

    ISupplyChain public immutable supplyChain;
    IMicroloan public microloan;

    mapping(string => Sale) private sales;
    mapping(string => string) public activeSaleByBatch;

    event SaleCreated(
        string indexed saleId,
        string indexed batchId,
        address indexed seller,
        address buyer,
        uint256 quantity,
        uint256 amountWei,
        uint256 timestamp
    );

    event PaymentLocked(
        string indexed saleId,
        string indexed batchId,
        address indexed buyer,
        uint256 amountWei,
        uint256 timestamp
    );

    event DeliveryConfirmedAndPaymentReleased(
        string indexed saleId,
        string indexed batchId,
        address indexed seller,
        address buyer,
        uint256 sellerAmountWei,
        uint256 repaymentAmountWei,
        uint256 timestamp
    );

    event SaleDisputed(
        string indexed saleId,
        string indexed batchId,
        address indexed raisedBy,
        string reason,
        uint256 timestamp
    );

    event DisputeResolved(
        string indexed saleId,
        string indexed batchId,
        address indexed resolver,
        bool releaseToSeller,
        uint256 amountWei,
        string notes,
        uint256 timestamp
    );

    event SaleCancelled(
        string indexed saleId,
        string indexed batchId,
        address indexed cancelledBy,
        uint256 timestamp
    );

    event SaleRefunded(
        string indexed saleId,
        string indexed batchId,
        address indexed buyer,
        uint256 amountWei,
        uint256 timestamp
    );

    event MicroloanUpdated(address indexed microloan, uint256 timestamp);

    event SaleLoanLinked(
        string indexed saleId,
        string indexed loanId,
        address indexed farmer,
        uint256 timestamp
    );

    event AutomaticRepaymentApplied(
        string indexed saleId,
        string indexed loanId,
        address indexed farmer,
        address financier,
        uint256 saleAmountWei,
        uint256 repaymentAmountWei,
        uint256 farmerAmountWei,
        uint256 remainingOutstandingPaise,
        uint256 timestamp
    );

    modifier saleExists(string calldata saleId) {
        require(sales[saleId].exists, "Sale does not exist");
        _;
    }

    constructor(address supplyChainAddress) Ownable(msg.sender) {
        require(supplyChainAddress != address(0), "Supply chain address is required");
        supplyChain = ISupplyChain(supplyChainAddress);
    }

    function setMicroloan(address microloanAddress) external onlyOwner {
        require(microloanAddress != address(0), "Microloan address is required");
        microloan = IMicroloan(microloanAddress);
        emit MicroloanUpdated(microloanAddress, block.timestamp);
    }

    function createSale(
        string calldata saleId,
        string calldata batchId,
        address buyer,
        uint256 quantity,
        uint256 amountWei
    ) external whenNotPaused {
        require(bytes(saleId).length > 0, "Sale ID is required");
        require(bytes(batchId).length > 0, "Batch ID is required");
        require(!sales[saleId].exists, "Sale ID already exists");
        require(buyer != address(0), "Buyer is required");
        require(buyer != msg.sender, "Buyer and seller must differ");
        require(quantity > 0, "Quantity must be greater than zero");
        require(amountWei > 0, "Amount must be greater than zero");

        _assertBatchForSeller(batchId, msg.sender);

        uint8 sellerRole = supplyChain.getRole(msg.sender);
        uint8 buyerRole = supplyChain.getRole(buyer);

        if (sellerRole == ROLE_FARMER) {
            require(buyerRole == ROLE_DISTRIBUTOR, "Farmer sales require a distributor buyer");
        } else if (sellerRole == ROLE_DISTRIBUTOR) {
            require(buyerRole == ROLE_RETAILER, "Distributor sales require a retailer buyer");
        } else {
            revert("Seller must be a farmer or distributor");
        }

        sales[saleId] = Sale({
            saleId: saleId,
            batchId: batchId,
            seller: msg.sender,
            buyer: buyer,
            quantity: quantity,
            amountWei: amountWei,
            status: SaleStatus.Created,
            createdAt: block.timestamp,
            lockedAt: 0,
            releasedAt: 0,
            refundedAt: 0,
            loanId: "",
            repaymentAmountWei: 0,
            farmerAmountWei: 0,
            exists: true
        });

        if (sellerRole == ROLE_FARMER) {
            _linkActiveLoan(sales[saleId]);
        }

        emit SaleCreated(
            saleId,
            batchId,
            msg.sender,
            buyer,
            quantity,
            amountWei,
            block.timestamp
        );
    }

    function linkLoanToSale(
        string calldata saleId,
        string calldata loanId
    ) external saleExists(saleId) whenNotPaused {
        Sale storage sale = sales[saleId];
        require(msg.sender == sale.seller, "Only the seller can link a loan");
        require(
            sale.status == SaleStatus.Created || sale.status == SaleStatus.Locked,
            "Sale can no longer be linked"
        );
        require(bytes(sale.loanId).length == 0, "Sale already has a linked loan");
        require(
            supplyChain.getRole(sale.seller) == ROLE_FARMER,
            "Only farmer sales can be linked"
        );
        _linkLoan(sale, loanId);
    }

    function lockPayment(
        string calldata saleId
    ) external payable saleExists(saleId) whenNotPaused nonReentrant {
        Sale storage sale = sales[saleId];
        require(msg.sender == sale.buyer, "Only the buyer can lock payment");
        require(sale.status == SaleStatus.Created, "Sale is not awaiting payment");
        require(msg.value == sale.amountWei, "Payment amount must match the sale amount");
        require(bytes(activeSaleByBatch[sale.batchId]).length == 0, "Batch already has a locked sale");

        _assertBatchForSeller(sale.batchId, sale.seller);

        sale.status = SaleStatus.Locked;
        sale.lockedAt = block.timestamp;
        activeSaleByBatch[sale.batchId] = saleId;

        emit PaymentLocked(saleId, sale.batchId, msg.sender, msg.value, block.timestamp);
    }

    function releasePayment(
        string calldata saleId
    ) external saleExists(saleId) whenNotPaused nonReentrant {
        Sale storage sale = sales[saleId];
        require(msg.sender == sale.buyer, "Only the buyer can release payment");
        require(sale.status == SaleStatus.Locked, "Sale is not locked");
        _assertReleaseReady(sale);
        _release(sale);
    }

    function cancelSale(
        string calldata saleId
    ) external saleExists(saleId) whenNotPaused nonReentrant {
        Sale storage sale = sales[saleId];
        require(msg.sender == sale.seller || msg.sender == sale.buyer, "Only a sale participant can cancel");
        require(sale.status == SaleStatus.Created, "Only an unlocked sale can be cancelled");

        sale.status = SaleStatus.Cancelled;
        _clearActiveSale(sale);

        emit SaleCancelled(saleId, sale.batchId, msg.sender, block.timestamp);
    }

    function raiseDispute(
        string calldata saleId,
        string calldata reason
    ) external saleExists(saleId) whenNotPaused nonReentrant {
        Sale storage sale = sales[saleId];
        require(msg.sender == sale.seller || msg.sender == sale.buyer, "Only a sale participant can dispute");
        require(sale.status == SaleStatus.Locked, "Only a locked sale can be disputed");
        require(bytes(reason).length > 0, "Dispute reason is required");

        sale.status = SaleStatus.Disputed;

        emit SaleDisputed(saleId, sale.batchId, msg.sender, reason, block.timestamp);
    }

    function resolveDispute(
        string calldata saleId,
        bool releaseToSeller,
        string calldata notes
    ) external onlyOwner saleExists(saleId) whenNotPaused nonReentrant {
        Sale storage sale = sales[saleId];
        require(sale.status == SaleStatus.Disputed, "Sale is not disputed");

        if (releaseToSeller) {
            _assertReleaseReady(sale);
            emit DisputeResolved(
                saleId,
                sale.batchId,
                msg.sender,
                true,
                sale.amountWei,
                notes,
                block.timestamp
            );
            _release(sale);
        } else {
            emit DisputeResolved(
                saleId,
                sale.batchId,
                msg.sender,
                false,
                sale.amountWei,
                notes,
                block.timestamp
            );
            _refund(sale);
        }
    }

    function refundBuyer(
        string calldata saleId
    ) external onlyOwner saleExists(saleId) whenNotPaused nonReentrant {
        Sale storage sale = sales[saleId];
        require(
            sale.status == SaleStatus.Locked || sale.status == SaleStatus.Disputed,
            "Sale cannot be refunded"
        );
        _refund(sale);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function getSale(
        string calldata saleId
    )
        external
        view
        returns (
            string memory batchId,
            address seller,
            address buyer,
            uint256 quantity,
            uint256 amountWei,
            SaleStatus status,
            uint256 createdAt,
            uint256 lockedAt,
            uint256 releasedAt,
            uint256 refundedAt,
            bool exists
        )
    {
        Sale storage sale = sales[saleId];
        return (
            sale.batchId,
            sale.seller,
            sale.buyer,
            sale.quantity,
            sale.amountWei,
            sale.status,
            sale.createdAt,
            sale.lockedAt,
            sale.releasedAt,
            sale.refundedAt,
            sale.exists
        );
    }

    function getSaleLoan(
        string calldata saleId
    )
        external
        view
        saleExists(saleId)
        returns (
            string memory loanId,
            uint256 repaymentAmountWei,
            uint256 farmerAmountWei
        )
    {
        Sale storage sale = sales[saleId];
        return (sale.loanId, sale.repaymentAmountWei, sale.farmerAmountWei);
    }

    function _assertBatchForSeller(string memory batchId, address seller) internal view {
        (uint8 status, , address currentOwner) = supplyChain.getBatchState(batchId);
        require(currentOwner == seller, "Seller is not the current batch owner");

        uint8 sellerRole = supplyChain.getRole(seller);
        if (sellerRole == ROLE_FARMER) {
            require(status == BATCH_REGISTERED, "Farmer batch is not available for sale");
        } else if (sellerRole == ROLE_DISTRIBUTOR) {
            require(status == BATCH_AVAILABLE, "Distributor batch is not available for sale");
        } else {
            revert("Seller must be a farmer or distributor");
        }
    }

    function _assertReleaseReady(Sale storage sale) internal view {
        (uint8 status, , address currentOwner) = supplyChain.getBatchState(sale.batchId);
        require(currentOwner == sale.buyer, "Buyer does not own the batch yet");

        uint8 buyerRole = supplyChain.getRole(sale.buyer);
        if (buyerRole == ROLE_DISTRIBUTOR) {
            require(status == BATCH_AVAILABLE, "Distributor has not received the batch");
        } else if (buyerRole == ROLE_RETAILER) {
            require(status == BATCH_RECEIVED, "Retailer has not confirmed receipt");
        } else {
            revert("Buyer role cannot receive this sale");
        }
    }

    function _release(
        Sale storage sale
    )
        internal
        returns (uint256 farmerAmount, uint256 repaymentAmount, uint256 remainingOutstanding)
    {
        _linkActiveLoan(sale);

        uint256 amount = sale.amountWei;
        address financier = address(0);

        if (bytes(sale.loanId).length > 0) {
            (
                address loanFarmer,
                address loanFinancier,
                uint16 autoRepaymentBps,
                bool autoRepaymentAuthorized,
                uint8 loanStatus,
                uint256 totalOutstanding
            ) = microloan.getAutoRepaymentTerms(sale.loanId);

            require(loanFarmer == sale.seller, "Loan farmer does not match seller");
            require(
                autoRepaymentBps > 0 && autoRepaymentAuthorized,
                "Auto repayment is not authorized"
            );
            require(
                loanStatus == LOAN_STATUS_ACTIVE || totalOutstanding == 0,
                "Linked loan is not active"
            );

            financier = loanFinancier;

            if (totalOutstanding > 0) {
                uint256 proposedRepayment = Math.mulDiv(
                    amount,
                    autoRepaymentBps,
                    10000
                );
                repaymentAmount = proposedRepayment > totalOutstanding
                    ? totalOutstanding
                    : proposedRepayment;
                remainingOutstanding = totalOutstanding - repaymentAmount;
            }
        }

        farmerAmount = amount - repaymentAmount;

        sale.status = SaleStatus.Released;
        sale.releasedAt = block.timestamp;
        sale.repaymentAmountWei = repaymentAmount;
        sale.farmerAmountWei = farmerAmount;
        _clearActiveSale(sale);

        emit DeliveryConfirmedAndPaymentReleased(
            sale.saleId,
            sale.batchId,
            sale.seller,
            sale.buyer,
            farmerAmount,
            repaymentAmount,
            block.timestamp
        );

        if (repaymentAmount > 0) {
            microloan.repayFromSettlement{value: repaymentAmount}(
                sale.loanId,
                sale.saleId,
                repaymentAmount
            );

            emit AutomaticRepaymentApplied(
                sale.saleId,
                sale.loanId,
                sale.seller,
                financier,
                amount,
                repaymentAmount,
                farmerAmount,
                remainingOutstanding,
                block.timestamp
            );
        }

        if (farmerAmount > 0) {
            (bool paid, ) = payable(sale.seller).call{value: farmerAmount}("");
            require(paid, "Seller payment failed");
        }
    }

    function _linkActiveLoan(Sale storage sale) internal {
        if (address(microloan) == address(0) || bytes(sale.loanId).length > 0) {
            return;
        }
        if (supplyChain.getRole(sale.seller) != ROLE_FARMER) {
            return;
        }

        string memory activeLoanId = microloan.activeLoanByFarmer(sale.seller);
        if (bytes(activeLoanId).length == 0) {
            return;
        }

        (
            address loanFarmer,
            ,
            uint16 autoRepaymentBps,
            bool autoRepaymentAuthorized,
            uint8 loanStatus,
            uint256 totalOutstanding
        ) = microloan.getAutoRepaymentTerms(activeLoanId);

        if (
            loanFarmer != sale.seller ||
            autoRepaymentBps == 0 ||
            !autoRepaymentAuthorized ||
            loanStatus != LOAN_STATUS_ACTIVE ||
            totalOutstanding == 0
        ) {
            return;
        }

        sale.loanId = activeLoanId;
        emit SaleLoanLinked(sale.saleId, activeLoanId, sale.seller, block.timestamp);
    }

    function _linkLoan(Sale storage sale, string memory loanId) internal {
        require(address(microloan) != address(0), "Microloan is not configured");
        require(bytes(loanId).length > 0, "Loan id is required");

        (
            address loanFarmer,
            ,
            uint16 autoRepaymentBps,
            bool autoRepaymentAuthorized,
            uint8 loanStatus,
            uint256 totalOutstanding
        ) = microloan.getAutoRepaymentTerms(loanId);

        require(loanFarmer == sale.seller, "Loan farmer does not match seller");
        require(autoRepaymentBps > 0, "Loan has no automatic repayment");
        require(autoRepaymentAuthorized, "Auto repayment is not authorized");
        require(loanStatus == LOAN_STATUS_ACTIVE, "Loan is not active");
        require(totalOutstanding > 0, "Loan has no outstanding balance");

        sale.loanId = loanId;
        emit SaleLoanLinked(sale.saleId, loanId, sale.seller, block.timestamp);
    }

    function _refund(Sale storage sale) internal {
        uint256 amount = sale.amountWei;
        sale.status = SaleStatus.Refunded;
        sale.refundedAt = block.timestamp;
        _clearActiveSale(sale);

        emit SaleRefunded(
            sale.saleId,
            sale.batchId,
            sale.buyer,
            amount,
            block.timestamp
        );

        (bool refunded, ) = payable(sale.buyer).call{value: amount}("");
        require(refunded, "Buyer refund failed");
    }

    function _clearActiveSale(Sale storage sale) internal {
        if (
            keccak256(bytes(activeSaleByBatch[sale.batchId])) ==
            keccak256(bytes(sale.saleId))
        ) {
            delete activeSaleByBatch[sale.batchId];
        }
    }

    receive() external payable {
        revert("Direct payments are not accepted");
    }
}
