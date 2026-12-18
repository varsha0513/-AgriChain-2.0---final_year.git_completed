# AgriChain 2.0 Complete Source Audit

**Audit date:** 2026-12-04  
**Repository root:** `C:\Users\varsh\Downloads\AgriChain A Blockchain-Enabled Agricultural`  
**Audit type:** static source audit, read-only  
**Network scope:** local Hardhat (`chainId 31337`) only  
**Report file:** `audit/AGRICHAIN_2_COMPLETE_AUDIT.md`

---

## Status Legend

| Status | Meaning |
|---|---|
| FULLY IMPLEMENTED | Complete code path exists and is exercised by existing automated test evidence. |
| IMPLEMENTED BUT UNVERIFIED | Code path exists, but no automated test or end-to-end evidence covers it. |
| PARTIALLY IMPLEMENTED | Real logic exists, but key parts are mocked, incomplete, or have material workflow gaps. |
| MOCKED | Core behavior is simulated rather than real. |
| BROKEN | A concrete defect prevents the intended workflow from working. |
| NOT IMPLEMENTED | No route, controller, model, contract method, or UI implementation exists. |

Line numbers are from the repository state inspected for this audit. They may shift after future edits.

---

## 1. Executive Verdict

AgriChain 2.0 is currently a **local prototype**, not a complete four-module product and not production-ready.

| Claimed module | Actual status | Verdict |
|---|---|---|
| Agricultural Marketplace | Seller verification, products, orders, shipments, escrow, disputes, ratings exist; escrow is tested | **PARTIALLY IMPLEMENTED** |
| Blockchain Crop Supply Chain | Batch records, QR, GPS, statuses exist; on-chain role/transfer workflow is broken; IPFS and most chain writes are mocked | **PARTIALLY IMPLEMENTED / MOCK-HEAVY** |
| Blockchain Microloan and Farmer Credit | No loan, credit, investor, funding, disbursement, repayment, or automatic-repayment implementation | **NOT IMPLEMENTED** |
| Consumer QR Verification and Sustainability | QR scan and batch journey exist; blockchain authenticity is partial/misleading; carbon and sustainability grading do not exist | **PARTIALLY IMPLEMENTED / MISSING** |

### Strongest area

Marketplace escrow is the strongest part of the project:

- `MarketplaceEscrow.sol` implements real ETH escrow, delivery confirmation, release, dispute, refund, and owner resolution.
- Frontend signs escrow transactions through MetaMask.
- Backend verifies receipts and expected events instead of accepting a transaction hash blindly.
- Existing evidence includes 11 contract tests and 12 escrow integration tests.

### Most serious blockers

1. **SupplyChain ownership transfer is broken for the intended farmer-to-distributor flow.**
2. **Transporter assignment is effectively unreachable on-chain in the normal flow.**
3. **Batch blockchain writes frequently fall back to fabricated `dev-mock-*` hashes while still being stored and displayed as blockchain records.**
4. **Microloan, credit, investor, automatic repayment, carbon, and sustainability modules do not exist.**
5. **Voice search does not exist.**
6. **IPFS is disabled and mocked.**
7. **No persistent blockchain event indexer or listener exists.**
8. **No frontend tests, no SupplyChain tests, no backend unit/API suite, and no CI.**
9. **Frontend contains broken links, unconditional “verified” badges, and fabricated transaction-hash UI data.**

### Test evidence caveat

This audit did **not** re-run the test suites. Existing test files and recorded artifacts were inspected. Presence of a test file is not proof that the current working tree passes. The report therefore marks untested code paths as `IMPLEMENTED BUT UNVERIFIED`.

---

## 2. Scope, Method, and Evidence Limitations

### Inspected

- Backend routes, controllers, models, services, middleware, scripts, tests, and environment examples.
- Solidity contracts, deployment scripts, Hardhat config, contract tests, and deployment artifacts.
- Frontend routes, pages, components, contexts, API client, and blockchain utilities.
- Repository-wide searches for loan, credit, investor, repayment, carbon, sustainability, voice, IPFS, GPS, event indexing, tests, and CI.
- Existing audit/test artifacts only as secondary corroboration.

### Not performed

- No application code was modified.
- No dependencies were installed.
- No database was reset or seeded.
- No contracts were redeployed.
- No existing files were deleted.
- No credentials or private keys were printed.
- Test suites were not executed during this audit.

### Evidence limitation

The repository contains real test code for escrow, but this audit cannot claim the current working tree passes those tests. Runtime claims are limited to what existing test files and recorded artifacts demonstrate.

---

## 3. Architecture Overview

### Runtime components

| Layer | Technology | Main entry points |
|---|---|---|
| Frontend | React 18, React Router, Tailwind, ethers, axios | `frontend/src/App.js`, `frontend/src/services/api.js` |
| Backend | Node.js, Express, Mongoose, JWT, ethers | `backend/server.js`, `backend/routes/*.js` |
| Database | MongoDB | `backend/models/*.js` |
| Smart contracts | Solidity 0.8.20, Hardhat, OpenZeppelin | `blockchain/contracts/SupplyChain.sol`, `blockchain/contracts/MarketplaceEscrow.sol` |
| Wallet | MetaMask | `frontend/src/context/BlockchainContext.js`, `frontend/src/utils/escrow.js` |
| Local chain | Hardhat node | `blockchain/hardhat.config.js` |

### Data ownership

| Data | Source of truth | On-chain? |
|---|---|---|
| Users, passwords, roles, profiles | MongoDB | No |
| Seller verification | MongoDB | No |
| Products | MongoDB | No; product “blockchain” metadata is mocked |
| Orders | MongoDB | Escrow order status also exists on-chain |
| Payments | MongoDB plus receipt evidence | Escrow lock/release is on-chain when MetaMask flow is used |
| Batches | MongoDB | Optional on-chain writes; often mock hashes |
| Batch GPS | MongoDB | No |
| Shipments | MongoDB | No |
| Ratings/reputation | MongoDB | No |
| Disputes | MongoDB plus escrow receipt evidence | Marketplace disputes are on-chain |
| QR payload | MongoDB/API-generated | QR itself is not proof of authenticity |

### Batch versus escrow distinction

- **SupplyChain batch writes** are signed by backend environment keys through `backend/services/blockchainService.js`.
- **Marketplace escrow writes** are signed client-side by the buyer/admin MetaMask wallet through `frontend/src/utils/escrow.js`.
- These are separate flows. `MarketplaceEscrow` has **no batch ID field** and no linkage to `SupplyChain`.

### Role dashboards

Routes verified from `frontend/src/App.js`:

| Route | Role |
|---|---|
| `/dashboard/farmer` | Farmer |
| `/dashboard/distributor` | Distributor |
| `/dashboard/transport` | Transport |
| `/dashboard/retailer` | Retailer |
| `/dashboard/consumer` | Consumer |
| `/dashboard/seller` | Seller |
| `/dashboard/admin` | Admin |

### API surface

- `backend/server.js:52-62` mounts 11 routers.
- The project exposes 68 backend endpoints, including auth, batch, user, blockchain, product, seller, order, shipment, payment, admin, rating, and health.
- The feature tables below cite the relevant routes rather than repeating every route in one block.

---

## 4. Module 1: Agricultural Marketplace

### 4.1 Feature status

