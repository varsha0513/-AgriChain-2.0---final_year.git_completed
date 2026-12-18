# AgriChain — Audit Report

- **Repository:** `AgriChain A Blockchain-Enabled Agricultural`
- **Audit date (UTC):** 2026-10-22
- **Auditor method:** source review + measured Hardhat runs (no estimates, no live/testnet transactions)
- **Contracts audited:** `blockchain/contracts/SupplyChain.sol`, `blockchain/contracts/MarketplaceEscrow.sol`
- **Out of scope for execution:** no Sepolia/mainnet transactions, no real funds, no private keys used from `.env`

## Evidence artifacts (saved)

| File | Contents |
|---|---|
| `audit/gas-results.json` | Raw machine-readable measurements from the harness run |
| `audit/contract-tests.txt` | `hardhat test` output (11 passing) |
| `audit/integration-tests.txt` | Backend integration suite output (12 passing) |
| `audit/solhint.txt` | Solhint output (0 errors, 57 warnings) |
| `audit/solhint.json` | Temporary lint config used for the run |

### Commands actually run

```powershell
# Phase 3 measurements (in-process Hardhat network, chainId 31337)
cd blockchain
npx hardhat run scripts/audit-measure.js

# Contract tests
npx hardhat test

# Backend integration tests (real Hardhat node + mongodb-memory-server)
cd backend
npx cross-env NODE_ENV=test jest --config jest.integration.config.js --runInBand

# Static analysis
slither --version                  # -> NOT AVAILABLE (not installed)
npx --yes solhint@3 -c audit\solhint.json "blockchain/contracts/**/*.sol"
```

---

# Phase 1 — Project audit (features, sources, status)

**Status legend:** Implemented = real end-to-end logic; Prototype/Mock = path exists but fakes data; Partial = present with material gaps; Missing = no source found.

| Feature | Source File(s) | Status |
|---|---|---|
| Registration / login / JWT auth | `backend/controllers/authController.js:9,79`; `backend/middleware/auth.js:8,26` | Implemented |
| Backend role-based access | `backend/middleware/roles.js:5,29`; `backend/routes/*` | Implemented |
| Farmer batch creation | `backend/controllers/batchController.js:89`; `blockchain/contracts/SupplyChain.sol:180` | Implemented (with mock fallback, see H4) |
| Batch ownership transfer | `backend/controllers/batchController.js:209`; `SupplyChain.sol:209` | Partial — **Farmer cannot transfer** (H3) |
| Transporter assignment | `batchController.js:344`; `SupplyChain.sol:235` | Implemented |
| Status / shipment tracking | `batchController.js:928,1093`; `SupplyChain.sol:296` | Partial — on-chain authorization gap (H2) |
| Delivery confirmation | `batchController.js:1224`; `SupplyChain.sol:330` | Partial — on-chain authorization gap (H2) |
| Quality records | `batchController.js:568`; `SupplyChain.sol:263` | Partial — on-chain authorization gap (H2) |
| QR code generation | `backend/services/qrService.js:9,31,71`; `batchController.js:138`; `productController.js:362` | Implemented |
| QR scanning UI | `frontend/src/pages/QRScan.js` | Implemented |
| Product marketplace | `backend/controllers/productController.js:68,125`; `frontend/src/pages/Marketplace.js` | Implemented |
| Seller verification | `backend/controllers/sellerController.js:34,139`; `models/SellerVerification.js` | Implemented |
| Orders | `backend/controllers/orderController.js:43,195,247`; `models/Order.js` | Implemented |
| Shipment tracking | `backend/controllers/shipmentController.js:26,132,189,227`; `models/Shipment.js` | Implemented |
| Escrow payments (native ETH) | `MarketplaceEscrow.sol`; `paymentController.js:18,92,182`; `services/escrowService.js` | Implemented (verified end-to-end) |
| Dispute resolution | `MarketplaceEscrow.sol:123,137,160`; `orderController.js:354`; `frontend/src/components/DisputeResolutionPanel.js` | Implemented (verified end-to-end) |
| Ratings / seller reputation | `ratingController.js:25,110`; `models/Rating.js`; `Product.js` | Implemented (off-chain DB only) |
| Admin dashboard / stats | `adminController.js:11,36,91,116,136`; `frontend/src/pages/AdminDashboard.js` | Implemented |
| On-chain product anchoring | `productController.js:98-104` | **Prototype/Mock** — stores `isMock: true`, empty `txHash` |
| IPFS storage | `backend/services/ipfsService.js` | **Prototype/Mock** — random `Qm...` hashes, no IPFS client |
| Batch/quality on-chain writes | `backend/services/blockchainService.js` | Partial — falls back to fabricated "success" (H4) |
| Investor financing | — | **Missing** (no source) |
| Scan-to-repay | — | **Missing** (only QR scan exists) |
| Sepolia deployment | `deployment.json`, `escrow-deployment.json` | **Not evidenced** — both are chainId 31337 localhost |
| CI pipeline | `.github/` | **Missing** — only `copilot-instructions.md` |
| Automated tests | `blockchain/test/MarketplaceEscrow.test.js`, `backend/tests/integration/` | Partial — 11 contract + 12 integration; **no SupplyChain tests, no backend unit tests, no frontend tests** |

