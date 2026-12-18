# ðŸ—ï¸ System Architecture - AgriChain Platform

> **Verified status (2026-12-11):** This document mixes implemented architecture with design targets. The deployed prototype is **local Hardhat + local MongoDB + native local Kubo IPFS**; Sepolia, MongoDB Atlas, hosted pinning, CDN, Vercel/Netlify, Heroku/Railway, HTTPS, and sharding are **not configured**. Phases 5-9 add finance, automatic repayment, a public consumer passport, a sustainability layer, consent-gated GPS tracking, real local IPFS, a digest-only EvidenceRegistry, and deterministic English/Tamil voice search. Sustainability assessments remain off-chain; Phase 9C anchors selected digests separately. See [`audit/PHASE_9_ADVANCED_INTEGRATION_REPORT.md`](audit/PHASE_9_ADVANCED_INTEGRATION_REPORT.md) and [`audit/PHASE_8_SUSTAINABILITY_REPORT.md`](audit/PHASE_8_SUSTAINABILITY_REPORT.md).

## ðŸ“Š High-Level Architecture

```
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚                         AGRICHAIN PLATFORM                           â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜

â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”    â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”    â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚   BLOCKCHAIN    â”‚    â”‚     BACKEND      â”‚    â”‚     FRONTEND        â”‚
â”‚ (Local Hardhat) â”‚â—„â”€â”€â–ºâ”‚   (Express.js)   â”‚â—„â”€â”€â–ºâ”‚     (React)         â”‚
â”‚                 â”‚    â”‚                  â”‚    â”‚                     â”‚
â”‚  - Smart        â”‚    â”‚  - REST API      â”‚    â”‚  - Dashboards       â”‚
â”‚    Contracts    â”‚    â”‚  - MongoDB       â”‚    â”‚  - Components       â”‚
â”‚  - Events       â”‚    â”‚  - Kubo IPFS     â”‚    â”‚  - Verification UI  â”‚
â”‚  - Verification â”‚    â”‚  - QR Service    â”‚    â”‚  - Animations       â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜    â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜    â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
        â”‚                      â”‚                         â”‚
        â”‚                      â”‚                         â”‚
        â–¼                      â–¼                         â–¼
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”    â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”    â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  Local chain    â”‚    â”‚  Local MongoDB   â”‚    â”‚  Implemented roles  â”‚
â”‚  chainId 31337  â”‚    â”‚  (or memory)     â”‚    â”‚  - Farmer           â”‚
â”‚  No Sepolia     â”‚    â”‚  No Atlas proof  â”‚    â”‚  - Distributor      â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜    â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜    â”‚  - Transport        â”‚
                                                â”‚  - Retailer         â”‚
                                                â”‚  - Consumer         â”‚
                                                â”‚  - Seller/Admin     â”‚
                                                â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

## ðŸ”„ Data Flow

### 1. Batch Creation Flow

```
[Farmer Dashboard]
      â”‚
      â”‚ 1. Fill batch form
      â”‚ 2. Upload image
      â–¼
[Frontend]
      â”‚
      â”‚ POST /api/batch/create
      â–¼
[Backend API]
      â”‚
      â”œâ”€â–º 3. Upload to IPFS â†’ Get hash
      â”‚
      â”œâ”€â–º 4. Generate QR code
      â”‚
      â”œâ”€â–º 5. Call blockchainService.createBatch()
      â”‚        â”‚
      â”‚        â–¼
      â”‚   [Ethers.js]
      â”‚        â”‚
      â”‚        â”‚ 6. Sign transaction
      â”‚        â–¼
      â”‚   [Smart Contract]
      â”‚        â”‚
      â”‚        â”‚ 7. Emit BatchCreated event
      â”‚        â”‚ 8. Store on blockchain
      â”‚        â–¼
      â”‚   Return transaction hash
      â”‚
      â”œâ”€â–º 9. Save to MongoDB (with txHash)
      â”‚
      â–¼
