# AgriChain Phase 3 Crop Supply Chain Report

**Date:** 2026-12-06  
**Scope:** Phase 3 crop traceability, custody, shipment, receipt, and verified blockchain workflow  
**Repository:** `C:\Users\varsh\Downloads\AgriChain A Blockchain-Enabled Agricultural`  
**Local network:** Hardhat `chainId 31337` only  
**Status:** Phase 3 runtime-verified locally. Not production-ready.

---

## 1. Objective

Phase 3 was limited to:

1. Register crop batches from farmer wallets.
2. Transfer legal ownership from farmer to distributor.
3. Allow the distributor to assign a transporter and retailer.
4. Track transporter acceptance, pickup, transit, and delivery.
5. Transfer ownership to the retailer only after retailer receipt confirmation.
6. Record quality evidence with role controls.
7. Verify every backend write against a real transaction receipt, event, and resulting contract state.
8. Expose role-aware traceability APIs and a frontend workspace.
9. Preserve Phase 2 marketplace/escrow behavior and all existing database records.
10. Produce truthful evidence of what passed and what remains limited.

Phase 4 finance, crop-sale settlement, microloans, sustainability scoring, real GPS integration, IPFS upload, voice search, and production deployment were **not** started.

---

## 2. Summary of Results

| Area | Result |
|---|---|
| SupplyChain contract compile | Passed |
| Phase 3 contract tests | Passed: 15/15 |
| Existing MarketplaceEscrow tests | Passed: 11/11 |
| Combined Hardhat tests | Passed: 26/26 |
| Backend Phase 3 E2E suite | Passed: 7/7 |
| Shared-stack runtime smoke | Passed: full lifecycle, final status `Accepted by Retailer` |
| Backend receipt/event verification | Passed: receipt, contract, sender, event, batch, and state checks |
| Forged transaction rejection | Passed |
| Duplicate replay rejection | Passed |
| Unauthorized role rejection | Passed |
| Frontend production build | Passed with existing warnings, no errors |
| New SupplyChain deployed locally | Passed: `0x0165878A594ca255338adfa4d48449f69242Eb8F` |
| MarketplaceEscrow | Unchanged: `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707` |
| Mongo database reset/deletion | Not performed |
| Historical blockchain records | Remain truthfully `unverified` |
| MetaMask manual wallet signing | Not automated; direct Hardhat signers used for automated and runtime tests |

---

## 3. Environment and Data Safety

### 3.1 Runtime services

The shared local stack was used:

- MongoDB: `127.0.0.1:27017`, database `supply-chain`
- Hardhat: `127.0.0.1:8545`, chain ID `31337`
- Backend API: `http://localhost:5000`
- Frontend: `http://localhost:3000`

The backend was restarted to load the new contract address and ABI. The frontend development server was restarted so the new `REACT_APP_CONTRACT_ADDRESS` and artifact were picked up.

### 3.2 Deployment

Only `SupplyChain` was redeployed. `MarketplaceEscrow` was not redeployed or reset.

- New `SupplyChain`: `0x0165878A594ca255338adfa4d48449f69242Eb8F`
- Deployment block: `15`
- Deployment transaction: `0xa95bf27ddc5fa802e2454dae386edcc4e77de3dd8d5982989f70d50612b6d7b4`
- Network: `localhost`
- Chain ID: `31337`

Updated configuration:

- `blockchain/deployment.json`
- `backend/deployment.json`
- `backend/.env` `CONTRACT_ADDRESS`
- `frontend/.env` `REACT_APP_CONTRACT_ADDRESS`
- `frontend/src/contracts/SupplyChain.json`

### 3.3 Local role assignments

Verified final on-chain roles:

| Account | Wallet | Role value |
|---|---|---|
| John Farmer | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` | `1` Farmer |
| Diana Distributor | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` | `2` Distributor |
| Tom Transport | `0x90F79bf6EB2c4f870365E785982E1f101E93b906` | `3` Transport |
| Rita Retailer | `0x15d34AAf54267DB7D7c367839AAf71A00A2C6A65` | `4` Retailer |

