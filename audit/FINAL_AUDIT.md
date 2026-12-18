# AgriChain Final Evidence Audit

Audit date: 2026-11-14

Scope: verify the values and claims used in the research paper against the repository at HEAD.

Provenance:

- Installed versions read from hoisted workspace `node_modules` with `node -p "require('./node_modules/<pkg>/package.json').version"`.
- Gas, transaction hashes, block numbers, latency, and throughput from `audit/gas-results.json` produced by `blockchain/scripts/audit-measure.js`.
- Contract tests from `audit/contract-tests.txt` (11 passing, `blockchain/test/MarketplaceEscrow.test.js` only).
- Integration tests from `audit/integration-tests.txt` (12/12, `backend/tests/integration/escrow.e2e.js`).
- Static analysis from `audit/solhint.txt` (0 errors, 57 warnings).
- Line numbers are exact at HEAD.
- No Sepolia transaction was sent. Sepolia values are `NOT AVAILABLE`.

## 1. Software versions

| Component | Installed / measured | Declared at |
|---|---|---|
| Node.js | v22.18.0 | `package.json:38` (`>=16`) |
| npm | 10.9.3 | `package.json:39` (`>=8`) |
| Hardhat | 2.29.1 | `blockchain/package.json:26` (`^2.19.4`) |
| Solidity | 0.8.20 | `blockchain/hardhat.config.js:7` |
| Optimizer | enabled, runs 200 | `blockchain/hardhat.config.js:9-12` |
| ethers | 6.17.0 | `backend/package.json:24`, `frontend/package.json:12` (`^6.9.2`) |
| React | 18.3.1 | `frontend/package.json:6` (`^18.2.0`) |
| react-dom | 18.3.1 | `frontend/package.json:7` |
| react-scripts | 5.0.1 | `frontend/package.json:9` |
| react-router-dom | 6.30.6 | `frontend/package.json:8` |
| axios | 1.20.0 | `frontend/package.json:13` |
| chart.js | 4.5.1 | `frontend/package.json:14` (`^4.4.1`) |
| react-chartjs-2 | 5.3.1 | `frontend/package.json:15` (`^5.2.0`) |
| framer-motion | 10.18.0 | `frontend/package.json:10` |
| lucide-react | 0.303.0 | `frontend/package.json:11` |
| qr-scanner | 1.4.2 | `frontend/package.json:17` |
| web-vitals | 3.5.2 | `frontend/package.json:18` |
| Express | 4.22.3 | `backend/package.json:25` (`^4.18.2`) |
| Mongoose | 8.24.5 | `backend/package.json:31` (`^8.0.3`) |
| MongoDB driver | 6.20.0 | transitive via Mongoose |
| MongoDB server | 7.0.24 | test binary used by mongodb-memory-server |
| mongodb-memory-server | 10.4.3 | `backend/package.json:39` |
| bcryptjs | 2.4.3 | `backend/package.json:21` |
| jsonwebtoken | 9.0.3 | `backend/package.json:30` (`^9.0.2`) |
| helmet | 7.2.0 | `backend/package.json:28` |
| cors | 2.8.6 | `backend/package.json:22` |
| express-rate-limit | 7.5.1 | `backend/package.json:26` |
| morgan | 1.12.1 | `backend/package.json:32` |
| multer | 1.4.5-lts.2 | `backend/package.json:33` |
| qrcode | 1.5.4 | `backend/package.json:34` |
| razorpay | 2.9.8 | `backend/package.json:35` |
| ipfs-http-client | 60.0.1 | `backend/package.json:29`; disabled at `backend/services/ipfsService.js:1-2` |
| express-validator | 7.3.2 | `backend/package.json:27` |
| dotenv | 16.6.1 | `backend/package.json:23` |
| @openzeppelin/contracts | 5.6.1 | `blockchain/package.json:29` (`^5.0.1`) |
| @nomicfoundation/hardhat-toolbox | 4.0.0 | `blockchain/package.json:25` |
| Jest | 29.7.0 | `backend/package.json:38` |
| chai | 4.5.0 | Hardhat toolbox |
| mocha | 11.8.0 | Hardhat toolbox |

## 2. Hash function

