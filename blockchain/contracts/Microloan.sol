// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Microloan
/// @notice Prototype agricultural microloan ledger. All amounts are test-ledger
/// paise represented in wei units; no real currency is involved.
contract Microloan is Ownable, Pausable, ReentrancyGuard {
    enum LoanStatus {
        None,
        Offered,
        Accepted,
        Funded,
        Active,
        Completed,
        Cancelled
    }

    struct Loan {
        string loanId;
        address financier;
        address farmer;
        uint256 principalPaise;
        uint256 totalRepaymentPaise;
        uint256 totalInterestPaise;
        uint256 principalOutstandingPaise;
        uint256 interestOutstandingPaise;
        uint256 totalRepaidPaise;
        bytes32 termsHash;
        LoanStatus status;
        uint256 createdAt;
        uint256 acceptedAt;
        uint256 fundedAt;
        uint256 disbursedAt;
        uint256 completedAt;
        uint16 autoRepaymentBps;
        bool autoRepaymentAuthorized;
        bool exists;
    }

    mapping(string => Loan) private loans;
    mapping(string => bool) private loanIdUsed;
    mapping(bytes32 => bool) private settlementRepaymentProcessed;
    mapping(address => string) public activeLoanByFarmer;
    mapping(address => bool) public authorizedCreators;
    address public authorizedSettlement;

    event AuthorizedCreatorUpdated(address indexed account, bool authorized, uint256 timestamp);
    event AuthorizedSettlementUpdated(address indexed settlement, uint256 timestamp);

    event LoanCreated(
        string indexed loanId,
        address indexed financier,
        address indexed farmer,
        uint256 principalPaise,
        uint256 totalRepaymentPaise,
        bytes32 termsHash,
        uint256 timestamp
    );

    event LoanAccepted(string indexed loanId, address indexed farmer, uint256 timestamp);

    event LoanFunded(
        string indexed loanId,
        address indexed financier,
        uint256 amountPaise,
        uint256 timestamp
    );

    event LoanDisbursed(
        string indexed loanId,
        address indexed farmer,
        uint256 amountPaise,
        uint256 timestamp
    );

    event RepaymentRecorded(
        string indexed loanId,
        address indexed farmer,
        uint256 amountPaise,
        uint256 principalPortionPaise,
        uint256 interestPortionPaise,
        uint256 principalOutstandingPaise,
        uint256 interestOutstandingPaise,
        uint256 timestamp
    );

    event LoanCompleted(string indexed loanId, uint256 timestamp);

    event LoanCancelled(
        string indexed loanId,
        address indexed cancelledBy,
        uint256 timestamp
    );

    event AutoRepaymentTermsConfigured(
        string indexed loanId,
        uint16 autoRepaymentBps,
        uint256 timestamp
    );

    event AutoRepaymentAuthorized(
        string indexed loanId,
        address indexed farmer,
        uint16 autoRepaymentBps,
        uint256 timestamp
    );

    event SettlementRepaymentRecorded(
        string indexed loanId,
        string indexed saleId,
        address indexed farmer,
        address financier,
        uint256 amountPaise,
        uint256 principalPortionPaise,
        uint256 interestPortionPaise,
        uint256 principalOutstandingPaise,
        uint256 interestOutstandingPaise,
        uint256 timestamp
    );

    modifier loanExists(string calldata loanId) {
        require(loans[loanId].exists, "Loan does not exist");
        _;
    }

    modifier onlyAuthorizedCreator() {
        require(
            owner() == msg.sender || authorizedCreators[msg.sender],
            "Caller is not an authorized loan creator"
        );
        _;
    }

    modifier onlyFarmer(string calldata loanId) {
        require(loans[loanId].farmer == msg.sender, "Caller is not the farmer");
        _;
    }

    modifier onlyFinancier(string calldata loanId) {
        require(loans[loanId].financier == msg.sender, "Caller is not the financier");
        _;
    }

    modifier onlyFinancierOrOwner(string calldata loanId) {
        require(
            loans[loanId].financier == msg.sender || owner() == msg.sender,
            "Caller is not the financier or owner"
        );
        _;
    }

    modifier onlyAuthorizedSettlement() {
        require(
            authorizedSettlement != address(0) && msg.sender == authorizedSettlement,
            "Caller is not the authorized settlement"
        );
        _;
    }

    constructor() Ownable(msg.sender) {}

    function setAuthorizedCreator(address account, bool authorized) external onlyOwner {
        require(account != address(0), "Account is required");
        authorizedCreators[account] = authorized;
        emit AuthorizedCreatorUpdated(account, authorized, block.timestamp);
    }

    function setAuthorizedSettlement(address settlement) external onlyOwner {
        require(settlement != address(0), "Settlement address is required");
        authorizedSettlement = settlement;
        emit AuthorizedSettlementUpdated(settlement, block.timestamp);
    }

    function createLoan(
        string calldata loanId,
        address financier,
        address farmer,
        uint256 principalPaise,
        uint256 totalRepaymentPaise,
        bytes32 termsHash
    ) external onlyAuthorizedCreator whenNotPaused {
        _createLoan(
            loanId,
            financier,
            farmer,
            principalPaise,
            totalRepaymentPaise,
            termsHash,
            0
        );
    }

    function createLoanWithAutoRepayment(
        string calldata loanId,
        address financier,
        address farmer,
        uint256 principalPaise,
        uint256 totalRepaymentPaise,
        bytes32 termsHash,
        uint16 autoRepaymentBps
    ) external onlyAuthorizedCreator whenNotPaused {
        require(autoRepaymentBps <= 10000, "Auto repayment cannot exceed 100%");
        _createLoan(
            loanId,
            financier,
            farmer,
            principalPaise,
            totalRepaymentPaise,
            termsHash,
            autoRepaymentBps
        );
        if (autoRepaymentBps > 0) {
            emit AutoRepaymentTermsConfigured(loanId, autoRepaymentBps, block.timestamp);
        }
    }

    function _createLoan(
        string memory loanId,
        address financier,
        address farmer,
        uint256 principalPaise,
        uint256 totalRepaymentPaise,
        bytes32 termsHash,
        uint16 autoRepaymentBps
    ) internal {
        require(bytes(loanId).length > 0, "Loan id is required");
        require(financier != address(0), "Financier address is required");
        require(farmer != address(0), "Farmer address is required");
        require(financier != farmer, "Financier and farmer must differ");
        require(principalPaise > 0, "Principal is required");
        require(totalRepaymentPaise >= principalPaise, "Repayment cannot be below principal");
        require(termsHash != bytes32(0), "Terms hash is required");
        require(!loanIdUsed[loanId], "Loan id already exists");
        require(bytes(activeLoanByFarmer[farmer]).length == 0, "Farmer already has an active loan");

        uint256 totalInterestPaise = totalRepaymentPaise - principalPaise;

        loans[loanId] = Loan({
            loanId: loanId,
            financier: financier,
            farmer: farmer,
            principalPaise: principalPaise,
            totalRepaymentPaise: totalRepaymentPaise,
            totalInterestPaise: totalInterestPaise,
            principalOutstandingPaise: principalPaise,
            interestOutstandingPaise: totalInterestPaise,
            totalRepaidPaise: 0,
            termsHash: termsHash,
            status: LoanStatus.Offered,
            createdAt: block.timestamp,
            acceptedAt: 0,
            fundedAt: 0,
            disbursedAt: 0,
            completedAt: 0,
            autoRepaymentBps: autoRepaymentBps,
            autoRepaymentAuthorized: false,
            exists: true
        });

        loanIdUsed[loanId] = true;
        activeLoanByFarmer[farmer] = loanId;

        emit LoanCreated(
            loanId,
            financier,
            farmer,
            principalPaise,
            totalRepaymentPaise,
            termsHash,
            block.timestamp
        );
    }

    function acceptLoan(
        string calldata loanId
    ) external loanExists(loanId) onlyFarmer(loanId) whenNotPaused {
        _acceptLoan(loanId);
    }

    function acceptLoanAndAuthorizeAutoRepayment(
        string calldata loanId
    ) external loanExists(loanId) onlyFarmer(loanId) whenNotPaused {
        _acceptLoan(loanId);
        _authorizeAutoRepayment(loanId);
    }

    function authorizeAutoRepayment(
        string calldata loanId
    ) external loanExists(loanId) onlyFarmer(loanId) whenNotPaused {
        _authorizeAutoRepayment(loanId);
    }

    function _acceptLoan(string memory loanId) internal {
        Loan storage loan = loans[loanId];
        require(loan.status == LoanStatus.Offered, "Loan is not awaiting acceptance");
        loan.status = LoanStatus.Accepted;
        loan.acceptedAt = block.timestamp;
        emit LoanAccepted(loanId, msg.sender, block.timestamp);
    }

    function _authorizeAutoRepayment(string memory loanId) internal {
        Loan storage loan = loans[loanId];
        require(loan.autoRepaymentBps > 0, "Auto repayment is not configured");
        require(
            loan.status == LoanStatus.Offered || loan.status == LoanStatus.Accepted,
            "Loan is not awaiting auto repayment authorization"
        );
        require(!loan.autoRepaymentAuthorized, "Auto repayment already authorized");

        loan.autoRepaymentAuthorized = true;
        emit AutoRepaymentAuthorized(
            loanId,
            msg.sender,
            loan.autoRepaymentBps,
            block.timestamp
        );
    }

    function fundLoan(
        string calldata loanId
    ) external payable loanExists(loanId) onlyFinancier(loanId) whenNotPaused nonReentrant {
        Loan storage loan = loans[loanId];
        require(loan.status == LoanStatus.Accepted, "Loan is not awaiting funding");
        require(
            loan.autoRepaymentBps == 0 || loan.autoRepaymentAuthorized,
            "Auto repayment not authorized"
        );
        require(msg.value == loan.principalPaise, "Funding must equal principal");
        loan.status = LoanStatus.Funded;
        loan.fundedAt = block.timestamp;
        emit LoanFunded(loanId, msg.sender, msg.value, block.timestamp);
    }

    function disburseLoan(
        string calldata loanId
    ) external loanExists(loanId) onlyFinancierOrOwner(loanId) whenNotPaused nonReentrant {
        Loan storage loan = loans[loanId];
        require(loan.status == LoanStatus.Funded, "Loan is not funded");
        loan.status = LoanStatus.Active;
        loan.disbursedAt = block.timestamp;

        (bool sent, ) = payable(loan.farmer).call{ value: loan.principalPaise }("");
        require(sent, "Disbursement failed");

        emit LoanDisbursed(loanId, loan.farmer, loan.principalPaise, block.timestamp);
    }

    function repayLoan(
        string calldata loanId
    ) external payable loanExists(loanId) onlyFarmer(loanId) whenNotPaused nonReentrant {
        Loan storage loan = loans[loanId];
        require(loan.status == LoanStatus.Active, "Loan is not active");
        require(msg.value > 0, "Repayment is required");

        (
            uint256 principalPortion,
            uint256 interestPortion
        ) = _applyRepayment(loan, msg.value);

        (bool sent, ) = payable(loan.financier).call{ value: msg.value }("");
        require(sent, "Repayment transfer failed");

        emit RepaymentRecorded(
            loanId,
            msg.sender,
            msg.value,
            principalPortion,
            interestPortion,
            loan.principalOutstandingPaise,
            loan.interestOutstandingPaise,
            block.timestamp
        );

        _finalizeRepayment(loan, loanId);
    }

    function repayFromSettlement(
        string calldata loanId,
        string calldata saleId,
        uint256 amountPaise
    )
        external
        payable
        loanExists(loanId)
        onlyAuthorizedSettlement
        whenNotPaused
        nonReentrant
        returns (uint256 principalPortionPaise, uint256 interestPortionPaise)
    {
        require(bytes(saleId).length > 0, "Sale id is required");
        require(amountPaise > 0, "Repayment is required");
        require(msg.value == amountPaise, "Repayment value mismatch");

        bytes32 saleKey = keccak256(bytes(saleId));
        require(
            !settlementRepaymentProcessed[saleKey],
            "Settlement repayment already processed"
        );

        Loan storage loan = loans[loanId];
        require(loan.status == LoanStatus.Active, "Loan is not active");
        require(loan.autoRepaymentBps > 0, "Auto repayment is not configured");
        require(loan.autoRepaymentAuthorized, "Auto repayment not authorized");

        settlementRepaymentProcessed[saleKey] = true;

        (principalPortionPaise, interestPortionPaise) = _applyRepayment(
            loan,
            amountPaise
        );

        (bool sent, ) = payable(loan.financier).call{ value: amountPaise }("");
        require(sent, "Repayment transfer failed");

        emit RepaymentRecorded(
            loanId,
            loan.farmer,
            amountPaise,
            principalPortionPaise,
            interestPortionPaise,
            loan.principalOutstandingPaise,
            loan.interestOutstandingPaise,
            block.timestamp
        );

        emit SettlementRepaymentRecorded(
            loanId,
            saleId,
            loan.farmer,
            loan.financier,
            amountPaise,
            principalPortionPaise,
            interestPortionPaise,
            loan.principalOutstandingPaise,
            loan.interestOutstandingPaise,
            block.timestamp
        );

        _finalizeRepayment(loan, loanId);
    }

    function _applyRepayment(
        Loan storage loan,
        uint256 amountPaise
    ) internal returns (uint256 principalPortion, uint256 interestPortion) {
        uint256 remaining = amountPaise;
        interestPortion = remaining > loan.interestOutstandingPaise
            ? loan.interestOutstandingPaise
            : remaining;
        remaining -= interestPortion;

        principalPortion = remaining > loan.principalOutstandingPaise
            ? loan.principalOutstandingPaise
            : remaining;
        remaining -= principalPortion;

        require(remaining == 0, "Repayment exceeds outstanding balance");

        loan.interestOutstandingPaise -= interestPortion;
        loan.principalOutstandingPaise -= principalPortion;
        loan.totalRepaidPaise += amountPaise;
    }

    function _finalizeRepayment(Loan storage loan, string memory loanId) internal {
        if (
            loan.principalOutstandingPaise == 0 &&
            loan.interestOutstandingPaise == 0
        ) {
            loan.status = LoanStatus.Completed;
            loan.completedAt = block.timestamp;
            _clearActiveLoan(loan.farmer, loanId);
            emit LoanCompleted(loanId, block.timestamp);
        }
    }

    function cancelLoan(
        string calldata loanId
    ) external loanExists(loanId) onlyFinancierOrOwner(loanId) whenNotPaused nonReentrant {
        Loan storage loan = loans[loanId];
        require(
            loan.status == LoanStatus.Offered || loan.status == LoanStatus.Accepted,
            "Loan can only be cancelled before funding"
        );
        loan.status = LoanStatus.Cancelled;
        _clearActiveLoan(loan.farmer, loanId);
        emit LoanCancelled(loanId, msg.sender, block.timestamp);
    }

    function getLoan(string calldata loanId) external view returns (Loan memory) {
        require(loans[loanId].exists, "Loan does not exist");
        return loans[loanId];
    }

    function getOutstanding(
        string calldata loanId
    )
        external
        view
        returns (
            uint256 principalOutstandingPaise,
            uint256 interestOutstandingPaise,
            uint256 totalOutstandingPaise
        )
    {
        Loan storage loan = loans[loanId];
        require(loan.exists, "Loan does not exist");
        return (
            loan.principalOutstandingPaise,
            loan.interestOutstandingPaise,
            loan.principalOutstandingPaise + loan.interestOutstandingPaise
        );
    }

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
        )
    {
        Loan storage loan = loans[loanId];
        require(loan.exists, "Loan does not exist");
        return (
            loan.farmer,
            loan.financier,
            loan.autoRepaymentBps,
            loan.autoRepaymentAuthorized,
            uint8(loan.status),
            loan.principalOutstandingPaise + loan.interestOutstandingPaise
        );
    }

    function isSettlementRepaymentProcessed(string calldata saleId) external view returns (bool) {
        return settlementRepaymentProcessed[keccak256(bytes(saleId))];
    }

    function isLoanIdUsed(string calldata loanId) external view returns (bool) {
        return loanIdUsed[loanId];
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function _clearActiveLoan(address farmer, string memory loanId) private {
        if (
            keccak256(bytes(activeLoanByFarmer[farmer])) ==
            keccak256(bytes(loanId))
        ) {
            delete activeLoanByFarmer[farmer];
        }
    }
}
