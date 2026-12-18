# AgriChain Phase 2 Marketplace Implementation Report

**Date:** 2026-12-06  
**Scope:** Phase 2 only - marketplace storefront, cart/checkout, escrow runtime verification, order tracking, local redeployment, and truthful historical-data handling  
**Repository:** `C:\Users\varsh\Downloads\AgriChain A Blockchain-Enabled Agricultural`  
**Local network:** Hardhat `chainId 31337` only  
**Status:** Phase 2 runtime-verified locally. Not production-ready.

---

## 1. Objective

Phase 2 was limited to:

1. Complete the AgriChain Store and marketplace purchase flow.
2. Add cart and multi-item checkout behavior without breaking direct Buy Now.
3. Verify escrow payment, duplicate prevention, partial-failure retry, and order tracking at runtime.
4. Preserve all existing database records while replacing the local contract deployment.
5. Mark historical blockchain records truthfully when on-chain verification is no longer possible.
6. Produce evidence for what passed, what remains limited, and what was not done.

Phase 3, the finance module, sustainability/carbon features, voice search, database schema redesign, and contract logic redesign were **not** started.

---

## 2. Summary of Results

| Area | Result |
|---|---|
| Farmer destination choice | Passed: Store and Farmer Dashboard both reachable after login/register |
| Legacy marketplace route | Passed: `/marketplace` redirects to `/store` |
| Store product loading | Passed: products loaded from MongoDB |
| Add to Cart | Passed: persisted to localStorage; quantity update persisted |
| Cart checkout | Passed: `/checkout?cart=1` loaded the real cart item |
| Direct Buy Now | Passed: navigated to `/checkout?productId=DEMO-PROD-001&qty=1` |
| Role routing | Passed: Distributor and Admin route to their dashboards |
| Order tracking UI | Passed: completed order detail loaded in the browser after fix |
| Order creation idempotency | Passed: duplicate `clientRequestId` reused the order; stock decremented once |
| Escrow lock | Passed: real Hardhat transactions, receipt status `1` |
| Duplicate payment prevention | Passed: duplicate initiate and lock both returned `409` |
| Partial-failure retry | Passed: wrong amount returned `400`; correct retry resumed the same order and locked |
| Escrow release | Passed: buyer confirmed delivery, release tx mined, order completed |
| Historical transactions | 16 batches, 15 payments, 15 orders marked `unverified` |
| Mongo integrity | All 8 collections `valid=true` after test data was added |
| Contract tests | Passed: 11/11 |
| Provenance unit tests | Passed: 4/4 |
| Frontend production build | Passed with existing warnings |
| Backend escrow integration suite | Not rerun in Phase 2 because it requires an isolated Hardhat on port `8545` while the shared verification node was running |
| MetaMask full checkout signing | Not automated; direct local Hardhat signer was used for the runtime escrow test |

---

## 3. Environment and Data Safety

### 3.1 Runtime services

The following local services were used:

- MongoDB: `127.0.0.1:27017`
- Hardhat: `127.0.0.1:8545`, chain ID `31337`
- Backend API: `http://localhost:5000`
- Frontend: `http://localhost:3000`

The MongoDB database was recovered and moved to a persistent path:

- Persistent data directory: `C:\Users\varsh\AgriChainData\mongodb`
- Logical backup: `C:\Users\varsh\AgriChainData\backup-20261205`

The existing records were preserved. No collection was dropped and the database was not reset.

### 3.2 Deployed contracts

The contracts were redeployed locally with approval. The deterministic Hardhat deployment reused the same addresses:

- `SupplyChain`: `0x5FbDB2315678afecb367f032d93F642f64180aa3`
- `MarketplaceEscrow`: `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707`

Verified bytecode sizes:

- `SupplyChain`: 10642 bytes
- `MarketplaceEscrow`: 6357 bytes

Backend and frontend environment values and the frontend `SupplyChain` ABI artifact were updated to match the redeployment.

### 3.3 Historical transaction handling

The previous Hardhat node was an in-memory local chain. Its state was not preserved across restart. Existing seed/demo records contained mock hashes or empty blockchain transaction fields. These cannot be honestly verified against the current local chain, so they were marked rather than deleted or rewritten as real transactions:

