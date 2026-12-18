# AgriChain — Research-Paper Data Extraction

- **Extraction date:** 2026-10-23
- **Source of truth:** repository source + installed packages + measured runs
- **Measurement run:** 2026-10-22T15:24:07.329Z on the in-process Hardhat network (chainId 31337)
- **Rule applied:** no estimates; unavailable values are marked `NOT AVAILABLE`

---

## 1. Software versions

| Component | Version | Evidence |
|---|---|---|
| Node.js | **v22.18.0** | `node -v` |
| npm | **10.9.3** | `npm -v` |
| Hardhat | **2.29.1** (installed); `^2.19.4` declared | `npx hardhat --version`; `blockchain/package.json` |
| MongoDB server | **7.0.24** | queried `buildInfo` from the `mongodb-memory-server@10.4.3` binary used by tests |
| MongoDB driver | **6.20.0** | `backend/node_modules/mongodb/package.json` |
| Mongoose | **8.24.5** (declared `^8.0.3`) | installed package |
| ethers.js | **6.17.0** (declared `^6.9.2`) | hoisted `node_modules/ethers/package.json` |
| Solidity compiler | **0.8.20** | `blockchain/hardhat.config.js`; confirmed in `artifacts/build-info/*.json` |
| Solidity optimizer | **enabled, runs = 200** | `blockchain/hardhat.config.js` |
| React | **18.3.1** (declared `^18.2.0`) | installed package |
| React DOM | **18.3.1** | installed package |
| react-scripts | **5.0.1** | `frontend/package.json` |

> Production MongoDB Atlas server version is **NOT AVAILABLE** (no server version query was performed against Atlas; tests use `mongodb-memory-server` 7.0.24).

---

## 2. Smart contract details

### 2.1 Contracts

| Contract | File | Purpose |
|---|---|---|
| `SupplyChain` | `blockchain/contracts/SupplyChain.sol` | Roles, batch creation/transfer, transporter assignment, quality records, status updates, delivery confirmation |
| `MarketplaceEscrow` | `blockchain/contracts/MarketplaceEscrow.sol` | Native-ETH escrow, delivery confirmation, release, dispute, refund, owner resolution |

### 2.2 Deployments (recorded evidence)

| Contract | Address | Network | Chain ID | Deploy tx hash | Block | Gas used |
|---|---|---|---|---|---|---|
| `SupplyChain` | `0x5FbDB2315678afecb367f032d93F642f64180aa3` | localhost (Hardhat) | 31337 | `0xe3b21d4e3d33b654bfbe72ef919a5bb63209a92e88884231324790c4ea8475e1` | 1 | 2,397,030 |
| `MarketplaceEscrow` | `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707` | localhost (Hardhat) | 31337 | `0x34f8dbc28961e4139fe43f4f70a658071bb41bf595da2c671f4a5232eb9a5dcd` | 7 | 1,297,185 |

- Deployer: `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`
- Timestamps: SupplyChain `2026-10-09T04:16:51.034Z`; MarketplaceEscrow `2026-10-09T15:12:44.237Z`
- Addresses are also configured in `backend/.env` (`CONTRACT_ADDRESS`, `ESCROW_CONTRACT_ADDRESS`) and `frontend/src/contracts/SupplyChain.json`.
- **Deployment JSON files store no transaction hash.** The hashes above were recovered from `hardhat-node.log`.
- The local chain is **not currently running** (port 8545 has no listener), so these hashes are historical evidence only.
- **Sepolia deployment:** **NOT AVAILABLE** — no Sepolia address, receipt, or tx hash exists. `hardhat.config.js` only defines the network.

### 2.3 Post-deployment transactions (historical localhost log)

| Action | Tx hash | Gas |
|---|---|---|
| `assignRole` (1) | `0x7cb018afb9d1d06fd9f0e283c6052d2ce086b0a49feaa2b3dcd94c5905600779` | 48,296 |
| `assignRole` (2) | `0x284b5317b643f93d5c265168efc271486bf54f12e10ce2ad2cfe61d2b57b4f93` | 48,284 |
| `assignRole` (3) | `0xecb94933fa9c6c0a7229fadebb153c8a99324cefc28805ebf286af9a041b12c9` | 48,296 |
| `assignRole` (4) | `0xb50e95c9125dc28faa1c5ee1ea254a5458e740e470784e76f87f68d7d3b8beda` | 48,296 |
| `createBatch("BATCH-TEST-001", "QmTestHash123456789")` | `0x40a8a52d1f652b8f930b8e8697bf87bf20c8119c0829192d7742e0f885e6440f` | 319,107 |