---

# Phase 2 — Smart contract analysis

## 2.1 `SupplyChain.sol`

### State
- `enum Role { None, Farmer, Distributor, Transport, Retailer, Consumer }`
- `struct Batch { batchId, farmer, currentOwner, ipfsHash, string[] statusUpdates, createdAt, updatedAt, exists }`
- `struct QualityRecord { qualityHash, recordedBy, timestamp }`
- `struct TransportAssignment { transporter, assignedBy, assignedAt, exists }`
- Mappings: `batches`, `userRoles`, `qualityRecords`, `batchHistory`, `transportAssignments`
- Arrays: `batchIds[]`
- `address public owner`

### Functions & access control

| Function | Access / checks | Notes |
|---|---|---|
| `constructor()` | — | sets `owner = msg.sender`; owner is `Farmer` by default |
| `assignRole(address,Role)` | `onlyOwner`; non-zero user; role != None | Can reassign any role, including owner's |
| `getRole(address)` | view | — |
| `createBatch(string,string)` | `onlyFarmer`, `batchNotExists`, non-empty inputs | creator becomes `currentOwner` |
| `transferBatch(string,address,string)` | `onlyAuthorizedTransfer` (Distributor/Transport/Retailer), `batchExists`, `currentOwner == msg.sender`, recipient non-zero + has role, msg non-empty | **Farmer excluded → creation→transfer deadlock** |
| `assignTransporter(string,address)` | `onlyDistributor`, `batchExists`, `currentOwner == msg.sender`, transporter has Transport role | ownership check present |
| `recordQuality(string,string)` | `batchExists`, caller role ∈ {Farmer,Distributor,Transport,Retailer} | **no ownership/assignment check** |
| `updateStatus(string,string,string)` | `batchExists`, caller role ∈ {Transport,Distributor,Retailer}, non-empty status/location | **no ownership/assignment check** |
| `confirmDelivery(string,string)` | `batchExists`, caller role == Transport, non-empty recipient | **no assignment/ownership check** |
| `getBatch`, `getBatchHistory`, `getQualityRecords`, `getTransportAssignment`, `getAllBatchIds`, `getBatchCount`, `batchExistsCheck` | view | `getBatch` returns the full `statusUpdates` array |

### Events
`BatchCreated`, `BatchTransferred`, `QualityRecorded`, `RoleAssigned`, `StatusUpdated`, `BatchDelivered`, `TransporterAssigned`.

## 2.2 `MarketplaceEscrow.sol`

### State
- `enum OrderStatus { None, Locked, Delivered, Released, Disputed, Refunded }`
- `struct EscrowOrder { orderId, buyer, seller, amount, status, createdAt, updatedAt }`
- `address public owner`
- `mapping(string => EscrowOrder) private orders`
- `string[] public orderIds`
- Inherits OpenZeppelin `ReentrancyGuard`.

### Functions & access control