| Feature | Status | Evidence | Layer/data |
|---|---|---|---|
| Seller registration and profile | IMPLEMENTED BUT UNVERIFIED | `backend/controllers/authController.js:register:9-72`; `backend/models/User.js` seller profile fields | MongoDB |
| Seller verification submission | IMPLEMENTED BUT UNVERIFIED | `POST /api/seller/verification`; `backend/controllers/sellerController.js:submitVerification:34-132`; `backend/routes/sellerRoutes.js:7` | MongoDB |
| Seller verification review | IMPLEMENTED BUT UNVERIFIED | `PATCH /api/admin/sellers/:sellerId/verify`; `backend/controllers/adminController.js:reviewSeller:36-84`; `backend/routes/adminRoutes.js:8` | MongoDB |
| Verified-seller gate | IMPLEMENTED BUT UNVERIFIED | `backend/middleware/roles.js:requireVerifiedSeller:29-52` | Backend |
| Product listing/create | IMPLEMENTED BUT UNVERIFIED | `POST /api/product`; `backend/controllers/productController.js:createProduct:68-118`; `backend/routes/productRoutes.js:20` | MongoDB |
| Product browse/filter/sort/pagination | IMPLEMENTED BUT UNVERIFIED | `GET /api/product`; `productController.js:getProducts:125-192`; `productRoutes.js:8` | MongoDB |
| Text search | IMPLEMENTED BUT UNVERIFIED | `productController.js:142-148`; `batchController.js:776-787`; `frontend/src/pages/Marketplace.js:81-147` | MongoDB |
| Voice search | NOT IMPLEMENTED | No `SpeechRecognition`, `webkitSpeechRecognition`, microphone, transcription, or voice dependency found | None |
| Product details | IMPLEMENTED BUT UNVERIFIED | `GET /api/product/:id`; `productController.js:getProductById:199-216`; `frontend/src/pages/ProductDetails.js` | MongoDB |
| Product QR | PARTIALLY IMPLEMENTED | `GET /api/product/:id/qr`; `productController.js:getProductQR:362-394`; QR is metadata-only; response explicitly warns QR alone is not proof | API/MongoDB |
| Product approval workflow | NOT IMPLEMENTED | `models/Product.js:71-74` has `isApproved`, but no admin approve/reject product route | MongoDB field only |
| Product blockchain anchor | MOCKED | `productController.js:98-104` writes empty tx hash and `isMock: true`; uses `ESCROW_CONTRACT_ADDRESS` incorrectly | MongoDB mock |
| Place order | FULLY IMPLEMENTED (core) | `POST /api/order`; `backend/controllers/orderController.js:createOrder:43-134`; tested via `backend/tests/integration/escrow.e2e.js:88-98` | MongoDB |
| Atomic stock reservation | FULLY IMPLEMENTED | `orderController.js:74-82` uses atomic `findOneAndUpdate` | MongoDB |
| My orders | IMPLEMENTED BUT UNVERIFIED | `GET /api/order/mine`; `orderController.js:getMyOrders:141-161`; `orderRoutes.js:8` | MongoDB |
| Order details | FULLY IMPLEMENTED (tested) | `GET /api/order/:id`; `orderController.js:getOrderById:168-188`; access check `canViewOrder:20-30` | MongoDB |
| Order status update | PARTIALLY IMPLEMENTED | `PATCH /api/order/:id/status`; `orderController.js:updateOrderStatus:195-240`; forward-only seller transitions tested | MongoDB |
| Buyer delivery confirmation | FULLY IMPLEMENTED (tested) | `POST /api/order/:id/confirm-delivery`; `orderController.js:confirmDelivery:247-344`; tested in escrow scenarios A/B | MongoDB + on-chain verification |
| Order cancellation | IMPLEMENTED BUT UNVERIFIED | `POST /api/order/:id/cancel`; `orderController.js:cancelOrder:498-531` | MongoDB |
| Shipment creation/carrier assignment | IMPLEMENTED BUT UNVERIFIED | `POST /api/shipment/order/:orderId`; `backend/controllers/shipmentController.js:createShipment:26-98` | MongoDB |
| Shipment status | IMPLEMENTED BUT UNVERIFIED | `PATCH /api/shipment/:id/status`; `shipmentController.js:updateStatus:132-182` | MongoDB |
| Shipment GPS tracking | IMPLEMENTED BUT UNVERIFIED | `POST /api/shipment/:id/tracking`; `shipmentController.js:addTracking:189-220`; lat/lng validated | MongoDB |
| Escrow configuration | FULLY IMPLEMENTED (tested) | `GET /api/payment/escrow/config`; `backend/controllers/paymentController.js:getEscrowConfig:262-291`; tested | On-chain config |
| Escrow initiate | FULLY IMPLEMENTED (tested) | `POST /api/payment/order/:orderId/initiate`; `paymentController.js:initiatePayment:18-85` | API/on-chain params |
| Escrow lock | FULLY IMPLEMENTED (tested) | `POST /api/payment/order/:orderId/lock`; `paymentController.js:lockPayment:92-175`; verifies `OrderCreated` | On-chain + MongoDB |
| Escrow release | FULLY IMPLEMENTED (tested) | `POST /api/payment/order/:orderId/release`; `paymentController.js:releasePayment:182-255`; verifies `PaymentReleased` | On-chain + MongoDB |
| Dispute raise | FULLY IMPLEMENTED (tested) | Buyer path in `orderController.js:266-311`; requires valid `OrderDisputed` receipt | On-chain + MongoDB |
| Dispute resolution | FULLY IMPLEMENTED (tested) | `POST /api/order/:id/resolve-dispute`; `orderController.js:resolveDispute:354-491`; `DisputeResolutionPanel.js:64-103` | On-chain + MongoDB |
| Ratings | IMPLEMENTED BUT UNVERIFIED | `POST /api/rating`; `backend/controllers/ratingController.js:createRating:25-75`; unique order/rater | MongoDB |
| Seller/product rating average | PARTIALLY IMPLEMENTED | `ratingController.js:listSellerRatings:110-131`; arithmetic mean only | MongoDB |
| Real reputation/credit score | NOT IMPLEMENTED | No persisted reputation model or score route; comment only | None |

### 4.2 Marketplace bugs and gaps

| ID | Severity | Issue | Evidence | Impact |
|---|---|---|---|---|
| MKT-01 | High | `/my-orders` navigation points to a route that does not exist; actual route is `/orders` | `frontend/src/pages/Marketplace.js:136`; `frontend/src/pages/OrderDetails.js:397`; `frontend/src/App.js:58` | Broken navigation |
| MKT-02 | Medium | Order-level `notes` is passed but not in the Order schema | `orderController.js:108`; `backend/models/Order.js:18-170` | Notes silently dropped |
| MKT-03 | Medium | Order status route allows Transport, controller rejects Transport | `backend/routes/orderRoutes.js:10`; `orderController.js:203-207` | Route/controller contract mismatch |
| MKT-04 | Medium | Admin can bypass forward-only order transitions | `orderController.js:updateOrderStatus:195-240` | Invalid status changes |
| MKT-05 | Medium | Product “blockchain” anchor is fake and references escrow contract | `productController.js:98-104` | Misleading metadata |
| MKT-06 | Medium | No product approval workflow despite `isApproved` field | `models/Product.js:71-74` | Unreviewed products can be listed |
| MKT-07 | Low | `GET /api/batch/all` exposes all batches to Seller/Consumer/Admin | `batchController.js:705-735` | Over-exposure across roles |
| MKT-08 | Low | Public batch detail exposes farmer email/phone | `batchController.js:getBatch:645-698` | PII exposure |

### 4.3 Marketplace reusable components

- `backend/models/Order.js`, `Payment.js`, `Product.js`, `Rating.js`, `Shipment.js`
- `backend/controllers/orderController.js`, `paymentController.js`, `shipmentController.js`, `ratingController.js`
- `backend/services/escrowService.js`
- `blockchain/contracts/MarketplaceEscrow.sol`
- `frontend/src/pages/Checkout.js`, `OrderDetails.js`, `MyOrders.js`, `DisputeResolutionPanel.js`
- `frontend/src/utils/escrow.js`
- `frontend/src/components/PaymentCheckoutModal.jsx`, `BlockchainBadge.jsx`