### 2.4 Escrow state transitions (`MarketplaceEscrow`)

| Status | Value | Meaning |
|---|---|---|
| `None` | 0 | Order does not exist |
| `Locked` | 1 | Buyer funds locked by `createOrder` |
| `Delivered` | 2 | Buyer confirmed receipt |
| `Released` | 3 | Funds paid to seller |
| `Disputed` | 4 | Buyer raised a dispute |
| `Refunded` | 5 | Funds returned to buyer |

```
None --createOrder(msg.value>0)--> Locked
Locked --confirmDelivery(buyer)--> Delivered
Delivered --releasePayment(buyer|owner)--> Released
Locked --raiseDispute(buyer)--> Disputed
Disputed --refund(owner)--> Refunded
Disputed --resolveDispute(owner,false)--> Refunded
Disputed --resolveDispute(owner,true)--> Released
```

There is **no `Created` or `Funded` state**; `createOrder` moves directly to `Locked`.

### 2.5 SupplyChain transitions

`SupplyChain` has **no explicit status enum**. It has role-gated actions and append-only records:

- `createBatch` (Farmer) → batch exists, `currentOwner = msg.sender`, appends `"Batch created by farmer"`, pushes owner history.
- `transferBatch` (Distributor/Transport/Retailer, current owner) → `currentOwner = _to`, appends update message + owner history.
- `assignTransporter` (Distributor who is current owner) → writes `TransportAssignment`.
- `recordQuality` (Farmer/Distributor/Transport/Retailer) → appends `QualityRecord` + status text.
- `updateStatus` (Distributor/Transport/Retailer) → appends `"<status> at <location>"`.
- `confirmDelivery` (Transport) → appends `"Delivered to <recipient>"`.

Off-chain `Batch.status` is a separate 13-value string enum (`Created`, `Assigned to Transport`, `Picked Up`, `Picked from Farmer`, `In Transit`, `Reached Destination`, `Delivered to Processor`, `Delivered to Retailer`, `Accepted by Retailer`, `Rejected by Retailer`, `Delivered`, `Final Delivery`, `Completed`).

Off-chain `Order.status` is a 12-value enum (`Pending`, `Payment Locked`, `Confirmed`, `Shipped`, `In Transit`, `Delivered`, `Delivery Confirmed`, `Payment Released`, `Completed`, `Cancelled`, `Disputed`, `Refunded`).

---

## 3. Hashing implementation

| Purpose | Algorithm | Exact location |
|---|---|---|
| Match `string indexed orderId` event topics | **keccak256** (`ethers.id` = keccak256 of UTF-8 bytes) | `backend/services/escrowService.js:105` (context `:89-105`) |
| Demo wallet address derivation | **keccak256** (`ethers.keccak256(ethers.toUtf8Bytes(...))`) | `backend/scripts/seedDemoData.js:37` |
| Razorpay payment signature verification | **HMAC-SHA256** (`crypto.createHmac('sha256', secret)`) | `backend/controllers/batchController.js:1554` |
| Password storage | **bcrypt**, salt rounds 10 | `backend/models/User.js:196-197`; compare `:203` |
| Contract data hashing | **None** | Contracts store caller-supplied strings (`ipfsHash`, `qualityHash`); no `keccak256`/`sha256` calls in `SupplyChain.sol` or `MarketplaceEscrow.sol` |
| IPFS content hash | **None (mocked)** | `backend/services/ipfsService.js:29,46` returns `'Qm' + Math.random().toString(36)...` |

**Answer to “keccak256 or SHA256?”:** both exist, for different purposes. **keccak256** is used for Ethereum event-topic matching and demo address derivation; **SHA-256** is used only for the Razorpay HMAC. The contracts do **not** hash batch/product data, and IPFS does **not** produce real multihashes.

---

## 4. Reputation model