| Function | Access / checks | State transition |
|---|---|---|
| `createOrder(string,address) payable` | any caller; orderId non-empty, seller non-zero, seller != buyer, `msg.value > 0`, order ID unused | None → Locked |
| `confirmDelivery(string)` | buyer only, order exists, status Locked | Locked → Delivered |
| `releasePayment(string)` | buyer or owner, order exists, status Delivered, `nonReentrant` | Delivered → Released (ETH to seller) |
| `raiseDispute(string,string)` | buyer only, order exists, status Locked | Locked → Disputed |
| `refund(string)` | owner only, order exists, status Disputed, `nonReentrant` | Disputed → Refunded (ETH to buyer) |
| `resolveDispute(string,bool)` | owner only, order exists, status Disputed, `nonReentrant` | Disputed → Released or Refunded |
| `getOrder(string)` | view, order exists | — |
| `getOrderCount()` | view | — |
| `transferOwnership(address)` | `onlyOwner`, non-zero | single-step; **no event** |

### Events
`OrderCreated`, `DeliveryConfirmed`, `PaymentReleased`, `OrderDisputed`, `OrderRefunded`, `DisputeResolved`.

### State machine (escrow)
```
None --createOrder--> Locked
Locked --confirmDelivery--> Delivered --releasePayment--> Released
Locked --raiseDispute--> Disputed --refund--> Refunded
Disputed --resolveDispute(false)--> Refunded
Disputed --resolveDispute(true)--> Released
```
Note: `raiseDispute` is only valid from `Locked`; after a buyer calls `confirmDelivery` (Delivered) a dispute cannot be opened.

---

# Phase 3 — Performance evaluation (measured)

All values below are read from actual transaction receipts produced by the in-process Hardhat network (chainId 31337) during this audit. Nothing is estimated.

**Network:** `hardhat` (chainId `31337`)
**Contracts deployed for the run:** SupplyChain `0x5FbDB2315678afecb367f032d93F642f64180aa3`, MarketplaceEscrow `0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512`

## 3.1 Requested operations → actual function mapping + gas

| Requested name | Actual Solidity function | Contract | Gas used | Tx hash | Block |
|---|---|---|---|---|---|
| `registerBatch` | `createBatch(string,string)` | SupplyChain | **319,047** | `0xae466ac6…b689b85` | 7 |
| `transferOwnership` | `transferBatch(string,address,string)` | SupplyChain | **100,076** | `0x903d2c60…491fd2` | 11 |
| `transferOwnership` | `transferOwnership(address)` | MarketplaceEscrow | **24,266** | `0x9dd832a0…fc60e` | 25 |
| `updateShipment` | `updateStatus(string,string,string)` | SupplyChain | **66,518** | `0xb73b0a7a…4a5f15` | 12 |
| `createEscrow` | `createOrder(string,address) payable` | MarketplaceEscrow | **229,094** (first) / **211,994** (subsequent) | `0x3893c804…ca822` | 16 |
| `releaseEscrow` | `releasePayment(string)` | MarketplaceEscrow | **54,147** | `0xc18cf64b…0d6990c3` | 18 |
| `refundEscrow` | `refund(string)` | MarketplaceEscrow | **54,201** | `0x2bdbf8f2…32960b` | 24 |
| `refundEscrow` (via admin) | `resolveDispute(string,bool)` | MarketplaceEscrow | **54,616** | `0x1c3db4af…a45e2a` | 21 |

Additional measured operations:

| Operation | Contract | Gas used |
|---|---|---|
| `recordQuality` (Farmer) | SupplyChain | 148,533 |
| `recordQuality` (Distributor, warm slots) | SupplyChain | 131,446 |
| `assignTransporter` | SupplyChain | 156,330 |
| `confirmDelivery(string,string)` | SupplyChain | 64,325 |
| `confirmDelivery(string)` | MarketplaceEscrow | 37,457 |
| `raiseDispute(string,string)` | MarketplaceEscrow | 39,491 |

> The requested names `registerBatch`, `updateShipment`, `createEscrow`, `releaseEscrow`, `refundEscrow` **do not exist** in the contracts; the mapping above is the honest equivalent. `transferOwnership` is ambiguous (exists in escrow; SupplyChain uses `transferBatch`), so both are reported.

## 3.2 Transaction success rate (measured)

- Measurement harness: **17 successful state-changing txs**, **1 deliberate failure** (Farmer `transferBatch` authorization probe), plus a **100-tx stress loop**.
- **Total attempts:** 118; **success:** 117; **failed:** 1 → **99.15%**.
- Excluding the deliberate negative test: **117 / 117 = 100%**.
- Stress loop (`createOrder`): **100 / 100 success**.