- Contracts compute no hashes. `SupplyChain.sol` and `MarketplaceEscrow.sol` store strings only.
- Indexed dynamic event parameters (`string indexed batchId/orderId`) become keccak256 topics at the EVM level.
- Demo wallet derivation: `ethers.keccak256(ethers.toUtf8Bytes(...))` at `backend/scripts/seedDemoData.js:37`.
- Escrow order-id matching: `ethers.id(String(orderId))` = UTF-8 keccak256 at `backend/services/escrowService.js:105`; explanation at `:86-92`.
- Razorpay signature: HMAC-SHA256 at `backend/controllers/batchController.js:1553-1556`; comparison at `:1558`.
- Passwords: bcrypt, 10 salt rounds, `backend/models/User.js:196-197`; compare at `:203`.
- IPFS "hashes" are random mocked `Qm...` strings, not CIDs: `backend/services/ipfsService.js:29,46`.
- No SHA-256 content hashing, Merkle tree, or on-chain content hash exists.

## 3. Backend API endpoints: 68

Mounted under `/api` at `backend/server.js:52-62`.

| Method | Path | Source |
|---|---|---|
| POST | `/api/auth/register` | `backend/routes/authRoutes.js:7` |
| POST | `/api/auth/login` | `backend/routes/authRoutes.js:8` |
| GET | `/api/auth/me` | `backend/routes/authRoutes.js:11` |
| GET | `/api/user` | `backend/routes/userRoutes.js:7` |
| GET | `/api/user/role/:role` | `backend/routes/userRoutes.js:10` |
| GET | `/api/user/profile` | `backend/routes/userRoutes.js:13` |
| GET | `/api/user/wallet/:address` | `backend/routes/userRoutes.js:16` |
| PUT | `/api/user/profile` | `backend/routes/userRoutes.js:19` |
| POST | `/api/batch/create` | `backend/routes/batchRoutes.js:8` |
| POST | `/api/batch/transfer` | `backend/routes/batchRoutes.js:16` |
| POST | `/api/batch/assign-transport` | `backend/routes/batchRoutes.js:24` |
| GET | `/api/batch/transport/my` | `backend/routes/batchRoutes.js:32` |
| POST | `/api/batch/quality` | `backend/routes/batchRoutes.js:40` |
| PATCH | `/api/batch/sales` | `backend/routes/batchRoutes.js:48` |
| POST | `/api/batch/transport/status` | `backend/routes/batchRoutes.js:56` |
| POST | `/api/batch/transport/location` | `backend/routes/batchRoutes.js:64` |
| POST | `/api/batch/transport/deliver` | `backend/routes/batchRoutes.js:72` |
| POST | `/api/batch/retailer/decision` | `backend/routes/batchRoutes.js:80` |
| POST | `/api/batch/payment/order` | `backend/routes/batchRoutes.js:88` |
| POST | `/api/batch/payment/verify` | `backend/routes/batchRoutes.js:96` |
| GET | `/api/batch/payment/history` | `backend/routes/batchRoutes.js:104` |
| GET | `/api/batch/marketplace` | `backend/routes/batchRoutes.js:107` |
| GET | `/api/batch/:id/tracking` | `backend/routes/batchRoutes.js:110` |
| GET | `/api/batch/my/batches` | `backend/routes/batchRoutes.js:113` |
| GET | `/api/batch/all` | `backend/routes/batchRoutes.js:116` |
| GET | `/api/batch/:id` | `backend/routes/batchRoutes.js:119` |
| GET | `/api/product` | `backend/routes/productRoutes.js:8` |
| GET | `/api/product/mine` | `backend/routes/productRoutes.js:11` |
| GET | `/api/product/:id/qr` | `backend/routes/productRoutes.js:14` |
| GET | `/api/product/:id` | `backend/routes/productRoutes.js:17` |
| POST | `/api/product` | `backend/routes/productRoutes.js:20` |
| PUT | `/api/product/:id` | `backend/routes/productRoutes.js:21` |
| PATCH | `/api/product/:id/stock` | `backend/routes/productRoutes.js:22` |
| DELETE | `/api/product/:id` | `backend/routes/productRoutes.js:23` |
| POST | `/api/seller/verification` | `backend/routes/sellerRoutes.js:7` |
| GET | `/api/seller/verification` | `backend/routes/sellerRoutes.js:8` |
| POST | `/api/order` | `backend/routes/orderRoutes.js:7` |
| GET | `/api/order/mine` | `backend/routes/orderRoutes.js:8` |
| GET | `/api/order/:id` | `backend/routes/orderRoutes.js:9` |
| PATCH | `/api/order/:id/status` | `backend/routes/orderRoutes.js:10` |
| POST | `/api/order/:id/confirm-delivery` | `backend/routes/orderRoutes.js:11` |
| POST | `/api/order/:id/resolve-dispute` | `backend/routes/orderRoutes.js:12` |
| POST | `/api/order/:id/cancel` | `backend/routes/orderRoutes.js:13` |
| POST | `/api/shipment/order/:orderId` | `backend/routes/shipmentRoutes.js:7` |
| GET | `/api/shipment/order/:orderId` | `backend/routes/shipmentRoutes.js:8` |
| PATCH | `/api/shipment/:id/status` | `backend/routes/shipmentRoutes.js:9` |
| POST | `/api/shipment/:id/tracking` | `backend/routes/shipmentRoutes.js:10` |
| PATCH | `/api/shipment/:id/carrier` | `backend/routes/shipmentRoutes.js:11` |
| GET | `/api/payment/escrow/config` | `backend/routes/paymentRoutes.js:6` |
| POST | `/api/payment/order/:orderId/initiate` | `backend/routes/paymentRoutes.js:7` |
| POST | `/api/payment/order/:orderId/lock` | `backend/routes/paymentRoutes.js:8` |
| POST | `/api/payment/order/:orderId/release` | `backend/routes/paymentRoutes.js:9` |
| GET | `/api/payment/order/:orderId` | `backend/routes/paymentRoutes.js:10` |
| GET | `/api/admin/sellers` | `backend/routes/adminRoutes.js:7` |
| PATCH | `/api/admin/sellers/:sellerId/verify` | `backend/routes/adminRoutes.js:8` |
| GET | `/api/admin/disputes` | `backend/routes/adminRoutes.js:9` |
| GET | `/api/admin/orders` | `backend/routes/adminRoutes.js:10` |
| GET | `/api/admin/stats` | `backend/routes/adminRoutes.js:11` |
| POST | `/api/rating` | `backend/routes/ratingRoutes.js:6` |
| GET | `/api/rating/product/:productId` | `backend/routes/ratingRoutes.js:7` |
| GET | `/api/rating/seller/:sellerId` | `backend/routes/ratingRoutes.js:8` |
| GET | `/api/blockchain/verify/:batchId` | `backend/routes/blockchainRoutes.js:7` |
| GET | `/api/blockchain/transaction/:txHash` | `backend/routes/blockchainRoutes.js:8` |
| GET | `/api/blockchain/network` | `backend/routes/blockchainRoutes.js:9` |
| GET | `/api/blockchain/batch/:batchId` | `backend/routes/blockchainRoutes.js:12` |
| GET | `/api/blockchain/batches` | `backend/routes/blockchainRoutes.js:13` |
| POST | `/api/blockchain/verify-multiple` | `backend/routes/blockchainRoutes.js:14` |
| GET | `/api/health` | `backend/server.js:65` |