### 4.1 `alpha` / `beta`

**NOT FOUND.** A repository-wide search (`alpha`, `beta`, `reputation`, `bayesian`, `wilson`, `confidence`) found only a comment in `ratingController.js:106`. There is no alpha/beta parameter, prior, smoothing, or Bayesian formula anywhere.

### 4.2 Actual calculation

**Product rating** — `backend/controllers/ratingController.js:5-18`:

```
averageRating = round( (Σ score_i) / count , 2 )
ratingCount   = count
```

Implemented with MongoDB aggregation `$avg: '$score'` and `$sum: 1`.

**Seller reputation** — `backend/controllers/ratingController.js:110-131`:

```
R_seller = (Σ score_i) / n     for all Rating where ratee = sellerId
R_seller = 0                    if n = 0
```

Rounded to 2 decimals in the response.

**Constraints** (`backend/models/Rating.js`, `ratingController.js:25-67`):

- `score` is an integer 1–5.
- One rating per `(order, rater)` (unique index).
- Only the buyer or seller of the order may rate.
- Allowed only when order status ∈ {`Delivered`, `Delivery Confirmed`, `Payment Released`, `Completed`}.
- Comment truncated to 500 chars.
- Not stored or computed on-chain.

**Paper action:** remove any alpha/beta/Bayesian reputation claim, or implement it. The shipped model is a simple arithmetic mean.

---

## 5. Escrow system

### 5.1 States

`None(0)`, `Locked(1)`, `Delivered(2)`, `Released(3)`, `Disputed(4)`, `Refunded(5)`. No `Created`/`Funded`.

### 5.2 Smart-contract workflow

| Step | Actor | Function | Preconditions | Effect |
|---|---|---|---|---|
| 1 | Buyer | `createOrder(orderId, seller)` payable | non-empty ID, seller ≠ 0, seller ≠ buyer, `msg.value > 0`, ID unused | ETH locked; `None → Locked`; `OrderCreated` |
| 2 | Buyer | `confirmDelivery(orderId)` | caller = buyer, status `Locked` | `Locked → Delivered`; `DeliveryConfirmed` |
| 3 | Buyer or owner | `releasePayment(orderId)` | status `Delivered` | `Delivered → Released`; ETH to seller; `PaymentReleased` |
| 4a | Buyer | `raiseDispute(orderId, reason)` | caller = buyer, status `Locked` | `Locked → Disputed`; `OrderDisputed` |
| 4b | Owner | `refund(orderId)` | status `Disputed` | `Disputed → Refunded`; ETH to buyer; `OrderRefunded` |
| 4c | Owner | `resolveDispute(orderId, releaseToSeller)` | status `Disputed` | `Disputed → Released/Refunded`; ETH to seller/buyer; `DisputeResolved` |
| — | Owner | `transferOwnership(newOwner)` | caller = owner, newOwner ≠ 0 | single-step ownership change (no event) |

`createOrder`, `releasePayment`, `refund`, `resolveDispute` are `nonReentrant`; state is finalized before ETH transfer (checks-effects-interactions).

### 5.3 Backend / frontend integration

- Buyer signs `createOrder`, `confirmDelivery`, `releasePayment`, `raiseDispute` in MetaMask via `frontend/src/utils/escrow.js:40-105`.
- Admin signs `resolveDispute` in MetaMask (`escrow.js:97-105`).
- Backend verifies the receipt and event arguments (`backend/services/escrowService.js:137-262`): order ID, buyer, amount, resolution decision. It does **not** sign escrow transactions.
- Endpoints: `POST /api/payment/order/:orderId/lock`, `POST /api/payment/order/:orderId/release`, `POST /api/order/:id/confirm-delivery`, `POST /api/order/:id/resolve-dispute`.

---

## 6. API endpoints (68 total)

### Authentication — `/api/auth` (3)

| Method | Path | Access |
|---|---|---|
| POST | `/api/auth/register` | Public |
| POST | `/api/auth/login` | Public |
| GET | `/api/auth/me` | JWT |

### User — `/api/user` (5)