---

## 5. Module 2: Blockchain Crop Supply Chain

### 5.1 Feature status

| Feature | Status | Evidence | Layer/data |
|---|---|---|---|
| Batch registration | PARTIALLY IMPLEMENTED | `POST /api/batch/create`; `backend/controllers/batchController.js:createBatch:89-202`; DB batch + QR real | MongoDB; chain optional |
| Batch QR generation | IMPLEMENTED BUT UNVERIFIED | `backend/services/qrService.js`; `batchController.js:138-144`; `frontend/src/pages/QRScan.js` | API/QR |
| IPFS batch metadata | MOCKED | `backend/services/ipfsService.js:1-2,12-18,26-53`; returns random `Qm...` | Mock |
| On-chain batch creation | PARTIALLY IMPLEMENTED / MOCKED | `blockchainService.createBatch`; gated by `FARMER_PRIVATE_KEY` + `CONTRACT_ADDRESS` at `batchController.js:125-136`; mock fallback at `:123` | On-chain when configured; mock otherwise |
| Batch ownership transfer | BROKEN on-chain; PARTIAL off-chain | `SupplyChain.sol:209-228` requires caller to be current owner and Distributor/Transport/Retailer; `createBatch` makes Farmer owner at `:183-190` | Contract conflict |
| Batch transfer through API | PARTIALLY IMPLEMENTED / MOCKED fallback | `POST /api/batch/transfer`; `batchController.js:transferBatch:209-337`; `dev-mock-transfer-*` at `:268` | MongoDB primary |
| Distributor acceptance | PARTIALLY IMPLEMENTED | Distributor dashboard transfer flow; `frontend/src/pages/Dashboard/DistributorDashboard.js`; API transfer path above | MongoDB |
| Transporter assignment | BROKEN on-chain / PARTIAL off-chain | `SupplyChain.sol:235-256` requires Distributor + current owner; unreachable in normal flow; backend `batchController.js:assignTransport:344-525` | Contract + MongoDB |
| Transport dashboard batches | IMPLEMENTED BUT UNVERIFIED | `GET /api/batch/transport/my`; `batchController.js:getMyTransportBatches:532-561` | MongoDB |
| Quality inspection | PARTIALLY IMPLEMENTED / MOCKED | `POST /api/batch/quality`; `batchController.js:recordQuality:568-638`; mock IPFS and mock chain at `:583-607` | MongoDB |
| Quantity sold | IMPLEMENTED BUT UNVERIFIED | `PATCH /api/batch/sales`; `batchController.js:updateQuantitySold:851-921` | MongoDB |
| Live transport GPS | IMPLEMENTED off-chain | `POST /api/batch/transport/location`; `batchController.js:updateTransportLocation:928-983`; frontend geolocation in `TransportDashboard.js:203-296` | MongoDB |
| Transport status update | PARTIALLY IMPLEMENTED / MOCKED | `POST /api/batch/transport/status`; `batchController.js:1093-1217`; mock fallback at `:1137` | MongoDB |
| Delivery confirmation | PARTIALLY IMPLEMENTED / MOCKED | `POST /api/batch/transport/deliver`; `batchController.js:confirmDelivery:1224-1355`; uses `updateStatus` not contract `confirmDelivery` at `:1286-1292` | MongoDB |
| Delivery proof | MOCKED IPFS | `batchController.js:1265-1280`; mock IPFS | Mock |
| Retailer accept/reject | PARTIALLY IMPLEMENTED | `POST /api/batch/retailer/decision`; `batchController.js:retailerDecision:1021-1086` | MongoDB |
| Farmer stage payment | PARTIALLY IMPLEMENTED / MOCKED | `POST /api/batch/payment/order`; `batchController.js:createPaymentOrder:1403-1510`; mock order fallback `:1469-1493` | Razorpay or mock |
| Payment verification | PARTIALLY IMPLEMENTED / MOCKED | `POST /api/batch/payment/verify`; `batchController.js:verifyPayment:1517-1621`; mock signature fallback | Razorpay or mock |
| Payment history | IMPLEMENTED BUT UNVERIFIED | `GET /api/batch/payment/history`; `batchController.js:getPaymentHistory:1628-1648` | MongoDB |
| Batch marketplace listing | IMPLEMENTED BUT UNVERIFIED | `GET /api/batch/marketplace`; `batchController.js:getMarketplaceBatches:768-844` | MongoDB |
| Public batch tracking | IMPLEMENTED BUT UNVERIFIED | `GET /api/batch/:id/tracking`; `batchController.js:getBatchTracking:1362-1396` | MongoDB |
| Batch detail | IMPLEMENTED BUT UNVERIFIED | `GET /api/batch/:id`; `batchController.js:getBatch:645-698` | MongoDB |
| Batch blockchain verification | PARTIALLY IMPLEMENTED | `GET /api/blockchain/verify/:batchId`; `backend/controllers/blockchainController.js:verifyBatch:8-85`; honest false when absent | Chain read |
| “All batches verified” listing | BROKEN / MISLEADING | `blockchainController.js:getAllBatches:204-241`; marks any batch with `statusHistory.blockchainHash` as `verified: true` at `:221` | MongoDB-derived |
| On-chain role sync | NOT IMPLEMENTED | Only deploy/audit scripts call `assignRole`; no backend call; DB roles include Seller/Admin absent from contract | None |
| Contract event indexing | NOT IMPLEMENTED | No `provider.on`, `contract.on`, `queryFilter`, `getLogs`, indexer, or worker; receipt checks only | None |

### 5.2 Why the SupplyChain transfer is broken

`SupplyChain.sol` stores exactly one role per address:

- `enum Role { None, Farmer, Distributor, Transport, Retailer, Consumer }` at `blockchain/contracts/SupplyChain.sol:13`
- `userRoles` mapping at `:41`
- `assignRole` at `:156-162`

`createBatch` requires `onlyFarmer` and sets `currentOwner = msg.sender` at `:180-201`.

`transferBatch` requires:

1. caller is the current owner, and
2. caller is Distributor, Transport, or Retailer.

Evidence: `SupplyChain.sol:209-228`.

A Farmer cannot satisfy both conditions because one address cannot simultaneously be Farmer and Distributor. The intended farmer-to-distributor handoff therefore reverts. `blockchain/scripts/audit-measure.js:109-125` explicitly probes the farmer transfer revert and works around it by reassigning the address role.

### 5.3 Why transporter assignment is unreachable

`assignTransporter` requires the caller to be the current owner and a Distributor:

- `SupplyChain.sol:235-256`
- `onlyDistributor` at `:106-140`
- caller ownership check at `:238-243`

Because batch transfer cannot make a Distributor the owner in the normal flow, this method cannot be reached normally.

### 5.4 On-chain versus MongoDB truth

| Action | What the app claims | Actual source of truth |
|---|---|---|
| Create batch | Blockchain recorded | MongoDB; on-chain optional, mock fallback |
| Transfer batch | Blockchain transfer | MongoDB; on-chain often reverts or is skipped |
| Assign transporter | Blockchain assignment | MongoDB; on-chain effectively unreachable |
| Quality record | Blockchain quality record | MongoDB; mock IPFS and mock chain fallback |
| Transport status | Blockchain status | MongoDB; mock chain fallback |
| Delivery | Blockchain delivery | MongoDB update via `updateStatus`; contract `confirmDelivery` unused |
| Farmer payment | Blockchain/escrow payment | Razorpay or mock; not SupplyChain-linked |
| QR authenticity | Blockchain proof | Only batch ID is compared in QR scan; IPFS hash/owner/status not compared |

### 5.5 SupplyChain reusable components