Return to Frontend
      â”‚
      â”‚ 10. Show success + txHash
      â”‚ 11. Display QR code
      â”‚ 12. Show blockchain badge âœ…
      â–¼
[Farmer sees confirmation]
```

### 2. Transport Status Update Flow

```
[Transport Dashboard]
      â”‚
      â”‚ 1. Click "Update Status"
      â”‚ 2. Select status (In Transit)
      â”‚ 3. Enter GPS coordinates
      â–¼
[Frontend]
      â”‚
      â”‚ POST /api/batch/transport/status
      â–¼
[Backend API]
      â”‚
      â”‚ Verify transport role
      â”œâ”€â–º Call blockchainService.updateBatchStatus()
      â”‚        â”‚
      â”‚        â–¼
      â”‚   [Smart Contract]
      â”‚        â”‚
      â”‚        â”‚ Emit StatusUpdated event
      â”‚        â–¼
      â”‚   Return transaction hash
      â”‚
      â”œâ”€â–º Update MongoDB
      â”‚   - Add to gpsTracking[]
      â”‚   - Add to statusHistory[]
      â”‚   - Store txHash
      â”‚
      â–¼
Return to Frontend
      â”‚
      â”‚ Show transaction hash
      â”‚ Toast notification
      â”‚ Update batch table
      â–¼
[Transport sees update]
```

### 3. Consumer Verification Flow

```
[Consumer Dashboard]
      â”‚
      â”‚ 1. Enter Batch ID or scan QR
      â–¼
[Frontend]
      â”‚
      â”‚ GET /api/blockchain/verify/BATCH-001
      â–¼
[Backend API]
      â”‚
      â”œâ”€â–º Fetch from MongoDB
      â”‚
      â”œâ”€â–º Call blockchainService.getBatch()
      â”‚        â”‚
      â”‚        â–¼
      â”‚   [Smart Contract - Read]
      â”‚        â”‚
      â”‚        â–¼
      â”‚   Return blockchain data
      â”‚
      â”œâ”€â–º Call blockchainService.getBatchHistory()
      â”‚
      â”œâ”€â–º Call blockchainService.getQualityRecords()
      â”‚
      â”œâ”€â–º Combine all data
      â”‚
      â–¼
Return comprehensive verification
      â”‚
      â–¼
[BlockchainVerification Component]
      â”‚
      â”œâ”€â–º Network info
      â”œâ”€â–º All transaction hashes
      â”œâ”€â–º Ownership history
      â”œâ”€â–º Quality records
      â”œâ”€â–º GPS history (manual updates)
      â”œâ”€â–º No Etherscan links
      â”‚
      â–¼
[Consumer sees complete journey âœ…]
```

## ðŸ—„ï¸ Database Schema

### Batch Collection (MongoDB)

```javascript
{
  _id: ObjectId,
  batchId: "BATCH-2024-001",
  productName: "Organic Tomatoes",
  farmer: ObjectId (User),
  currentOwner: ObjectId (User),
  quantity: "500",
  unit: "kg",
  harvestDate: Date,
  expiryDate: Date,
  farmLocation: "Maharashtra, India",
  location: "Mumbai Distribution Center",
  status: "In Transit",
  
  // IPFS
  ipfsHash: "QmHashABC123...",
  qrCode: "data:image/png;base64,...",
  
  // GPS Tracking
  gpsTracking: [
    {
      latitude: 19.0760,
      longitude: 72.8777,
      location: "Highway 12, Mumbai",
      timestamp: Date
    }
  ],
  
  // Status History with Blockchain
  statusHistory: [
    {
      status: "Created",
      message: "Batch created by farmer",
      location: "Farm, Maharashtra",
      updatedBy: ObjectId (User),
      blockchainHash: "0xabc123...", // â† Transaction hash
      timestamp: Date
    },
    {
      status: "In Transit",
      message: "Picked up by transport",
      location: "Mumbai",
      updatedBy: ObjectId (User),
      blockchainHash: "0xdef456...",
      timestamp: Date
    }
  ],
  
  // Delivery Proof
  deliveryProof: {
    recipientName: "Retailer Name",
    signature: "signature_data",
    notes: "Delivered in good condition",
    proofIpfsHash: "QmDeliveryProof...",
    deliveredBy: ObjectId (User),
    deliveredAt: Date
  },
  
  deliveredAt: Date,
  createdAt: Date,
  updatedAt: Date
}
```

### User Collection

```javascript
{
  _id: ObjectId,
  name: "Test Farmer",
  email: "farmer@test.com",
  password: "hashed_password",
  role: "farmer", // farmer | distributor | transport | retailer | consumer
  walletAddress: "0x1234567890...",
  createdAt: Date,
  updatedAt: Date
}
```

## ðŸ”— Smart Contract Storage

### On-Chain Data Structure

```solidity
struct Batch {
    string batchId;
    address farmer;
    address currentOwner;
    string ipfsHash;
    string[] statusUpdates;
    uint256 createdAt;
    uint256 updatedAt;
}