Public blockchain routes: 3 (`blockchainRoutes.js:7-9`). Protected: 3 (`:12-14`).

## 4. Reputation formula and weights

The implemented formula is an unweighted arithmetic mean. No alpha/beta, Bayesian prior, time decay, or purchase-value weighting exists.

- Product stored rating: `avg = (1/n) * sum(score_i)` via Mongo `$avg` at `backend/controllers/ratingController.js:7-10`; rounded to 2 decimals at `:15`; `ratingCount = n` at `:15`; recomputed only for buyer ratings at `:63-65`.
- Product list response: arithmetic mean over the latest 100 ratings, newest first, at `:84-91`; 2 decimals at `:96`.
- Seller reputation: arithmetic mean over the latest 100 ratings where `ratee = sellerId` at `:112-119`; 2 decimals at `:124`.
- Weights: every rating has weight 1.
- Score is an integer 1..5 (`:33`).
- One rating per order per rater (`backend/models/Rating.js:42`).
- Allowed only after `Delivered`, `Delivery Confirmed`, `Payment Released`, or `Completed` (`ratingController.js:41`).
- Only buyer/seller participants may rate (`:45-49`).
- No on-chain reputation storage.

## 5. Smart contract events

`SupplyChain.sol`:

| Event | Lines |
|---|---|
| `BatchCreated` | `:54-59` |
| `BatchTransferred` | `:61-67` |
| `QualityRecorded` | `:69-74` |
| `RoleAssigned` | `:76-80` |
| `StatusUpdated` | `:82-88` |
| `BatchDelivered` | `:90-95` |
| `TransporterAssigned` | `:97-102` |