- `backend/models/Batch.js`
- `backend/controllers/batchController.js`
- `backend/services/blockchainService.js`
- `backend/services/qrService.js`
- `blockchain/contracts/SupplyChain.sol`
- `frontend/src/pages/Dashboard/FarmerDashboard.js`
- `frontend/src/pages/Dashboard/DistributorDashboard.js`
- `frontend/src/pages/Dashboard/TransportDashboard.js`
- `frontend/src/pages/Dashboard/RetailerDashboard.js`
- `frontend/src/components/DistributorBatchCard.jsx`
- `frontend/src/pages/QRScan.js`, `BatchDetails.js`

---

## 6. Module 3: Blockchain Microloan and Farmer Credit System

### 6.1 Verdict

**The module does not exist.** No loan, microloan, credit score, investor, funding, disbursement, repayment, crop-sale-linked repayment, or remaining-payment implementation was found.

### 6.2 Evidence

| Claimed feature | Status | Evidence |
|---|---|---|
| Reputation scoring | PARTIALLY IMPLEMENTED, but not a credit score | `ratingController.js:105-131` computes an arithmetic mean of product/seller ratings; no persisted score or model |
| Loan requests | NOT IMPLEMENTED | No model, route, controller, contract, or UI |
| Loan approval/underwriting | NOT IMPLEMENTED | No code |
| Investor dashboard | NOT IMPLEMENTED | No code |
| Investor funding | NOT IMPLEMENTED | No code |
| Loan disbursement | NOT IMPLEMENTED | No code |
| Automatic repayment from crop sale | NOT IMPLEMENTED | No code, scheduler, escrow split, or sale-linked logic |
| Remaining payment to farmer | NOT IMPLEMENTED | No code; only `quantityRemaining` exists for inventory at `batchController.js:910` |
| Loan ledger/accounting | NOT IMPLEMENTED | No model |
| On-chain lending contract | NOT IMPLEMENTED | Only `SupplyChain.sol` and `MarketplaceEscrow.sol` exist |
| Credit score storage | NOT IMPLEMENTED | No model field |
| Investor role | NOT IMPLEMENTED | User roles are Farmer, Distributor, Transport, Retailer, Consumer, Seller, Admin at `backend/models/User.js:31-35` |

### 6.3 Documentation-only evidence

References to loans/credit are future-work text, not implementation:

- `PROJECT_REPORT.md:1589-1592` future “Financial Services” and “Automated loan disbursement based on batch ratings.”
- `audit/RESEARCH_PAPER_DATA.md:385-389` explicitly states loan repayment is not implemented.
- The only “credit” strings in source are `CreditCard` icon imports in payment UI components.

### 6.4 Reusable components for a future microloan module

| Need | Reusable existing component | Reuse notes |
|---|---|---|
| Farmer identity/profile | `backend/models/User.js` `farmerProfile` | Add credit/loan references |
| Reputation inputs | `backend/models/Rating.js`, `ratingController.js` | Extend into a real score model; do not treat current average as credit score |
| Payment/escrow patterns | `Payment.js`, `MarketplaceEscrow.sol`, `escrowService.js` | Reuse event-verification pattern; add lending contract |
| Dashboard shell | `FarmerDashboard.js`, `AdminDashboard.js` | Add farmer loan status and admin underwriting views |
| Auth/RBAC | `middleware/auth.js`, `middleware/roles.js` | Add `Investor` role and permissions |
| Transaction UI | `OrderDetails.js`, `PaymentCheckoutModal.jsx`, `TransactionHashDisplay.jsx` | Reuse transaction status patterns |
| Charts | `Chart.js`/`react-chartjs-2` dependencies | Investor portfolio and repayment charts |
| Audit trail | `BlockchainTransaction.js` model | Currently unused; can become a real ledger/index |

---

## 7. Module 4: Consumer QR Verification and Sustainability

### 7.1 Feature status

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| QR scanning | IMPLEMENTED BUT UNVERIFIED | `frontend/src/pages/QRScan.js`; `qr-scanner` dependency | Manual batch-ID search also exists |
| Batch lookup after scan | IMPLEMENTED BUT UNVERIFIED | `QRScan.js:208-226`; backend `GET /api/batch/:id` | |
| Blockchain authenticity check | PARTIALLY IMPLEMENTED / MISLEADING | `QRScan.js:228-264` compares only batch ID | Does not compare IPFS hash, owner, status, or receipt |
| Product journey | IMPLEMENTED BUT UNVERIFIED | `frontend/src/pages/BatchDetails.js`; status history rendering | Depends on DB data |
| Detailed batch information | IMPLEMENTED BUT UNVERIFIED | `BatchDetails.js`; `ConsumerDashboard.js` | Some response-shape risk |
| Consumer dashboard | PARTIALLY IMPLEMENTED / MOCKED | `frontend/src/pages/Dashboard/ConsumerDashboard.js`; hardcoded badges at `:306,310,314` | Labels are not data-backed |
| “Verified on blockchain” display | MISLEADING | `ConsumerDashboard.js:408-431` checks only `batch.blockchainTxHash`; mock hashes are stored there | Mock hashes can appear verified |
| Carbon emission estimation | NOT IMPLEMENTED | No carbon/CO2/emission code, model, route, contract, dependency, or test | None |
| Sustainability grading | NOT IMPLEMENTED | No grade/score/ESG/footprint model or route | Hardcoded “Sustainable Practices” badge only |
| Sustainability on-chain data | NOT IMPLEMENTED | No contract field or event | None |

### 7.2 Reusable components for future sustainability module

- `backend/models/Batch.js` transport details and GPS arrays
- `backend/models/Shipment.js` GPS tracking and carrier data
- `backend/models/Product.js` category and farm metadata
- `frontend/src/pages/QRScan.js`, `BatchDetails.js`, `ConsumerDashboard.js`
- `backend/services/qrService.js`
- `backend/controllers/batchController.js:getBatchTracking:1362-1396`
- Chart dependencies for emissions reporting

---

## 8. Cross-Cutting Systems

### 8.1 Authentication, JWT, and RBAC

| Feature | Status | Evidence |
|---|---|---|
| Registration | IMPLEMENTED BUT UNVERIFIED | `POST /api/auth/register`; `authController.js:9-72`; `authRoutes.js:7` |
| Login | IMPLEMENTED BUT UNVERIFIED | `POST /api/auth/login`; `authController.js:79-145`; `authRoutes.js:8` |
| Current user | IMPLEMENTED BUT UNVERIFIED | `GET /api/auth/me`; `authController.js:152-181`; `authRoutes.js:11` |
| JWT issue/verify | IMPLEMENTED BUT UNVERIFIED | `middleware/auth.js:generateToken:8-12`, `verifyToken:19-21`, `protect:26-68` |
| Role gate | IMPLEMENTED BUT UNVERIFIED | `middleware/roles.js:authorize:5-23` |
| Verified seller gate | IMPLEMENTED BUT UNVERIFIED | `middleware/roles.js:requireVerifiedSeller:29-52` |
| Token refresh | NOT IMPLEMENTED | No refresh route |
| Token revocation | NOT IMPLEMENTED | JWT valid until expiry |
| Email verification | NOT IMPLEMENTED | No route |
| Password reset | NOT IMPLEMENTED | No route |
| 2FA | NOT IMPLEMENTED | No route |
| Wallet signature authentication | NOT IMPLEMENTED | Wallet is only a profile field; no nonce/signature verification |

### 8.2 Role-based dashboards