struct QualityRecord {
    string qualityHash; // IPFS hash
    address recordedBy;
    uint256 timestamp;
}

// Mappings
mapping(string => Batch) public batches;
mapping(string => address[]) public batchHistory;
mapping(string => QualityRecord[]) public qualityRecords;
```

## ðŸŒ API Architecture

### REST API Endpoints

```
Authentication
â”œâ”€â”€ POST   /api/auth/register
â”œâ”€â”€ POST   /api/auth/login
â””â”€â”€ GET    /api/auth/me

Batch Management (subset; 68 endpoints total)
â”œâ”€â”€ POST   /api/batch/create (Farmer)
â”œâ”€â”€ GET    /api/batch/all
â”œâ”€â”€ GET    /api/batch/:id
â”œâ”€â”€ POST   /api/batch/transfer
â”œâ”€â”€ POST   /api/batch/quality
â”œâ”€â”€ GET    /api/batch/my/batches
â””â”€â”€ GET    /api/batch/:id/tracking

Transport Operations
â”œâ”€â”€ POST   /api/batch/transport/status
â””â”€â”€ POST   /api/batch/transport/deliver

Blockchain Verification (3 public + 3 protected)
â”œâ”€â”€ GET    /api/blockchain/verify/:batchId (public)
â”œâ”€â”€ GET    /api/blockchain/transaction/:txHash (public)
â”œâ”€â”€ GET    /api/blockchain/network (public)
â”œâ”€â”€ GET    /api/blockchain/batch/:batchId (protected)
â”œâ”€â”€ GET    /api/blockchain/batches (protected)
â””â”€â”€ POST   /api/blockchain/verify-multiple (protected)

User Management
â”œâ”€â”€ GET    /api/user
â”œâ”€â”€ GET    /api/user/role/:role
â”œâ”€â”€ GET    /api/user/profile
â”œâ”€â”€ GET    /api/user/wallet/:address
â””â”€â”€ PUT    /api/user/profile
    (No /api/user/all endpoint)