`MarketplaceEscrow.sol`:

| Event | Lines |
|---|---|
| `OrderCreated` | `:30-36` |
| `DeliveryConfirmed` | `:37` |
| `PaymentReleased` | `:38` |
| `OrderDisputed` | `:39` |
| `OrderRefunded` | `:40` |
| `DisputeResolved` | `:41-47` |

Total: 13 events.

No `Created`, `Funded`, `PaymentLocked`, or `OwnershipTransferred` event exists. `transferOwnership` emits nothing (`MarketplaceEscrow.sol:211-214`).

The backend does not subscribe to events. No `contract.on(...)` or `addListener(...)` exists in application code. `escrowService` parses receipts and verifies specific events at `backend/services/escrowService.js:122-135,137-173,175-204,209-230,235-271`.

`BatchDelivered` is emitted only by `confirmDelivery` (`SupplyChain.sol:348`), but the backend delivery controller calls `updateBatchStatus('Delivered')` instead (`backend/controllers/batchController.js:1287`). In practice the app emits `StatusUpdated`, not `BatchDelivered`.

## 6. On-chain vs off-chain functionality

### On-chain: SupplyChain

| Function | Lines | On-chain data / rule |
|---|---|---|
| `assignRole` | `:156-162` | `userRoles[address]`; `onlyOwner`; only deploy/audit scripts call it (`blockchain/scripts/deploy.js:104-113`) |
| `getRole` | `:169-171` | Read role |
| `createBatch` | `:180-201` | Stores `batchId`, `farmer`, `currentOwner`, `ipfsHash`, `statusUpdates[]`, timestamps, `exists`; `onlyFarmer` |
| `transferBatch` | `:209-228` | Changes `currentOwner`, appends `statusUpdates`, `batchHistory`; caller must be Distributor/Transport/Retailer and current owner |
| `assignTransporter` | `:235-256` | Stores `TransportAssignment`; only current-owner Distributor |
| `recordQuality` | `:263-288` | Stores `QualityRecord`; role check only, no ownership check |
| `updateStatus` | `:296-323` | Appends `statusUpdates`; role check only, no ownership check |
| `confirmDelivery` | `:330-349` | Appends delivery message and emits `BatchDelivered`; Transport only; not called by backend |
| Getters | `:364-469` | `getBatch`, `getBatchHistory`, `getQualityRecords`, `getTransportAssignment`, `getAllBatchIds`, `getBatchCount`, `batchExistsCheck` |

### On-chain: MarketplaceEscrow

| Function | Lines | On-chain data / rule |
|---|---|---|
| `createOrder` | `:68-87` | Stores buyer, seller, `msg.value`, status `Locked`; emits `OrderCreated` |
| `confirmDelivery` | `:92-101` | Buyer only; `Locked` to `Delivered`; emits `DeliveryConfirmed` |
| `releasePayment` | `:106-118` | Buyer or owner; `Delivered` to `Released`; transfers ETH; emits `PaymentReleased` |
| `raiseDispute` | `:123-132` | Buyer only; `Locked` to `Disputed`; emits `OrderDisputed` |
| `refund` | `:137-149` | Owner only; `Disputed` to `Refunded`; transfers ETH; emits `OrderRefunded` |
| `resolveDispute` | `:160-179` | Owner only; `Disputed` to `Released`/`Refunded`; transfers ETH; emits `DisputeResolved` |
| `getOrder` | `:181-205` | Read order |
| `getOrderCount` | `:207-209` | Read count |
| `transferOwnership` | `:211-214` | Owner only; no event |

### Off-chain only

| Domain | Evidence |
|---|---|
| Users, passwords, KYC, roles | `backend/models/User.js:19-35,44-75`; bcrypt `:191-199` |
| Batch metadata/status/payments/GPS/proofs | `backend/models/Batch.js:5-362` |
| Orders/status history/escrow refs/disputes | `backend/models/Order.js:3-160` |
| Payments | `backend/models/Payment.js:6-82` |
| Ratings | `backend/models/Rating.js:3-42` |
| Products/images | `backend/models/Product.js:8-101` |
| Shipments/GPS/timeline/evidence | `backend/models/Shipment.js:3-79` |
| QR generation and URL | `backend/services/qrService.js:54-76`; `batchController.js:138-144` |
| IPFS upload/retrieval | Mocked at `backend/services/ipfsService.js:12-19,26-36,43-53,60-69` |
| Product blockchain anchor | Fake: `txHash: ''`, `isMock: true` at `backend/controllers/productController.js:98-104` |