| Dashboard | Status | Evidence |
|---|---|---|
| Farmer | IMPLEMENTED BUT UNVERIFIED | `frontend/src/pages/Dashboard/FarmerDashboard.js` |
| Distributor | IMPLEMENTED BUT UNVERIFIED | `frontend/src/pages/Dashboard/DistributorDashboard.js` |
| Transport | PARTIALLY IMPLEMENTED / MOCKED | `TransportDashboard.js`; fabricated tx hash/block at `:2004,:2024`; “Verified & Immutable” at `:2046` |
| Retailer | IMPLEMENTED BUT UNVERIFIED | `RetailerDashboard.js` |
| Consumer | PARTIALLY IMPLEMENTED / MOCKED | Hardcoded sustainability badges |
| Seller | IMPLEMENTED BUT UNVERIFIED | `SellerDashboard.js` |
| Admin | IMPLEMENTED BUT UNVERIFIED | `AdminDashboard.js` |

### 8.3 Dispute resolution

- Contract: buyer dispute at `MarketplaceEscrow.sol:123-132`; owner refund at `:137-149`; owner resolution at `:160-179`.
- Backend: `orderController.js:confirmDelivery:247-344`; `resolveDispute:354-491`.
- Frontend: `DisputeResolutionPanel.js:64-103`.
- Tests: dispute/refund and seller-resolution scenarios in `backend/tests/integration/escrow.e2e.js:337-475`.
- Status: **FULLY IMPLEMENTED (tested)** for marketplace orders.

### 8.4 IPFS

- `backend/services/ipfsService.js:1-2` explicitly disables IPFS.
- `uploadFile` and `uploadJSON` return random mock `Qm...` hashes at `:26-53`.
- `getFile`/`getJSON` return dummy data at `:60-84`.
- Batch create/quality/delivery proof all use the mock service:
  - `batchController.js:120`
  - `batchController.js:583`
  - `batchController.js:1269`
- Status: **MOCKED**.

### 8.5 GPS

- Shipment GPS: `Shipment.js:40-43`; `shipmentController.js:addTracking:189-220`; route `shipmentRoutes.js:10`.
- Batch GPS: `Batch.js:309-312`; `batchController.js:updateTransportLocation:928-983`; tracking read `:1362-1396`.
- Frontend live geolocation: `TransportDashboard.js:203-296`, including `navigator.geolocation.watchPosition`.
- Status: **IMPLEMENTED off-chain in MongoDB**. It is not written on-chain.

### 8.6 Event indexing

- Contracts emit 13 events:
  - `SupplyChain.sol:54-100`: 7 events.
  - `MarketplaceEscrow.sol:30-45`: 6 events.
- Backend reads receipts on demand: `escrowService.js:_findEvent:122-135`, `verifyOrderCreated:137-173`, `verifyReleased:175-204`, `verifyDisputeRaised:209-230`, `verifyDisputeResolved:235-271`.
- Frontend queries `BatchCreated` on demand: `TransportDashboard.js:171-201`.
- `BlockchainTransaction` model exists at `backend/models/BlockchainTransaction.js:7-38` but is never used.
- No persistent listener, indexer, subgraph, worker, polling service, or event database.
- Status: **PARTIAL on-demand verification; NOT IMPLEMENTED persistent indexing**.

### 8.7 Data models

| Model | File | Key fields | Loan/credit/sustainability fields? |
|---|---|---|---|
| User | `backend/models/User.js` | name, email, password, wallet, role, farmer/distributor/seller profiles | None |
| Batch | `backend/models/Batch.js` | batchId, product, quantity, owner, IPFS hash, QR, chain hash, status, transport, payments, GPS, delivery proof | None |
| Order | `backend/models/Order.js` | orderId, buyer, seller, product, amount, shipping, escrow, shipment, delivery, dispute, blockchain | None |
| Payment | `backend/models/Payment.js` | order, payer/payee, amount, escrow refs, status, tx hashes, receipt, isMock | None |
| Product | `backend/models/Product.js` | productId, seller, category, price, stock, images, approval, rating, mock blockchain | None |
| Rating | `backend/models/Rating.js` | order, product, rater, ratee, score, comment | None |
| SellerVerification | `backend/models/SellerVerification.js` | business, GST, license, documents, status, reviewer | None |
| Shipment | `backend/models/Shipment.js` | order, carrier, status, vehicle, driver, GPS, timeline, evidence | None |
| BlockchainTransaction | `backend/models/BlockchainTransaction.js` | entity, action, tx hash, contract, chain, block, status, isMock, payload | Unused |

### 8.8 Frontend/backend disconnected or misleading functionality

| Item | Evidence | Impact |
|---|---|---|
| Broken `/my-orders` links | `Marketplace.js:136`; `OrderDetails.js:397` | Navigation failure |
| Unconditional “Blockchain Verified” badge | `DistributorBatchCard.jsx:458` | False verification claim |
| `BlockchainBadge` defaults verified to true | `BlockchainBadge.jsx:9` | Caller can render verified without checking |
| Fabricated transaction hash | `TransportDashboard.js:2004` | Fake blockchain evidence |
| Fabricated block number | `TransportDashboard.js:2024` | Fake blockchain evidence |
| “Verified & Immutable” hardcoded | `TransportDashboard.js:2046` | Misleading UI |
| Consumer hardcoded badges | `ConsumerDashboard.js:306,310,314` | Unsupported sustainability claims |
| StatusTimeline mismatch | `StatusTimeline.jsx:82-83` reads `batch.history`; app uses `statusHistory` | Timeline likely incomplete |
| Transport vehicle details only in localStorage | `TransportDashboard.js:2192-2193` | Data not persisted server-side |
| Product “verified on blockchain” from mock hash | `ConsumerDashboard.js:408-431`; `batchController.js:159` | Mock records presented as verified |

---

## 9. Bugs and Broken End-to-End Workflows

| ID | Severity | Bug / broken workflow | Evidence | Consequence |
|---|---|---|---|---|
| BUG-01 | Critical | Farmer cannot transfer batch to distributor on-chain | `SupplyChain.sol:183,209-228`; `audit-measure.js:109-125` | Core supply-chain handoff fails on-chain |
| BUG-02 | Critical | Transporter assignment unreachable on-chain | `SupplyChain.sol:235-256` | Transport step cannot be completed on-chain |
| BUG-03 | Critical | Backend uses one shared key for multiple on-chain roles | `batchController.js:125,270,441,596,1139,1286` | At least some role-gated calls must revert |
| BUG-04 | Critical | Chain failures silently become mock hashes | `batchController.js:123,268,439,594,1137,1284`; `blockchainService.js:489-501` | Mock data stored as if real |
| BUG-05 | High | Batch delivery does not call `confirmDelivery` | `batchController.js:1286-1292` | `BatchDelivered` event never emitted by app flow |
| BUG-06 | High | “All batches verified” uses DB hashes | `blockchainController.js:204-241`, especially `:221` | Mock hashes marked verified |
| BUG-07 | High | Consumer UI treats any `blockchainTxHash` as verified | `ConsumerDashboard.js:408-431` | False authenticity claim |
| BUG-08 | High | QR verification compares only batch ID | `QRScan.js:228-264` | Does not prove content authenticity |
| BUG-09 | High | Missing ownership/assignment checks in contract | `SupplyChain.sol:263-288,296-323,330-349` | Any authorized role can affect any batch |
| BUG-10 | High | Broken `/my-orders` route | `Marketplace.js:136`; `OrderDetails.js:397`; `App.js:58` | Buttons lead to NotFound |
| BUG-11 | Medium | Unconditional blockchain badge | `DistributorBatchCard.jsx:458`; `BlockchainBadge.jsx:9` | Misleading UI |
| BUG-12 | Medium | Fabricated tx hash/block in transport UI | `TransportDashboard.js:2004,2024,2046` | Fake blockchain evidence |
| BUG-13 | Medium | StatusTimeline uses wrong field | `StatusTimeline.jsx:82-83` | Incomplete timeline |
| BUG-14 | Medium | Order notes dropped | `orderController.js:108`; `Order.js` | Data loss |
| BUG-15 | Medium | Transport allowed by route, denied by controller | `orderRoutes.js:10`; `orderController.js:203-207` | Inconsistent API |
| BUG-16 | Medium | Admin can bypass order transition rules | `orderController.js:195-240` | Invalid state changes |
| BUG-17 | Medium | Batch GPS lacks coordinate validation and assignment checks | `batchController.js:928-983` | Invalid/spoofed GPS |
| BUG-18 | Medium | Any Transport can update any batch | `batchController.js:1093-1217,1224-1355` | Unauthorized workflow actions |
| BUG-19 | Medium | Any Retailer can accept/reject any batch | `batchController.js:1021-1086` | Unauthorized decisions |
| BUG-20 | Medium | Contract address source mismatch | `blockchainService.js:36-56`; `batchController.js:125` | Reads/writes may target different contracts |
| BUG-21 | Medium | Razorpay falls back to mock | `batchController.js:1469-1493,1550-1568` | Payments can appear completed without real payment |
| BUG-22 | Medium | Hardcoded payment split | `batchController.js:161-174` | Transport always 15%; distributor equals price |
| BUG-23 | Low | `BlockchainTransaction` model unused | `backend/models/BlockchainTransaction.js` | No durable transaction ledger |
| BUG-24 | Low | `GET /api/batch/all` over-exposes data | `batchController.js:705-735` | Role data leakage |
| BUG-25 | Low | Public batch detail exposes farmer PII | `batchController.js:645-698` | Privacy issue |