- 16 batches: `verificationStatus: 'unverified'`
- 15 payments: `verificationStatus: 'unverified'`
- 15 orders: `blockchain.verificationStatus: 'unverified'`

No historical transaction hash was replaced with a fabricated hash.

---

## 4. Changes Made

### 4.1 Frontend marketplace and checkout

| File | Change |
|---|---|
| `frontend/src/App.js` | Added `/store`, `/cart`, checkout, order, seller, and admin routes; `/marketplace` now redirects to `/store`. |
| `frontend/src/utils/authDestination.js` | Added Farmer post-auth destination handling for Store vs Farmer Dashboard. |
| `frontend/src/components/FarmerDestinationSelector.js` | Added Farmer destination selector for login/register. |
| `frontend/src/pages/Auth/Login.js` | Wired Farmer destination choice and routing. |
| `frontend/src/pages/Auth/Register.js` | Wired Farmer destination choice and routing. |
| `frontend/src/utils/cart.js` | Added cart persistence helpers and cart update events. |
| `frontend/src/pages/Cart.js` | Added cart display, quantity update, removal, and checkout navigation. |
| `frontend/src/pages/Marketplace.js` | Added Store catalog, Add to Cart, and cart navigation. |
| `frontend/src/pages/ProductDetails.js` | Added Add to Cart and Buy Now behavior while preserving direct checkout. |
| `frontend/src/pages/Checkout.js` | Added multi-item cart checkout with stable `clientRequestId`, persisted session state, retry/resume, incremental cart removal, and final cleanup. |
| `frontend/src/components/Navbar.js` | Added Store, cart count, and Farmer Dashboard/Store navigation. |

Checkout session behavior added in Phase 2:

- A stable `clientRequestId` is retained per session/product.
- `orderId`, `txHash`, and `amountWei` are persisted.
- A previously mined transaction is verified before a new payment is initiated.
- Each paid cart item is removed incrementally.
- The checkout session is cleared only after the full checkout succeeds.

### 4.2 Backend marketplace and order tracking

| File | Change |
|---|---|
| `backend/controllers/orderController.js` | Added idempotent `clientRequestId` pre-check, duplicate-order reuse, and stock rollback when order creation fails. Fixed populated-reference authorization so buyers/sellers can view their order detail. |
| `backend/controllers/paymentController.js` | Escrow initiate/lock/release/dispute flow used by the runtime test. |
| `backend/services/escrowService.js` | On-chain escrow verification helpers. |
| `backend/routes/orderRoutes.js` | Order create/list/detail/status routes. |
| `backend/routes/paymentRoutes.js` | Payment initiate/lock/release/order routes. |
| `backend/routes/productRoutes.js` | Store product routes. |
| `backend/models/Order.js` | Order, escrow metadata, status history, and tracking fields. |
| `backend/models/Payment.js` | Payment status, transaction hashes, and verification fields. |
| `backend/models/Product.js` | Store product model. |
| `backend/.env` | Local RPC, contract addresses, and escrow defaults. |
| `frontend/.env` | Local API/RPC and contract addresses. |

The order authorization fix was necessary because order detail responses populate `buyer` and `seller`. Comparing the populated object directly against the user ID caused legitimate buyers to receive `403 Not authorized to view this order`. The controller now normalizes populated and unpopulated references through `referenceId(...)`.

### 4.3 Blockchain

| File | Change |
|---|---|
| `blockchain/contracts/MarketplaceEscrow.sol` | Existing escrow contract used for local verification. Contract logic was not redesigned in Phase 2. |
| `blockchain/scripts/deployEscrow.js` | Local escrow deployment script. |
| `blockchain/scripts/deploy.js` | Local SupplyChain deployment script. |
| `blockchain/deployment.json` | SupplyChain deployment metadata. |
| `blockchain/escrow-deployment.json` | Escrow deployment metadata. |
| `frontend/src/contracts/SupplyChain.json` | Refreshed ABI artifact. |

---

## 5. Validation Evidence

### 5.1 MongoDB integrity and current data state

After the runtime tests, all collections were validated with full checks:

```text
batches: valid=true
orders: valid=true
payments: valid=true
products: valid=true
ratings: valid=true
sellerverifications: valid=true
shipments: valid=true
users: valid=true
```