Health Check
â””â”€â”€ GET    /api/health
```

## ðŸŽ¨ Frontend Components

### Component Hierarchy

```
App
â”œâ”€â”€ AuthContext (Global State)
â”œâ”€â”€ Routes
â”‚   â”œâ”€â”€ PublicRoutes
â”‚   â”‚   â”œâ”€â”€ Login
â”‚   â”‚   â”œâ”€â”€ Register
â”‚   â”‚   â””â”€â”€ ConsumerDashboard (No auth required)
â”‚   â”‚
â”‚   â””â”€â”€ PrivateRoutes (Auth required)
â”‚       â”œâ”€â”€ FarmerDashboard
â”‚       â”‚   â”œâ”€â”€ BatchCard
â”‚       â”‚   â”œâ”€â”€ CreateBatchModal
â”‚       â”‚   â”œâ”€â”€ QRDisplay
â”‚       â”‚   â””â”€â”€ BlockchainBadge
â”‚       â”‚
â”‚       â”œâ”€â”€ DistributorDashboard
â”‚       â”‚   â”œâ”€â”€ BatchCard
â”‚       â”‚   â”œâ”€â”€ TransferModal
â”‚       â”‚   â””â”€â”€ TransactionHashDisplay
â”‚       â”‚
â”‚       â”œâ”€â”€ TransportDashboard
â”‚       â”‚   â”œâ”€â”€ BatchTable
â”‚       â”‚   â”œâ”€â”€ StatusUpdateModal
â”‚       â”‚   â”œâ”€â”€ DeliveryConfirmationModal
â”‚       â”‚   â”œâ”€â”€ NotificationsPanel
â”‚       â”‚   â””â”€â”€ BlockchainVerification
â”‚       â”‚
â”‚       â”œâ”€â”€ RetailerDashboard
â”‚       â”‚   â”œâ”€â”€ InventoryGrid
â”‚       â”‚   â”œâ”€â”€ QualityInspectionModal
â”‚       â”‚   â”œâ”€â”€ ProductDetailsModal
â”‚       â”‚   â””â”€â”€ StatusTimeline
â”‚       â”‚
â”‚       â””â”€â”€ BatchDetails
â”‚           â”œâ”€â”€ ProgressTracker
â”‚           â”œâ”€â”€ StatusTimeline
â”‚           â””â”€â”€ BlockchainVerification

Shared Components
â”œâ”€â”€ Navbar
â”œâ”€â”€ Modal
â”œâ”€â”€ Button
â”œâ”€â”€ Card
â”œâ”€â”€ LoadingSpinner
â”œâ”€â”€ BlockchainBadge
â”œâ”€â”€ TransactionHashDisplay
â””â”€â”€ BlockchainVerification
```

## ðŸ” Security Architecture

### Security Layers

```
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  LAYER 1: Network Security                          â”‚
â”‚  - HTTPS/SSL: NOT enforced in app code              â”‚
â”‚  - CORS Configuration: implemented                  â”‚
â”‚  - Rate Limiting: 100 prod / 2000 dev per 15 min    â”‚
â”‚  - Helmet.js Headers: implemented                   â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                      â”‚
                      â–¼
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  LAYER 2: Authentication                            â”‚
â”‚  - JWT Tokens: implemented (localStorage)           â”‚
â”‚  - Bcrypt Password Hashing: 10 rounds               â”‚
â”‚  - Token Expiration: 7 days                         â”‚
â”‚  - Private Key Encryption: NOT implemented          â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                      â”‚
                      â–¼
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  LAYER 3: Authorization                             â”‚
â”‚  - Role-Based Access Control (RBAC): implemented    â”‚
â”‚  - Protected Routes Middleware: implemented         â”‚
â”‚  - Smart Contract Access Modifiers: implemented     â”‚
â”‚  - User Permission Checks: implemented              â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                      â”‚
                      â–¼
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  LAYER 4: Data Security                             â”‚
â”‚  - Input Validation: express-validator unused       â”‚
â”‚  - MongoDB Injection Protection: no sanitizer       â”‚
â”‚  - XSS Prevention: not configured                   â”‚
â”‚  - Environment Variables (.env): used               â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                      â”‚
                      â–¼
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  LAYER 5: Blockchain Security                       â”‚
â”‚  - Smart Contract Auditing: NOT performed           â”‚
â”‚  - Transaction Signing: backend key / MetaMask      â”‚
â”‚  - Event Verification: escrow receipts only         â”‚
â”‚  - Immutable Records: local chain only              â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

## ðŸš€ Deployment Architecture

### Production Setup â€” Design Target, Not Implemented