Write behavior:

- SupplyChain writes are conditional on `process.env.<PRIVATE_KEY>` and `process.env.CONTRACT_ADDRESS`: create `batchController.js:125-130`; transfer `:270-275`; assign transporter `:441-445`; quality `:596-600`; status `:1139-1144`; delivery `:1286-1291`.
- Otherwise the app writes a fake `dev-mock-*` transaction hash: `:123,268,439,594,1137,1284`.
- SupplyChain signing uses backend env private keys, not the logged-in user's wallet: `blockchainService.js:84-90`.
- Escrow signing is client-side via MetaMask; the backend only verifies receipts/events: `escrowService.js:5-9`.
- `mockTransaction()` returns `success: true` with a random fake hash/block/gas: `blockchainService.js:489-501`.
- Farmer cannot transfer a batch on-chain because `createBatch` requires Farmer (`SupplyChain.sol:183`) but `transferBatch` excludes Farmer (`:116-125`).
- `raiseDispute` only works while status is `Locked` (`MarketplaceEscrow.sol:126`), so it cannot be raised after `confirmDelivery` or `releasePayment`.

## 7. Sepolia deployment evidence

Verdict: `NOT AVAILABLE`.

- Sepolia config only: `blockchain/hardhat.config.js:19-23`; RPC at `:20`; private key at `:21`; chainId `11155111` at `:22`.
- Etherscan API key config at `:36-38`; no verification performed.
- No `*sepolia*` deployment file exists.
- Committed deployment artifacts are localhost:
  - `blockchain/deployment.json:2-7`: address `0x5FbDB2315678afecb367f032d93F642f64180aa3`, network `localhost`, chainId `31337`, deployer `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`, timestamp `2026-10-09T04:16:51.034Z`, block `1`.
  - `blockchain/escrow-deployment.json:2-6`: address `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707`, network `localhost`, chainId `31337`, same deployer, timestamp `2026-10-09T15:12:44.237Z`.
  - Neither JSON contains a transaction hash.
- Runtime defaults:
  - `blockchainService.js:25-27` falls back to `https://sepolia.infura.io/v3/YOUR_INFURA_KEY` (placeholder).
  - `escrowService.js:24-27` falls back to `http://127.0.0.1:8545`.
- Only known on-chain activity is local Hardhat:
  - SupplyChain deploy tx `0xe3b21d4e3d33b654bfbe72ef919a5bb63209a92e88884231324790c4ea8475e1`, block `1`, gas `2,397,030`, `hardhat-node.log:100`.
  - `createBatch` tx `0x40a8a52d1f652b8f930b8e8697bf87bf20c8119c0829192d7742e0f885e6440f`, block `6`, gas `319,107`, `hardhat-node.log:205`.
  - Escrow deploy tx `0x34f8dbc28961e4139fe43f4f70a658071bb41bf595da2c671f4a5232eb9a5dcd`, block `7`, gas `1,297,185`, `hardhat-node.log:269`.
- No Sepolia address, transaction hash, block number, receipt, or verified contract exists.
- `SETUP.md:27` states IPFS is mocked. `SETUP.md:261` states testnet is optional and not used.

## 8. Completed batch records suitable for screenshots

No database dump is committed. These are seeder definitions in `backend/scripts/seedDemoData.js`; they exist in MongoDB only after running the seeder.

| Record | Exact fields | Lines |
|---|---|---|
| `DEMO-BATCH-005` | Mango (Alphonso), 3 tons, INR 90,000, farmer `ramesh.patil`, owner `ganesh.yadav` (Transport), status `Delivered`, location Mumbai, delivery proof recipient `Mohammed Imran` | `:264-289`; status `:272`; proof `:277-283`; history `:284-288` |
| `DEMO-BATCH-006` | Turmeric, 4 tons, INR 120,000, farmer `lakshmi.reddy`, owner `priya.sharma` (Retailer), status `Completed`, `paid: true` | `:291-315`; status `:299`; `paid` `:302`; payments `:303-307`; quality `:308`; history `:309-313` |