Current record counts:

```text
users: 17
products: 4
orders: 21
batches: 16
payments: 21
shipments: 11
ratings: 7
sellerverifications: 2
```

The original baseline was 87 records. Phase 2 added 12 runtime test records: 6 orders and 6 payments. No historical records were deleted.

Historical verification markers:

```text
historical batches unverified: 16
historical payments unverified: 15
historical orders unverified: 15
```

### 5.2 Browser/UI automation

Command:

```powershell
node C:\Users\varsh\AppData\Local\Temp\opencode\phase2-ui-test.js
```

Result:

```text
Farmer Buy Agricultural Products login path: /store
Farmer Manage Farm login path: /dashboard/farmer
Store switch path: /store; dashboard switch path: /dashboard/farmer; auth before/after: true/true
Legacy /marketplace redirect path: /store
Products loaded from DB in store UI: true
Add to Cart clicked: true; cart lines: 1; item: Neem Pesticide; qty: 1
Cart page loaded item: true; quantity update persisted: 2
Cart checkout route/search loaded: true (?cart=1); item: Neem Pesticide
Buy Now navigates to checkout: true (?productId=DEMO-PROD-001&qty=1)
Completed order tracking detail loaded in browser: true
Distributor login path: /dashboard/distributor
Admin login path: /dashboard/admin
```

The browser test used the Edge DevTools Protocol with a real running frontend and backend. It did not sign a MetaMask transaction.

### 5.3 Escrow runtime test

The runtime test used the real backend, real MongoDB, real local Hardhat node, deployed `MarketplaceEscrow`, and documented Hardhat buyer/seller accounts. The buyer was the existing `john@example.com` Farmer account using Hardhat account #1.

Successful run output (business assertions):

```text
RPC chainId: 31337
Escrow address: 0x5FC8d32690cc91D4c39d9d3abcBD16989F875707
Escrow bytecode bytes: 6357
Buyer login: john@example.com
Seller login: green.agro@demo.agrichain.local
Order A idempotency: ORD-1796495495458-9E7C9E; stock 118->117->117
Order A escrow locked: 0x81ee1530b8...7ef0dade block 10
Duplicate payment prevention: initiate=409, lock=409
Order B escrow locked: 0xdfac26d342...5ffb2fe4 block 11
Partial failure/retry: wrong amount=400, same order resumed, retry lock=200 (0x8cec175354...0ddee284)
Order A tracking transitions: Confirmed -> Shipped -> In Transit -> Delivered
Order A on-chain delivery confirmed: 0x4b906ab221...f3d64476
```

The script then hit a response-shape error while reading the final order detail. The cause was the populated-reference authorization bug described in section 4.2, not a failed payment or tracking action. The controller was fixed and re-verified through the API and browser.

Denied-payment evidence:

- Duplicate initiate: `409`
- Duplicate lock: `409`
- Incorrect lock amount: `400`
- Retry of the same order with the correct amount: `200`

An earlier harness dry run failed on its third transaction because ethers reused a nonce against Hardhat automine:

```text
FAILED: nonce has already been used
Nonce too low. Expected nonce to be 3 but got 2.
```

This was a test-harness nonce issue, not an application or contract defect. The harness was fixed with `ethers.NonceManager` and rerun successfully. The dry run left one test order in `Pending` / `Initiated` state with no locked funds: `ORD-1796495473619-F7F125`.

### 5.4 Completed order lifecycle and on-chain receipts

Order A database state:

```text
orderId=ORD-1796495495458-9E7C9E
dbStatus=Completed
payStatus=Released
isMock=false
```

Status history:

```text
Pending
Payment Locked
Confirmed
Shipped
In Transit
Delivered
Delivery Confirmed
Payment Released
Completed
```

Transactions:

```text
lock tx:
0x81ee1530b86c0d0fb7cf87e7785fd9682265f33155689be2af96b34d7ef0dade
receipt status=1, block=10

delivery confirmation tx:
0x4b906ab2212dc7a09d35a302302b1bcdc43be32cec4cee6ca3ba6fcdf3d64476
receipt status=1, block=13

release tx:
0x3fbac529169974316fb2f12c499961851aa9e8ca0e800c669e1dd307d5e83ad3
receipt status=1, block=14
```