---

## 10. Security, Environment, and Dependency Risks

### 10.1 Security risks

| ID | Risk | Evidence | Impact | Priority |
|---|---|---|---|---|
| SEC-01 | Backend holds shared user/farmer private keys | `batchController.js:125,270,441,596,1139,1286`; `blockchainService.js:84-90` | On-chain identity not tied to authenticated user; key compromise affects all roles | Critical |
| SEC-02 | Silent mock fallback masks chain failures | `batchController.js:123,268,439,594,1137,1284` | False audit trail; production could accept unpaid/mock state | Critical |
| SEC-03 | Missing batch ownership/assignment checks | `SupplyChain.sol:263-349` | Unauthorized quality/status/delivery changes | High |
| SEC-04 | Misleading verification badges and DB-derived “verified” data | `blockchainController.js:221`; `ConsumerDashboard.js:408-431`; `DistributorBatchCard.jsx:458` | Users may trust mock data | High |
| SEC-05 | Centralized escrow owner/deployer | `MarketplaceEscrow.sol:59-61,211-214`; `deployEscrow.js:24-50` | Dispute outcome depends on one wallet; no operational transfer | High |
| SEC-06 | Public PII exposure in batch API | `batchController.js:645-698` | Farmer email/phone exposed | Medium |
| SEC-07 | JWT in localStorage, no revocation/refresh/2FA | `frontend/src/context/AuthContext.js:18`; `authRoutes.js` | Token theft and long-lived sessions | Medium |
| SEC-08 | No wallet signature authentication | Wallet only stored as profile field | Impersonation/linkage risk | Medium |
| SEC-09 | No HTTPS/TLS, encryption at rest, monitoring, backups | No implementation found | Production security gap | Medium |
| SEC-10 | Unbounded contract arrays/strings | `SupplyChain.sol:20,43,47`; `MarketplaceEscrow.sol:28` | Gas/storage griefing | Medium |
| SEC-11 | Escrow has no timeout/cancel | `MarketplaceEscrow.sol:92-179` | Funds can remain locked | Medium |
| SEC-12 | No CI/security scanning | `.github` has no workflows | Regressions/vulnerabilities undetected | Medium |
| SEC-13 | `.env` files present on disk with placeholder/stale values | Not printed by this audit | Accidental secret leakage/configuration drift | Medium |

### 10.2 Environment configuration

| Item | Status | Evidence |
|---|---|---|
| Backend `.env` exists | Present | `backend/.env`; not printed |
| Frontend `.env` exists | Present | `frontend/.env`; not printed |
| Blockchain `.env` exists | Present | `blockchain/.env`; not printed |
| `.env.example` files | Present | `backend/.env.example`, `frontend/.env.example`, `blockchain/.env.example` |
| Env files gitignored | Yes | Root and module `.gitignore` files |
| Local Hardhat network | Configured | `blockchain/hardhat.config.js:15-29` |
| Sepolia network | Configured but unverified | `hardhat.config.js:19-23`; no Sepolia artifact |
| Mumbai network | Obsolete/broken | `hardhat.config.js:24-28`; chain ID 80001 |
| Contract address source | Inconsistent | `blockchainService` reads deployment JSON; controllers use env |
| Docker/Compose | Absent | No Dockerfile/Compose found |
| CI | Absent | No workflow files found |

### 10.3 Dependency inventory

#### Backend

- `ethers` — blockchain interaction
- `mongoose` — MongoDB
- `jsonwebtoken`, `bcryptjs` — auth
- `express`, `cors`, `helmet`, `express-rate-limit`, `morgan` — API
- `express-validator` — validation
- `qrcode`, `multer` — QR/uploads
- `razorpay` — payment gateway
- `ipfs-http-client` — declared but disabled/unused
- `jest`, `mongodb-memory-server` — tests
- **Missing:** lending/credit, carbon/emissions, speech/voice, real event-indexer, mapping SDK

#### Frontend

- `react`, `react-router-dom`, `axios`, `ethers`
- `qr-scanner`, `react-qr-code`
- `chart.js`, `react-chartjs-2`
- `framer-motion`, `lucide-react`
- Tailwind tooling
- **Missing:** voice/speech library, IPFS client, carbon/emissions library, real map SDK

#### Blockchain

- `hardhat`, `@nomicfoundation/hardhat-toolbox`, `@openzeppelin/contracts`, `dotenv`
- **Missing:** lending/credit contracts, carbon/sustainability contracts, tests for `SupplyChain`

---

## 11. Testing and Deployment Readiness

### 11.1 Existing test evidence

| Suite | Evidence | Actual coverage |
|---|---|---|
| Contract tests | `blockchain/test/MarketplaceEscrow.test.js:22-156`; `audit/contract-tests.txt` | 11 escrow tests; no `SupplyChain` tests |
| Integration tests | `backend/tests/integration/escrow.e2e.js:268-807`; `audit/integration-tests.txt` | 12 escrow E2E tests; real local Hardhat + in-memory Mongo |
| Integration harness | `backend/tests/integration/harness.js:1-100` | Boots Hardhat, deploys escrow, starts backend |
| Integration Jest config | `backend/jest.integration.config.js:1-15` | Targets `*.e2e.js` |
| Frontend tests | None found | No component/E2E tests |
| Batch tests | None found | No tests for `/api/batch/*` |
| Auth tests | None direct | Login/RBAC not asserted |
| Loan/carbon/voice tests | None | Modules absent |

### 11.2 Test gaps

- No `SupplyChain` unit tests.
- No batch/supply-chain integration tests.
- No shipment tests.
- No rating/reputation tests.
- No seller verification/admin tests.
- No product search/QR tests.
- No frontend tests.
- No browser E2E.
- No CI.
- Backend `npm test` is `jest --watchAll` with no default config matching `*.e2e.js`; only `npm run test:integration` targets the escrow suite.
- Existing test artifacts were not regenerated during this audit.

### 11.3 Deployment readiness