| Method | Path | Access |
|---|---|---|
| GET | `/api/user` | JWT |
| GET | `/api/user/role/:role` | JWT |
| GET | `/api/user/profile` | JWT |
| GET | `/api/user/wallet/:address` | JWT |
| PUT | `/api/user/profile` | JWT |

### Batch — `/api/batch` (18)

| Method | Path | Access |
|---|---|---|
| POST | `/api/batch/create` | JWT, Farmer |
| POST | `/api/batch/transfer` | JWT, Distributor/Transport/Retailer |
| POST | `/api/batch/assign-transport` | JWT, Distributor |
| GET | `/api/batch/transport/my` | JWT, Transport |
| POST | `/api/batch/quality` | JWT, Farmer/Distributor/Transport/Retailer |
| PATCH | `/api/batch/sales` | JWT, Distributor |
| POST | `/api/batch/transport/status` | JWT, Transport |
| POST | `/api/batch/transport/location` | JWT, Transport |
| POST | `/api/batch/transport/deliver` | JWT, Transport |
| POST | `/api/batch/retailer/decision` | JWT, Retailer |
| POST | `/api/batch/payment/order` | JWT, Distributor/Retailer |
| POST | `/api/batch/payment/verify` | JWT, Distributor/Retailer |
| GET | `/api/batch/payment/history` | JWT |
| GET | `/api/batch/marketplace` | Public |
| GET | `/api/batch/:id/tracking` | Public |
| GET | `/api/batch/my/batches` | JWT |
| GET | `/api/batch/all` | JWT |
| GET | `/api/batch/:id` | Public |

### Product / marketplace — `/api/product` (8)

| Method | Path | Access |
|---|---|---|
| GET | `/api/product` | Public (marketplace listing) |
| GET | `/api/product/mine` | JWT, Seller |
| GET | `/api/product/:id/qr` | Public (verification payload) |
| GET | `/api/product/:id` | Public |
| POST | `/api/product` | JWT, verified Seller |
| PUT | `/api/product/:id` | JWT, verified Seller |
| PATCH | `/api/product/:id/stock` | JWT, verified Seller |
| DELETE | `/api/product/:id` | JWT, verified Seller |

### Seller verification — `/api/seller` (2)

| Method | Path | Access |
|---|---|---|
| POST | `/api/seller/verification` | JWT, Seller |
| GET | `/api/seller/verification` | JWT, Seller |

### Order — `/api/order` (7)

| Method | Path | Access |
|---|---|---|
| POST | `/api/order` | JWT |
| GET | `/api/order/mine` | JWT |
| GET | `/api/order/:id` | JWT |
| PATCH | `/api/order/:id/status` | JWT, Seller/Transport/Admin |
| POST | `/api/order/:id/confirm-delivery` | JWT |
| POST | `/api/order/:id/resolve-dispute` | JWT, Admin |
| POST | `/api/order/:id/cancel` | JWT |

### Shipment — `/api/shipment` (5)

| Method | Path | Access |
|---|---|---|
| POST | `/api/shipment/order/:orderId` | JWT, Seller/Admin |
| GET | `/api/shipment/order/:orderId` | JWT |
| PATCH | `/api/shipment/:id/status` | JWT, Seller/Transport/Admin |
| POST | `/api/shipment/:id/tracking` | JWT, Transport/Admin |
| PATCH | `/api/shipment/:id/carrier` | JWT, Seller/Admin |

### Payment / escrow — `/api/payment` (5)

| Method | Path | Access |
|---|---|---|
| GET | `/api/payment/escrow/config` | JWT |
| POST | `/api/payment/order/:orderId/initiate` | JWT |
| POST | `/api/payment/order/:orderId/lock` | JWT (buyer) |
| POST | `/api/payment/order/:orderId/release` | JWT (buyer/admin) |
| GET | `/api/payment/order/:orderId` | JWT |

### Admin — `/api/admin` (5)

| Method | Path | Access |
|---|---|---|
| GET | `/api/admin/sellers` | JWT, Admin |
| PATCH | `/api/admin/sellers/:sellerId/verify` | JWT, Admin |
| GET | `/api/admin/disputes` | JWT, Admin |
| GET | `/api/admin/orders` | JWT, Admin |
| GET | `/api/admin/stats` | JWT, Admin |

### Ratings — `/api/rating` (3)