`blockchain/scripts/deploy.js` was corrected to use the actual Hardhat account indexes for these users. It no longer creates a hard-coded test batch during deployment.

### 3.4 Data preservation

- No database reset, drop, or reseed was performed.
- Existing Phase 2 marketplace/order/payment records were retained.
- Two runtime smoke batches were added during verification.
- `backend/scripts/seedUsers.js` had a malformed Diana wallet address. It was corrected to the real Hardhat account #2 address, and the existing Diana user record was updated in place. No user record was deleted.
- Historical records that cannot be verified against the restarted in-memory chain remain marked `unverified`; no fake hashes were substituted.

---

## 4. Contract Design

### 4.1 Batch and custody state

The repaired `SupplyChain.sol` uses explicit state:

- `BatchStatus`: `None, Registered, Available, AssignedToTransport, InTransit, Delivered, Received`
- `CustodyStatus`: `None, Farmer, Distributor, Transporter, Retailer`
- `ShipmentStatus`: `None, Assigned, Accepted, PickedUp, InTransit, Delivered, Received`

Key ownership rule:

- Farmer registration sets the farmer as owner.
- Farmer-to-distributor transfer moves legal ownership to the distributor.
- Shipment assignment does **not** move ownership.
- Pickup moves physical custody to the transporter while the distributor remains the legal owner.
- Delivery leaves ownership with the distributor.
- Retailer receipt confirmation is the only action that transfers ownership to the retailer.

### 4.2 Contract actions

The Phase 3 flow uses:

- `createBatch(batchId, ipfsHash)`
- `transferBatch(batchId, to, updateMsg)`
- `assignShipment(batchId, transporter, retailer)`
- `acceptTransportAssignment(batchId)`
- `confirmPickup(batchId, location)`
- `updateShipmentStatus(batchId, status, location)`
- `confirmDelivery(batchId, recipientName)`
- `confirmReceipt(batchId, notes)`
- `recordQuality(batchId, qualityHash)`
- `getBatchState(batchId)`
- `getShipment(batchId)`

The legacy two-argument `assignTransporter` wrapper and legacy `updateStatus` entry point were retained for compatibility, with authorization restrictions.

### 4.3 Access control

- Only farmers can create batches.
- Only the current owner can transfer ownership.
- Only the distributor can assign a transporter/retailer.
- Only the assigned transporter can accept, pick up, update transit, and confirm delivery.
- Only the assigned retailer can confirm receipt.
- Quality recording is restricted to authorized owner/transport participants.
- Transfers are blocked while a shipment is active.

---

## 5. Backend Verification and API

### 5.1 Verification service

`backend/services/supplyChainVerificationService.js` verifies each blockchain action before changing MongoDB:

1. Transaction hash format.
2. Receipt status equals success.
3. Receipt destination equals the configured contract.
4. Transaction sender matches the authenticated user's wallet.
5. The expected event exists in the receipt logs.
6. Decoded event arguments match the requested batch and actor.
7. The resulting on-chain batch, custody, owner, and shipment state match expectations.
8. The transaction has not already been recorded.
9. A `BlockchainTransaction` audit record is written with `isMock: false`.

Ethers v6 decodes indexed string event arguments as `Indexed` objects with `.hash`. The service serializes those hashes and compares event batch IDs using `keccak256(utf8Bytes(batchId))`. This fixed the prior false mismatch where indexed batch IDs appeared as empty objects.

### 5.2 API surface

Mounted at `/api/supply-chain`:

- `GET /summary`
- `GET /participants`
- `GET /batches`
- `GET /batches/:batchId`
- `POST /batches`
- `POST /batches/:batchId/transfer`
- `POST /batches/:batchId/assign`
- `POST /batches/:batchId/accept`
- `POST /batches/:batchId/pickup`
- `POST /batches/:batchId/status`
- `POST /batches/:batchId/deliver`
- `POST /batches/:batchId/receipt`
- `POST /batches/:batchId/quality`

All routes require authentication. Mutating routes also require the relevant role.

### 5.3 Batch model

`backend/models/Batch.js` was extended with:

