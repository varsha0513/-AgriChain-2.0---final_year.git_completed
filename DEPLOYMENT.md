# ðŸŒ¾ Blockchain-Based Supply Chain Transparency for Agricultural Produce

A local prototype of an agricultural supply chain transparency platform with role-based dashboards and local-chain verification.

> **Verified status (2026-12-11):** local Hardhat only. Five contracts (SupplyChain, MarketplaceEscrow, CropSaleSettlement, Microloan, and the digest-only EvidenceRegistry) are deployed and runtime-verified locally with 103/103 contract tests, 76/76 backend unit tests, 45/45 Phase 8, 52/52 Phase 7, 40/40 Phase 6, 133/133 Phase 5, and 15/15 consolidated Phase 9 checks. Phase 9A adds consent-gated GPS tracking, 9B uses native local Kubo IPFS (not Pinata), 9C anchors digests on-chain, and 9D adds deterministic English/Tamil voice search. No Sepolia deployment, no verified public contract, and no production deployment. See [`audit/PHASE_9_ADVANCED_INTEGRATION_REPORT.md`](audit/PHASE_9_ADVANCED_INTEGRATION_REPORT.md), [`audit/PHASE_8_SUSTAINABILITY_REPORT.md`](audit/PHASE_8_SUSTAINABILITY_REPORT.md), and [`audit/PHASE_7_CONSUMER_PASSPORT_REPORT.md`](audit/PHASE_7_CONSUMER_PASSPORT_REPORT.md).

## âœ¨ Features

### ðŸ”— Blockchain Integration
- **Smart Contracts**: Solidity ^0.8.20 with 13 events across two contracts
- **Ethereum Testnet**: Sepolia config exists, but **no deployment was performed**
- **Transaction Recording**: selected batch actions recorded on the local chain when configured
- **Verification**: read-only local-chain verification
- **Event Tracking**: events are emitted on-chain; no backend listener/indexer

### ðŸ‘¥ Role-Based Dashboards
1. **Farmer Dashboard**
   - Create batches with product details
   - Generate a real local IPFS CID (native Kubo)
   - Generate QR codes
   - View local blockchain verification

2. **Distributor Dashboard**
   - Accept batches from farmers
   - Transfer to transport partners
   - Blockchain transaction triggers
   - Ownership tracking

3. **Transport Dashboard**
   - Consent-gated GPS tracking with map, analytics, and geofence (no background/continuous feed)
   - Status updates (Picked Up, In Transit, Reached Destination)
   - Delivery confirmation with proof upload
   - Local-chain status recording when configured

4. **Retailer Dashboard**
   - Inventory management
   - Quality inspection with grading
   - Sales tracking
   - Consumer engagement metrics

5. **Consumer Dashboard**
   - Public batch tracking by ID/QR
   - Complete journey visualization
   - Farmer information & certifications
   - **Blockchain verification section**
   - Transaction hash display; no Sepolia explorer links

### ðŸ› ï¸ Technical Stack

**Blockchain**
- Solidity ^0.8.20
- Hardhat development environment
- Ethers.js v6
- OpenZeppelin contracts

**Backend**
- Node.js 22.18.0 & Express.js 4.22.3
- MongoDB 7.0.24 (local/test)
- JWT authentication
- IPFS integration point uses **native local Kubo** (real add/pin/retrieve)
- QR code generation
- Role-based access control (RBAC)

**Frontend**
- React 18.3.1
- Tailwind CSS
- Framer Motion animations
- Lucide icons
- Chart.js 4.5.1
- Responsive design

## ðŸ“¦ Installation

### Prerequisites
```bash
Node.js >= 16 (measured 22.18.0)
MongoDB local or Atlas (local/test used)
Infura account: optional; not used (no Sepolia deployment)
Pinata account: not required (local Kubo IPFS is used)
MetaMask or similar Web3 wallet for escrow signing
```

### 1. Clone Repository
```bash
git clone <repository-url>
cd "Blockchain-Based Supply Chain Transparency for Agricultural Produce"
```

### 2. Install Dependencies

**Blockchain**
```bash
cd blockchain
npm install
```

**Backend**
```bash
cd ../backend
npm install
```

**Frontend**
```bash
cd ../frontend
npm install
```

### 3. Environment Configuration