`DEMO-BATCH-006` payment history:

- Farmer: INR 120,000, by `arjun.mehta` (Distributor), to `lakshmi.reddy` (Farmer), `2026-09-10T10:00:00Z` (`:304`).
- Transport: INR 18,000, by `arjun.mehta` (Distributor), to `ganesh.yadav` (Transport), `2026-09-11T10:00:00Z` (`:305`).
- Distributor: INR 120,000, by `priya.sharma` (Retailer), to `arjun.mehta` (Distributor), `2026-09-12T10:00:00Z` (`:306`).

Caveats:

- Seeder writes MongoDB only; no blockchain transaction and no private keys: `seedDemoData.js:12-14`.
- Batch blockchain hashes are mock values `demo-mock-tx-*`: `:13-14`.
- Run command documented at `:17-18`.
- `DEMO-BATCH-004` is only `Accepted by Retailer` (`:246-262`), not completed.
- UI batch URL is `/batch/:batchId` (`backend/services/qrService.js:60`). These records are not on-chain proof.

## 9. Authentication and authorization workflow

1. Registration: public route `authRoutes.js:7`; controller `authController.js:9-72`.
   - Allowed self-registration roles: `Farmer, Distributor, Transport, Retailer, Consumer, Seller` (`:15`).
   - `Admin` rejected (`:16-21`).
   - Email/wallet uniqueness check (`:24-33`).
   - Wallet self-declared and lowercased (`:40`); no signature proof.
   - Password hashed with bcrypt, 10 rounds (`User.js:191-199`).
   - JWT issued at `authController.js:47`.
2. Login: public route `authRoutes.js:8`; controller `authController.js:79-145`.
   - bcrypt compare at `:102`.
   - Active-account check at `:111-117`.
   - JWT issued at `:120`.
3. JWT: `middleware/auth.js`.
   - Payload `{ id }`, secret `JWT_SECRET`, expiry `JWT_EXPIRE || '7d'` (`:8-12`).
   - `Authorization: Bearer <token>` extraction (`:31-36`).
   - Verification (`:46`).
   - User reload and active check (`:49-57`).
   - `req.user` attached (`:59`).
4. Role gate: `middleware/roles.js:5-23`; missing user rejected `:7-12`; role not allowed `:14-19`.
5. Verified seller gate: `middleware/roles.js:29-52`; role `Seller` required `:37-42`; `verificationStatus === 'Verified'` required `:44-49`.
6. Admin provisioning: `backend/scripts/createAdmin.js:17-48`; requires `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_WALLET`; promotes or creates role `Admin` at `:33-46`.
7. DB roles vs chain roles:
   - DB role enum `User.js:31-35`.
   - Chain role enum `SupplyChain.sol:13`.
   - `assignRole` is `onlyOwner` (`:156-162`); owner is deployer (`:144-147`).
   - No backend code calls `assignRole`; only deploy/audit scripts (`blockchain/scripts/deploy.js:104-113`, `blockchain/scripts/audit-measure.js:90-93`).
   - No DB-to-chain role synchronization.
8. Frontend token storage: JWT in `localStorage` at `frontend/src/context/AuthContext.js:18`; attached at `:26`; saved at `:58,79`; removed at `:94-96`.
9. MetaMask is not authentication:
   - No nonce, `personal_sign`, `signMessage`, or `verifyMessage` in backend code.
   - Wallet address is only a profile field.
   - Escrow transactions are signed client-side; backend verifies receipts/events (`escrowService.js:5-9,111-173`).
   - SupplyChain writes use backend env private keys (`blockchainService.js:84-90`).
10. No refresh/revocation/2FA:
    - No refresh endpoint; `authRoutes.js` has only register/login/me (`:7,8,11`).
    - No token revocation; JWT valid until 7-day expiry.
    - No email verification, password reset, or 2FA routes.

## 10. Unsupported or inaccurate claims

> Line references in this section point to the **pre-correction** documents that were audited. The corrected documents now state the verified behavior; see sections 1-9 for current evidence.

### Deployment and infrastructure