- Crop metadata: harvest date, origin, quality grade, description, metadata.
- Blockchain fields: contract address, registration hash, latest hash, status, confirmed timestamp.
- Chain events: verified action, event name, actor, tx hash, timestamp.
- Shipment fields: transporter, recipient, status, vehicle, locations, delivery proof, receipt notes, timestamps.
- Status history for UI and audit.

---

## 6. Frontend Workspace

Added a protected `/supply-chain` workspace for `Farmer`, `Distributor`, `Transport`, `Retailer`, and `Admin`.

Role-specific behavior:

- **Farmer:** register crop batch, transfer to distributor.
- **Distributor:** assign transporter/retailer, view shipment status.
- **Transport:** accept assignment, confirm pickup, update transit location, confirm delivery.
- **Retailer:** confirm receipt; ownership then moves to retailer.
- **Admin:** read-only traceability view.

The page:

- Uses MetaMask via `ethers.BrowserProvider`.
- Requires the connected wallet to match the registered user wallet.
- Calls contract methods directly for user-signed transactions.
- Sends the resulting transaction hash to the backend for verification.
- Shows summaries, batch cards, custody/shipment status, chain-event timeline, and verification state.

The navigation bar now exposes the workspace to eligible roles.

---

## 7. Test Evidence

### 7.1 Contract tests

Command:

```powershell
cd blockchain
npx hardhat test
```

Result:

```text
MarketplaceEscrow: 11 passing
SupplyChain Phase 3 lifecycle: 15 passing
Total: 26 passing
```

Covered areas:

- Role assignment.
- Batch registration and duplicate rejection.
- Farmer-to-distributor transfer.
- Invalid and unauthorized transfer rejection.
- Active-shipment transfer prevention.
- Distributor-only shipment assignment.
- Transporter acceptance, pickup, transit, and delivery.
- Ownership remaining with distributor until receipt.
- Retailer-only receipt and duplicate receipt rejection.
- Quality recording authorization.
- Legacy status authorization.

### 7.2 Backend Phase 3 integration suite

Command:

```powershell
cd backend
npm run test:integration:phase3
```

Result:

```text
PASS tests/integration/supplyChain.e2e.js
Tests: 7 passed, 7 total
```

Covered areas:

- Real signed farmer registration.
- Duplicate registration rejection.
- Forged transaction hash rejection.
- Unauthorized role rejection.
- Farmer-to-distributor transfer.
- Distributor-retained ownership during shipment.
- Transport acceptance, pickup, transit, and delivery.
- Retailer receipt and ownership transfer.
- Quality evidence.
- Role-scoped lists and summaries.
- Backend audit records.

### 7.3 Shared-stack runtime smoke

A full lifecycle was run against the shared services and the real seeded users.

Result:

```text
registered BATCH-P3-SMOKE-1796498309423 Created Farmer
transferred Available Distributor
assigned Assigned to Transport Distributor Assigned
accepted Accepted
picked-up In Transit Picked Up
in-transit In Transit In Transit
delivered Delivered to Retailer Delivered
received Accepted by Retailer Retailer Received
```

Final verified state:

```json
{
  "batchId": "BATCH-P3-SMOKE-1796498309423",
  "contractAddress": "0x0165878A594ca255338adfa4d48449f69242Eb8F",
  "finalStatus": "Accepted by Retailer",
  "ownerRole": "Retailer",
  "shipmentStatus": "Received",
  "chainEvents": 8,
  "lastTxHash": "0xd0577a8219ec6a9d02388643d7e0859856ef016358dced44c7277c1b7fd21296",
  "verified": "confirmed"
}
```

An earlier smoke batch `BATCH-P3-SMOKE-1796498118662` exposed a seed-data issue: Diana's database wallet had a typo. The transaction had already moved on-chain ownership, so the transfer was re-submitted for verification after fixing the seed and database wallet, bringing the batch to a consistent `Available` distributor state. The full smoke batch above then completed the entire workflow.

### 7.4 Frontend build

Command:

```powershell
cd frontend
npm run build
```

Result: production build completed successfully. Existing lint warnings remain in unrelated pre-existing files. No build errors were reported for the new Phase 3 page.