**Backend (.env)**
```env
# Server
PORT=5000
NODE_ENV=development

# MongoDB
MONGODB_URI=mongodb+srv://<username>:<password>@cluster.mongodb.net/supplychain?retryWrites=true&w=majority

# JWT
JWT_SECRET=your_super_secret_jwt_key_here_change_in_production
JWT_EXPIRE=7d

# Blockchain (local prototype default)
BLOCKCHAIN_RPC_URL=http://127.0.0.1:8545
PRIVATE_KEY=your_local_private_key_here

# Native local Kubo IPFS
IPFS_API_URL=http://127.0.0.1:5001
IPFS_GATEWAY_URL=http://127.0.0.1:8082

# Optional: Admin wallet address
ADMIN_WALLET_ADDRESS=0xYourAdminWalletAddress
```

**Frontend (.env)**
```env
REACT_APP_API_URL=http://localhost:5000/api
REACT_APP_CONTRACT_ADDRESS=will_be_auto_filled_after_deployment
```

**Blockchain (.env)**
```env
INFURA_PROJECT_ID=your_infura_project_id
PRIVATE_KEY=your_ethereum_private_key_for_deployment
ETHERSCAN_API_KEY=your_etherscan_api_key_for_verification
```

### 4. Deploy Smart Contract

**Local Development (Hardhat Network)**
```bash
cd blockchain

# Start local Ethereum node
npx hardhat node

# In another terminal, deploy
npx hardhat run scripts/deploy.js --network localhost
npx hardhat run scripts/deployEscrow.js --network localhost
npx hardhat run scripts/deployPhase6.js --network localhost
```

**Sepolia Testnet â€” not performed**
```bash
cd blockchain

# Optional future work; requires funded key + working RPC.
npx hardhat run scripts/deploy.js --network sepolia
```

The script can:
- Deploy SupplyChain contract
- Save deployment info to `deployment.json`
- Copy ABI to frontend (`frontend/src/contracts/SupplyChain.json`)
- Copy deployment info to backend
- Assign test roles (localhost only)
- Create test batch (localhost only)

**Not performed:** Sepolia deployment and Etherscan verification. No Sepolia address or transaction hash exists.

**Phase 5/6 local stack - native Windows, no Docker**

One-command local startup (native MongoDB, Hardhat, all four deployments with Phase 6 cross-contract links, backend, frontend):

```powershell
npm run start:phase5
```