| Area | Status | Notes |
|---|---|---|
| Local Hardhat deployment | Implemented | Contracts deployed locally; addresses in deployment JSON |
| Local role assignment | Implemented in deploy script | Only deploy/audit scripts assign roles |
| Local test batch | Implemented | `BATCH-TEST-001` created by deploy script |
| Sepolia | Configured but unverified | No deployment artifact |
| Testnet role assignment | Not implemented | Script gated to localhost/hardhat |
| Etherscan verification | Not implemented | Config only |
| Production deployment | Not implemented | No Docker, CI/CD, monitoring, backups |
| Escrow ownership transfer | Partial | Function exists; not operationalized |
| IPFS | Mocked | Not production-ready |
| Event indexing | Not implemented | No durable index |
| Load/security/accessibility testing | Not implemented | No evidence |

**Deployment verdict:** local demo only. Not ready for production or public testnet.

---

## 12. Reusable Components and Dependency-Based Implementation Roadmap

### 12.1 Reuse map

| New capability | Reuse | Add |
|---|---|---|
| Microloan module | `User.farmerProfile`, `Rating`, `Payment`, `MarketplaceEscrow` patterns, `escrowService`, `AdminDashboard`, `FarmerDashboard`, charts | New loan/credit/investor models, routes, controller, contract, UI, repayment service |
| Automatic repayment | `Payment`, escrow event verification, batch sale/payment records | Sale-linked repayment trigger and ledger |
| Carbon estimation | `Batch.transportDetails`, `Shipment.gpsTracking`, `Batch.statusHistory`, `Product.category` | Carbon factors, calculation service, fields, UI |
| Sustainability grading | `Batch`, `Product`, `ConsumerDashboard`, `BatchDetails`, `QRScan` | Grade/score model, API, badges driven by data |
| Voice search | Existing text-search query params in `productController.js` and `batchController.js`, `Marketplace.js` | Browser speech recognition and accessible fallback |
| Event indexer | `BlockchainTransaction` model, `escrowService` event parsing | Persistent listener/poller, indexed transaction records |
| Real IPFS | `ipfsService` interface, `Batch.ipfsHash`, `BatchDetails` gateway display | Real IPFS/Pinata client and error handling |
| SupplyChain fixes | `SupplyChain.sol`, `blockchainService`, `batchController` | Role model fix, per-user signing or relayer, fail-closed writes |

### 12.2 Roadmap priorities

#### Phase 0 — Stabilize the existing prototype (must happen first)

| ID | Task | Affected files | Required changes | Expected functionality | Acceptance criteria |
|---|---|---|---|---|---|
| P0-1 | Fix SupplyChain role/ownership transfer | `blockchain/contracts/SupplyChain.sol:13,156-162,180-228`; `blockchain/scripts/deploy.js:97-118`; `blockchain/test/` | Allow current owner to transfer regardless of role, or support multi-role/owner-transfer permission; validate recipient stage role | Farmer can create and transfer batch to Distributor; Distributor can own and transfer onward | Contract tests prove farmer-to-distributor transfer, wrong-role rejection, recipient validation |
| P0-2 | Make transporter assignment reachable and authorized | `SupplyChain.sol:235-256`; `blockchain/scripts/deploy.js`; tests | Permit legitimate distributor owner or add assigned-transporter flow; prevent duplicate assignment; enforce batch state | Distributor can assign a valid Transport to an owned batch | Tests prove assignment, duplicate rejection, wrong-role rejection |
| P0-3 | Remove mock chain fallback and align contract address | `backend/controllers/batchController.js:123-136,268-282,439-457,594-607,1137-1151,1284-1298`; `backend/services/blockchainService.js:36-56` | Fail closed when chain configured; use one address source; never store mock hash as real | Failed chain writes return errors and do not corrupt audit data | No `dev-mock-*` stored when chain is configured; address mismatch test passes |
| P0-4 | Add ownership/assignment checks to contract writes | `SupplyChain.sol:263-288,296-323,330-349` | Require current owner or assigned transporter; add delivered-state/duplicate guards | Unauthorized quality/status/delivery calls revert | Contract tests cover unauthorized role, non-owner, duplicate delivery |
| P0-5 | Make verification truthful | `backend/controllers/blockchainController.js:204-241`; `frontend/src/components/DistributorBatchCard.jsx:458`; `BlockchainBadge.jsx:9`; `ConsumerDashboard.js:408-431` | Verify receipts/events/hash/owner/status; remove unconditional badges; distinguish mock from real | UI only says verified when real on-chain evidence exists | Tests prove mock hash is not “verified”; UI code has no unconditional verified badge |
| P0-6 | Fix broken frontend workflows | `Marketplace.js:136`; `OrderDetails.js:397`; `StatusTimeline.jsx:82-83`; `TransportDashboard.js:2004-2046` | Change `/my-orders` to `/orders`; use `statusHistory`; remove fabricated tx/block data | Navigation and timeline work; no fake chain data | Manual/routing tests pass; no random hash/block generation remains |
| P0-7 | Fix environment and startup contract | `backend/.env.example`, `frontend/.env.example`, `blockchain/.env.example`, `backend/server.js`, `README.md` | Document local-only values; fail fast on missing required vars; remove stale Atlas/default JWT guidance | Local startup is reproducible without hidden overrides | Fresh local setup instructions verified; no secrets committed |
| P0-8 | Add baseline regression tests | `blockchain/test/`, `backend/tests/`, `package.json` | Add SupplyChain tests, batch API tests, auth tests, sender/receiver authorization tests | Critical workflows protected | Tests run non-interactively in CI-like command |

#### Phase 1 — Complete core modules 1 and 2

| ID | Task | Affected files | Required changes | Expected functionality | Acceptance criteria |
|---|---|---|---|---|---|
| P1-1 | Complete batch workflow end-to-end | `backend/controllers/batchController.js`; `blockchain/contracts/SupplyChain.sol`; dashboards | Wire create, transfer, assign transport, status, delivery to real contract methods; remove batch-only mock paths | Full farmer→distributor→transport→retailer flow works with real local chain | E2E test covers full flow with receipt checks |
| P1-2 | Implement real IPFS or explicit local storage | `backend/services/ipfsService.js`; `Batch.js`; `BatchDetails.js` | Replace random hashes with real pinning or local file store; handle failures | IPFS hashes resolve to real metadata | Upload/retrieve test passes; no random hash generation |
| P1-3 | Add persistent event indexer | `backend/models/BlockchainTransaction.js`; new worker/service; `server.js` | Index contract events into MongoDB; reconcile chain/DB | UI can show durable transaction history | Indexer catches events and survives restart |
| P1-4 | Harden shipment/GPS/batch authorization | `shipmentController.js`; `batchController.js`; `SupplyChain.sol` | Enforce assigned carrier/owner; validate GPS range; restrict batch actions | Only assigned actors can act | Negative authorization tests pass |
| P1-5 | Complete frontend/backend wiring | `frontend/src/pages/*`; `services/api.js`; `App.js` | Fix routes, response shapes, error/loading states, remove mock UI data | No broken links or fake chain indicators | UI smoke/E2E tests pass |

#### Phase 2 — Implement missing modules 3 and 4