- Sepolia deployed/verified/integrated: `PROJECT_REPORT.md:54,103,142,331-332,356-358,700,1168,1173,1604,1635,1664`; `README.md:9,63,84,354-371`; `FEATURE_LIST.md:53,443`; `BLOCKCHAIN_INTEGRATION_SUMMARY.md:136,178,309,413`; `DEPLOYMENT.md:123,160-167,297`; `TESTING.md:383,402`. Evidence: localhost only.
- Infura connection: `PROJECT_REPORT.md:700,1098,1173`; `README.md:84,247`; `DEPLOYMENT.md:123,441,455`. Evidence: placeholder/fallback only.
- Pinata/IPFS: `PROJECT_REPORT.md:51,57,80,158,178,217,250,383,638,644,723,1074,1111,1160,1247,1607,1670`; `FEATURE_LIST.md:7,72-77,146,193,231,476,486`; `README.md:69,97,125,273-275,289`; `DEPLOYMENT.md:58,76-77,126,481`; `BLOCKCHAIN_INTEGRATION_SUMMARY.md:195`. Evidence: mocked/disabled.
- Etherscan links/verification: `PROJECT_REPORT.md:258,680,858,904,911,918,1006,1099`; `README.md:67,89`; `FEATURE_LIST.md:198,294,325`; `BLOCKCHAIN_INTEGRATION_SUMMARY.md:73,96,136,259,309`; `DEPLOYMENT.md:167,177,297`. Evidence: URL generation only.
- Ethereum Mainnet configured: `FEATURE_LIST.md:444`; `README.md:90,568`. Evidence: no mainnet network.
- AWS/Docker/nginx/PM2/GitHub Actions: `PROJECT_REPORT.md:1131-1135`; `TESTING.md:509`. Evidence: no files.
- MongoDB Atlas production deployment: `PROJECT_REPORT.md:331,1106`. Evidence: no deployment proof.
- Google Maps SDK: `PROJECT_REPORT.md:1126`; `FEATURE_LIST.md:304`. Evidence: no dependency.
- CDN ready: `FEATURE_LIST.md:456`. Evidence: no config.

### Data integrity and features

- Immutable on-chain records for all transactions: `PROJECT_REPORT.md:51,75,89,1631`; `README.md:59`. Evidence: most data off-chain; mock fallback.
- Event listening / `ethers.Contract.on()`: `PROJECT_REPORT.md:1005`; `FEATURE_LIST.md:55`; `README.md:86`. Evidence: no listeners.
- CSV export: `PROJECT_REPORT.md:666`. Evidence: absent.
- Real-time GPS: `PROJECT_REPORT.md:1040,1042,1698`; `README.md:68`. Evidence: manual POST only.
- Caching strategy: `FEATURE_LIST.md:455`. Evidence: no cache layer.
- Token refresh: `FEATURE_LIST.md:48`. Evidence: no endpoint.
- `getUserRole(address)`: `FEATURE_LIST.md:31`. Actual: `getRole` (`SupplyChain.sol:169`).
- `assignRole` "Admin only": `FEATURE_LIST.md:39`. Actual: `onlyOwner` (`:156`).
- `/api/batch/my-batches`: `FEATURE_LIST.md:99`; `ARCHITECTURE.md:291`. Actual: `/api/batch/my/batches` (`batchRoutes.js:113`).
- `/api/user/all`: `FEATURE_LIST.md:117`; `ARCHITECTURE.md:309`. Evidence: absent.
- "6 public blockchain endpoints": `FEATURE_LIST.md:106,470`. Actual: 3 public (`blockchainRoutes.js:7-9`), 3 protected (`:12-14`).
- `BatchTransferred` signature: `FEATURE_LIST.md:17-23`. Actual includes `updateMsg` (`SupplyChain.sol:61-67`).
- "25+ API endpoints": `PROJECT_REPORT.md:58,154,1645,1656,1666`; `FEATURE_LIST.md:86,469`. Actual: 68.
- "25+ API tests": `PROJECT_REPORT.md:1430,1656`. Evidence: absent.
- "9 smart contract tests": `PROJECT_REPORT.md:1295,1655`. Actual: 11, only escrow.
- "SupplyChain Contract Tests": `PROJECT_REPORT.md:1377`. Evidence: absent.
- Backend/frontend tests: `PROJECT_REPORT.md:1298,1305`; `FEATURE_LIST.md:405-408`. Evidence: absent.
- "18/18 end-to-end": `PROJECT_REPORT.md:1499,1673`. Actual: `scripts/run-payment-flow-test.ps1` defines 18 steps, but no passing run artifact exists; verified automated result is 12/12 integration.
- "Payment flow test script": `PROJECT_REPORT.md:1338`. Evidence: script exists (`scripts/run-payment-flow-test.ps1`); not executed during audit, so 18/18 is unverified.
- "All systems tested and verified for production": `PROJECT_REPORT.md:1985`. Evidence: no.
- "Production ready": `PROJECT_REPORT.md:1979`; `README.md:3`; `FEATURE_LIST.md:506`; `BLOCKCHAIN_INTEGRATION_SUMMARY.md:400`. Evidence: no.
- "All features implemented" / "Public verification system live": `FEATURE_LIST.md:499,501`. Evidence: no.

