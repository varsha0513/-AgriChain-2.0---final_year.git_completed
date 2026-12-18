# 🧪 Testing Guide - Blockchain Supply Chain

> **Verified status (2026-12-11):** the implemented automated suites are:
> - **28 Microloan contract tests** in `blockchain/test/Microloan.test.js`
> - **17 Phase 6 automatic repayment contract tests** in `blockchain/test/Phase6AutomaticRepayment.test.js`
> - **20 Phase 4 CropSaleSettlement contract tests** in `blockchain/test/CropSaleSettlement.test.js`
> - **11 escrow contract tests** in `blockchain/test/MarketplaceEscrow.test.js`
> - **15 Phase 3 SupplyChain contract tests** in `blockchain/test/SupplyChain.test.js`
> - **12 EvidenceRegistry contract tests** in `blockchain/test/EvidenceRegistry.test.js`
> - **12 escrow integration tests** in `backend/tests/integration/escrow.e2e.js`
> - **7 Phase 3 supply-chain integration tests** in `backend/tests/integration/supplyChain.e2e.js`
> - **7 Phase 7 passport integration tests** in `backend/tests/integration/passport.e2e.js`
> - **6 finance API integration tests** in `backend/tests/integration/finance.e2e.js`
> - **1 Phase 6 reconciliation integration test** in `backend/tests/integration/phase6Settlement.e2e.js`
> - **76 backend unit tests** across 9 suites in `backend/tests/unit/` (includes IPFS, evidence, tracking, voice, passport, finance, provenance, sustainability, and Phase 6 tests)
> - **133 Phase 5 runtime checks** in `scripts/verify-phase5-runtime.js`
> - **40 Phase 6 runtime checks** in `scripts/verify-phase6-runtime.js`
> - **52 Phase 7 runtime checks** in `scripts/verify-phase7-runtime.js`
> - **45 Phase 8 runtime checks** in `scripts/verify-phase8-runtime.js`
> - **15 consolidated Phase 9 runtime checks** in `scripts/verify-phase9-runtime.js`
> - **62 Phase 9 evidence-anchoring checks** and **22 IPFS checks** in local verification scripts (see the Phase 9 report)
>
> Current regression results: contract tests **103/103**, backend unit **76/76**, backend integration **33/33**, Phase 5 runtime **133/133**, Phase 6 runtime **40/40**, Phase 7 runtime **52/52**, Phase 8 runtime **45/45**, Phase 9 runtime **15/15** (captured before the final service restart), Phase 9 evidence anchoring **62/62**, Phase 9 tracking/voice API **36/36**. Phase 4-9 runtime checks use a deployed local chain and native MongoDB. There is **no browser E2E suite**, **no frontend unit suite**, and **no CI workflow**; the frontend production build passes with 13 hook-dependency warnings. Evidence: [`audit/phase5-runtime-evidence.json`](audit/phase5-runtime-evidence.json), [`audit/phase6-runtime-evidence.json`](audit/phase6-runtime-evidence.json), [`audit/phase7-runtime-evidence.json`](audit/phase7-runtime-evidence.json), [`audit/phase8-runtime-evidence.json`](audit/phase8-runtime-evidence.json), [`audit/phase9-evidence.json`](audit/phase9-evidence.json), [`audit/phase9-runtime-evidence.json`](audit/phase9-runtime-evidence.json).

## 📋 Table of Contents

