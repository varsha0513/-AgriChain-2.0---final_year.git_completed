# AgriChain 2.0 - Blockchain-Enabled Agricultural Supply Chain

**Working local prototype** for agricultural supply chain transparency and related AgriChain 2.0 modules. Runs on a local Hardhat chain (no Sepolia/public deployment). Public/mainnet claims, production operations, and full browser E2E/CI automation are not implemented.

**GitHub repository:** [varsha0513/-AgriChain-2.0---final_year.git_completed](https://github.com/varsha0513/-AgriChain-2.0---final_year.git_completed.git)

## Current Project Status (2026-12-18)

### Completed
- **Phase 1-4 / core supply chain:** role-based supply chain flows, marketplace/escrow foundations, crop sale settlement, local Hardhat deployments, MongoDB-backed APIs, React frontend, native local Kubo IPFS integration, QR/passport foundations.
- **Phase 5 (Agricultural Finance):** implemented and locally runtime-verified (133/133 runtime checks recorded in audit evidence).
- **Phase 6 (Automatic Loan Repayment):** implemented and locally runtime-verified (40/40 runtime checks recorded).
- **Phase 7 (Consumer Passport):** implemented and locally runtime-verified (52/52 runtime checks recorded).
- **Phase 8 (Environmental Sustainability):** implemented and locally runtime-verified (45/45 runtime checks recorded; off-chain deterministic calculations).
- **Phase 9 (Advanced Integration / Stabilization):** implemented. Includes consent-gated GPS tracking/geofencing/privacy projections (9A), native local Kubo IPFS upload/pinning/integrity checks (9B), digest-only `EvidenceRegistry` anchoring (9C), and deterministic English/Tamil voice search with no auto-action (9D). Deployment-generation hardening, historical-record marking/reconciliation, and integration-test isolation fixes were applied.
- **Latest safe local regression evidence (2026-12-18, no DB/chain reset):** blockchain contract tests `103/103` pass; backend unit tests `10 suites / 85 tests` pass; backend integration tests `5 suites / 33 tests` pass. Frontend production build previously passed (warnings only).

### Pending (Phase 10 - paused)

Phase 10 development is paused. No Phase 10 feature work is included in this stabilization snapshot.

- **Phase 10A blocker:** shared local Hardhat node is currently down; in-memory chain state persistence/recovery strategy requires explicit approval before restart/redeploy decisions (no reset/redeploy performed).
- **Runtime re-verification pending:** Phase 4-9 runtime verifiers need services up and authorized env-only admin credentials; cannot run in this paused state.
- **Backup restore validation pending:** isolated restore drill from `backups/phase9-stabilization-20261211-214357/` into a uniquely named DB (not executed).
- **Deployment-generation guard coverage:** extend historical-state guard tests for remaining loan/escrow/crop/evidence/tx-replay/dashboard cases and complete final wiring audit.
- **Phase 10B-I pending:** persistent blockchain runtime decision/approval, full local startup + bounded health checks, rebuild/retest, reconciliation, manual browser/GPS/voice/map/MetaMask checks, and final report/docs hardening.

> Evidence: [`audit/PHASE_9_ADVANCED_INTEGRATION_REPORT.md`](audit/PHASE_9_ADVANCED_INTEGRATION_REPORT.md), [`audit/phase9-evidence.json`](audit/phase9-evidence.json), [`audit/phase9-runtime-evidence.json`](audit/phase9-runtime-evidence.json), [`audit/phase9-contract-static-evidence.json`](audit/phase9-contract-static-evidence.json), [`audit/phase9-ipfs-persistence-evidence.json`](audit/phase9-ipfs-persistence-evidence.json). Blockchain anchoring proves a digest was registered by an authorized issuer, not that the underlying document is true or safe.

![License](https://img.shields.io/badge/license-MIT-green)
![Solidity](https://img.shields.io/badge/Solidity-^0.8.20-blue)
![Node](https://img.shields.io/badge/Node-22.18.0-green)
![React](https://img.shields.io/badge/React-18.3.1-blue)
![Ethereum](https://img.shields.io/badge/Ethereum-localhost-lightgrey)

## ðŸš€ Quick Start

Phase 5/6 local stack (native MongoDB, Hardhat, all four contracts, backend, frontend):

```powershell
npm run start:phase5
```

The startup script runs services in hidden background processes and returns after bounded health checks. Use `-SkipFrontend` for a backend-only stack and `-Redeploy` to deploy fresh contracts.

Manual startup:

```bash
# 1. Clone repository
git clone <repo-url>
cd "Blockchain-Based Supply Chain Transparency for Agricultural Produce"

# 2. Install all dependencies
npm run install-all

# 3. Configure environment variables (see DEPLOYMENT.md)
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
cp blockchain/.env.example blockchain/.env

# 4. Deploy smart contract to localhost
cd blockchain && npx hardhat node
# In another terminal:
npx hardhat run scripts/deploy.js --network localhost
npx hardhat run scripts/deployEscrow.js --network localhost
npx hardhat run scripts/deployPhase6.js --network localhost

# 5. Start backend (port 5000)
cd backend && npm run dev

# 6. Start frontend (port 3000)
cd frontend && npm start
```

**ðŸ“– Full deployment guide: [DEPLOYMENT.md](DEPLOYMENT.md)**

## ðŸ“‹ Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Installation](#installation)
- [Configuration](#configuration)
- [Running the Application](#running-the-application)
- [Smart Contract Deployment](#smart-contract-deployment)
- [Blockchain Verification](#blockchain-verification)
- [API Documentation](#api-documentation)
- [User Roles](#user-roles)
- [Screenshots](#screenshots)
- [Contributing](#contributing)
- [License](#license)

## ðŸŽ¯ Overview

**Local prototype** for agricultural supply chain transparency. It records selected batch events on a local Hardhat chain when configured; most operational data remains off-chain in MongoDB. It does not provide public immutable verification or production-grade storage.

### ðŸŒŸ Implemented Blockchain Integration

- âœ… **Local Hardhat chain** - Real transactions against `chainId 31337`
- âœ… **Conditional transaction recording** - Selected batch actions are stored on-chain when env keys/contract address are configured
- âœ… **Event emissions** - Contracts define 13 events
- âœ… **Read-only verification** - Local-chain lookup when configured
- âš ï¸ **No Etherscan link** - No Sepolia deployment exists
- âš ï¸ **GPS tracking is consent-gated** - Manual start/stop and visible-tab browser geolocation; no background tracking
- âœ… **IPFS is native local Kubo** - Real CID upload/pinning; no hosted pinning service
- âœ… **Blockchain badges** - Visual indicators in the UI

### Key Actors

1. **Farmer** - Creates batches, stores evidence via native local Kubo IPFS, triggers local-chain transactions when configured
2. **Distributor** - Accepts batches, transfers ownership on the local chain when configured
3. **Transport** - Consent-gated GPS tracking; status updates recorded on the local chain when configured
4. **Retailer** - Quality inspections, inventory management
5. **Consumer** - Public verification, blockchain proof viewing

## âœ¨ Features

### ðŸ”— Blockchain Features
- âœ… **Solidity smart contracts** (^0.8.20): SupplyChain, MarketplaceEscrow, CropSaleSettlement, and Microloan
- âš ï¸ **Local Hardhat only** - Sepolia config exists but was not deployed
- âœ… **Conditional transaction recording** - CreateBatch, TransferBatch, UpdateStatus; delivery uses UpdateStatus, not ConfirmDelivery
- âœ… **Contract events** - defined across all four contracts; no backend event listener/indexer
- âœ… **Read-only verification API** - local-chain verification and receipt/state checks for escrow, settlement, and loans
- âš ï¸ **Transaction hash storage** - real hash when configured; `dev-mock-*` otherwise
- âš ï¸ **No Etherscan integration** - URL generation only; no Sepolia transaction
- âš ï¸ **No automated testnet/mainnet deployment** - localhost deploy scripts only
- âœ… **Fallback system** - mock transactions when blockchain is unavailable

### Backend Features
- âœ… RESTful API with Express.js (**150+ route declarations**)
- âœ… MongoDB database integration
- âœ… JWT authentication
- âœ… Native local Kubo IPFS integration (real add/pin/retrieve; no hosted pinning)
- âœ… QR code generation and canonical passport URLs
- âœ… Ethers.js blockchain integration
- âœ… Public passport, scan telemetry, moderated feedback, recalls, and aggregate analytics (Phase 7)
- âœ… Versioned emission factors, activity records, deterministic carbon assessments, CSV/PDF reports, and public eco-summary (Phase 8, off-chain)

### Frontend Features
- âœ… Modern React.js application
- âœ… Tailwind CSS styling
- âœ… Framer Motion animations
- âœ… Role-based dashboards
- âœ… Responsive design
- âœ… QR code scanning
- âœ… Public digital product passport at `/passport/:batchId` with English/Tamil UI
- âœ… Interactive progress tracker
- âš ï¸ Batch updates via manual refresh/polling, not a real-time feed

## ðŸ› ï¸ Tech Stack

### Blockchain
- **Solidity** ^0.8.20
- **Hardhat** - Development environment
- **Ethers.js** - Blockchain interaction
- **OpenZeppelin** - Security standards

### Backend
- **Node.js** - Runtime environment
- **Express.js** - Web framework
- **MongoDB** - Database
- **Mongoose** - ODM
- **JWT** - Authentication
- **IPFS** - Native local Kubo integration (real add/pin/retrieve)
- **QRCode** - QR generation

### Frontend
- **React.js** 18.3.1 - UI library
- **React Router** - Routing
- **Tailwind CSS** - Styling
- **Framer Motion** - Animations
- **Lucide React** - Icons
- **Axios** - HTTP client
- **Chart.js** - Data visualization

## ðŸ“ Project Structure

```
â”œâ”€â”€ blockchain/               # Smart contracts & Hardhat
â”‚   â”œâ”€â”€ contracts/
â”‚   â”‚   â””â”€â”€ SupplyChain.sol
â”‚   â”œâ”€â”€ scripts/
â”‚   â”‚   â””â”€â”€ deploy.js
â”‚   â”œâ”€â”€ hardhat.config.js
â”‚   â””â”€â”€ package.json
â”‚
â”œâ”€â”€ backend/                  # Express API server
â”‚   â”œâ”€â”€ config/
â”‚   â”‚   â””â”€â”€ db.js
â”‚   â”œâ”€â”€ controllers/
â”‚   â”‚   â”œâ”€â”€ authController.js
â”‚   â”‚   â”œâ”€â”€ batchController.js
â”‚   â”‚   â””â”€â”€ userController.js
â”‚   â”œâ”€â”€ middleware/
â”‚   â”‚   â”œâ”€â”€ auth.js
â”‚   â”‚   â””â”€â”€ roles.js
â”‚   â”œâ”€â”€ models/
â”‚   â”‚   â”œâ”€â”€ User.js
â”‚   â”‚   â””â”€â”€ Batch.js
â”‚   â”œâ”€â”€ routes/
â”‚   â”‚   â”œâ”€â”€ authRoutes.js
â”‚   â”‚   â”œâ”€â”€ batchRoutes.js
â”‚   â”‚   â””â”€â”€ userRoutes.js
â”‚   â”œâ”€â”€ services/
â”‚   â”‚   â”œâ”€â”€ blockchainService.js
â”‚   â”‚   â”œâ”€â”€ ipfsService.js
â”‚   â”‚   â””â”€â”€ qrService.js
â”‚   â”œâ”€â”€ server.js
â”‚   â””â”€â”€ package.json
â”‚
â””â”€â”€ frontend/                 # React dashboard
    â”œâ”€â”€ public/
    â”œâ”€â”€ src/
    â”‚   â”œâ”€â”€ components/
    â”‚   â”‚   â”œâ”€â”€ Button.js
    â”‚   â”‚   â”œâ”€â”€ Card.js
    â”‚   â”‚   â”œâ”€â”€ Modal.js
    â”‚   â”‚   â”œâ”€â”€ Navbar.js
    â”‚   â”‚   â”œâ”€â”€ ProgressTracker.js
    â”‚   â”‚   â””â”€â”€ LoadingSpinner.js
    â”‚   â”œâ”€â”€ context/
    â”‚   â”‚   â”œâ”€â”€ AuthContext.js
    â”‚   â”‚   â””â”€â”€ BlockchainContext.js
    â”‚   â”œâ”€â”€ pages/
    â”‚   â”‚   â”œâ”€â”€ Auth/
    â”‚   â”‚   â”‚   â”œâ”€â”€ Login.js
    â”‚   â”‚   â”‚   â””â”€â”€ Register.js
    â”‚   â”‚   â”œâ”€â”€ Dashboard/
    â”‚   â”‚   â”‚   â”œâ”€â”€ FarmerDashboard.js
    â”‚   â”‚   â”‚   â”œâ”€â”€ DistributorDashboard.js
    â”‚   â”‚   â”‚   â”œâ”€â”€ TransportDashboard.js
    â”‚   â”‚   â”‚   â”œâ”€â”€ RetailerDashboard.js
    â”‚   â”‚   â”‚   â””â”€â”€ ConsumerDashboard.js
    â”‚   â”‚   â”œâ”€â”€ BatchDetails.js
    â”‚   â”‚   â””â”€â”€ QRScan.js
    â”‚   â”œâ”€â”€ App.js
    â”‚   â””â”€â”€ index.js
    â”œâ”€â”€ tailwind.config.js
    â””â”€â”€ package.json
```

## ðŸš€ Installation

### Prerequisites

- Node.js 22.18.0 (declared `>=16`) and npm
- MongoDB (local or Atlas)
- MetaMask or similar Web3 wallet for escrow signing
- Native local Kubo IPFS is required for Phase 9B image/document upload; Pinata is not used

### 1. Clone the Repository

```bash
git clone <repository-url>
cd "Blockchain-Based Supply Chain Transparency for Agricultural Produce"
```

### 2. Install Blockchain Dependencies

```bash
cd blockchain
npm install
```

### 3. Install Backend Dependencies

```bash
cd ../backend
npm install
```

### 4. Install Frontend Dependencies

```bash
cd ../frontend
npm install
```

## âš™ï¸ Configuration

### 1. Blockchain Configuration

Create `blockchain/.env`:

```env
# Local prototype (used)
LOCAL_RPC_URL=http://127.0.0.1:8545
PRIVATE_KEY=your_local_private_key_here

# Optional future work; not used
SEPOLIA_RPC_URL=https://sepolia.infura.io/v3/YOUR_INFURA_PROJECT_ID
MUMBAI_RPC_URL=https://polygon-mumbai.g.alchemy.com/v2/YOUR_ALCHEMY_KEY
ETHERSCAN_API_KEY=your_etherscan_api_key
```

### 2. Backend Configuration

Create `backend/.env`:

```env
NODE_ENV=development
PORT=5000

# MongoDB
MONGODB_URI=mongodb://localhost:27017/supply-chain

# JWT
JWT_SECRET=your_jwt_secret_key_change_in_production
JWT_EXPIRE=7d

# Blockchain
BLOCKCHAIN_RPC_URL=http://127.0.0.1:8545
CONTRACT_ADDRESS=your_contract_address_after_deployment
BLOCKCHAIN_PRIVATE_KEY=your_private_key_for_transactions

# Native local Kubo IPFS
IPFS_API_URL=http://127.0.0.1:5001
IPFS_GATEWAY_URL=http://127.0.0.1:8082

# Frontend
FRONTEND_URL=http://localhost:3000
```

### 3. Frontend Configuration

Create `frontend/.env`:

```env
REACT_APP_API_URL=http://localhost:5000/api
REACT_APP_CONTRACT_ADDRESS=your_contract_address_after_deployment
REACT_APP_RPC_URL=http://127.0.0.1:8545
REACT_APP_IPFS_GATEWAY=https://ipfs.io/ipfs
```

## ðŸƒ Running the Application

### Step 1: Start Local Blockchain

```bash
cd blockchain
npx hardhat node
```

This starts a local Ethereum network on `http://127.0.0.1:8545`

### Step 2: Deploy Smart Contract

In a new terminal:

```bash
cd blockchain
npx hardhat run scripts/deploy.js --network localhost
```

Copy the contract address from the output and update:
- `backend/.env` â†’ `CONTRACT_ADDRESS`
- `frontend/.env` â†’ `REACT_APP_CONTRACT_ADDRESS`

### Step 3: Start MongoDB

Make sure MongoDB is running:

```bash
# If using local MongoDB
mongod

# Or use MongoDB Atlas connection string
```

### Step 4: Start Backend Server

```bash
cd backend
npm run dev
```

Backend runs on `http://localhost:5000`

### Step 5: Start Frontend

```bash
cd frontend
npm start
```

Frontend runs on `http://localhost:3000`

## ðŸ“œ Smart Contract Deployment

### Local Network (Hardhat)

```bash
cd blockchain
npx hardhat run scripts/deploy.js --network localhost
```

### Testnet (Sepolia) â€” not performed

The config exists, but this prototype has **no Sepolia deployment or verified contract**. The command below is optional future work and requires a funded key plus a working RPC URL:

```bash
cd blockchain
npx hardhat run scripts/deploy.js --network sepolia
```

### Testnet (Mumbai) â€” not configured/not performed

```bash
cd blockchain
npx hardhat run scripts/deploy.js --network mumbai
```

### Verify Contract â€” not performed

```bash
npx hardhat verify --network sepolia <CONTRACT_ADDRESS>
```

## ðŸ“¡ API Documentation

### Authentication

#### Register User
```http
POST /api/auth/register
Content-Type: application/json

{
  "name": "John Doe",
  "email": "john@example.com",
  "password": "<local-demo-password>",
  "walletAddress": "0x...",
  "role": "Farmer",
  "phoneNumber": "+1234567890",
  "organization": "Green Farms"
}
```

#### Login
```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "john@example.com",
  "password": "<local-demo-password>"
}
```

### Batch Management

#### Create Batch (Farmer Only)
```http
POST /api/batch/create
Authorization: Bearer <token>
Content-Type: application/json

{
  "batchId": "BATCH-2024-001",
  "productName": "Organic Tomatoes",
  "quantity": 100,
  "unit": "kg",
  "metadata": {}
}
```

#### Transfer Batch
```http
POST /api/batch/transfer
Authorization: Bearer <token>
Content-Type: application/json

{
  "batchId": "BATCH-2024-001",
  "toAddress": "0x...",
  "message": "Transferred to distributor"
}
```

#### Record Quality
```http
POST /api/batch/quality
Authorization: Bearer <token>
Content-Type: application/json

{
  "batchId": "BATCH-2024-001",
  "qualityData": {
    "temperature": "4Â°C",
    "humidity": "60%",
    "notes": "Excellent condition"
  }
}
```

#### Get Batch Details
```http
GET /api/batch/:id
```

### Phase 7 Public Passport

#### Get Public Passport
```http
GET /api/passport/:batchId
```
Returns verification state, privacy-safe producer and batch details, timeline, freshness disclaimer, quality references, approved feedback summary, recalls, and a sustainability placeholder. No authentication is required.

#### Record a Scan
```http
POST /api/passport/:batchId/scan
Content-Type: application/json

{
  "source": "manual",
  "payload": "https://localhost:3000/passport/BATCH-2024-001"
}
```
Returns deterministic warning codes such as `payload-batch-mismatch`. Warnings are signals only, not counterfeit proof.

#### Submit Feedback
```http
POST /api/passport/:batchId/feedback
Content-Type: application/json

{
  "rating": 4,
  "freshnessRating": 5,
  "packagingRating": 4,
  "issueType": "none",
  "comment": "Arrived in good condition"
}
```
Feedback remains pending until an Admin moderates it. Verified-purchase status is account/order-linked, not a physical inspection.

#### Protected Labels and QR
```http
GET /api/passport/:batchId/label
GET /api/passport/:batchId/label.png
Authorization: Bearer <Farmer|Retailer|Admin token>
```
Public QR image: `GET /api/passport/:batchId/qr.png`.

#### Admin Passport Controls
```http
GET /api/passport/admin/analytics
GET /api/passport/admin/feedback?status=Pending
PUT /api/passport/admin/feedback/:feedbackId
GET /api/passport/admin/recalls
POST /api/passport/:batchId/recalls
PUT /api/passport/:batchId/recalls/:recallId
Authorization: Bearer <Admin token>
```
Analytics are aggregate-only. Recalls preserve a blockchain registration snapshot and audit trail.

### Phase 8 Sustainability and Eco-Passport

#### Public Methodology and Summary
```http
GET /api/sustainability/methodology
GET /api/sustainability/public/:batchId
```
The public summary is available only after a final assessment. Before that it states that no environmental score is being claimed. The blockchain block is always `anchored: false`; related supply-chain transaction hashes are shown for transparency only and are not independent verification of the environmental claim.

#### Records and Assessments
```http
GET  /api/sustainability/factors
POST /api/sustainability/:batchId/records
GET  /api/sustainability/:batchId/records
POST /api/sustainability/:batchId/assessments
GET  /api/sustainability/:batchId/assessments
GET  /api/sustainability/:batchId/assessments/latest
GET  /api/sustainability/:batchId/assessments/:assessmentId/report/csv
GET  /api/sustainability/:batchId/assessments/:assessmentId/report/pdf
Authorization: Bearer <batch manager token>
```
Assessments are versioned and hash-stamped (`kg CO2e`). Coverage is record-count based; records with missing, retired, or unit-incompatible factors are excluded from totals and listed as unaccounted.

#### Admin Factor Library
```http
GET   /api/sustainability/admin/factors
POST  /api/sustainability/admin/factors
PATCH /api/sustainability/admin/factors/:factorId/retire
GET   /api/sustainability/admin/analytics
Authorization: Bearer <Admin token>
```
Factors are versioned per key with a documented source. Analytics are aggregate-only.

## ðŸ‘¥ User Roles

### Farmer ðŸŒ¾
- Create new batches
- Upload produce information
- Record initial quality checks
- View own batches

### Distributor ðŸ“¦
- Accept batches from farmers
- Transfer to transport
- Record quality inspections
- Track inventory

### Transport ðŸšš
- Update shipping status
- Record location updates
- Transfer to retailers
- Track deliveries

### Retailer ðŸª
- Confirm arrivals
- Perform quality checks
- Update stock status
- Mark as completed

### Consumer ðŸ›’
- Scan QR codes
- Open `/passport/:batchId` without an account
- View complete history and verification state
- Read uploaded quality references and approved feedback
- Submit anonymous feedback for moderation
- Read-only access

## ðŸŽ¨ Design Features

### Animations
- Page transitions with Framer Motion
- Card hover effects
- Button ripple effects
- Progress tracker animations
- Timeline animations
- Loading skeletons
- Fade-in on scroll

### UI Components
- Modern SaaS-style design
- Responsive layout
- Dark mode ready
- Professional color palette
- Consistent spacing
- Clean typography

## ðŸ” Security Features

- JWT authentication (7-day expiry; no refresh/revocation)
- Role-based access control
- Password hashing (bcrypt, 10 rounds)
- Rate limiting (100 prod / 2000 dev per 15 minutes)
- Helmet.js security headers
- CORS configuration
- No third-party security audit; `express-validator` is installed but unused
- No field-level encryption at rest; no enforced HTTPS in application code

## ðŸ“± QR Code Features

QR codes contain:
- Batch ID
- Blockchain reference
- Contract address
- Verification URL

Scanning opens: `/batch/:batchId` with complete history

## ðŸ§ª Testing

### Smart Contract Tests

```bash
cd blockchain
npx hardhat test
```

Result: **103/103 passing** across SupplyChain, MarketplaceEscrow, CropSaleSettlement, Microloan, Phase 6 automatic repayment, and EvidenceRegistry.

### Backend Tests

```bash
cd backend
npx jest tests/unit --runInBand --forceExit
$env:PHASE2_RPC_PORT='8547'
npx jest --config jest.integration.config.js --runInBand --forceExit --testTimeout=300000
```

Result: **76/76 unit tests** and **33/33 integration tests**. The escrow harness starts its own Hardhat node and in-memory MongoDB; use a free `PHASE2_RPC_PORT` when a shared stack owns 8545.

### Live Runtime Verifiers

```powershell
node scripts/verify-phase5-runtime.js
node scripts/verify-phase6-runtime.js
node scripts/verify-phase7-runtime.js
node scripts/verify-phase8-runtime.js
```

Results: **133/133**, **40/40**, **52/52**, and **45/45**. These require the local Hardhat chain, native MongoDB, backend, and (for Phase 7/8 route checks) frontend to be running.

### Frontend Tests

No frontend unit suite or browser E2E suite is configured. The production build passes, and Phase 7/8 frontend verification is HTTP route and bundle based.

## ðŸŒ Deployment

> No production deployment is configured or verified. The commands below are examples, not evidence of a deployment. There is no AWS/Docker/nginx/PM2/GitHub Actions setup in the repository.

### Backend Deployment (Heroku/Railway)

1. Set environment variables
2. Deploy:
```bash
git push heroku main
```

### Frontend Deployment (Vercel/Netlify)

1. Build:
```bash
cd frontend
npm run build
```

2. Deploy `build/` folder

### Smart Contract (Mainnet) â€” not configured

âš ï¸ **No mainnet network is configured and no deployment has been performed. For production, complete a security audit first.**

```bash
# Example only; this network is not defined in hardhat.config.js
npx hardhat run scripts/deploy.js --network mainnet
```

## ðŸ¤ Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create a feature branch
3. Commit changes
4. Push to the branch
5. Open a Pull Request

## ðŸ“„ License

This project is licensed under the MIT License.

## ðŸ‘¨â€ðŸ’» Author

Built with â¤ï¸ for transparent supply chains

## ðŸ™ Acknowledgments

- OpenZeppelin for secure smart contract patterns
- Hardhat for development environment
- React community for amazing tools
- Tailwind CSS for styling framework

## ðŸ“ž Support

For issues and questions:
- Open an issue on GitHub
- Contact: your@email.com

---

**Ready for hackathons, college reviews, and portfolio showcases!** ðŸš€