Equivalent script:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-phase5-local.ps1
```

The script is idempotent and returns after bounded health checks. Use `-Redeploy` to deploy fresh contracts, `-Seed` to seed demo users, `-Restart` to restart backend/frontend, `-SkipBackend` or `-SkipFrontend` to leave a service alone. Long-running services are launched in hidden background processes, not in the calling terminal. Logs are written to `hardhat-phase5.out.log`, `backend-phase5.out.log`, and `frontend-phase5.out.log`.

Current local deployment:

- SupplyChain: `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707`
- MarketplaceEscrow: `0x610178dA211FEF7D417bC0e6FeD39F05609AD788`
- CropSaleSettlement: `0xa85233C63b9Ee964Add6F2cffe00Fd84eb32338f`
- Microloan: `0x322813Fd9A801c5507c9de605d63CEA4f2CE6c44`

Deployment outputs:

- `blockchain/deployment.json`
- `blockchain/escrow-deployment.json`
- `blockchain/crop-sale-settlement-deployment.json`
- `blockchain/microloan-deployment.json`
- `blockchain/phase6-deployment.json` (cross-contract link and verification evidence)
- `backend/.env` contract addresses and `MICROLOAN_RELAYER_PRIVATE_KEY`
- `frontend/.env` contract addresses
- updated `frontend/src/contracts/*.json`

After deployment, verify `/api/health`, `/api/blockchain/network`, `/api/crop-sales/config`, then run:

```powershell
node scripts/verify-phase5-runtime.js
node scripts/verify-phase6-runtime.js
node scripts/verify-phase7-runtime.js
node scripts/verify-phase8-runtime.js
```

Phase 5 runtime evidence is recorded in `audit/phase5-runtime-evidence.json`. Phase 6 automatic repayment evidence is recorded in `audit/phase6-runtime-evidence.json` and summarized in `audit/PHASE_6_AUTOMATIC_REPAYMENT_REPORT.md`. Phase 7 passport evidence is recorded in `audit/phase7-runtime-evidence.json` and summarized in `audit/PHASE_7_CONSUMER_PASSPORT_REPORT.md`. Phase 8 sustainability evidence is recorded in `audit/phase8-runtime-evidence.json` and summarized in `audit/PHASE_8_SUSTAINABILITY_REPORT.md`. Earlier chain evidence was marked historical/unverified because the original in-memory Hardhat state could not be recovered; it is excluded from verified finance revenue.

Phase 7 and Phase 8 need no new contract deployment. Phase 9C deploys the separate EvidenceRegistry; Phase 9B uses native Kubo IPFS. Set these backend values before starting the API:

```env
FRONTEND_URL=http://localhost:3000
PASSPORT_HASH_SALT=replace_with_a_unique_local_secret
API_PUBLIC_URL=
```

`PASSPORT_HASH_SALT` salts anonymous scan client hashes; raw IP addresses are not stored. `API_PUBLIC_URL` is optional and only affects protected label metadata. Canonical consumer routes are `/scan`, `/passport/:batchId`, and `/dashboard/admin/passport` (Admin).

### 5. Start Backend Server
```bash
cd backend
npm run dev
```

Backend will:
- Connect to MongoDB
- Initialize blockchain service
- Load deployed contract
- Start API server on port 5000

### 6. Start Frontend
```bash
cd frontend
npm start
```

Frontend will open at `http://localhost:3000`

## ðŸš€ Usage

### Register Users
1. Navigate to `/register`
2. Create accounts with roles:
   - **Farmer**: Create batches
   - **Distributor**: Accept from farmers
   - **Transport**: Delivery operations
   - **Retailer**: Inventory management
   - **Consumer**: Track products

### Create a Batch (Farmer)
1. Login as Farmer
2. Click "Create New Batch"
3. Fill product details:
   - Product name
   - Quantity
   - Harvest date
   - Farm location
   - Certifications
4. Upload product image (stored locally or on native Kubo IPFS)
5. Submit â†’ **Local-chain transaction when configured; otherwise `dev-mock-*`**
6. QR code generated automatically

### Transfer Batch (Distributor)
1. Login as Distributor
2. View "Available Batches" from farmers
3. Click "Accept Batch"
4. Enter:
   - Current location
   - Transfer notes
5. Confirm â†’ **Local-chain transaction when configured; otherwise `dev-mock-*`**

### Update Transport Status (Transport Partner)
1. Login as Transport
2. View assigned batches
3. Click "Update Status"
4. Select status:
   - Picked Up
   - In Transit
   - Reached Destination
   - Delivered
5. Enter GPS coordinates manually (no auto-detection)
6. Submit â†’ **Local-chain transaction when configured**

### Confirm Delivery
1. In Transport Dashboard
2. Click "Confirm Delivery"
3. Upload delivery proof image
4. Enter recipient name & signature
5. Submit â†’ **Local-chain status update; proof upload uses native local Kubo when configured**

### Track Product (Consumer)
1. Navigate to Consumer Dashboard (no login required)
2. Enter Batch ID or scan QR code
3. View:
   - Complete journey timeline
   - Farmer information
   - Current location
   - **Local-chain verification (when configured)**
   - Transaction hashes; no Sepolia explorer links
   - GPS history from manual updates

## ðŸ” Blockchain Verification

### Verify Batch on Blockchain
```bash
GET /api/blockchain/verify/:batchId
```

Response:
```json
{
  "success": true,
  "verified": true,
  "batch": { ... },
  "blockchain": {
    "verified": true,
    "contractAddress": "0x...",
    "network": {
      "name": "localhost",
      "chainId": "31337"
    },
    "transactionHashes": [
      {
        "status": "Created",
        "transactionHash": "0x...",
        "timestamp": 1234567890
      }
    ],
    "ownershipHistory": ["0x...", "0x..."],
    "qualityRecords": [...]
  }
}
```

### View Transaction on Explorer
No Sepolia or mainnet explorer link is available because no such transaction exists. The prototype records local Hardhat transactions only.

## ðŸ§ª Testing

### Smart Contract Tests
```bash
cd blockchain
npx hardhat test
```
Result: **103/103 passing** across 6 suites.

### API Tests
```bash
cd backend
npx jest tests/unit --runInBand --forceExit
$env:PHASE2_RPC_PORT='8547'
npx jest --config jest.integration.config.js --runInBand --forceExit --testTimeout=300000
```
Result: **76/76 unit tests** and **33/33 integration tests**. The escrow harness uses an isolated Hardhat node and in-memory MongoDB.

### Phase 7 Runtime Check
```powershell
node scripts/verify-phase7-runtime.js
```
Result: **52/52**. Requires the local chain, MongoDB, backend, and frontend.

### Phase 8 Runtime Check
```powershell
node scripts/verify-phase8-runtime.js
```
Result: **45/45**. Requires the local chain, MongoDB, backend, and frontend. Verifies factor management, record validation, deterministic `50 kg CO2e` calculation with one incompatible record excluded, off-chain blockchain caveat, public eco-summary privacy, reports, analytics, and the frontend app/bundle.

### Frontend Tests
No frontend unit suite or browser E2E suite is configured. The production build passes; Phase 7/8 route checks are HTTP based.

## ðŸ“¡ API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - User login
- `GET /api/auth/me` - Get current user

### Batches
- `POST /api/batch/create` - Create batch (Farmer)
- `GET /api/batch/all` - Get all batches
- `GET /api/batch/:id` - Get batch details
- `POST /api/batch/transfer` - Transfer batch
- `POST /api/batch/quality` - Record quality inspection

### Transport
- `POST /api/batch/transport/status` - Update transport status
- `POST /api/batch/transport/deliver` - Confirm delivery
- `GET /api/batch/:id/tracking` - Get GPS tracking (Public)

### Blockchain Verification
- `GET /api/blockchain/verify/:batchId` - Verify batch (Public)
- `GET /api/blockchain/transaction/:txHash` - Get transaction details (Public)
- `GET /api/blockchain/network` - Get network info (Public)
- `GET /api/blockchain/batches` - Get all verified batches
- `POST /api/blockchain/verify-multiple` - Verify multiple batches

### Phase 7 Public Passport
- `GET /api/passport/:batchId` - Public product passport
- `GET /api/passport/:batchId/qr.png` - Public QR PNG
- `POST /api/passport/:batchId/scan` - Record scan and return warnings
- `GET /api/passport/:batchId/feedback` - Approved feedback summary
- `POST /api/passport/:batchId/feedback` - Submit feedback for moderation
- `GET /api/passport/:batchId/label` / `label.png` - Protected label metadata and PNG
- `POST /api/passport/:batchId/quality-documents` - Register quality evidence
- `POST /api/passport/:batchId/recalls` / `PUT .../:recallId` - Admin recall controls
- `GET /api/passport/admin/analytics` - Aggregate scan analytics (Admin)
- `GET /api/passport/admin/feedback` / `PUT .../:feedbackId` - Moderation queue (Admin)
- `GET /api/passport/admin/recalls` - Recall register (Admin)

Frontend routes: `/scan`, `/passport/:batchId`, `/passport/:batchId/label` (protected), and `/dashboard/admin/passport` (Admin).

### Phase 8 Sustainability
- `GET /api/sustainability/methodology` - Public methodology
- `GET /api/sustainability/public/:batchId` - Public eco-summary (only after a final assessment)
- `GET /api/sustainability/factors` - Active factors (authenticated)
- `GET /api/sustainability/admin/factors` / `POST` - Admin factor library
- `PATCH /api/sustainability/admin/factors/:factorId/retire` - Retire factor (Admin)
- `GET /api/sustainability/admin/analytics` - Aggregate analytics (Admin)
- `GET`/`POST /api/sustainability/:batchId/records` - Batch activity records
- `GET`/`POST /api/sustainability/:batchId/assessments` - Assessment history and compute
- `GET /api/sustainability/:batchId/assessments/latest` - Latest assessment
- `GET /api/sustainability/:batchId/assessments/:assessmentId/report/csv|pdf` - Reports

Frontend route: `/sustainability`. Assessments are off-chain only; the hash is not on-chain anchoring.

## ðŸŽ¨ Frontend Components

### Blockchain Components
- **`<BlockchainBadge />`** - Verified badge with animation
- **`<TransactionHashDisplay />`** - Hash with copy; no explorer link
- **`<BlockchainVerification />`** - Complete verification panel

Usage:
```jsx
import { BlockchainVerification } from '../components/BlockchainVerification';

<BlockchainVerification batchId="BATCH-001" />
```

## ðŸ” Security Features

- JWT-based authentication
- Role-based access control (RBAC)
- Helmet.js security headers
- Rate limiting (100 req/15min)
- MongoDB query safeguards (not a formal injection audit)
- CORS configuration
- Private keys loaded from env (not encrypted at rest)
- Smart contract access modifiers

## ðŸ“Š Smart Contract Functions

### Read Functions
- `getBatch(batchId)` - Get batch details
- `getBatchHistory(batchId)` - Get ownership history
- `getQualityRecords(batchId)` - Get quality inspections
- `batchExistsCheck(batchId)` - Check if batch exists

### Write Functions (Transaction Required)
- `createBatch(batchId, ipfsHash)` - Create new batch
- `transferBatch(batchId, toAddress, statusMsg)` - Transfer ownership
- `updateStatus(batchId, status, location)` - Update transport status
- `confirmDelivery(batchId, recipientName)` - Confirm delivery
- `recordQuality(batchId, qualityHash)` - Record quality inspection
- `assignRole(userAddress, role)` - Assign user role (`onlyOwner`, not Admin-role gated)

### Events
- `BatchCreated(batchId, farmer, ipfsHash, timestamp)`
- `BatchTransferred(batchId, from, to, updateMsg, timestamp)`
- `StatusUpdated(batchId, updatedBy, status, location, timestamp)`
- `BatchDelivered(batchId, deliveredBy, recipientName, timestamp)`
- `QualityRecorded(batchId, recordedBy, qualityHash, timestamp)`
- `RoleAssigned(user, role, timestamp)`
- `TransporterAssigned(batchId, assignedBy, transporter, timestamp)`

## ðŸŒ Deployment to Production â€” Not Performed

> No production deployment exists. These commands are examples only; there is no Heroku/Railway/Vercel/Netlify configuration in the repository.

### Backend (Heroku/Railway)
```bash
# Install Heroku CLI
heroku create agrichain-backend

# Set environment variables
heroku config:set MONGODB_URI=...
heroku config:set JWT_SECRET=...
heroku config:set BLOCKCHAIN_RPC_URL=...
heroku config:set PRIVATE_KEY=...

# Deploy
git push heroku main
```

### Frontend (Vercel/Netlify)
```bash
# Install Vercel CLI
npm install -g vercel

# Deploy
cd frontend
vercel --prod
```

### Smart Contract (Ethereum Mainnet) â€” Not Configured, Not Performed
```bash
# Example only; no mainnet network exists in hardhat.config.js.
cd blockchain
npx hardhat run scripts/deploy.js --network mainnet
```

## ðŸ“ Environment Variables Summary

| Variable | Location | Required | Description |
|----------|----------|----------|-------------|
| `MONGODB_URI` | Backend | âœ… | MongoDB connection string |
| `JWT_SECRET` | Backend | âœ… | JWT signing secret |
| `BLOCKCHAIN_RPC_URL` | Backend | âš ï¸ | Optional; local Hardhat default is `http://127.0.0.1:8545` |
| `PRIVATE_KEY` | Backend | âš ï¸ | Needed only for on-chain writes |
| `IPFS_API_URL` | Backend | âœ… | Native local Kubo RPC; default `http://127.0.0.1:5001` |
| `IPFS_GATEWAY_URL` | Backend | âœ… | Local gateway; default `http://127.0.0.1:8082` |
| `REACT_APP_API_URL` | Frontend | âœ… | Backend API URL |
| `INFURA_PROJECT_ID` | Blockchain | âŒ | Not used; no Sepolia deployment |
| `ETHERSCAN_API_KEY` | Blockchain | âŒ | Not used; no verification |

## ðŸ› Troubleshooting

### Blockchain service not initialized
```bash
# Check deployment.json exists in backend folder
ls backend/deployment.json

# Verify contract address is correct
cat backend/deployment.json

# Ensure local RPC is accessible (Sepolia is not used)
curl http://127.0.0.1:8545
```

### Frontend can't connect to backend
```bash
# Check REACT_APP_API_URL in frontend/.env
echo $REACT_APP_API_URL

# Ensure backend is running
curl http://localhost:5000/api/health
```

### Transaction fails
- Ensure the local Hardhat node is running on `127.0.0.1:8545`
- Use a funded local Hardhat account; no Sepolia faucet is used
- Check gas price settings in Hardhat config
- Verify the configured private key matches a funded local account

## ðŸ“š Resources

- [Hardhat Documentation](https://hardhat.org/docs)
- [Ethers.js v6 Guide](https://docs.ethers.org/v6/)
- [Solidity Documentation](https://docs.soliditylang.org/)
- [React Documentation](https://react.dev/)
- [Tailwind CSS](https://tailwindcss.com/docs)
- [MongoDB Atlas](https://www.mongodb.com/docs/atlas/)
- [IPFS & Pinata](https://docs.pinata.cloud/)

## ðŸ‘¨â€ðŸ’» Development Team

Built with â¤ï¸ by the AgriChain team

## ðŸ“„ License

MIT License - See LICENSE file for details

## ðŸ¤ Contributing

Contributions welcome! Please follow these steps:
1. Fork the repository
2. Create feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit changes (`git commit -m 'Add AmazingFeature'`)
4. Push to branch (`git push origin feature/AmazingFeature`)
5. Open Pull Request

## ðŸ“§ Support

For issues and questions:
- GitHub Issues: [Create an issue](https://github.com/your-repo/issues)
- Email: support@agrichain.example.com

---

**âš ï¸ Important Notes:**
- Never commit `.env` files or private keys to version control
- Always use testnet for development
- Audit smart contracts before mainnet deployment
- Keep dependencies updated for security
- Use hardware wallet for production deployments

**ðŸŽ‰ Happy Farming! ðŸŒ¾**