```
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚                 CLOUDFLARE CDN                      â”‚
â”‚              (not configured)                       â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                      â”‚
                      â–¼
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚              FRONTEND (Vercel/Netlify)              â”‚
â”‚              (not configured)                       â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                      â”‚
                      â–¼
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚            BACKEND (Heroku/Railway)                 â”‚
â”‚              (not configured)                       â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                      â”‚
        â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
        â”‚             â”‚             â”‚
        â–¼             â–¼             â–¼
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â” â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â” â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  MongoDB     â”‚ â”‚  IPFS    â”‚ â”‚  Ethereum    â”‚
â”‚  local/test  â”‚ â”‚  local/test  â”‚ â”‚  local only  â”‚
â”‚              â”‚ â”‚          â”‚ â”‚  no Sepolia  â”‚
â”‚ - Batches    â”‚ â”‚ - none   â”‚ â”‚ - Contracts  â”‚
â”‚ - Users      â”‚ â”‚          â”‚ â”‚ - local txs  â”‚
â”‚ - History    â”‚ â”‚          â”‚ â”‚ - events     â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜ â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜ â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

## ðŸ“Š Performance Metrics

### Not Measured

The values below are design estimates, not measurements. The only measured values are contract gas/latency/throughput in `audit/gas-results.json` (for example, `createBatch` 319,047 gas; audit latency 2.021â€“5.008 ms).

```
Blockchain Operations (estimates)
â”œâ”€â”€ Contract Deployment: ~30s (testnet; not measured)
â”œâ”€â”€ Batch Creation: ~15s (tx confirmation; not measured)
â”œâ”€â”€ Status Update: ~12s (tx confirmation; not measured)
â”œâ”€â”€ Batch Read: ~2s (RPC call; not measured)
â””â”€â”€ Event Query: ~3s (filter + fetch; not measured)

Backend API (not benchmarked)
â”œâ”€â”€ Authentication: <200ms (estimate)
â”œâ”€â”€ Batch CRUD: <300ms (estimate)
â”œâ”€â”€ IPFS Upload: ~2-5s (native local Kubo)
â”œâ”€â”€ QR Generation: <500ms (estimate)
â””â”€â”€ Blockchain Verify: ~3s (estimate)

Frontend (not benchmarked)
â”œâ”€â”€ Page Load: <2s (estimate)
â”œâ”€â”€ Dashboard Render: <1s (estimate)
â”œâ”€â”€ Component Load: <500ms (estimate)
â”œâ”€â”€ Animation: 60fps (not measured)
â””â”€â”€ API Calls: <300ms (estimate)
```

## ðŸ”„ Scalability

### Horizontal Scaling â€” Design Only

Not implemented. The current app is a single Node process. There is no load balancer, MongoDB sharding, RPC pool, contract-instance cache, or event-listener service.

```
Load Balancer (not configured)
      â”‚
      â”œâ”€â–º Backend Server 1 (not configured)
      â”œâ”€â–º Backend Server 2 (not configured)
      â”œâ”€â–º Backend Server 3 (not configured)
      â””â”€â–º Backend Server N (not configured)

Blockchain Service (single local connection)
      â”œâ”€â–º local Hardhat RPC
      â”œâ”€â–º No contract cache
      â””â”€â–º No event listener
```

## ðŸ“ˆ Monitoring & Logging

### Observability Stack â€” Not Implemented

```
Application Logs
      â”‚
      â”œâ”€â–º morgan request logger (implemented)
      â”œâ”€â–º No Winston logger
      â”œâ”€â–º No file transport
      â”œâ”€â–º No Sentry/error tracking
      â”‚
      â”œâ”€â–º Blockchain Events
      â”‚     â””â”€â–º No event listener service
      â”‚
      â””â”€â–º API Metrics
            â”œâ”€â–º No response-time metrics
            â”œâ”€â–º No error-rate metrics
            â””â”€â–º No transaction-success metrics
```

---

**Architecture Version:** 1.0.0
**Last Updated:** January 2024
**Audit Updated:** 2026-11-14
**Status:** Local prototype â€” not production ready. See `audit/FINAL_AUDIT.md`.