---

## 8. Files Added or Updated

| File | Change |
|---|---|
| `blockchain/contracts/SupplyChain.sol` | Added Phase 3 state, shipment lifecycle, receipt transfer, quality controls, views. |
| `blockchain/test/SupplyChain.test.js` | Added 15 Phase 3 contract tests. |
| `blockchain/scripts/deploy.js` | Corrected local role mapping; removed hard-coded test batch. |
| `blockchain/deployment.json` | Updated to new SupplyChain address. |
| `backend/services/supplyChainVerificationService.js` | Added receipt/event/state verification and audit handling. |
| `backend/controllers/supplyChainController.js` | Added verified Phase 3 controllers. |
| `backend/routes/supplyChainRoutes.js` | Added `/api/supply-chain` routes. |
| `backend/models/Batch.js` | Extended crop, blockchain, shipment, chain-event fields. |
| `backend/server.js` | Mounted supply-chain routes. |
| `backend/scripts/seedUsers.js` | Corrected Diana wallet typo. |
| `backend/tests/integration/phase3Harness.js` | Added isolated test stack. |
| `backend/tests/integration/supplyChain.e2e.js` | Added 7-test Phase 3 E2E flow. |
| `backend/jest.phase3.config.js` | Added Phase 3 Jest config. |
| `backend/package.json` | Added `test:integration:phase3`. |
| `frontend/src/pages/SupplyChain.jsx` | Added role-aware supply-chain workspace. |
| `frontend/src/services/api.js` | Added `supplyChainAPI`. |
| `frontend/src/App.js` | Added protected `/supply-chain` route. |
| `frontend/src/components/Navbar.js` | Added role-aware navigation. |
| `frontend/src/index.css` | Added shared `.input` form style. |
| `frontend/src/contracts/SupplyChain.json` | Refreshed ABI/address artifact. |
| `frontend/.env` | Updated contract address. |
| `backend/.env` | Updated contract address. |

---

## 9. Security and Integrity Checks

- Transactions are not trusted from the frontend alone.
- The backend reads the actual receipt and contract state.
- A transaction from the wrong sender is rejected.
- A transaction to the wrong contract is rejected.
- A transaction emitting the wrong event or event arguments is rejected.
- Duplicate transaction hashes are rejected.
- A database owner mismatch prevents further actions.
- Role checks exist in the contract and backend.
- No mock hashes are created for verified Phase 3 actions.
- `MarketplaceEscrow` and Phase 2 data were left intact.

---

## 10. Known Limitations

1. The system is verified only on local Hardhat, not on a public testnet or production network.
2. MetaMask user signing was not automated in tests; direct Hardhat signers were used for automated and smoke verification.
3. IPFS metadata is represented by a hash only; no real IPFS upload/pinning was added.
4. Real GPS tracking was not implemented.
5. Historical blockchain records remain unverified because the original in-memory chain state was not preserved.
6. Hardhat is in-memory; restarting it destroys contract state, and redeployment is required after a restart.
7. Frontend timeline explorer links are not meaningful for local Hardhat transactions.
8. The production build retains existing warnings in older marketplace/dashboard files.
9. The runtime smoke added local test batches to the shared development database; they are not production data.
10. Phase 4 finance/settlement, sustainability scoring, and voice search were not started.

---

## 11. Reproduction Commands

```powershell
cd blockchain
npx hardhat compile
npx hardhat test

cd ..\backend
npm run test:integration:phase3

cd ..\frontend
npm run build
```

### Local redeployment

```powershell
cd blockchain
npx hardhat run scripts/deploy.js --network localhost
```

Then restart the backend and frontend so the new contract address and ABI are loaded.

---

## 12. Conclusion

Phase 3 is implemented and locally verified:

- The contract enforces the full custody and ownership lifecycle.
- The backend verifies real signed transactions before updating MongoDB.
- The frontend exposes role-aware supply-chain actions and traceability.
- Contract, backend, runtime, and build checks passed.
- Existing Phase 2 marketplace/escrow data was preserved.
- Remaining limitations are documented above and do not claim production readiness.
