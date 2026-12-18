# AgriChain Phase 4 Crop Sale Settlement Report

**Date:** 2026-12-08  
**Scope:** verified crop-sale escrow settlement for farmer-to-distributor and distributor-to-retailer sales  
**Repository:** `C:\Users\varsh\Downloads\AgriChain A Blockchain-Enabled Agricultural`  
**Local network:** Hardhat `chainId 31337` only  
**Status:** implementation complete; contract tested; **deployed and runtime-verified** on the current local Hardhat chain after the Phase 5 fresh redeploy, with an isolated native-MongoDB regression database.

---

## 1. Objective

Phase 4 adds a dedicated crop-sale settlement contract and verified application flow without changing the existing marketplace escrow or the Phase 3 supply-chain lifecycle.

Implemented scope:

1. A seller creates a crop sale bound to a batch, buyer, quantity, and amount.
2. The buyer locks the exact sale amount in escrow.
3. Payment is released only after the batch ownership/delivery state is valid.
4. Participants can cancel before payment locking or raise a dispute after locking.
5. The contract owner can resolve a dispute or refund the buyer.
6. The backend verifies the transaction receipt, contract address, sender, value, event, and resulting on-chain sale state before writing MongoDB.
7. The frontend exposes role-aware creation, locking, release, cancellation, dispute, and admin resolution actions.
8. Settlement records remain truthful: no mock confirmations, fabricated hashes, or unverified revenue.

Not implemented in this phase: microloans, investor funding, credit scoring, automatic loan repayment, production deployment, and event indexing.

---

## 2. Summary of Results

| Area | Result |
|---|---|
| `CropSaleSettlement.sol` compile | Passed |
| Full Hardhat contract suite | Passed: 46/46 |
| Crop-sale contract suite | Passed: 20/20 |
| Existing MarketplaceEscrow suite | Passed: 11/11 |
| Existing Phase 3 SupplyChain suite | Passed: 15/15 |
| Backend provenance unit test | Passed: 4/4 |
| Marketplace escrow integration suite | Passed: 12/12 |
| Phase 3 supply-chain integration suite | Passed: 7/7 |
| Phase 4 runtime verification | Passed: 65/65 checks |
| Frontend production build | Passed with existing warnings, no errors |
| Backend controller/service syntax | Passed `node -c` |
| Settlement backend routes | Added and registered at `/api/crop-sales` |
| `CropSaleSettlement` deployment | Performed on local Hardhat `31337` |
| Phase 4 runtime workflows | Passed for farmer-to-distributor, distributor-to-retailer, cancellation, refund, and dispute resolution |
| Database reset/deletion | Main `supply-chain` database preserved; isolated runtime DB used for regression |
| Existing MongoDB data | Preserved; no existing records were deleted |
| Existing SupplyChain / MarketplaceEscrow source | Unchanged; fresh local instances were deployed |
| Backend and frontend runtime | Backend health OK on port 5000; frontend served HTTP 200 on port 3000 |
| Runtime evidence | `audit/phase4-runtime-evidence.json` |

The contract tests use direct Hardhat signers. Browser MetaMask signing was not automated.

### 2.1 Local deployment

| Contract | Address | Notes |
|---|---|---|
| SupplyChain | `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707` | Current fresh Phase 5 chain |
| MarketplaceEscrow | `0x610178dA211FEF7D417bC0e6FeD39F05609AD788` | Separate marketplace flow |
| CropSaleSettlement | `0xB7f8BC63BbcaD18155201308C8f3540b07f84F5e` | Linked to the SupplyChain above |
| Microloan | `0xA51c1fc2f0D1a1b8494Ed1FE312d7C3a78Ed91C0` | Phase 5 loan contract on the same chain |

- RPC: `http://127.0.0.1:8545`, chain ID `31337`.
- Runtime database: isolated native MongoDB database `supply-chain-phase4-runtime` on `127.0.0.1:27017`; main `supply-chain` database preserved.
- Startup script: `scripts/start-phase5-local.ps1`; root shortcut: `npm run start:phase5`.
- Runtime verifier: `scripts/verify-phase4-runtime.js`.
- Evidence: `audit/phase4-runtime-evidence.json`, run tag `mxe6tdad`, completed `2026-12-08T04:16:51.936Z`.

### 2.2 Runtime verification

The runtime verifier signed real local-chain transactions and confirmed each action through the backend API, receipt/event checks, and resulting on-chain state. It recorded 65 passing checks and all five sale outcomes:

- Farmer-to-distributor sale: create, idempotent create, role rejection, wrong-value rejection, lock, early-release rejection, ownership transfer, release, idempotent release, exact payment.
- Distributor-to-retailer sale: create, lock, pre-receipt release rejection, shipment assign/accept/pickup/deliver, retailer receipt, release, exact resale payment, no farmer revenue attribution.
- Cancellation: unlocked farmer sale cancelled and persisted.
- Refund: locked sale refunded by admin; buyer recovered escrow and farmer balance was unchanged.
- Dispute: buyer raised dispute on a locked sale; admin resolved to seller and seller received payment.
- Database consistency: all five outcomes, settlement hashes, final batch custody, and revenue attribution matched chain state.