1. [Smart Contract Testing](#smart-contract-testing)
2. [Backend API Testing](#backend-api-testing)
3. [Frontend Testing](#frontend-testing)
4. [Integration Testing](#integration-testing)
5. [End-to-End Testing](#end-to-end-testing)
6. [Blockchain Verification](#blockchain-verification)

## 🔗 Smart Contract Testing

### Running Contract Tests

```bash
cd blockchain
npx hardhat test
```

### Expected Output

```
MarketplaceEscrow
  ? ... (11 tests)

SupplyChain Phase 3 lifecycle
  ? ... (15 tests)

... (CropSaleSettlement 20, Microloan 28, Phase 6 17)

91 passing
```

The SupplyChain suite covers role assignment, batch creation, ownership transfer, shipment assignment, transporter acceptance/pickup/transit/delivery, retailer receipt, quality recording, and legacy status authorization.

### Testing on Local Network

1. Start local Hardhat node:
```bash
npx hardhat node
```

2. Deploy contract:
```bash
npx hardhat run scripts/deploy.js --network localhost
```

3. Interact via console:
```bash
npx hardhat console --network localhost
```

### Manual Contract Testing

```javascript
// In Hardhat console
const SupplyChain = await ethers.getContractFactory("SupplyChain");
const contract = await SupplyChain.attach("CONTRACT_ADDRESS");

// Create batch
await contract.createBatch("BATCH-001", "QmIPFSHash123");

// Get batch
const batch = await contract.getBatch("BATCH-001");
console.log(batch);

// Transfer batch
await contract.transferBatch("BATCH-001", "0xRecipientAddress", "Transferred");

// Update status
await contract.updateStatus("BATCH-001", "In Transit", "Mumbai");

// Confirm delivery
await contract.confirmDelivery("BATCH-001", "John Doe");
```

## 🖥️ Backend API Testing

### Unit Tests

```bash
cd backend
npx jest tests/unit --runInBand --forceExit
```

Current result: **76/76** across 9 suites, including Phase 9 tracking, voice-search, passport, and sustainability tests.

### Manual API Testing with cURL

**1. Health Check**
```bash
curl http://localhost:5000/api/health
```

**2. Register User**
```bash
curl -X POST http://localhost:5000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Test Farmer",
    "email": "farmer@test.com",
    "password": "<local-demo-password>",
    "role": "farmer",
    "walletAddress": "0x1234567890123456789012345678901234567890"
  }'
```

**3. Login**
```bash
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "farmer@test.com",
    "password": "<local-demo-password>"
  }'
```

**4. Create Batch (requires JWT token)**
```bash
curl -X POST http://localhost:5000/api/batch/create \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -d '{
    "batchId": "BATCH-001",
    "productName": "Organic Tomatoes",
    "quantity": "500",
    "unit": "kg",
    "harvestDate": "2024-01-15",
    "expiryDate": "2024-02-15",
    "farmLocation": "Maharashtra, India",
    "ipfsHash": "QmTestHash123",
    "certifications": ["Organic", "Sustainable"]
  }'
```

**5. Transfer Batch**
```bash
curl -X POST http://localhost:5000/api/batch/transfer \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -d '{
    "batchId": "BATCH-001",
    "toAddress": "0x9876543210987654321098765432109876543210",
    "location": "Mumbai Distribution Center",
    "statusMessage": "Transferred to distributor"
  }'
```

**6. Update Transport Status**
```bash
curl -X POST http://localhost:5000/api/batch/transport/status \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -d '{
    "batchId": "BATCH-001",
    "status": "In Transit",
    "location": "Highway 12, Mumbai",
    "latitude": 19.0760,
    "longitude": 72.8777
  }'
```

**7. Verify Batch on Blockchain (Public)**
```bash
curl http://localhost:5000/api/blockchain/verify/BATCH-001
```

**8. Get Transaction Details**
```bash
curl http://localhost:5000/api/blockchain/transaction/0xTransactionHash
```

**9. Get Network Info**
```bash
curl http://localhost:5000/api/blockchain/network
```

### Phase 7 Passport Testing

Isolated integration suite (Hardhat 8547, backend 5056, `mongodb-memory-server`):

```powershell
cd backend
npx jest --config jest.integration.config.js tests/integration/passport.e2e.js --runInBand --forceExit --testTimeout=300000
```

Current result: **7/7** covering verified passport privacy, unknown-batch 404, scan warnings, protected labels, canonical QR, uploaded quality evidence, feedback moderation, recall history, and aggregate analytics.

Live runtime verifier (backend, Hardhat, MongoDB, and frontend must be running):

```powershell
node scripts/verify-phase7-runtime.js
# or
npm run verify:phase7
```

Current result: **52/52**. Evidence is written to `audit/phase7-runtime-evidence.json`. The verifier checks backend/chain health, seeded logins, on-chain batch creation, passport verification and privacy, QR/label access, scan warnings, quality evidence, feedback moderation, recalls, analytics, frontend SPA routes, and the development bundle.

### Phase 8 Sustainability Testing

Unit tests for the deterministic calculation service:

```powershell
cd backend
npx jest tests/unit/sustainabilityCalculation.test.js --runInBand --forceExit
```

Current result: **10/10** covering unit conversion, tonne-km transport, coverage/unaccounted handling, data-quality weighting, hash stability, public unavailable/draft/final states, record-ID hiding, and CSV/PDF output.

Live runtime verifier (backend, Hardhat, MongoDB, and frontend must be running):

```powershell
node scripts/verify-phase8-runtime.js
# or
npm run verify:phase8
```

Current result: **45/45**. Evidence is written to `audit/phase8-runtime-evidence.json`. The verifier checks health/logins, batch registration, pre-assessment "no score" state, factor RBAC and retirement, record validation and RBAC, `100 kWh x 0.5 = 50 kg CO2e` with an incompatible record excluded, coverage/data quality, hash format, off-chain blockchain caveat, latest assessment, public eco-summary privacy, passport availability, CSV/PDF downloads, aggregate analytics privacy/RBAC, and the frontend app/bundle.

Full backend integration regression (use a free escrow RPC port when the local stack owns 8545):

```powershell
cd backend
$env:PHASE2_RPC_PORT='8547'
npx jest --config jest.integration.config.js --runInBand --forceExit --testTimeout=300000
```

Current result: **33/33** across escrow (12), Phase 3 (7), Phase 7 (7), finance (6), and Phase 6 reconciliation (1). The escrow reverted-transaction simulation passes in the isolated harness.

### Using Postman

1. Import collection from `postman/SupplyChain.postman_collection.json`
2. Set environment variables:
   - `baseUrl`: `http://localhost:5000/api`
   - `token`: (auto-set after login)
3. Run collection

### Testing with Thunder Client (VS Code)

1. Install Thunder Client extension
2. Import requests from `thunder-tests/`
3. Update environment
4. Run requests

## 🎨 Frontend Testing

### Component Tests

```bash
cd frontend
npm test
```

### E2E Tests with Cypress (if configured)

```bash
npm run test:e2e
```

### Manual Frontend Testing

**1. Farmer Dashboard**
- [ ] Login as farmer
- [ ] Create new batch
- [ ] Upload product image
- [ ] Verify a real CID is stored via native local Kubo (content retrievable by CID)
- [ ] Check QR code generation
- [ ] Verify blockchain transaction hash displayed
- [ ] View batch details

**2. Distributor Dashboard**
- [ ] Login as distributor
- [ ] View available batches from farmers
- [ ] Accept batch
- [ ] Verify blockchain transaction
- [ ] Transfer to transport partner
- [ ] Check ownership update

**3. Transport Dashboard**
- [ ] Login as transport partner
- [ ] View assigned batches
- [ ] Update status to "Picked Up"
- [ ] Verify GPS coordinates recorded
- [ ] Update status to "In Transit"
- [ ] Update status to "Reached Destination"
- [ ] Confirm delivery with proof upload
- [ ] Verify all blockchain transactions

**4. Retailer Dashboard**
- [ ] Login as retailer
- [ ] View inventory
- [ ] Perform quality inspection
- [ ] Grade product (A+/A/B)
- [ ] Record condition and freshness
- [ ] View batch journey timeline

**5. Consumer Dashboard (Public)**
- [ ] Access without login
- [ ] Search batch by ID
- [ ] Scan QR code
- [ ] View complete journey
- [ ] See farmer information
- [ ] **Verify blockchain section**
- [ ] Click transaction hashes (local values only)
- [ ] No Etherscan links exist
- [ ] View GPS history (no live map)

## 🔄 Integration Testing

### Full Workflow Test

**Scenario: Tomato Batch from Farm to Consumer**

1. **Farmer Creates Batch**
   ```bash
   POST /api/batch/create
   Batch ID: TOMATO-2024-001
   Expected: local-chain tx when configured (or `dev-mock-*`), mock hash, QR generated
   ```

2. **Distributor Accepts**
   ```bash
   POST /api/batch/transfer
   To: Distributor wallet
   Expected: ✅ Blockchain transfer recorded, ownership updated
   ```

3. **Transport Picks Up**
   ```bash
   POST /api/batch/transport/status
   Status: "Picked Up"
   Expected: ✅ Blockchain status update, GPS recorded
   ```

4. **Transport In Transit**
   ```bash
   POST /api/batch/transport/status
   Status: "In Transit"
   Expected: ✅ Blockchain update, GPS trail
   ```

5. **Transport Delivers**
   ```bash
   POST /api/batch/transport/deliver
   Recipient: Retailer
   Expected: status update (not `BatchDelivered`), mock proof hash, timestamp
   ```

6. **Retailer Inspects**
   ```bash
   POST /api/batch/quality
   Grade: A+
   Expected: ✅ Blockchain quality record
   ```

7. **Consumer Verifies**
   ```bash
   GET /api/blockchain/verify/TOMATO-2024-001
   Expected: ✅ Complete journey, all transaction hashes, verified badge
   ```

### Expected Results

- ❌ 6 blockchain transactions — **not guaranteed; only when configured**
- ✅ 2 IPFS uploads — **native local Kubo; real CID/size/integrity checks**
- ✅ 1 QR code generated
- ⚠️ GPS coordinates — **consent-gated tracking; not continuous/background**
- ⚠️ Ownership history — **off-chain unless `BatchDelivered` is emitted**
- ✅ Public verification works for stored batches

## 🌐 Blockchain Verification

### Automated Verification Script

```bash
node scripts/verify-blockchain-integration.js
```

### Expected Output — Not a Recorded Audit Result

> The script exists at `scripts/verify-blockchain-integration.js`, but it was **not executed in this audit** because the backend was not running. The 45/45 block below is the script's expected output shape, not evidence of a passing run.

```
╔════════════════════════════════════════════════════════════╗
║   BLOCKCHAIN SUPPLY CHAIN - INTEGRATION VERIFICATION      ║
╚════════════════════════════════════════════════════════════╝

🔍 Testing Smart Contract...
✅ Smart Contract exists
✅ Contract Artifact exists
✅ Function exists: createBatch
✅ Function exists: transferBatch
✅ Function exists: updateStatus
✅ Function exists: confirmDelivery
✅ Event exists: BatchCreated
✅ Event exists: StatusUpdated
✅ Event exists: BatchDelivered

🔍 Testing Blockchain Service...
✅ Blockchain Service exists
✅ Deployment Info exists

🔍 Testing Backend API...
✅ Health Check - Status: 200
✅ Blockchain Network Info - Status: 200
✅ Blockchain Controller exists
✅ Blockchain Routes exists

🔍 Testing Frontend Components...
✅ BlockchainBadge Component exists
✅ TransactionHashDisplay Component exists
✅ BlockchainVerification Component exists
✅ API method exists: verifyBatch
✅ API method exists: getTransaction

📊 BLOCKCHAIN INTEGRATION VERIFICATION REPORT
Total Tests: 45
✅ Passed: 45
❌ Failed: 0
⚠️  Warnings: 0
📈 Pass Rate: 100%

🎉 All critical tests passed! Blockchain integration is ready!
```

### Manual Blockchain Verification

**1. Check Contract Deployment**
```bash
cat backend/deployment.json
# Should show: address, network, deployer, timestamp
```

**2. Verify on Etherscan — not possible**
- No Sepolia deployment or verified contract exists.
- The recorded deployment is localhost `chainId 31337`.

**3. Test Transaction Recording**
```bash
# Create batch via API
curl -X POST http://localhost:5000/api/batch/create \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"batchId":"TEST-001",...}'

# Get batch from database
curl http://localhost:5000/api/batch/TEST-001

# Verify statusHistory contains blockchainHash
# Example: "blockchainHash": "0xabc123..."

# No Etherscan link exists; inspect the local Hardhat transaction instead.
```

**4. Verify Events Emission — manual example only**
```javascript
// The application has no event listener/indexer. This is a manual console example.
const contract = await ethers.getContractAt("SupplyChain", CONTRACT_ADDRESS);

// Listen to events (not implemented in the app)
contract.on("BatchCreated", (batchId, farmer, ipfsHash, timestamp) => {
  console.log("Batch Created:", batchId, farmer);
});

contract.on("StatusUpdated", (batchId, updatedBy, status, location, timestamp) => {
  console.log("Status Updated:", batchId, status, location);
});

contract.on("BatchDelivered", (batchId, deliveredBy, recipientName, timestamp) => {
  console.log("Batch Delivered:", batchId, recipientName);
});
```

## 📊 Performance Testing

### Load Testing with Artillery

```bash
npm install -g artillery

# Test batch creation endpoint
artillery quick --count 10 --num 100 http://localhost:5000/api/batch/all

# Custom scenario
artillery run load-test.yml
```

### Monitoring

- MongoDB query performance (not measured)
- Blockchain RPC response times (not measured)
- No IPFS uploads to measure
- Frontend render times (not measured)

## 🐛 Debugging Tips

### Smart Contract Issues

**Revert Errors:**
```bash
# No scripts/debug.js exists; reproduce in the Hardhat console
npx hardhat console --network localhost
```

**Gas Estimation:**
```javascript
const gasEstimate = await contract.estimateGas.createBatch(batchId, ipfsHash);
console.log("Gas needed:", gasEstimate.toString());
```

### Backend Issues

**MongoDB Connection:**
```bash
# Test connection
node -e "require('./backend/config/db')();"
```

**Blockchain Service:**
```javascript
// In backend console
const blockchainService = require('./backend/services/blockchainService');
blockchainService.initialize().then(() => {
  console.log("Initialized:", blockchainService.isReady());
});
```

### Frontend Issues

**React DevTools:**
- Install React Developer Tools extension
- Check component props and state
- Profile rendering performance

**Network Tab:**
- Check API requests
- Verify blockchain verification calls
- Monitor response times

## ✅ Test Checklist

Status at audit:

- [x] 20 CropSaleSettlement contract tests passing
- [x] 11 MarketplaceEscrow contract tests passing
- [x] 15 SupplyChain Phase 3 contract tests passing
- [x] 28 Microloan contract tests passing
- [x] 17 Phase 6 automatic repayment contract tests passing
- [x] 12 EvidenceRegistry Phase 9 contract tests passing
- [x] 76/76 backend unit tests passing (includes Phase 9 tracking, voice, passport, and sustainability tests)
- [x] 12/12 escrow integration tests passing
- [x] 7/7 Phase 3 supply-chain integration tests passing
- [x] 7/7 Phase 7 passport integration tests passing
- [x] 65/65 Phase 4 runtime checks passing
- [x] 133/133 Phase 5 runtime checks passing
- [x] 40/40 Phase 6 runtime checks passing
- [x] 52/52 Phase 7 runtime checks passing
- [x] 45/45 Phase 8 runtime checks passing
- [ ] Frontend component tests — **none exist**
- [x] Frontend production build passing with existing warnings
- [ ] Load testing — **not performed**
- [ ] Security audit — **not performed**
- [ ] Contract verified on Etherscan — **not deployed**
- [~] Environment variables configured for local prototype
- [ ] Error handling tested under network failure — **not tested**
- [ ] Cross-browser testing — **not performed**
- [ ] Mobile responsiveness verified — **not formally verified**

## 🚀 Continuous Integration

### GitHub Actions (Example — Not Configured)

```yaml
name: CI/CD Pipeline

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - name: Install dependencies
        run: npm run install-all
      - name: Compile contracts
        run: npm run compile
      - name: Run contract tests
        run: npm run test:contracts
      - name: Run backend tests
        run: npm run test:backend
      - name: Run integration verification
        run: npm run verify-integration
```

## 📞 Support

For testing issues:
- Check [DEPLOYMENT.md](DEPLOYMENT.md) for setup instructions
- Review logs in `backend/logs/`
- Check blockchain explorer for transaction status
- Ensure testnet wallet has sufficient ETH

---

**Happy Testing! 🧪🌾**