| Method | Path | Access |
|---|---|---|
| POST | `/api/rating` | JWT (order participant) |
| GET | `/api/rating/product/:productId` | Public |
| GET | `/api/rating/seller/:sellerId` | Public |

### Verification / blockchain — `/api/blockchain` (6)

| Method | Path | Access |
|---|---|---|
| GET | `/api/blockchain/verify/:batchId` | Public |
| GET | `/api/blockchain/transaction/:txHash` | Public |
| GET | `/api/blockchain/network` | Public |
| GET | `/api/blockchain/batch/:batchId` | JWT |
| GET | `/api/blockchain/batches` | JWT |
| POST | `/api/blockchain/verify-multiple` | JWT |

### Health (1)

`GET /api/health` — public.

---

## 7. Functional testing evidence

### 7.1 Implemented

- JWT registration/login (`authController.js:9,79`), bcrypt password hashing (`User.js:196`), inactive-account check.
- Backend RBAC (`middleware/roles.js:5`), verified-seller gate (`roles.js:29`).
- Batch creation, transfer, transporter assignment, quality records, status/GPS updates, delivery confirmation (`batchController.js:89-1362`).
- QR generation (`qrService.js`), QR scan UI (`QRScan.js`), product QR payload (`productController.js:362`).
- Product marketplace + verified-seller CRUD (`productController.js`).
- Seller verification workflow (`sellerController.js`, `SellerVerification` model).
- Orders, shipments, ratings, admin dashboard (`orderController.js`, `shipmentController.js`, `ratingController.js`, `adminController.js`).
- Escrow + dispute resolution, verified end-to-end (contract + backend + frontend).
- MetaMask-signed escrow transactions (`frontend/src/utils/escrow.js`).

### 7.2 Partially implemented

| Area | Gap |
|---|---|
| On-chain batch writes | `blockchainService.mockTransaction()` fabricates random success when unconfigured (`blockchainService.js:489-501`) |
| SupplyChain authorization | status/quality/delivery lack owner/assignment checks |
| Batch transfer | Farmer cannot transfer (role deadlock) |
| Product blockchain anchoring | always `isMock: true`, empty `txHash` (`productController.js:98-104`) |
| IPFS | random fake hashes (`ipfsService.js:29,46`) |
| Reputation | arithmetic mean only; no alpha/beta |
| Deployment | localhost only; no Sepolia evidence |
| Testing | no SupplyChain tests, no backend unit tests, no frontend tests |
| CI | no workflow (`.github` only has `copilot-instructions.md`) |

### 7.3 Not implemented

- Investor financing.
- Scan-to-repay / loan repayment.
- Real IPFS storage/retrieval.
- Sepolia/mainnet deployment.
- Wallet-signature authentication (nonce + `personal_sign` + `verifyMessage`).
- alpha/beta reputation model.

### 7.4 Test evidence

| Suite | Result | File |
|---|---|---|
| Contract tests (`hardhat test`) | **11 passed** | `audit/contract-tests.txt` |
| Backend integration (`jest --config jest.integration.config.js`) | **12 passed** | `audit/integration-tests.txt` |
| Backend unit tests | **0** (script is `jest --watchAll`) | — |
| Frontend tests | **0** | — |
| SupplyChain tests | **0** | — |

Integration scenarios: (A) successful purchase lock→confirm→release; (B) buyer dispute + refund; (C) dispute resolved to seller; (D) security/failure cases: unauthorized resolution, cross-buyer dispute, duplicate release, invalid IDs/states, forward-only seller status, reverted tx not marked complete, mismatched resolution evidence, non-resolution tx as evidence, escrow config auth.

Measured in the audit harness: 117/118 state-changing transactions succeeded (99.15%; the 1 failure was a deliberate unauthorized-transfer probe); stress loop 100/100 `createOrder`; local throughput 379.146 tx/s; local latency 2.021–5.008 ms.

---

## 8. Consumer Scan-to-Repay

### 8.1 What the code actually does (`frontend/src/pages/QRScan.js`)