Repeated failed verifier attempts created uniquely tagged test records in the isolated runtime database. This is test data only and does not affect the existing database.

---

## 3. Contract Design

### 3.1 File

- `blockchain/contracts/CropSaleSettlement.sol`
- Tests: `blockchain/test/CropSaleSettlement.test.js`
- Deployment script: `blockchain/scripts/deployCropSaleSettlement.js`

The contract uses OpenZeppelin 5.6.1 `Ownable`, `Pausable`, and `ReentrancyGuard`.

### 3.2 Sale lifecycle

`SaleStatus`: `None, Created, Locked, Disputed, Released, Refunded, Cancelled`

Normal flow:

1. Seller calls `createSale(saleId, batchId, buyer, quantity, amountWei)`.
2. Buyer calls `lockPayment(saleId)` with exactly `amountWei`.
3. Batch ownership/delivery is completed through the existing `SupplyChain` lifecycle.
4. Buyer calls `releasePayment(saleId)`.
5. The full escrow amount is paid to the seller.

The repayment split field is intentionally fixed at `0` in this phase:

- `repaymentAmountWei = 0`
- `sellerAmountWei = sale.amountWei`

This preserves a future extension point for loan repayment without implementing loans now.

### 3.3 Batch and role checks

- Farmer sales require a distributor buyer.
- Distributor sales require a retailer buyer.
- The seller must currently own the batch on-chain.
- Release requires the current on-chain batch owner to equal the buyer.
- Distributor-buyer release requires batch status `Available`.
- Retailer-buyer release requires batch status `Received`.
- Transporters never receive sale ownership or revenue.
- One active locked sale is allowed per batch.
- Direct ETH transfers are rejected.

### 3.4 Control actions

- `cancelSale` before payment is locked.
- `raiseDispute` by a participant after payment is locked.
- `resolveDispute` by the owner, either releasing to the seller or refunding the buyer.
- `refundBuyer` by the owner for a locked or disputed sale.
- `pause` / `unpause` by the owner.

### 3.5 Events

- `SaleCreated`
- `PaymentLocked`
- `DeliveryConfirmedAndPaymentReleased`
- `SaleDisputed`
- `DisputeResolved`
- `SaleCancelled`
- `SaleRefunded`

---

## 4. Backend Implementation

### 4.1 Model

`backend/models/CropSale.js` stores:

- sale ID, batch ID, seller, buyer, wallets, quantity, unit, unit price, INR paise amount
- exact `amountWei` and display `amountEth`
- lifecycle status
- verified transaction hashes and block metadata
- verified event history
- payment timestamps
- dispute fields
- future repayment placeholder fields
- `isMock: false`

`BlockchainTransaction.entityType` now includes `CropSale`.

### 4.2 Verification service

`backend/services/cropSaleSettlementService.js` loads the deployment file and compiled artifact, checks the configured chain ID, and verifies:

- transaction hash format
- receipt exists and succeeded
- transaction target is the settlement contract
- transaction sender matches the authenticated wallet
- transaction value matches the exact sale amount when required
- the expected event exists in the receipt
- event arguments match the sale, actor, batch, and amount
- current on-chain sale state matches the requested action

The service fails closed when the deployment file or artifact is missing.

### 4.3 Controller and routes

`backend/controllers/cropSaleSettlementController.js` implements:

- list/get/config
- create sale
- confirm payment lock
- confirm release
- confirm cancellation
- confirm dispute
- admin dispute resolution
- admin refund

`backend/routes/cropSaleSettlementRoutes.js` registers these under `/api/crop-sales` with role protection, and `backend/server.js` mounts the router.

Idempotency behavior:

- repeated confirmation with the same transaction hash returns the existing record
- a different transaction for an already-completed step is rejected
- the same blockchain transaction cannot create a second `BlockchainTransaction`

### 4.4 Deployment status

`CropSaleSettlement` is deployed locally and `blockchain/crop-sale-settlement-deployment.json` exists. The backend now loads the deployment file and artifact, reports the configured address through `/api/crop-sales/config`, and verifies runtime actions against the deployed contract. The fail-closed `503` behavior remains when the deployment file or artifact is missing.

---

## 5. Frontend

New page: `frontend/src/pages/CropSaleSettlement.jsx`

Route: `/crop-sales`

Navigation: desktop and mobile navbar link for Farmer, Distributor, Retailer, and Admin.

The page provides:

- settlement contract/network status
- totals for sales, escrow, released value, and disputes
- sale creation for farmers/distributors
- buyer payment locking
- buyer payment release
- sale cancellation
- dispute submission
- admin dispute resolution and buyer refunds
- verified transaction and block display
- clear warnings when the settlement contract is not deployed

ABI: `frontend/src/contracts/CropSaleSettlement.json`  
API client: `frontend/src/services/api.js`

Environment values now populated for local runtime:

