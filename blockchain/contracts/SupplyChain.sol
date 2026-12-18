// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title SupplyChain
 * @dev Blockchain-based supply chain transparency for agricultural produce
 * @notice Implements role-based access control and immutable batch tracking
 */
contract SupplyChain {
    
    // ============ State Variables ============
    
    enum Role { None, Farmer, Distributor, Transport, Retailer, Consumer }

    enum BatchStatus {
        None,
        Registered,
        Available,
        AssignedToTransport,
        InTransit,
        Delivered,
        Received,
        Cancelled
    }

    enum CustodyStatus { None, Farmer, Distributor, Transporter, Retailer }

    enum ShipmentStatus { None, Assigned, Accepted, PickedUp, InTransit, Delivered, Received }
    
    struct Batch {
        string batchId;
        address farmer;
        address currentOwner;
        string ipfsHash;
        string[] statusUpdates;
        uint256 createdAt;
        uint256 updatedAt;
        bool exists;
        BatchStatus status;
        CustodyStatus custody;
    }
    
    struct QualityRecord {
        string qualityHash;
        address recordedBy;
        uint256 timestamp;
    }

    struct TransportAssignment {
        address transporter;
        address assignedBy;
        uint256 assignedAt;
        bool exists;
        address recipient;
        ShipmentStatus status;
        uint256 acceptedAt;
        uint256 pickedUpAt;
        uint256 deliveredAt;
        uint256 receivedAt;
    }
    
    // Mappings
    mapping(string => Batch) public batches;
    mapping(address => Role) public userRoles;
    mapping(string => QualityRecord[]) public qualityRecords;
    mapping(string => address[]) public batchHistory;
    mapping(string => TransportAssignment) public transportAssignments;
    
    // Arrays
    string[] public batchIds;
    
    // Owner
    address public owner;
    
    // ============ Events ============
    
    event BatchCreated(
        string indexed batchId,
        address indexed farmer,
        string ipfsHash,
        uint256 timestamp
    );
    
    event BatchTransferred(
        string indexed batchId,
        address indexed from,
        address indexed to,
        string updateMsg,
        uint256 timestamp
    );
    
    event QualityRecorded(
        string indexed batchId,
        address indexed recordedBy,
        string qualityHash,
        uint256 timestamp
    );
    
    event RoleAssigned(
        address indexed user,
        Role role,
        uint256 timestamp
    );
    
    event StatusUpdated(
        string indexed batchId,
        address indexed updatedBy,
        string status,
        string location,
        uint256 timestamp
    );
    
    event BatchDelivered(
        string indexed batchId,
        address indexed deliveredBy,
        string recipientName,
        uint256 timestamp
    );

    event TransporterAssigned(
        string indexed batchId,
        address indexed assignedBy,
        address indexed transporter,
        uint256 timestamp
    );

    event ShipmentAssigned(
        string indexed batchId,
        address indexed distributor,
        address indexed transporter,
        address recipient,
        uint256 timestamp
    );

    event TransportAssignmentAccepted(
        string indexed batchId,
        address indexed transporter,
        uint256 timestamp
    );

    event ShipmentPickedUp(
        string indexed batchId,
        address indexed transporter,
        string location,
        uint256 timestamp
    );

    event ShipmentDelivered(
        string indexed batchId,
        address indexed transporter,
        address indexed recipient,
        string recipientName,
        uint256 timestamp
    );

    event RetailerReceiptConfirmed(
        string indexed batchId,
        address indexed retailer,
        address indexed distributor,
        string notes,
        uint256 timestamp
    );
    
    // ============ Modifiers ============
    
    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can perform this action");
        _;
    }
    
    modifier onlyFarmer() {
        require(userRoles[msg.sender] == Role.Farmer, "Only farmers can perform this action");
        _;
    }
    
    modifier onlyAuthorizedTransfer() {
        Role role = userRoles[msg.sender];
        require(
            role == Role.Distributor || 
            role == Role.Transport || 
            role == Role.Retailer,
            "Only distributor, transport, or retailer can transfer"
        );
        _;
    }

    modifier onlyDistributor() {
        require(userRoles[msg.sender] == Role.Distributor, "Only distributors can perform this action");
        _;
    }
    
    modifier batchExists(string memory _batchId) {
        require(batches[_batchId].exists, "Batch does not exist");
        _;
    }
    
    modifier batchNotExists(string memory _batchId) {
        require(!batches[_batchId].exists, "Batch already exists");
        _;
    }
    
    // ============ Constructor ============
    
    constructor() {
        owner = msg.sender;
        userRoles[msg.sender] = Role.Farmer; // Owner is also a farmer by default
    }
    
    // ============ Role Management ============
    
    /**
     * @dev Assign role to a user
     * @param _user Address of the user
     * @param _role Role to assign
     */
    function assignRole(address _user, Role _role) external onlyOwner {
        require(_user != address(0), "Invalid address");
        require(_role != Role.None, "Invalid role");
        
        userRoles[_user] = _role;
        emit RoleAssigned(_user, _role, block.timestamp);
    }
    
    /**
     * @dev Get role of a user
     * @param _user Address of the user
     * @return Role of the user
     */
    function getRole(address _user) external view returns (Role) {
        return userRoles[_user];
    }
    
    // ============ Batch Management ============
    
    /**
     * @dev Create a new batch
     * @param _batchId Unique identifier for the batch
     * @param _ipfsHash IPFS hash containing batch metadata
     */
    function createBatch(
        string memory _batchId,
        string memory _ipfsHash
    ) external onlyFarmer batchNotExists(_batchId) {
        require(bytes(_batchId).length > 0, "Batch ID cannot be empty");
        require(bytes(_ipfsHash).length > 0, "IPFS hash cannot be empty");
        
        Batch storage newBatch = batches[_batchId];
        newBatch.batchId = _batchId;
        newBatch.farmer = msg.sender;
        newBatch.currentOwner = msg.sender;
        newBatch.ipfsHash = _ipfsHash;
        newBatch.createdAt = block.timestamp;
        newBatch.updatedAt = block.timestamp;
        newBatch.exists = true;
        newBatch.status = BatchStatus.Registered;
        newBatch.custody = CustodyStatus.Farmer;
        
        newBatch.statusUpdates.push("Batch created by farmer");
        batchHistory[_batchId].push(msg.sender);
        batchIds.push(_batchId);
        
        emit BatchCreated(_batchId, msg.sender, _ipfsHash, block.timestamp);
    }
    
    /**
     * @dev Transfer batch ownership to another actor
     * @param _batchId ID of the batch to transfer
     * @param _to Address of the recipient
     * @param _updateMsg Status update message
     */
    function transferBatch(
        string memory _batchId,
        address _to,
        string memory _updateMsg
    ) external batchExists(_batchId) {
        Batch storage batch = batches[_batchId];
        Role ownerRole = userRoles[msg.sender];
        Role recipientRole = userRoles[_to];

        require(batch.currentOwner == msg.sender, "You are not the current owner");
        require(_to != address(0), "Invalid recipient address");
        require(_to != msg.sender, "Cannot transfer to self");
        require(recipientRole != Role.None, "Recipient must have a role");
        require(bytes(_updateMsg).length > 0, "Update message cannot be empty");

        if (ownerRole == Role.Farmer) {
            require(recipientRole == Role.Distributor, "Farmer can only transfer to a distributor");
        } else if (ownerRole == Role.Distributor) {
            require(recipientRole == Role.Retailer, "Distributor can only transfer to a retailer");
        } else {
            revert("Only farmer or distributor owners can transfer");
        }

        TransportAssignment storage assignment = transportAssignments[_batchId];
        require(
            !assignment.exists ||
                assignment.status == ShipmentStatus.Delivered ||
                assignment.status == ShipmentStatus.Received,
            "Batch is in transporter custody"
        );

        address previousOwner = batch.currentOwner;
        batch.currentOwner = _to;
        batch.custody = recipientRole == Role.Distributor
            ? CustodyStatus.Distributor
            : CustodyStatus.Retailer;
        batch.status = BatchStatus.Available;
        batch.updatedAt = block.timestamp;
        batch.statusUpdates.push(_updateMsg);
        batchHistory[_batchId].push(_to);
        
        emit BatchTransferred(_batchId, previousOwner, _to, _updateMsg, block.timestamp);
    }

    /**
     * @dev Assign a transporter to a batch without transferring ownership
     * @param _batchId ID of the batch to assign
     * @param _transporter Address of the transporter
     */
    function assignTransporter(
        string memory _batchId,
        address _transporter
    ) external {
        _assignShipment(_batchId, _transporter, address(0));
    }

    /**
     * @dev Assign a transporter while legal ownership remains with the distributor.
     * The retailer recipient is used later for receipt confirmation and ownership transfer.
     */
    function assignShipment(
        string memory _batchId,
        address _transporter,
        address _recipient
    ) external {
        _assignShipment(_batchId, _transporter, _recipient);
    }

    function _assignShipment(
        string memory _batchId,
        address _transporter,
        address _recipient
    ) internal batchExists(_batchId) {
        Role callerRole = userRoles[msg.sender];
        require(callerRole == Role.Distributor, "Only distributors can assign a transporter");
        require(_transporter != address(0), "Invalid transporter address");
        require(userRoles[_transporter] == Role.Transport, "Transporter must have transport role");
        require(_recipient == address(0) || userRoles[_recipient] == Role.Retailer, "Recipient must be a retailer");

        Batch storage batch = batches[_batchId];
        require(batch.currentOwner == msg.sender, "Only the current distributor owner can assign a transporter");
        require(batch.status == BatchStatus.Available, "Batch is not available for shipment");

        TransportAssignment storage assignment = transportAssignments[_batchId];
        require(
            !assignment.exists ||
                assignment.status == ShipmentStatus.Received ||
                assignment.status == ShipmentStatus.Delivered,
            "Existing shipment is still active"
        );

        transportAssignments[_batchId] = TransportAssignment({
            transporter: _transporter,
            assignedBy: msg.sender,
            assignedAt: block.timestamp,
            exists: true,
            recipient: _recipient,
            status: ShipmentStatus.Assigned,
            acceptedAt: 0,
            pickedUpAt: 0,
            deliveredAt: 0,
            receivedAt: 0
        });

        batch.status = BatchStatus.AssignedToTransport;
        batch.updatedAt = block.timestamp;
        batch.statusUpdates.push("Transporter assigned");

        emit TransporterAssigned(_batchId, msg.sender, _transporter, block.timestamp);
        emit ShipmentAssigned(_batchId, msg.sender, _transporter, _recipient, block.timestamp);
    }

    /**
     * @dev Transporter accepts the assignment. Ownership does not change.
     */
    function acceptTransportAssignment(string memory _batchId) external batchExists(_batchId) {
        TransportAssignment storage assignment = transportAssignments[_batchId];
        require(assignment.exists, "No transporter assignment");
        require(assignment.transporter == msg.sender, "Only the assigned transporter can accept");
        require(assignment.status == ShipmentStatus.Assigned, "Assignment is not pending acceptance");

        assignment.status = ShipmentStatus.Accepted;
        assignment.acceptedAt = block.timestamp;

        batches[_batchId].updatedAt = block.timestamp;
        batches[_batchId].statusUpdates.push("Transport assignment accepted");

        emit TransportAssignmentAccepted(_batchId, msg.sender, block.timestamp);
    }

    /**
     * @dev Transporter confirms physical pickup. Custody changes, ownership does not.
     */
    function confirmPickup(string memory _batchId, string memory _location) external batchExists(_batchId) {
        require(bytes(_location).length > 0, "Location cannot be empty");

        TransportAssignment storage assignment = transportAssignments[_batchId];
        Batch storage batch = batches[_batchId];
        require(assignment.exists, "No transporter assignment");
        require(assignment.transporter == msg.sender, "Only the assigned transporter can confirm pickup");
        require(assignment.status == ShipmentStatus.Accepted, "Assignment is not accepted");

        assignment.status = ShipmentStatus.PickedUp;
        assignment.pickedUpAt = block.timestamp;
        batch.custody = CustodyStatus.Transporter;
        batch.status = BatchStatus.InTransit;
        batch.updatedAt = block.timestamp;
        batch.statusUpdates.push(string(abi.encodePacked("Picked up at ", _location)));

        emit ShipmentPickedUp(_batchId, msg.sender, _location, block.timestamp);
    }

    /**
     * @dev Assigned transporter updates shipment progress. Ownership remains unchanged.
     */
    function updateShipmentStatus(
        string memory _batchId,
        string memory _status,
        string memory _location
    ) external batchExists(_batchId) {
        require(bytes(_status).length > 0, "Status cannot be empty");
        require(bytes(_location).length > 0, "Location cannot be empty");

        TransportAssignment storage assignment = transportAssignments[_batchId];
        require(assignment.exists, "No transporter assignment");
        require(assignment.transporter == msg.sender, "Only the assigned transporter can update shipment");
        require(
            assignment.status == ShipmentStatus.PickedUp || assignment.status == ShipmentStatus.InTransit,
            "Shipment is not in transit"
        );

        assignment.status = ShipmentStatus.InTransit;
        Batch storage batch = batches[_batchId];
        batch.status = BatchStatus.InTransit;
        batch.updatedAt = block.timestamp;

        string memory updateMsg = string(abi.encodePacked(_status, " at ", _location));
        batch.statusUpdates.push(updateMsg);

        emit StatusUpdated(_batchId, msg.sender, _status, _location, block.timestamp);
    }

    /**
     * @dev Transporter confirms delivery to the assigned retailer recipient.
     */
    function confirmDelivery(
        string memory _batchId,
        string memory _recipientName
    ) external batchExists(_batchId) {
        require(bytes(_recipientName).length > 0, "Recipient name cannot be empty");

        TransportAssignment storage assignment = transportAssignments[_batchId];
        Batch storage batch = batches[_batchId];
        require(assignment.exists, "No transporter assignment");
        require(assignment.transporter == msg.sender, "Only the assigned transporter can confirm delivery");
        require(
            assignment.status == ShipmentStatus.PickedUp || assignment.status == ShipmentStatus.InTransit,
            "Shipment is not in transit"
        );

        assignment.status = ShipmentStatus.Delivered;
        assignment.deliveredAt = block.timestamp;
        batch.status = BatchStatus.Delivered;
        batch.updatedAt = block.timestamp;
        batch.statusUpdates.push(string(abi.encodePacked("Delivered to ", _recipientName)));

        emit BatchDelivered(_batchId, msg.sender, _recipientName, block.timestamp);
        emit ShipmentDelivered(_batchId, msg.sender, assignment.recipient, _recipientName, block.timestamp);
    }

    /**
     * @dev Retailer confirms physical receipt. Legal ownership moves from distributor
     * to retailer only at this point, after delivery.
     */
    function confirmReceipt(string memory _batchId, string memory _notes) external batchExists(_batchId) {
        TransportAssignment storage assignment = transportAssignments[_batchId];
        Batch storage batch = batches[_batchId];

        require(assignment.exists, "No transporter assignment");
        require(assignment.status == ShipmentStatus.Delivered, "Shipment is not delivered");
        require(assignment.recipient != address(0), "Shipment has no retailer recipient");
        require(msg.sender == assignment.recipient, "Only the assigned retailer can confirm receipt");
        require(userRoles[msg.sender] == Role.Retailer, "Caller must be a retailer");

        address distributor = batch.currentOwner;
        assignment.status = ShipmentStatus.Received;
        assignment.receivedAt = block.timestamp;
        batch.currentOwner = msg.sender;
        batch.custody = CustodyStatus.Retailer;
        batch.status = BatchStatus.Received;
        batch.updatedAt = block.timestamp;
        batch.statusUpdates.push("Retailer confirmed receipt");
        batchHistory[_batchId].push(msg.sender);

        string memory message = bytes(_notes).length > 0 ? _notes : "Retailer confirmed receipt";
        emit RetailerReceiptConfirmed(_batchId, msg.sender, distributor, message, block.timestamp);
        emit BatchTransferred(_batchId, distributor, msg.sender, "Ownership transferred on retailer receipt", block.timestamp);
    }
    
    /**
     * @dev Record quality inspection
     * @param _batchId ID of the batch
     * @param _qualityHash Off-chain quality document hash
     */
    function recordQuality(
        string memory _batchId,
        string memory _qualityHash
    ) external batchExists(_batchId) {
        require(bytes(_qualityHash).length > 0, "Quality hash cannot be empty");

        Role role = userRoles[msg.sender];
        require(
            role == Role.Farmer ||
            role == Role.Distributor ||
            role == Role.Transport ||
            role == Role.Retailer,
            "Unauthorized to record quality"
        );

        Batch storage batch = batches[_batchId];
        TransportAssignment storage assignment = transportAssignments[_batchId];
        require(
            msg.sender == batch.currentOwner ||
                (assignment.exists && msg.sender == assignment.transporter),
            "Only owner or assigned transporter can record quality"
        );
        
        QualityRecord memory newRecord = QualityRecord({
            qualityHash: _qualityHash,
            recordedBy: msg.sender,
            timestamp: block.timestamp
        });
        
        qualityRecords[_batchId].push(newRecord);
        batch.statusUpdates.push("Quality inspection recorded");
        
        emit QualityRecorded(_batchId, msg.sender, _qualityHash, block.timestamp);
    }
    
    /**
     * @dev Update batch status (for transport tracking)
     * @param _batchId ID of the batch
     * @param _status New status (e.g., "In Transit", "Picked Up")
     * @param _location Current location
     */
    function updateStatus(
        string memory _batchId,
        string memory _status,
        string memory _location
    ) external batchExists(_batchId) {
        require(bytes(_status).length > 0, "Status cannot be empty");
        require(bytes(_location).length > 0, "Location cannot be empty");

        Batch storage batch = batches[_batchId];
        TransportAssignment storage assignment = transportAssignments[_batchId];
        require(
            msg.sender == batch.currentOwner ||
                (assignment.exists && msg.sender == assignment.transporter),
            "Unauthorized to update status"
        );

        batch.updatedAt = block.timestamp;
        
        string memory updateMsg = string(abi.encodePacked(
            _status,
            " at ",
            _location
        ));
        batch.statusUpdates.push(updateMsg);
        
        emit StatusUpdated(_batchId, msg.sender, _status, _location, block.timestamp);
    }
    
    // ============ Getter Functions ============
    
    /**
     * @dev Get complete batch details
     * @param _batchId ID of the batch
     * @return batchId Batch identifier
     * @return farmer Address of the farmer who created the batch
     * @return currentOwner Current owner address
     * @return ipfsHash IPFS hash of batch data
     * @return statusUpdates Array of status update messages
     * @return createdAt Batch creation timestamp
     * @return updatedAt Last update timestamp
     */
    function getBatch(string memory _batchId) 
        external 
        view 
        batchExists(_batchId) 
        returns (
            string memory batchId,
            address farmer,
            address currentOwner,
            string memory ipfsHash,
            string[] memory statusUpdates,
            uint256 createdAt,
            uint256 updatedAt
        ) 
    {
        Batch storage batch = batches[_batchId];
        return (
            batch.batchId,
            batch.farmer,
            batch.currentOwner,
            batch.ipfsHash,
            batch.statusUpdates,
            batch.createdAt,
            batch.updatedAt
        );
    }
    
    /**
     * @dev Get batch history (all owners)
     * @param _batchId ID of the batch
     * @return Array of addresses in ownership history
     */
    function getBatchHistory(string memory _batchId) 
        external 
        view 
        batchExists(_batchId) 
        returns (address[] memory) 
    {
        return batchHistory[_batchId];
    }
    
    /**
     * @dev Get quality records for a batch
     * @param _batchId ID of the batch
     * @return Array of quality records
     */
    function getQualityRecords(string memory _batchId) 
        external 
        view 
        batchExists(_batchId) 
        returns (QualityRecord[] memory) 
    {
        return qualityRecords[_batchId];
    }

    /**
     * @dev Get assigned transporter details for a batch
     * @param _batchId ID of the batch
     * @return transporter Assigned transporter address
     * @return assignedBy Address that assigned the transporter
     * @return assignedAt Assignment timestamp
     * @return exists Whether a transporter assignment exists
     */
    function getTransportAssignment(string memory _batchId)
        external
        view
        batchExists(_batchId)
        returns (
            address transporter,
            address assignedBy,
            uint256 assignedAt,
            bool exists
        )
    {
        TransportAssignment storage assignment = transportAssignments[_batchId];
        return (
            assignment.transporter,
            assignment.assignedBy,
            assignment.assignedAt,
            assignment.exists
        );
    }

    function getBatchState(string memory _batchId)
        external
        view
        batchExists(_batchId)
        returns (
            BatchStatus status,
            CustodyStatus custody,
            address currentOwner
        )
    {
        Batch storage batch = batches[_batchId];
        return (batch.status, batch.custody, batch.currentOwner);
    }

    function getShipment(string memory _batchId)
        external
        view
        batchExists(_batchId)
        returns (
            address transporter,
            address assignedBy,
            address recipient,
            ShipmentStatus status,
            uint256 assignedAt,
            uint256 acceptedAt,
            uint256 pickedUpAt,
            uint256 deliveredAt,
            uint256 receivedAt,
            bool exists
        )
    {
        TransportAssignment storage assignment = transportAssignments[_batchId];
        return (
            assignment.transporter,
            assignment.assignedBy,
            assignment.recipient,
            assignment.status,
            assignment.assignedAt,
            assignment.acceptedAt,
            assignment.pickedUpAt,
            assignment.deliveredAt,
            assignment.receivedAt,
            assignment.exists
        );
    }
    
    /**
     * @dev Get all batch IDs
     * @return Array of all batch IDs in the system
     */
    function getAllBatchIds() external view returns (string[] memory) {
        return batchIds;
    }
    
    /**
     * @dev Get total number of batches
     * @return Total count of batches
     */
    function getBatchCount() external view returns (uint256) {
        return batchIds.length;
    }
    
    /**
     * @dev Check if batch exists
     * @param _batchId ID of the batch
     * @return Boolean indicating existence
     */
    function batchExistsCheck(string memory _batchId) external view returns (bool) {
        return batches[_batchId].exists;
    }
}