1. Starts the device camera with `qr-scanner` (`:181-206`).
2. Parses the QR payload into a `batchId` from JSON, a `/batch/<id>` URL, a `batchId` query param, or plain text (`:59-102`).
3. Fetches, in parallel: `GET /api/batch/:id`, `GET /api/batch/:id/tracking`, `GET /api/blockchain/verify/:batchId`, `GET /api/blockchain/batch/:batchId` (`:123-128`).
4. Optionally performs a **read-only** `contract.getBatch(batchId)` via MetaMask/BrowserProvider or a JSON-RPC provider, and compares the on-chain ID with the backend ID (`:228-265`).
5. Displays product, farmer, distributor, transport, GPS, timeline, status, and a “Verify on Blockchain” result.

### 8.2 Blockchain interactions

- **Read-only only:** `getBatch` (view) via `ethers.Contract` (`QRScan.js:104-113, 240-256`).
- No write transaction, no signing, no value transfer from this page.

### 8.3 Is loan repayment implemented?

**No.** A repository-wide search for `investor`, `financ`, `repay`, `loan`, `credit`, `collateral`, `interest` found no financing/repayment module. The only payment flow is the marketplace escrow purchase (`MarketplaceEscrow`), which is a buyer→seller purchase payment, not a loan or repayment.

**Paper action:** remove “Scan-to-Repay” and any loan-repayment claim, or rename the contribution to “QR-based farm-to-fork traceability verification.”

---

## 9. Security analysis

### 9.1 Access control

- **API:** `protect` (JWT verification + active user lookup) → `authorize(...roles)` → optional `requireVerifiedSeller`.
- **Route roles:** see §6. Public endpoints: auth, product listing/details/QR, batch marketplace/tracking/by-id, blockchain verify/transaction/network, ratings reads, health.
- **Contracts:** `onlyOwner` (escrow admin + role assignment), `onlyFarmer` (batch creation), `onlyDistributor` (transporter assignment), `onlyAuthorizedTransfer`, plus per-action role checks.
- **Gaps:** `SupplyChain` does not check `currentOwner`/`transportAssignments` in `updateStatus`, `recordQuality`, or `confirmDelivery`; a Farmer cannot transfer a created batch; supply-chain writes use one shared custodial env key rather than the authenticated user's wallet.

### 9.2 MetaMask authentication

**There is no wallet-signature authentication.**

- No `personal_sign`, `eth_sign`, `signMessage`, `verifyMessage`, nonce endpoint, or signature verification exists in the backend.
- `POST /api/auth/register` accepts `walletAddress` from the request body and stores it (`authController.js:11,36-44`); ownership of that address is never proven.
- MetaMask is used only to (a) read via `BrowserProvider` and (b) sign escrow contract transactions (`frontend/src/utils/escrow.js:17-24`).
- A user can register any unused public address; authentication is email/password (JWT), not wallet-based.

### 9.3 Role management