### Versions and tooling

- React 18.2: `PROJECT_REPORT.md:1141`. Actual: 18.3.1.
- Chart.js 3.x: `PROJECT_REPORT.md:1124`. Actual: 4.5.1.
- Hardhat 2.17+: `PROJECT_REPORT.md:1094`. Actual: 2.29.1.
- OpenZeppelin 4.9+: `PROJECT_REPORT.md:1097`. Actual: 5.6.1.
- Mongoose 7.x+: `PROJECT_REPORT.md:1107`. Actual: 8.24.5.
- bcrypt 12 rounds: `PROJECT_REPORT.md:277,1241`. Actual: 10.
- `react-router-private-route`: `PROJECT_REPORT.md:1208`. Evidence: absent.
- `@openzeppelin/hardhat-upgrades`: `PROJECT_REPORT.md:1265`. Evidence: absent.
- Custom errors: `PROJECT_REPORT.md:1270`. Evidence: `require` strings.
- "No known vulnerabilities": `PROJECT_REPORT.md:151`. Evidence: no audit; 57 solhint warnings.

### Security, performance, and operations

- Sensitive data encrypted at rest: `PROJECT_REPORT.md:279`. Evidence: no field encryption.
- HTTPS enforced: `PROJECT_REPORT.md:280`; `ARCHITECTURE.md:376`. Evidence: no TLS code.
- SQL injection/XSS prevented: `PROJECT_REPORT.md:282`; `ARCHITECTURE.md:405`; `FEATURE_LIST.md:127-128`. Evidence: MongoDB; no sanitizers.
- Rate limiting 100/15 min: `PROJECT_REPORT.md:283`. Actual: 100 prod / 2000 dev.
- 99.5% uptime / 99.8% API uptime: `PROJECT_REPORT.md:286,1431`. Evidence: no monitoring.
- Daily backups: `PROJECT_REPORT.md:288`. Evidence: absent.
- Microservices/horizontal scaling: `PROJECT_REPORT.md:292`. Evidence: monolith.
- Database sharding: `PROJECT_REPORT.md:293,1697`. Evidence: absent.
- 10,000 batches/day: `PROJECT_REPORT.md:295,1589`. Evidence: no load test.
- API <500 ms / 150-300 ms: `PROJECT_REPORT.md:271,1425,1675`. Evidence: no API benchmark.
- 1000+ concurrent users: `PROJECT_REPORT.md:274`. Evidence: no load test.
- WCAG 2.1 AA: `PROJECT_REPORT.md:302`; `FEATURE_LIST.md:389`. Evidence: no audit.
- Audit log exports: `PROJECT_REPORT.md:308`. Evidence: absent.
- Sepolia confirmation 8-15 s: `PROJECT_REPORT.md:1568`. Evidence: `NOT AVAILABLE`.
- Gas price 15 Gwei: `PROJECT_REPORT.md:1572`. Evidence: not measured.
- Frontend bundle 3.2 MB: `PROJECT_REPORT.md:1597`. Evidence: not measured.
- Node process 180 MB: `PROJECT_REPORT.md:1596`. Evidence: not measured.
- Blockchain tx hashes in MongoDB: `PROJECT_REPORT.md:1613`. Evidence: only when configured; otherwise `dev-mock-*`.

## 11. Evidence that contradicts the report

- `SETUP.md:27`: IPFS is currently mocked in `backend/services/ipfsService.js`.
- `SETUP.md:261`: testnet is optional, not used here.
- `README.md:565`: for production, ensure thorough testing and audit.
- `audit/contract-tests.txt`: 11 passing, only MarketplaceEscrow.
- `audit/integration-tests.txt`: 12/12, Jest integration only.
- `audit/solhint.txt`: 0 errors, 57 warnings.