## 3.3 Latency (measured)

- Local send→receipt latency for successful operations: **2.021 ms – 5.008 ms**.
- Deliberate revert path (eth_call/estimate): **44.36 ms**.
- **Sepolia / public-network latency:** **NOT AVAILABLE** — no live testnet transactions were performed (prohibited), and the repository contains no Sepolia receipts (deployment files are chainId 31337).

## 3.4 Throughput (measured)

- 100 sequential `createOrder` transactions completed in **263.751 ms** → **379.146 tx/s**.
- This is the **in-process Hardhat automine** network, where each `await tx.wait()` mines immediately. It is **not** representative of Sepolia or production throughput.

---

# Phase 4 — Security review

## 4.1 Tooling

| Tool | Result |
|---|---|
| Slither | **NOT AVAILABLE** — `slither --version` → command not found (not installed) |
| Solhint (`solhint:recommended`) | **0 errors, 57 warnings** (see `audit/solhint.txt`) |

Solhint warnings are stylistic/convention-level: `custom-errors` (use custom errors instead of `require`), `reason-string` (messages > 32 chars), `no-global-import`, `func-visibility`. No errors.

## 4.2 Findings

### HIGH

**H1 — Off-chain signing uses one shared custodial private key.**
`backend/services/blockchainService.js:84-90` builds a signer from a private key passed by the caller; controllers pass `process.env.FARMER_PRIVATE_KEY` / `process.env.USER_PRIVATE_KEY` regardless of the authenticated user (`batchController.js:125,270,441,596,1139,1286`). Every user's on-chain action is therefore signed by the same key(s), so on-chain identity does not correspond to the JWT user, and contract role checks are effectively centralized in that key. Compromise of the env key compromises all on-chain roles.

**H2 — `SupplyChain` lacks ownership/assignment checks on status, quality and delivery.**
`updateStatus` (`SupplyChain.sol:296`) allows any Distributor/Transport/Retailer to update **any** batch; `recordQuality` (`:263`) allows any of four roles to record quality on **any** batch; `confirmDelivery` (`:330`) allows **any** Transport to confirm delivery for **any** batch. None verifies `currentOwner`/`transportAssignments[_batchId].transporter`. Malicious or mistaken role holders can forge tracking/quality/delivery history.

**H3 — A Farmer cannot transfer the batch they created.**
`createBatch` requires `Role.Farmer` (`:183`) and makes the farmer `currentOwner`, but `transferBatch` (`:213`) requires the caller to be Distributor/Transport/Retailer. No address can hold two roles, so the normal creation→transfer path reverts. The only workaround is for the owner to reassign the farmer's role to Distributor (`assignRole`), which is a privileged mutation and breaks the role model. Measured probe confirms the revert: `"Only distributor, transport, or retailer can transfer"`.

**H4 — Fabricated blockchain success fallback.**
When the service is not initialized, `blockchainService.mockTransaction()` (`:489-501`) returns `success: true` with **random** tx hash, block number, block hash, and gas, and `mock: true`. Batch/quality/transport flows can therefore report a successful "on-chain" write that never happened if configuration is absent. (The escrow path does not use this fallback.)

### MEDIUM

**M1 — IPFS is entirely mocked.** `ipfsService.js:26-84` returns random `Qm…` strings and dummy buffers; no IPFS client is active. Any "IPFS hash" recorded on-chain/off-chain is not retrievable content.

**M2 — Product blockchain anchoring is mocked.** `productController.js:98-104` creates products with `blockchain.isMock: true` and an empty `txHash`. Products are not anchored on-chain.

**M3 — Sepolia deployment is not evidenced.** `blockchain/deployment.json` and `blockchain/escrow-deployment.json` both record `network: localhost`, `chainId: 31337`, with the Hardhat default deployer. No Sepolia receipts/addresses exist. The docs describe Sepolia steps, but no on-chain evidence was found.

**M4 — JWT stored in `localStorage`.** `frontend/src/context/AuthContext.js:18,58,79` and `services/api.js:15` persist the token in `localStorage`, which is readable by any injected script (XSS → session theft). No `dangerouslySetInnerHTML` or client-side private-key handling was found.