- Self-registration allows `Farmer`, `Distributor`, `Transport`, `Retailer`, `Consumer`, `Seller`; **`Admin` is blocked** (`authController.js:13-21`).
- Admin accounts are provisioned only by `backend/scripts/createAdmin.js` using `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`ADMIN_WALLET`.
- On-chain roles are assigned only by the contract owner via `assignRole`; the deploy script assigns test roles to Hardhat signers 1–4.
- **No linkage/verification** between the MongoDB `User.role` and the on-chain `userRoles[address]`. Backend roles `Seller`/`Admin` have no equivalent in `SupplyChain.Role`.

### 9.4 MongoDB and backend protections

| Control | Status |
|---|---|
| Mongoose schema validation (types, enums, min/max, required) | Present |
| Unique indexes (email, wallet, orderId, batchId, rating order+rater) | Present |
| Password hashing | bcrypt, 10 rounds |
| JWT | HS256 via `jsonwebtoken`; `JWT_SECRET` from env; 7-day default |
| Helmet security headers | Present (`server.js:33`) |
| Rate limiting | 100 req/15 min production, 2000 dev (`server.js:41-49`) |
| CORS | **Fully open** (`cors()` with no origin allow-list) |
| NoSQL-injection sanitization | **Absent** — no `express-mongo-sanitize`; `express-validator` is declared but not used |
| XSS sanitization / CSRF | **Absent** |
| Request body limit | 20 MB JSON/urlencoded |
| KYC documents | Stored as base64 in MongoDB (`User.farmerProfile.licenseDocument.fileData`, `idProofDocument`, seller documents) — **no field-level encryption** |
| Secrets | `.env` is gitignored/untracked; live Atlas credentials exist on disk; docs contain a `mongodb+srv` hostname |
| Error leakage | Development returns the raw error object (`server.js:87`) |
| Client token storage | JWT in `localStorage` (`AuthContext.js:18,58,79`) → XSS theft risk |

### 9.5 Contract security findings (from the audit)

- **High:** shared custodial signing key for all batch writes; missing ownership/assignment checks in `updateStatus`/`recordQuality`/`confirmDelivery`; Farmer transfer deadlock; mock fallback fabricates successful on-chain writes.
- **Medium:** mocked IPFS; mocked product anchoring; no Sepolia evidence; disputes impossible after `confirmDelivery` (only from `Locked`); single-step owner transfer; centralized owner key.
- **Low:** unbounded arrays/strings (`statusUpdates`, `batchIds`, order IDs); `transferOwnership` emits no event; empty dispute reason allowed.
- **Positive:** escrow uses `nonReentrant` and checks-effects-interactions; escrow state transitions are enforced; 11 contract + 12 integration tests pass.

---

## 10. Research-paper TBD summary table

Legend: **Complete** = evidence exists; **Complete (caveat)** = usable with a qualifier; **Remove** = claim is not supported; **Reword** = a nearby truthful claim is supported.

| # | TBD item / claim | Current evidence | Can be completed? | Action |
|---|---|---|---|---|
| 1 | Node.js version | v22.18.0 | **Complete** | Insert v22.18.0 |
| 2 | npm version | 10.9.3 | **Complete** | Insert 10.9.3 |
| 3 | Hardhat version | 2.29.1 installed; `^2.19.4` declared | **Complete (caveat)** | State “Hardhat 2.29.1 (declared ^2.19.4)” |
| 4 | MongoDB version | 7.0.24 test binary; Atlas version unknown | **Complete (caveat)** | State “MongoDB 7.0.24 (test); production Atlas version NOT AVAILABLE” |
| 5 | ethers.js version | 6.17.0 | **Complete** | Insert 6.17.0 |
| 6 | Solidity compiler version | 0.8.20, optimizer runs 200 | **Complete** | Insert 0.8.20 |
| 7 | React version | 18.3.1 | **Complete** | Insert 18.3.1 |
| 8 | Contract names | SupplyChain, MarketplaceEscrow | **Complete** | Insert both |
| 9 | Contract addresses | localhost addresses recorded | **Complete (caveat)** | Label as “localhost Hardhat, chainId 31337”; do not present as live/Sepolia |
| 10 | Deployment network | localhost 31337 only | **Complete (caveat)** | State localhost; **remove Sepolia deployment claim** |
| 11 | Deployment transaction hashes | Recovered from `hardhat-node.log` | **Complete (caveat)** | Use the two deploy hashes; note they are historical localhost records |
| 12 | Operation transaction hashes | Ephemeral audit-run hashes + historical test-batch hash | **Complete (caveat)** | Cite only with “ephemeral localhost run” caveat; do not imply Sepolia |
| 13 | Contract state transitions | Escrow 6 states; SupplyChain role/ownership actions | **Complete** | Use §2.4–2.5; **remove `Created`/`Funded` escrow states** |
| 14 | Hash function (keccak256 vs SHA-256) | keccak256 (`ethers.id`, `ethers.keccak256`), HMAC-SHA256 (Razorpay), bcrypt | **Complete** | State both and their distinct purposes |
| 15 | On-chain/IPFS content hashing | Not implemented; IPFS mocked | **Remove** | Remove claims of on-chain SHA-256/IPFS content hashes |
| 16 | Reputation `alpha` / `beta` values | **Not found anywhere** | **Remove** | Remove alpha/beta/Bayesian claims, or implement and re-measure |
| 17 | Reputation calculation | Arithmetic mean of 1–5 ratings, off-chain | **Reword** | Replace with `R = (Σ score_i)/n`, 2 decimals, 0 if n=0 |
| 18 | Escrow states | None, Locked, Delivered, Released, Disputed, Refunded | **Complete** | Use these six; remove Created/Funded |
| 19 | Escrow workflow | Function/actor/transition table | **Complete** | Use §5.2 |
| 20 | API endpoint list | 68 routes across 12 groups | **Complete** | Use §6 |
| 21 | Functional testing evidence | 11 contract + 12 integration passing | **Complete (caveat)** | State “23 automated tests”; note SupplyChain/backend-unit/frontend tests absent |
| 22 | Gas benchmarks | Measured on local Hardhat | **Complete (caveat)** | Label “Hardhat, chainId 31337”; Sepolia gas NOT AVAILABLE |
| 23 | Throughput | 379.146 tx/s local | **Complete (caveat)** | Label in-process automine; not production/Sepolia |
| 24 | Latency | 2.021–5.008 ms local | **Complete (caveat)** | Label local; Sepolia latency **NOT AVAILABLE** |
| 25 | Transaction success rate | 117/118 (99.15%) incl. deliberate failure; 117/117 otherwise | **Complete (caveat)** | Explain the deliberate probe |
| 26 | Scan-to-Repay | Only QR traceability scan; no repayment | **Remove / Reword** | Rename to “QR-based traceability verification”; remove repayment |
| 27 | Loan repayment | No code | **Remove** | Remove entirely |
| 28 | Investor financing | No code | **Remove** | Remove entirely |
| 29 | MetaMask authentication | No signature verification | **Remove / Reword** | State “MetaMask used for transaction signing, not authentication” |
| 30 | Wallet ownership proof | Not implemented | **Remove** | Do not claim wallet-based identity/authentication |
| 31 | IPFS storage | Mocked random `Qm...` strings | **Remove** | Remove “IPFS storage” claim; say “IPFS integration mocked/disabled” |
| 32 | Product on-chain anchoring | `isMock: true`, empty tx hash | **Remove** | Remove claim that products are anchored on-chain |
| 33 | SupplyChain test coverage | 0 tests | **Remove** | Remove “SupplyChain tested” claim |
| 34 | CI pipeline | None | **Remove** | Do not claim CI/CD automation |
| 35 | Access control | JWT + roles + on-chain modifiers | **Complete (caveat)** | Describe gaps (shared key, missing ownership checks) |
| 36 | MongoDB protections | Helmet, rate limit, Mongoose validation, bcrypt; no sanitize/CORS allow-list/CSRF | **Complete (caveat)** | Report accurately, including absences |
| 37 | Decentralization claim | Single owner, single shared write key, off-chain DB authority | **Reword** | Describe as “permissioned prototype with centralized signing”, not decentralized |
| 38 | Blockchain immutability of product data | Products not on-chain | **Remove** | Remove; only batch/quality/escrow records touch the chain |
| 39 | Sepolia performance/latency | No live tx | **Remove** | State NOT AVAILABLE; use local measurements only |
| 40 | Production readiness | Localhost, mocked IPFS, mock tx fallback | **Reword** | Describe as “local prototype / TRL-x”, not production-deployed |

### Claims that must be removed (short list)

1. Alpha/beta or Bayesian reputation model.
2. Scan-to-Repay and any loan-repayment functionality.
3. Investor-financing module.
4. Real IPFS storage (currently mocked).
5. On-chain product anchoring (`isMock: true`).
6. Sepolia/testnet deployment, addresses, tx hashes, gas, and latency.
7. MetaMask-based authentication / wallet ownership proof.
8. SupplyChain contract test coverage.
9. CI/CD automation.
10. “Created”/“Funded” escrow states.
11. Any claim that batch data is content-hashed on-chain.
12. Any claim of full decentralization (single owner + shared custodial key).

### Values that can be filled immediately

Node `22.18.0`; npm `10.9.3`; Hardhat `2.29.1`; ethers `6.17.0`; Solidity `0.8.20` (optimizer 200); React `18.3.1`; MongoDB test `7.0.24`; 68 API routes; 11 contract + 12 integration tests; escrow gas `createOrder 229,094 / 211,994`, `releasePayment 54,147`, `refund 54,201`, `resolveDispute 54,616`; local throughput `379.146 tx/s`; local latency `2.021–5.008 ms`; success `117/118`.