- `CROP_SALE_SETTLEMENT_ADDRESS=0xB7f8BC63BbcaD18155201308C8f3540b07f84F5e` in `backend/.env`
- `REACT_APP_CROP_SALE_SETTLEMENT_ADDRESS=0xB7f8BC63BbcaD18155201308C8f3540b07f84F5e` in `frontend/.env`

The frontend production build completed after deployment, and the development server served `http://127.0.0.1:3000` with HTTP 200.

---

## 6. Tests Run

### 6.1 Contract tests

Command:

```bash
cd blockchain
npx hardhat test
```

Result: **46 passing**

- 20 CropSaleSettlement
- 11 MarketplaceEscrow
- 15 SupplyChain Phase 3 lifecycle

### 6.2 Backend unit test

Command:

```bash
cd backend
npx jest tests/unit/provenance.test.js --runInBand --forceExit
```

Result: **4 passing**

### 6.3 Integration regressions

Commands:

```bash
cd backend
npm run test:integration:phase3
npx jest --config jest.integration.config.js --runInBand --forceExit tests/integration/escrow.e2e.js
```

Result: Phase 3 supply-chain integration **7/7 passing**; marketplace escrow integration **12/12 passing**. The escrow harness accepts `PHASE2_RPC_PORT` and `PHASE2_BACKEND_PORT` overrides so it can run alongside the Phase 4 runtime chain without sharing state.

### 6.4 Phase 4 runtime verification

Command:

```powershell
$env:MONGODB_URI='mongodb://127.0.0.1:27017/supply-chain-phase4-runtime'
$env:PHASE4_API_BASE='http://127.0.0.1:5057/api'
$env:PHASE4_ADMIN_EMAIL='phase4.regression.admin@agrichain.local'
$env:PHASE4_ADMIN_PASSWORD='<secure-local-value-not-in-docs>'
node scripts/verify-phase4-runtime.js
```

Result: **65/65 checks passed**. Evidence: `audit/phase4-runtime-evidence.json`.

### 6.5 Frontend build

Command:

```bash
cd frontend
npm run build
```

Result: passed with existing warnings, no errors. Development server also served HTTP 200 on port 3000.

### 6.6 Not run

- Browser MetaMask signing
- External security audit
- Production or testnet deployment
- Event indexing/reconciliation
- Load and cross-browser testing

---

## 7. Local Deployment and Startup

Reusable startup/deployment:

```powershell
npm run start:phase5
```

The script `scripts/start-phase5-local.ps1` is idempotent and:

- starts native MongoDB on `127.0.0.1:27017` without Docker
- starts a local Hardhat node on `127.0.0.1:8545` when needed
- checks deployed bytecode before deciding whether to redeploy
- deploys SupplyChain, MarketplaceEscrow, CropSaleSettlement, and Microloan when missing or when `-Redeploy` is passed
- starts backend and frontend in hidden background processes
- returns after bounded health checks instead of blocking the terminal

Useful options:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-phase5-local.ps1 -Redeploy
powershell -ExecutionPolicy Bypass -File scripts/start-phase5-local.ps1 -Seed
powershell -ExecutionPolicy Bypass -File scripts/start-phase5-local.ps1 -Restart
powershell -ExecutionPolicy Bypass -File scripts/start-phase5-local.ps1 -SkipBackend -SkipFrontend
```

Manual redeployment remains available:

```bash
cd blockchain
npm run deploy:local
npm run deploy:settlement:local
npm run deploy:microloan:local
```

The deploy scripts write `blockchain/deployment.json`, `blockchain/escrow-deployment.json`, `blockchain/crop-sale-settlement-deployment.json`, `blockchain/microloan-deployment.json`, update backend/frontend env values, and copy frontend ABIs. They do not modify existing MongoDB data.

After deployment or restart:

1. Verify `/api/blockchain/network` and `/api/crop-sales/config`.
2. Run `node scripts/verify-phase4-runtime.js` with the isolated `MONGODB_URI`.
3. Confirm the frontend serves on port 3000.

---

## 8. Remaining Limitations

- Local Hardhat state is in-memory and is lost on restart; redeploy and rerun verification after a chain reset.
- Existing MongoDB records were preserved; old chain-linked evidence was marked historical/unverified rather than deleted.
- No browser E2E automation or MetaMask signing.
- No event indexer or background reconciliation.
- Historical transactions from earlier lost chains remain unverified.
- Phase 5 microloans now exist; automatic crop-sale repayment deduction remains future work.
- The UI requires a registered wallet that matches the authenticated user.
- Production hardening, external audit, testnet deployment, and real INR settlement remain out of scope.

---

## 9. Conclusion

Phase 4 crop-sale settlement is implemented, deployed, and runtime-verified on local Hardhat. All contract, backend unit, integration, and runtime checks pass: 46/46 contract tests, 4/4 provenance unit tests, 12/12 marketplace escrow integration tests, 7/7 Phase 3 integration tests, and 65/65 Phase 4 runtime checks. The frontend builds and serves successfully.

The verified local addresses, transaction evidence, and five sale outcomes are recorded in `audit/phase4-runtime-evidence.json`. No Sepolia, mainnet, production, or real-funds settlement is claimed.