Contract-side verification:

```text
Order A contract status=3 (Released)
Order B contract status=1 (Locked)
Order C contract status=1 (Locked)
```

Order B and C transactions:

```text
Order B ORD-1796495495816-B15F81
lock tx=0xdfac26d34250ca68a1ef05b4dd7533c1cf3fa2849325dbb3ace01a6c5ffb2fe4
receipt status=1, block=11

Order C ORD-1796495496068-F196E4
lock tx=0x8cec175354f54bb979b0a9c7baf3cc2c5a8abae073ef0a5b46ebb4460ddee284
receipt status=1, block=12
```

All transactions were sent to `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707`.

### 5.5 Contract tests

Command:

```powershell
cd blockchain
npx hardhat test
```

Result:

```text
11 passing (1s)
```

Covered: escrow lock, zero/duplicate order rejection, premature release prevention, buyer-only delivery confirmation, release, dispute/refund, owner resolution, unauthorized resolution rejection, and duplicate resolution prevention.

### 5.6 Unit tests and frontend build

Command:

```powershell
cd backend
npx jest tests/unit/provenance.test.js --runInBand --watchAll=false
```

Result:

```text
PASS tests/unit/provenance.test.js
Test Suites: 1 passed, 1 total
Tests: 4 passed, 4 total
```

Command:

```powershell
cd frontend
npm run build
```

Result: production build completed successfully. Existing ESLint warnings remain, including unused imports and hook dependency warnings in older dashboards and components. No build-blocking errors.

---

## 6. Known Limitations

1. **MetaMask was not automated.** The browser test verified navigation, cart, checkout page, and order tracking. The escrow runtime test signed transactions with a local Hardhat key, not MetaMask. The UI's full sign-and-submit path still requires a manual wallet test.
2. **Backend escrow integration suite was not rerun.** The harness starts its own Hardhat node and backend on fixed ports, including port `8545`, which was occupied by the shared verification node. The live-stack runtime test provided equivalent Phase 2 coverage.
3. **Historical records are unverified.** Restarting the local in-memory Hardhat chain destroyed prior chain state. Historical mock/empty transaction records were marked `unverified`; they are not claimed as confirmed on-chain records.
4. **One dry-run order remains pending.** `ORD-1796495473619-F7F125` was created during the failed nonce dry run. It has no lock transaction and no locked funds.
5. **Checkout retry/resume was not browser-executed through actual payment.** The code compiles and the API behavior is runtime-verified, but a full browser-to-MetaMask multi-item purchase remains a manual test.
6. **`scripts/run-payment-flow-test.ps1` was not executed.** It exercises a batch/Razorpay-style payment flow, not marketplace escrow, and is documented as a different workflow.
7. **The repository remains a dirty worktree.** No commit, amend, push, or PR was made.

---

## 7. Phase Status

Phase 2 is complete for the requested local marketplace scope:

- Store browsing works.
- Cart and multi-item checkout work.
- Direct Buy Now still works.
- Farmer destination routing works.
- Order creation is idempotent.
- Stock is not double-decremented on duplicate create.
- Duplicate payment is prevented.
- Partial payment failure can be retried.
- Escrow lock and release are confirmed on the local chain.
- Order tracking is visible in the browser.
- Historical data was preserved and marked truthfully.

Phase 3 was not started.

---

## 8. Reproduction Commands

Service health:

```powershell
curl.exe --max-time 5 http://localhost:5000/api/health
```

Contract tests:

```powershell
cd blockchain
npx hardhat test
```

Provenance unit tests:

```powershell
cd backend
npx jest tests/unit/provenance.test.js --runInBand --watchAll=false
```

Frontend build:

```powershell
cd frontend
npm run build
```

Browser/UI regression:

```powershell
node C:\Users\varsh\AppData\Local\Temp\opencode\phase2-ui-test.js
```

Runtime escrow verification:

```powershell
node C:\Users\varsh\AppData\Local\Temp\opencode\phase2-final-verify.js
```

Permanent evidence lives in this report. The temporary runtime scripts were used to produce the evidence above and were not committed.