**M5 — Credential/documentation hygiene.**
- `backend/.env` exists and (per prior inspection) holds a live MongoDB Atlas URI with credentials. It is **not tracked** (`git ls-files backend/.env` → none) and is covered by `.gitignore`, but it is present on disk.
- `DEPLOYMENT.md:116` matches a `mongodb+srv://…` URI **with** userinfo but also contains placeholder tokens (example).
- `QUICKSTART.md:258` matches a `mongodb+srv://…` URI **without** userinfo and **without** placeholder markers → likely a real cluster hostname committed to the repo (no credentials present).
- No tracked file contains a matching 64-hex `PRIVATE_KEY=0x…` assignment.

**M6 — Test/CI gaps.** Only `MarketplaceEscrow` has contract tests (11). `SupplyChain.sol` has **no tests**. There are no backend unit tests or frontend tests. Root `test:backend` runs `jest --watchAll` (`backend/package.json:9`), which hangs in CI. No CI workflow exists (`.github/` contains only `copilot-instructions.md`).

**M7 — Disputes cannot be raised after delivery confirmation.** `raiseDispute` requires status `Locked` (`MarketplaceEscrow.sol:126`); once the buyer calls `confirmDelivery` (Delivered), a later problem cannot be disputed on-chain. This is a product/process limitation (buyers should dispute before confirming, or `raiseDispute` should accept `Delivered`).

**M8 — Single-step ownership + centralized admin.** `MarketplaceEscrow.transferOwnership` (`:211`) is single-step with no event and no two-step handover; the `owner` is the deployer and can release/refund funds. Loss/compromise of the owner key is unrecoverable.

### LOW

- **L1 — Unbounded growth:** `SupplyChain.statusUpdates`, `batchIds`, and the `EscrowOrder.orderId` strings are unbounded; `getBatch` returns the whole `statusUpdates` array, so reads grow without limit.
- **L2 — Missing event:** `MarketplaceEscrow.transferOwnership` emits no event.
- **L3 — Empty dispute reason allowed:** `raiseDispute` does not require a non-empty reason.
- **L4 — Role vocabulary mismatch:** backend roles include `Seller`/`Admin`, which do not exist in `SupplyChain.Role`; no enforced mapping exists.
- **L5 — No `.solhint.json`** in the repo; the lint run required an ad-hoc config.

## 4.3 Positive observations

- `MarketplaceEscrow` applies `nonReentrant` to `createOrder`, `releasePayment`, `refund`, and `resolveDispute`, and follows checks-effects-interactions before ETH transfers.
- Escrow state transitions are strictly enforced; duplicate release/refund is rejected (covered by tests).
- Escrow admin actions are owner-gated; buyer-only actions (`confirmDelivery`, `raiseDispute`) are enforced and tested.
- Backend escrow verification (`escrowService.js`) checks successful receipts and event arguments (order ID, buyer/amount, resolution decision), and the integration suite covers failure paths.
- Integration suite passes **12/12**, contract suite passes **11/11**; no orphan Hardhat node remained on port 8545 after the runs.

---

# Summary table

| ID | Severity | Finding |
|---|---|---|
| H1 | High | Shared custodial private key signs all on-chain actions |
| H2 | High | Missing ownership/assignment checks for status/quality/delivery |
| H3 | High | Farmer cannot transfer the batch they created |
| H4 | High | Mock fallback fabricates successful blockchain transactions |
| M1 | Medium | IPFS is fully mocked |
| M2 | Medium | Product anchoring is mocked (`isMock: true`, empty tx hash) |
| M3 | Medium | Sepolia deployment not evidenced (localhost artifacts only) |
| M4 | Medium | JWT in `localStorage` |
| M5 | Medium | Live `backend/.env` credentials on disk; cluster hostname in docs |
| M6 | Medium | No SupplyChain tests, no backend/frontend tests, no CI |
| M7 | Medium | Cannot dispute after delivery confirmation |
| M8 | Medium | Single-step owner transfer; centralized owner key |
| L1–L5 | Low | Unbounded growth, missing event, empty reason, role mismatch, no solhint config |