| ID | Task | Affected files | Required changes | Expected functionality | Acceptance criteria |
|---|---|---|---|---|---|
| P2-1 | Add microloan domain model and API | New `backend/models/Loan.js`, `CreditScore.js`, `Investment.js`; new routes/controllers; `User.js` | Add farmer credit profile, loan request, approval, investor funding, ledger | Farmer can request loan; investor can fund; balances tracked | API tests cover request/fund/approve/disburse |
| P2-2 | Add lending smart contract | New `blockchain/contracts/Microloan.sol`; deploy scripts; tests | Implement funding, disbursement, repayment, default handling; access control | Real on-chain loan lifecycle on local Hardhat | Contract tests cover happy path and failure states |
| P2-3 | Implement automatic repayment | New `backend/services/repaymentService.js`; `Payment.js`; `Loan.js`; batch sale hooks | Detect crop sale/payment, split repayment, record remaining farmer payment | Sale proceeds automatically repay loan and pay remainder | Integration test covers sale→repayment→remainder |
| P2-4 | Add reputation/credit scoring | `ratingController.js`; new `CreditScore.js`; `Loan.js` | Combine repayment history, ratings, sales; persist score; expose API | Farmer has auditable credit score | Score calculation tests and API tests pass |
| P2-5 | Add carbon estimation | `Batch.js`; `Shipment.js`; new `services/carbonService.js`; API/UI | Add emission factors, distance/transport calculation, per-batch kg CO2e | Batch shows estimated emissions | Calculation unit tests and API tests pass |
| P2-6 | Add sustainability grading | New model/route; `ConsumerDashboard.js`; `BatchDetails.js`; `QRScan.js` | Grade from emissions, certifications, practices; data-driven badges | Consumer sees real grade, not hardcoded labels | UI reads API; no hardcoded sustainability badges |
| P2-7 | Add voice search | `frontend/src/pages/Marketplace.js`; existing search APIs | Use browser SpeechRecognition with text fallback; permission/error handling | User can search by voice | Browser/manual test and fallback test pass |
| P2-8 | Add investor dashboard | New frontend pages/routes; `App.js`; `AuthContext` | Investor role, portfolio, funding, repayment views | Investor can view and fund loans | Role-gated route and API tests pass |

#### Phase 3 — Optional production-level enhancements

| ID | Task | Acceptance criteria |
|---|---|---|
| P3-1 | Testnet deployment and verification | Sepolia artifacts, verified contracts, documented addresses |
| P3-2 | CI/CD pipeline | Lint, tests, contract tests, build, security scan on every push |
| P3-3 | Production security hardening | TLS, secrets manager, encryption at rest, rate limits, monitoring |
| P3-4 | Observability and backups | Metrics, logs, alerts, backup/restore test |
| P3-5 | Accessibility and performance | WCAG audit, load test, bundle/performance budget |
| P3-6 | Real payment gateway | Razorpay live/test keys, webhook verification, reconciliation |
| P3-7 | Multi-role/identity design | Wallet signature auth, role synchronization, key management |

#### Finance portal planning addendum

The microloan scope is now specified as a separate AgriChain Finance Portal for a `Financier` role, plus a farmer-facing Finance section in the existing farmer dashboard. Required planning coverage: protected `/finance` routes, loan requests, farmer credit profiles, explainable 0-100 credit scores, loan approval/funding/disbursement, repayment history, transaction ledger, portfolio analytics, and automatic splitting of verified crop-sale proceeds between repayment and the remaining farmer payment. The plan must preserve the existing Phase 0/Phase 1 dependencies, reject mock settlement as repayment evidence, require farmer acceptance of loan terms, and remain local-test-ETH/demo-only. See `audit/FINANCE_MODULE_IMPLEMENTATION_PLAN.md`.

### 12.3 Dependency chain summary

1. **Phase 0 is a hard prerequisite** for any new module because the current SupplyChain role model and mock fallback will contaminate new features.
2. **Module 2 completion depends on P0-1, P0-2, P0-3, P0-4, and P1-1.**
3. **Microloan module depends on Phase 0, a stable reputation source, and the existing payment/escrow verification patterns.**
4. **Automatic repayment depends on microloan contracts/models and reliable crop-sale/payment hooks.**
5. **Carbon and sustainability depend on stable batch/shipment/GPS data and a real IPFS/metadata path.**
6. **Voice search depends only on existing text-search APIs and frontend changes.**
7. **Production enhancements depend on all essential modules being stable and tested.**

---

## 13. Essential Final-Year Requirements vs Optional Production Enhancements

### 13.1 Essential final-year project requirements

These are the minimum items needed to present a coherent, demonstrable four-module AgriChain 2.0 project on local Hardhat.

| Requirement | Why essential | Current status |
|---|---|---|
| Stable marketplace escrow demo | Core marketplace proof | Strong; tested |
| Farmer→distributor→transport→retailer batch flow | Core supply-chain proof | Broken/mock-heavy |
| Real QR verification for batch/product journey | Consumer proof | Partial; misleading |
| Working seller verification and product listing | Marketplace proof | Implemented but unverified |
| Auth and role dashboards | Multi-actor demo | Implemented but unverified |
| Microloan request/funding/repayment vertical slice | Required module 3 | Not implemented |
| Investor dashboard | Required module 3 | Not implemented |
| Carbon estimate and sustainability grade | Required module 4 | Not implemented |
| Text search | Marketplace requirement | Implemented; voice missing |
| Local Hardhat deployment | Current development network | Implemented |
| Automated tests for critical flows | Academic credibility | Escrow only |
| Honest reporting of mocks/limitations | Required by project integrity | Partially documented |

### 13.2 Optional production-level enhancements

- Sepolia/mainnet deployment and Etherscan verification.
- Real IPFS/Pinata or decentralized storage.
- Persistent event indexer/subgraph.
- Docker, CI/CD, monitoring, backups, load testing.
- 2FA, email verification, password reset, refresh/revocation.
- Wallet signature authentication and per-user key management.
- Real payment gateway with webhooks and reconciliation.
- Accessibility/WCAG and performance budgets.
- Multisig/timelock escrow ownership.
- Carbon credit marketplace and advanced ESG reporting.

### 13.3 Recommended final-year scope cut

If time is limited, implement these in order:

1. Fix Phase 0 critical bugs.
2. Complete one real local-chain batch flow end-to-end.
3. Add a minimal microloan vertical slice:
   - loan request,
   - investor funding,
   - disbursement,
   - one crop-sale-linked repayment,
   - remaining farmer payment.
4. Add data-driven carbon estimate and sustainability grade.
5. Keep voice search as an optional enhancement unless explicitly required.

### 13.4 Evidence index

| Evidence area | Files |
|---|---|
| Backend routes | `backend/routes/*.js` |
| Backend controllers | `backend/controllers/*.js` |
| Backend models | `backend/models/*.js` |
| Backend services | `backend/services/*.js` |
| Auth/RBAC | `backend/middleware/auth.js`, `backend/middleware/roles.js` |
| Contracts | `blockchain/contracts/SupplyChain.sol`, `blockchain/contracts/MarketplaceEscrow.sol` |
| Deployment | `blockchain/hardhat.config.js`, `blockchain/scripts/deploy.js`, `blockchain/scripts/deployEscrow.js` |
| Contract tests | `blockchain/test/MarketplaceEscrow.test.js` |
| Integration tests | `backend/tests/integration/escrow.e2e.js`, `backend/tests/integration/harness.js` |
| Frontend routes | `frontend/src/App.js` |
| Frontend pages | `frontend/src/pages/*` |
| Frontend dashboards | `frontend/src/pages/Dashboard/*` |
| Frontend API | `frontend/src/services/api.js` |
| Blockchain frontend | `frontend/src/context/BlockchainContext.js`, `frontend/src/utils/escrow.js` |
| Existing audit artifacts | `audit/FINAL_AUDIT.md`, `audit/contract-tests.txt`, `audit/integration-tests.txt` |

---

## Final Statement

This audit found a working local prototype with a genuinely useful marketplace escrow implementation, but it also found critical gaps between the claimed AgriChain 2.0 scope and the actual source.

The microloan/credit/investor/automatic-repayment module and the carbon/sustainability module are absent. The supply-chain module is present in the UI and database but is not reliable on-chain. Several verification indicators are mocked or misleading. Existing test coverage is concentrated almost entirely on marketplace escrow.

No application code, database, contract deployment, or existing file was modified during this audit. No fixes should begin until the next development phase is explicitly approved.
