# BLOCKCHAIN-BASED SUPPLY CHAIN TRANSPARENCY FOR AGRICULTURAL PRODUCE
## Complete Project Report

---

## TABLE OF CONTENTS

1. Acknowledgement
2. Abstract
3. Introduction
   - 1.1 Introduction
   - 1.2 Objectives
   - 1.3 Motivation
   - 1.4 Overview of the Project
   - 1.5 Chapter-wise Summary
4. Analysis and Design
   - 2.1 Functional Requirements
   - 2.2 Non-Functional Requirements
   - 2.3 System Architecture
   - 2.4 Use Case Diagram
   - 2.5 Sequence Diagram
5. Implementation
   - 3.1 Modules Description
   - 3.2 Implementation Details
   - 3.3 Tools Used
   - 3.4 Technology Stack
   - 3.5 Key Libraries and Frameworks
6. Testing & Results/Verification
   - 4.1 Testing Strategy
   - 4.2 Test Results
   - 4.3 System Verification
   - 4.4 Performance Metrics
7. Conclusions and Future Scope
   - 5.1 Conclusions
   - 5.2 Achievements
   - 5.3 Limitations
   - 5.4 Future Enhancements
   - 5.5 Recommendations
8. References

---

## ACKNOWLEDGEMENT

We express our gratitude to all stakeholders who contributed to the development of this blockchain-based agricultural supply chain transparency platform. Special thanks to the faculty advisors, technical reviewers, and the development team for their invaluable guidance, support, and expertise throughout the project lifecycle.

---

## IMPLEMENTATION STATUS (VERIFIED 2026-12-11)

> This block supersedes any conflicting statement later in this report. Phase 9 evidence is in [`audit/PHASE_9_ADVANCED_INTEGRATION_REPORT.md`](audit/PHASE_9_ADVANCED_INTEGRATION_REPORT.md). Historical phase-by-phase sections below may describe earlier state; where they say IPFS is mocked or GPS is manual-only, Phase 9B/9A supersede that.

- **Blockchain deployment:** local Hardhat only (`chainId 31337`). Sepolia configuration exists, but **no Sepolia deployment, transaction, or verified contract exists**. Sepolia addresses/tx hashes are `NOT AVAILABLE`.
- **IPFS:** native local Kubo v0.43.2 provides real upload, download, pinning, CID, and SHA-256 integrity checks; it is not a hosted pinning service.
- **API:** **156+ route declarations** across auth, batch, supply-chain, escrow/orders, crop-sale settlement, finance, passport, admin, product, payment, rating, seller, shipment, blockchain, IPFS, evidence, and user routes.
- **Tests:** **103/103 contract tests** (SupplyChain, MarketplaceEscrow, CropSaleSettlement, Microloan, Phase 6 automatic repayment, EvidenceRegistry), **76/76 backend unit tests**, **62/62 Phase 9 evidence-anchoring checks**, **36/36 Phase 9 tracking/voice checks**, **15/15 consolidated Phase 9 runtime checks**, **133/133 Phase 5**, **40/40 Phase 6**, **52/52 Phase 7**, **45/45 Phase 8**, and **33/33 backend integration tests**. No browser E2E suite or CI.
- **Event handling:** contracts emit events, but the backend has **no continuous event listener/indexer**; it verifies receipts and resulting state for escrow, crop-sale settlement, Microloan, and evidence anchoring actions.
- **Current contracts (latest fresh local deployment):** SupplyChain `0x5FbDB2315678afecb367f032d93F642f64180aa3`, MarketplaceEscrow `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707`, CropSaleSettlement `0xa513E6E4b8f2a923D98304ec87F64353C4D5C853`, Microloan `0x0165878A594ca255338adfa4d48449f69242Eb8F`, EvidenceRegistry `0x09635F643e140090A9A8Dcd712eD6285858ceBef`. Addresses regenerate on each fresh in-memory Hardhat chain; always read `blockchain/*-deployment.json`.
- **GPS:** Phase 9A records consent-gated browser/device pings with validation, suspicious-point flags, geofencing, analytics, and privacy-safe public projections. There is no 15-minute scheduler or WebSocket feed, and the server does not run continuous background tracking.
- **Not implemented:** token refresh, Google Maps, AWS/Docker/nginx/PM2/GitHub Actions, mainnet, continuous event indexer, hosted IPFS/pinning, live Sepolia verification, independent certification of anchored documents.
- **Measured versions:** React 18.3.1; Chart.js 4.5.1; Mongoose 8.24.5; OpenZeppelin 5.6.1; Hardhat 2.29.1; bcrypt 10 rounds.
- **Performance/security/scalability numbers in §4.2–4.3 are not measurements** unless marked as audit results. Use the measured gas/latency/throughput values in `audit/gas-results.json`.
- **Status:** working local prototype, not production-ready. Remaining limitations are listed in §5.3 and `audit/FINAL_AUDIT.md`.

### Phase 5 Finance Portal Status (2026-12-08)

> Full evidence and design detail: [`audit/PHASE_5_FINANCE_PORTAL_REPORT.md`](audit/PHASE_5_FINANCE_PORTAL_REPORT.md).

- **Implemented:** standalone `/finance` portal, financier registration/verification, farmer financial profiles, deterministic health scoring, consent scopes, expenses, applications, offers, loans, installments, analytics, reports, notifications, and `Microloan.sol`.
- **Formula-based only:** no AI/ML, no predictive credit model, and no automatic approval/rejection. Scores are labeled prototype estimates.
- **Verified revenue:** only blockchain-released crop sales count; pending/refunded/cancelled sales and mock or hashless sales are excluded.
- **Tests:** 9/9 finance calculation unit tests, 16/16 backend unit tests, 28/28 Microloan contract tests, and 6/6 finance API integration tests pass; frontend production build passes with warnings only.
- **Runtime:** native MongoDB `127.0.0.1:27017` and backend `http://127.0.0.1:5000` verified with `scripts/verify-phase5-runtime.js`: **133/133 checks passed**, covering the consent-to-offer-to-loan-to-repayment lifecycle, reports, notifications, RBAC, and chain/database consistency.
- **Deployment:** all four contracts deployed on a fresh local Hardhat chain: SupplyChain `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707`, MarketplaceEscrow `0x610178dA211FEF7D417bC0e6FeD39F05609AD788`, CropSaleSettlement `0xa85233C63b9Ee964Add6F2cffe00Fd84eb32338f`, Microloan `0x322813Fd9A801c5507c9de605d63CEA4f2CE6c44`.
- **Historical evidence:** the original in-memory Hardhat state could not be recovered. Old chain-linked transactions, crop sales, and loans are marked historical/unverified and excluded from verified revenue; existing MongoDB records were preserved.
- **Startup:** `npm run start:phase5` / `scripts/start-phase5-local.ps1` starts native MongoDB, Hardhat, deployments, backend, and frontend with hidden background processes and bounded health checks. No Docker. Full startup returned in 47 seconds; frontend served HTTP 200 on `http://127.0.0.1:3000`.
- **Scope exclusions:** no real INR, no real lending, and no Sepolia deployment.

### Phase 6 Automatic Crop-Sale Repayment Status (2026-12-08)

> Full evidence: [`audit/PHASE_6_AUTOMATIC_REPAYMENT_REPORT.md`](audit/PHASE_6_AUTOMATIC_REPAYMENT_REPORT.md) and [`audit/phase6-runtime-evidence.json`](audit/phase6-runtime-evidence.json).

- **Implemented:** farmers authorize a percentage of verified crop-sale proceeds to repay an active microloan. `CropSaleSettlement` auto-links eligible farmer sales, splits the released amount between the loan and the farmer, and calls `Microloan.repayFromSettlement`.
- **On-chain safeguards:** settlement-only repayment, farmer authorization required, repayment capped at outstanding, interest applied first, seller must match the loan farmer, and duplicate repayment cannot double-apply.
- **Backend:** verifies `SettlementRepaymentRecorded`, updates loan balances and installments, records an idempotent `LoanRepayment` ledger entry with source `Settlement`, and exposes repayment evidence in reports and the settlement UI.
- **Tests:** 17/17 Phase 6 contract tests, 91/91 total contract tests, 16/16 backend unit tests, 1/1 Phase 6 reconciliation integration test, and 6/6 finance API integration tests.
- **Runtime:** `scripts/verify-phase6-runtime.js` passed **40/40 checks** against the local chain and live backend, including offer `autoRepaymentBps = 2500`, farmer authorization, active-loan auto-linking, a `500000` wei repayment split from a `2000000` wei sale, `1500000` farmer remainder, loan/installment updates, repayment ledger idempotency, and Phase 5 regression **133/133**.
- **Limitation:** one active loan per farmer; no real funds; backend verifies receipts/state on action rather than running a continuous event indexer.

### Phase 7 Consumer QR Verification and Digital Product Passport Status (2026-12-08)

> Full evidence: [`audit/PHASE_7_CONSUMER_PASSPORT_REPORT.md`](audit/PHASE_7_CONSUMER_PASSPORT_REPORT.md) and [`audit/phase7-runtime-evidence.json`](audit/phase7-runtime-evidence.json).

- **Implemented:** public `/passport/:batchId` product passport, `/scan` landing page, canonical QR labels, scan warnings, uploaded quality references, moderated anonymous feedback, admin recalls with audit snapshots, aggregate scan analytics, and English/Tamil consumer UI.
- **Verification states:** `verified`, `partially-verified`, `historical-unverified`, `invalid-inconsistent`, `unavailable`, and `off-chain`. The passport never shows success when chain evidence is unavailable.
- **Privacy:** public responses omit farmer names, phone numbers, wallet addresses, finance/loan data, precise consumer location, raw IP addresses, and scan client hashes.
- **Limits:** QR labels cannot prevent physical copying; uploaded quality evidence is not independent certification; Phase 9B now uses native local Kubo rather than mocked IPFS; feedback purchase verification is account/order-linked, not batch-specific; freshness is not an expiry or safety guarantee; the Phase 8 eco-summary is an off-chain record-based estimate, not a certification.
- **Tests:** 10/10 passport service unit tests, 7/7 Phase 7 integration tests, and 52/52 Phase 7 runtime checks; full regression passes 91/91 contract tests, 36/36 backend unit tests, 33/33 backend integration tests, 40/40 Phase 6 runtime checks, and 133/133 Phase 5 runtime checks.
- **Deployment:** no new contract. Phase 7 uses the deployed SupplyChain contract plus MongoDB collections for recalls, scans, feedback, and quality documents.

### Phase 8 Environmental Sustainability and Consumer Eco-Passport Status (2026-12-10)

> Full evidence: [`audit/PHASE_8_SUSTAINABILITY_REPORT.md`](audit/PHASE_8_SUSTAINABILITY_REPORT.md) and [`audit/phase8-runtime-evidence.json`](audit/phase8-runtime-evidence.json).

- **Implemented:** versioned emission factors, activity records with data origins and evidence references, deterministic `kg CO2e` assessments, CSV/PDF reports, a `/sustainability` workspace, a public eco-summary inside the passport, and aggregate admin analytics.
- **Methodology:** v1.0.0, record-based partial cradle-to-gate boundary, documented unit conversion and transport tonne-km, record-count coverage, and data-quality weighting (`measured`/`independently-verified` = 1, `estimated` = 0.5, `self-reported` = 0.25).
- **Honesty controls:** records with missing, retired, or unit-incompatible factors are excluded from totals and listed as unaccounted; the public passport states no environmental score is claimed until a final assessment exists; disclaimers state the result is not a certification or full life-cycle assessment.
- **Blockchain:** no contract change. The SHA-256 assessment hash is stored off-chain; the blockchain block reports `anchored: false` / `not-anchored`. Related supply-chain transaction hashes are shown for transparency only and are explicitly not independent verification of the environmental claim.
- **Tests:** 10/10 sustainability unit tests, 45/45 Phase 8 runtime checks, 36/36 backend unit tests, 33/33 backend integration tests, 91/91 contract tests, and regressions Phase 5 133/133, Phase 6 40/40, Phase 7 52/52; frontend production build passes.
- **Runtime sample:** batch `P8-mxhqe15h8hg6-o73t`, factor `runtime.energy.mxhqe15h8hg6` (`0.5 kg CO2e/kWh`), assessment `50 kg CO2e` at `50%` coverage (one unit-incompatible record excluded).

## ABSTRACT

This project presents a **working local prototype** of a blockchain-based agricultural supply chain transparency platform. It combines Ethereum smart contracts, a Node.js/Express backend, MongoDB, and a React frontend. The prototype demonstrates batch creation, ownership transfer, quality records, status updates, QR-based lookup, and a local escrow flow.

**Key Highlights:**
- Solidity smart contracts tested on **local Hardhat**; Sepolia configuration exists but was not deployed
- GPS coordinates recorded through manual status/location updates
- Role-based access control for Farmer, Distributor, Transport, Retailer, Consumer, Seller, and Admin
- IPFS integration point is **mocked**, not connected to Pinata/IPFS
- REST API with **156 route declarations**
- React.js frontend with role-specific dashboards
- Local escrow flow with sequence validation and receipt verification
- Read-only blockchain verification against the local chain when configured

**Technology Stack:** Solidity, Hardhat, Ethers.js, Node.js, Express.js, MongoDB, React.js, Tailwind CSS

---

# 1. INTRODUCTION

## 1.1 Introduction

The agricultural supply chain is a critical component of global food security and economic stability. However, current supply chains lack transparency, making them vulnerable to fraud, counterfeiting, and quality inconsistencies. Consumers cannot verify the authenticity of agricultural products, and track records are often manual, prone to errors, and lack accountability.

This project addresses these challenges by creating a **Blockchain-Based Supply Chain Transparency Platform** that:

1. **Records selected batch events** on the local Hardhat chain when configured; most operational data remains off-chain in MongoDB
2. **Records GPS coordinates** through consent-gated transport tracking with validation and privacy projections
3. **Enables read-only verification** of batch authenticity against the local chain
4. **Implements escrow and payment sequence validation** in the local prototype
5. **Provides role-based dashboards** for all stakeholders
6. **Provides native local Kubo IPFS storage** with CID/SHA-256 integrity checks
7. **Generates QR codes** for easy consumer access

The platform serves as a single source of truth for agricultural produce, creating accountability at every step of the supply chain.

## 1.2 Objectives

### Primary Objectives
1. **Transparency**: Enable complete visibility of produce journey from farm to consumer
2. **Authenticity**: Provide immutable proof of product origin and handling
3. **Accountability**: Record all actions with timestamps and actor identification
4. **Automation**: Streamline payment processing with smart contracts and role-based rules
5. **Traceability**: Maintain complete history of batch transfers and status changes

### Secondary Objectives
1. Develop a scalable, modular architecture for future enhancement
2. Implement robust security measures with encryption and access control
3. Create intuitive user interfaces for non-technical stakeholders
4. Establish integration points for existing agricultural systems
5. Provide comprehensive testing and verification mechanisms
6. Document all technical and business processes

### Technical Objectives
1. Deploy smart contracts to local Hardhat with the implemented functionality; Sepolia deployment remains future work
2. Implement GPS coordinate recording through manual status/location updates
3. Provide a mocked IPFS integration point for decentralized storage
4. Create role-based API endpoints with JWT authentication
5. Develop React dashboards for the implemented user roles
6. Implement local escrow and payment sequence validation
7. Implement error handling and request logging

## 1.3 Motivation

### Problem Statement
Current agricultural supply chains suffer from:
- **Lack of Transparency**: Consumers cannot verify product origin or handling
- **Fraud Vulnerability**: Counterfeit products easily enter the market
- **Quality Issues**: No mechanism to track temperature, conditions, or handling
- **Payment Disputes**: Manual payment records with reconciliation challenges
- **Information Asymmetry**: Retailers and consumers lack access to batch information
- **Regulatory Compliance**: Difficulty proving adherence to standards

### Why Blockchain?
1. **Immutability**: Once recorded, data cannot be altered or deleted
2. **Decentralization**: No single point of failure or manipulation
3. **Transparency**: All transactions visible to authorized stakeholders
4. **Smart Contracts**: Automated enforcement of business rules
5. **Auditability**: Complete transaction history permanently accessible

### Real-World Impact
- **For Farmers**: Proof of quality and authenticity → Higher prices
- **For Distributors**: Automated payments reduce disputes
- **For Consumers**: Verification of product authenticity and safety
- **For Regulators**: Complete audit trail for compliance verification
- **For Society**: Reduced food fraud and improved public health

## 1.4 Overview of the Project

### System Components

The platform consists of three main layers:

#### A. Blockchain Layer (Local Hardhat; Sepolia config present)
- **Smart Contracts**: SupplyChain.sol and MarketplaceEscrow.sol (Solidity ^0.8.20)
- **Capabilities**:
  - Role-based access control
  - Batch creation and ownership tracking
  - Status updates and delivery confirmation
  - Quality record storage
  - Event emissions for contract actions
- **Gas Optimization**: Solidity optimizer enabled with 200 runs
- **Security**: OpenZeppelin `ReentrancyGuard` and `Ownable`; no third-party security audit performed

#### B. Backend Layer (Node.js + Express.js)
- **API Server**: RESTful API with **156 route declarations**
- **Database**: MongoDB for off-chain data storage
- **Services**:
  - Blockchain interaction via Ethers.js
  - Mocked IPFS integration point
  - QR code generation and canonical passport links
  - JWT authentication
  - Request logging
  - Public passport verification, scan telemetry, moderated feedback, recalls, and aggregate analytics (Phase 7)
- **Business Logic**: Workflow validation, escrow receipt verification, payment processing

#### C. Frontend Layer (React.js)
- **Dashboards**: 5 role-specific interfaces
- **Features**:
  - Batch tracking with manual refresh/polling
  - GPS history display (no live map)
  - Payment workflows
  - QR scanning capability
  - Blockchain verification UI
- **Animations**: Framer Motion for smooth interactions
- **Styling**: Tailwind CSS for responsive design

### Key Workflows

1. **Batch Creation**
   - Farmer creates batch → mocked IPFS hash → Smart contract recording (when configured) → QR generation
   
2. **Ownership Transfer**
   - Distributor receives batch → Blockchain transfer → Status update → Notification
   
3. **Transport & Delivery**
   - GPS coordinates recorded → Status updated on blockchain → Delivery confirmed
   
4. **Verification**
   - Consumer scans QR/enters ID → API lookup → Blockchain verification → Display journey

5. **Payment Processing**
   - Order creation → Razorpay integration → Verification → Status update → Completion

## 1.5 Chapter-wise Summary

| Chapter | Title | Content |
|---------|-------|---------|
| 1 | Introduction | Project overview, objectives, motivation, and scope |
| 2 | Analysis & Design | Requirements, architecture, UML diagrams, data flow |
| 3 | Implementation | Modules, code structure, tools, and technology details |
| 4 | Testing & Results | Test cases, verification results, performance metrics |
| 5 | Conclusions | Summary, achievements, limitations, future scope |

---

# 2. ANALYSIS AND DESIGN

## 2.1 Functional Requirements

> These are design requirements, not claims of completion. The implemented subset is listed in the verified status block above. In particular, IPFS upload (FR2.2, FR6.2), real-time map tracking (FR4.4), Etherscan links (FR7.4), and CSV export (FR8.4) are not implemented as specified.

### User Authentication & Authorization
- **FR1.1**: System shall support user registration with email and password
- **FR1.2**: System shall authenticate users using JWT tokens
- **FR1.3**: System shall enforce role-based access control (Farmer, Distributor, Transport, Retailer, Consumer)
- **FR1.4**: System shall maintain user profiles with detailed information
- **FR1.5**: System shall support profile updates and password changes

### Batch Management (Farmer)
- **FR2.1**: Farmer shall create batches with product details, quantity, and metadata
- **FR2.2**: System shall upload batch images to IPFS and store hash
- **FR2.3**: System shall generate unique QR codes per batch
- **FR2.4**: System shall record batch creation on blockchain with event emission
- **FR2.5**: Farmer shall view all created batches with status
- **FR2.6**: System shall maintain complete batch history and transfer records

### Batch Transfer & Ownership
- **FR3.1**: Authorized users shall transfer batch ownership via blockchain
- **FR3.2**: System shall emit BatchTransferred event with details
- **FR3.3**: System shall update currentOwner and currentOwnerRole in database
- **FR3.4**: System shall maintain audit trail of all transfers
- **FR3.5**: System shall notify affected stakeholders of transfers

### Transport & GPS Tracking
- **FR4.1**: Transport shall update batch status (Picked Up, In Transit, Reached Destination)
- **FR4.2**: System shall record GPS coordinates with each status update
- **FR4.3**: System shall emit StatusUpdated event with location details
- **FR4.4**: System shall display real-time tracking on interactive map
- **FR4.5**: System shall maintain complete journey timeline
- **FR4.6**: Transport shall confirm delivery with recipient signature and proof

### Payment Processing
- **FR5.1**: System shall support payment order creation for three stages (Farmer, Transport, Distributor)
- **FR5.2**: System shall integrate with Razorpay for payment processing
- **FR5.3**: System shall enforce payment sequence: Transport payment requires Farmer payment to be complete
- **FR5.4**: System shall enforce payment sequence: Distributor payment requires both Farmer and Transport payments
- **FR5.5**: System shall verify payment signatures and update status
- **FR5.6**: System shall maintain payment history with method tracking
- **FR5.7**: System shall record payment method (Razorpay/Mock) in payment history
- **FR5.8**: System shall allow Retailer to pay Distributor even if prior payments are pending

### Quality Management
- **FR6.1**: Authorized users shall record quality inspections with grading
- **FR6.2**: System shall upload quality reports to IPFS
- **FR6.3**: System shall emit QualityRecorded event
- **FR6.4**: System shall maintain quality history per batch

### Consumer Verification
- **FR7.1**: Consumer shall verify batch authenticity by ID or QR code
- **FR7.2**: System shall display complete batch journey
- **FR7.3**: System shall show blockchain verification status
- **FR7.4**: System shall display transaction hashes with Etherscan links
- **FR7.5**: System shall show farmer information and certifications

### Dashboard Features
- **FR8.1**: System shall provide role-specific dashboards with relevant data
- **FR8.2**: System shall display real-time statistics and metrics
- **FR8.3**: System shall support searching and filtering of batches
- **FR8.4**: System shall enable CSV export of payment history
- **FR8.5**: System shall show blockchain verification badges

## 2.2 Non-Functional Requirements

> These are design targets. Unless a value is marked as measured in `audit/FINAL_AUDIT.md`, it has not been benchmarked or independently verified.

### Performance
- **NFR1.1**: API response time shall be < 500ms for 95% of requests
- **NFR1.2**: Dashboard shall load within 2 seconds
- **NFR1.3**: Database queries shall execute within 100ms
- **NFR1.4**: System shall support 1000+ concurrent users

### Security
- **NFR2.1**: All passwords shall be hashed with bcrypt (implemented at 10 rounds; target ≥10)
- **NFR2.2**: All API endpoints (except public) shall require JWT authentication
- **NFR2.3**: Sensitive data shall be encrypted at rest
- **NFR2.4**: HTTPS shall be enforced in production
- **NFR2.5**: Private keys shall never be exposed in logs or error messages
- **NFR2.6**: SQL injection and XSS attacks shall be prevented
- **NFR2.7**: Rate limiting shall enforce 100 requests per 15 minutes per IP

### Availability
- **NFR3.1**: System shall achieve 99.5% uptime in production
- **NFR3.2**: Blockchain fallback shall ensure operation when network unavailable
- **NFR3.3**: Database backups shall be automated daily
- **NFR3.4**: System shall handle graceful degradation

### Scalability
- **NFR4.1**: System shall support horizontal scaling via microservices
- **NFR4.2**: Database shall support sharding for large datasets
- **NFR4.3**: Frontend shall load efficiently on 3G networks
- **NFR4.4**: Backend shall handle 10,000 batch creations per day

### Usability
- **NFR5.1**: UI shall be responsive on mobile and desktop
- **NFR5.2**: All errors shall display user-friendly messages
- **NFR5.3**: Animations shall load within 1 second
- **NFR5.4**: Navigation shall be intuitive for non-technical users
- **NFR5.5**: Accessibility standards (WCAG 2.1 AA) shall be met

### Auditability
- **NFR6.1**: All transactions shall be logged with timestamp and actor
- **NFR6.2**: Blockchain events shall be permanently recorded
- **NFR6.3**: Data modifications shall maintain audit trail
- **NFR6.4**: System shall support audit log exports

## 2.3 System Architecture

### High-Level Architecture

```
┌────────────────────────────────────────────────────────────────┐
│                     AGRICHAIN PLATFORM                          │
└────────────────────────────────────────────────────────────────┘

┌──────────────────┐      ┌──────────────────┐      ┌──────────────┐
│   BLOCKCHAIN     │◄────►│   BACKEND API    │◄────►│  FRONTEND    │
│   (Ethereum)     │      │  (Express.js)    │      │  (React.js)  │
│                  │      │                  │      │              │
│  Smart Contract  │      │  REST Endpoints  │      │  Dashboards  │
│  Events          │      │  MongoDB         │      │  Components  │
│  Verification    │      │  Mock IPFS       │      │  Animations  │
│  Role Control    │      │  QR Generation   │      │  Polling UI  │
└──────────────────┘      └──────────────────┘      └──────────────┘
        │                         │                         │
        ▼                         ▼                         ▼
┌──────────────────┐      ┌──────────────────┐      ┌──────────────┐
│ Local Hardhat    │      │  Local MongoDB   │      │  127.0.0.1   │
│ chainId 31337    │      │  (or memory)     │      │  :3000       │
└──────────────────┘      └──────────────────┘      └──────────────┘
```

### Layered Architecture

1. **Presentation Layer (Frontend)**
   - React components and pages
   - State management with Context API
   - Framer Motion animations
   - Tailwind CSS styling

2. **Business Logic Layer (Backend)**
   - Express.js controllers
   - Service layer (blockchain, IPFS, payment)
   - Middleware (auth, RBAC, validation)
   - Error handling and logging

3. **Data Access Layer**
   - MongoDB models and queries
   - IPFS client for file storage
   - Smart contract interaction via Ethers.js

4. **Infrastructure Layer (as deployed)**
   - Local Hardhat node (`chainId 31337`)
   - Local MongoDB 7.0.24
   - Mocked IPFS service
   - Localhost hosting only

### Data Flow Architecture

```
User Action
    │
    ▼
Frontend Component
    │
    ├─► Input Validation
    ▼
API Call (HTTP POST/GET)
    │
    ▼
Backend Controller
    │
    ├─► JWT Verification
    ├─► Role Authorization (RBAC)
    ▼
Business Logic Service
    │
    ├─► Database Query/Update (MongoDB)
    ├─► Blockchain Call (Ethers.js, when configured)
    ├─► Mock IPFS hash generation (no upload/retrieve)
    ▼
Response Processing
    │
    ├─► Error Handling
    ├─► Event Emission
    ▼
Return to Frontend (JSON)
    │
    ▼
Frontend State Update
    │
    ▼
UI Render with Results
```

## 2.4 Use Case Diagram

### Primary Actors
- **Farmer**: Creates and manages batches
- **Distributor**: Transfers and manages batch distribution
- **Transport**: Handles logistics and GPS tracking
- **Retailer**: Manages inventory and quality
- **Consumer**: Verifies batches

### Main Use Cases

```
┌─────────────────────────────────────────────────────┐
│                   SYSTEM                             │
├─────────────────────────────────────────────────────┤
│                                                       │
│  ┌──────────────────────┐  ┌──────────────────────┐ │
│  │ Farmer               │  │ Distributor          │ │
│  ├──────────────────────┤  ├──────────────────────┤ │
│  │ ○ Register/Login     │  │ ○ Register/Login     │ │
│  │ ○ Create Batch       │  │ ○ Accept Batch       │ │
│  │ ○ Attach image       │  │ ○ Transfer to Trans. │ │
│  │   (mock IPFS hash)   │  │                      │ │
│  │ ○ View Batches       │  │ ○ View Statistics    │ │
│  │ ○ Generate QR Code   │  │ ○ View Payments      │ │
│  │                      │  │ ○ Track GPS          │ │
│  └──────────────────────┘  └──────────────────────┘ │
│                                                       │
│  ┌──────────────────────┐  ┌──────────────────────┐ │
│  │ Transport            │  │ Retailer             │ │
│  ├──────────────────────┤  ├──────────────────────┤ │
│  │ ○ View Assignments   │  │ ○ View Inventory     │ │
│  │ ○ Update Status      │  │ ○ Quality Check      │ │
│  │ ○ Record GPS         │  │ ○ Make Payment       │ │
│  │ ○ Confirm Delivery   │  │ ○ Track Orders       │ │
│  │ ○ Upload Proof       │  │ ○ View Orders        │ │
│  │                      │  │                      │ │
│  └──────────────────────┘  └──────────────────────┘ │
│                                                       │
│  ┌──────────────────────────────────────────────┐  │
│  │ Consumer                                     │  │
│  ├──────────────────────────────────────────────┤  │
│  │ ○ Register/Login                             │  │
│  │ ○ Verify Batch (ID or QR)                    │  │
│  │ ○ View Journey                               │  │
│  │ ○ Check Blockchain Verification              │  │
│  │ ○ View Farmer Info & Certifications          │  │
│  │ ○ Download Verification Report               │  │
│  └──────────────────────────────────────────────┘  │
│                                                       │
└─────────────────────────────────────────────────────┘
```

## 2.5 Sequence Diagram

### Sequence 1: Batch Creation Flow

```
Farmer          Frontend        Backend         Smart Contract    Mock IPFS
  │                 │              │                  │            │
  │ 1. Fill Form    │              │                  │            │
  ├────────────────►│              │                  │            │
  │                 │              │                  │            │
  │            2. Upload Image     │                  │            │
  │                 ├─────────────►│                  │            │
  │                 │              ├─ Generate mock hash            │
  │                 │              │◄─ Qm... string   │            │
  │                 │              │                  │            │
  │            3. Create Batch     │                  │            │
  │                 ├─────────────►│ Verify JWT/Role  │            │
  │                 │              ├─ Create Batch ─►│ (if configured)
  │                 │              │                  ├─ Event    │
  │                 │              │◄─ TX Hash ──────┤ (or dev-mock)
  │                 │              │                  │            │
  │            4. Save to DB       │                  │            │
  │                 ├─────────────►│ (with hash/tx)   │            │
  │                 │              │                  │            │
  │            5. Success Response │                  │            │
  │                 │◄─────────────┤                  │            │
  │                 │              │                  │            │
  │ 6. Show QR      │              │                  │            │
  │◄────────────────┤              │                  │            │
  │                 │              │                  │            │
```

### Sequence 2: Payment Processing Flow

```
Retailer        Frontend        Backend         Smart Contract    Razorpay
  │                 │              │                  │              │
  │ Click Pay       │              │                  │              │
  ├────────────────►│              │                  │              │
  │                 │              │                  │              │
  │            Validate Prerequisites                 │              │
  │                 ├─────────────►│ Check Payment    │              │
  │                 │              │ History          │              │
  │                 │              │ (Farmer, Trans)  │              │
  │                 │◄─────────────┤                  │              │
  │                 │              │                  │              │
  │            Create Order        │                  │              │
  │                 ├─────────────►│ Create Payment   │              │
  │                 │              │ Order            │              │
  │                 │              ├─────────────────►│  Create      │
  │                 │              │                  ├─────────────►│
  │                 │              │                  │              │
  │                 │              │◄─ Order ID ─────┤              │
  │                 │◄─────────────┤◄─────────────────────────────────┤
  │                 │              │                  │              │
  │ Razorpay UI    │              │                  │              │
  │ (Modal)         │              │                  │              │
  │ Payment Entry  │              │                  │              │
  │                 │              │                  │              │
  │                 │ Verify Payment│                 │              │
  │                 ├─────────────►│ Validate         │              │
  │                 │              │ Signature        │              │
  │                 │              │ Update Status    │              │
  │                 │              │ to "Paid"        │              │
  │                 │◄─────────────┤                  │              │
  │ Success Toast  │              │                  │              │
  │◄────────────────┤              │                  │              │
  │                 │              │                  │              │
```

### Sequence 3: GPS Status Update & Delivery

```
Transport       Frontend        Backend         Smart Contract    MongoDB
  │                 │              │                  │              │
  │ Update Status   │              │                  │              │
  ├────────────────►│              │                  │              │
  │                 │              │                  │              │
  │ (In Transit)    ├─────────────►│ Verify Role      │              │
  │ + GPS Coords    │              │ (Transport)      │              │
  │                 │              │                  │              │
  │                 │              │ Call Smart       │              │
  │                 │              │ Contract         │              │
  │                 │              │ updateStatus()   │              │
  │                 │              ├─────────────────►│ Emit Event  │
  │                 │              │                  │              │
  │                 │              │◄──────────────────┤ TX Hash    │
  │                 │              │                  │              │
  │                 │              │ Save GPS coords  │              │
  │                 │              │ + TX Hash        ├─────────────►│
  │                 │              │ Update History   │              │
  │                 │              │                  │ Store Data  │
  │                 │              │                  │              │
  │                 │◄─────────────┤ TX Hash + Data   │              │
  │ Success Toast  │              │                  │              │
  │◄────────────────┤              │                  │              │
  │                 │              │                  │              │
```

---

# 3. IMPLEMENTATION

## 3.1 Modules Description

### A. Blockchain Module (`/blockchain`)

#### Smart Contract (`SupplyChain.sol`)
**Purpose**: Immutable recording of all supply chain events

**Key Components**:
1. **Role Management**
   - Enum: Farmer, Distributor, Transport, Retailer, Consumer
   - Mapping: userRoles (address → Role)
   - Function: assignRole(address, role)

2. **Batch Management**
   - Struct: Batch (batchId, farmer, currentOwner, ipfsHash, statusUpdates, timestamps)
   - Mapping: batches (batchId → Batch)
   - Array: batchIds (all created batches)
   - Function: createBatch(batchId, ipfsHash)

3. **Ownership Transfer**
   - Function: transferBatch(batchId, toAddress, message)
   - Event: BatchTransferred emission
   - Array: batchHistory (ownership chain)

4. **Status Updates**
   - Function: updateStatus(batchId, status, location)
   - Event: StatusUpdated emission
   - Storage: statusUpdates[] in Batch

5. **Delivery Confirmation**
   - Struct: TransportAssignment
   - Function: confirmDelivery(batchId, recipientName)
   - Event: BatchDelivered emission

6. **Quality Records**
   - Struct: QualityRecord
   - Function: recordQuality(batchId, qualityHash)
   - Event: QualityRecorded emission
   - Mapping: qualityRecords[] storage

**Gas Optimization**:
- Efficient storage layout (bool packing)
- Minimal stack operations
- Event-based indexing instead of arrays

### B. Backend Module (`/backend`)

#### API Controllers

**1. Authentication Controller** (`authController.js`)
- `register(name, email, password, role, walletAddress)` → Create user + hash password
- `login(email, password)` → Validate + issue JWT token
- `getProfile()` → Return authenticated user data
- **Security**: bcrypt hashing, JWT token generation

**2. Batch Controller** (`batchController.js`)
- `createBatch(batchId, productName, quantity, unit, price, metadata)` 
  - Generate a mocked IPFS hash (no real upload)
  - Generate QR code
  - Call blockchain createBatch()
  - Save to MongoDB
  - Return QR + TX hash
  
- `transferBatch(batchId, toAddress, message, deliveryAddress, transportDetails)`
  - Verify distributor/retailer role
  - Call blockchain transferBatch()
  - Update currentOwner in DB
  - Emit statusHistory entry
  - Return TX hash

- `updateTransportStatus(batchId, status, latitude, longitude, location, notes)`
  - Verify transport role
  - Call blockchain updateStatus()
  - Record GPS tracking
  - Save statusHistory
  - Emit event

- `confirmDelivery(batchId, recipientName, signature, notes, proofImage)`
  - Verify transport role
  - Call blockchain updateStatus('Delivered') (not `confirmDelivery`)
  - Store a mocked proof reference
  - Record proofAt timestamp
  - Mark batch as Delivered

- `recordQuality(batchId, grading, qualityReport, certifications)`
  - Call blockchain recordQuality() when configured
  - Store a mocked report reference
  - Store qualityRecords

- `getAllBatches()` → Return paginated batch list with filters
- `getMyBatches()` → Return batches owned by current user
- `getBatchById(batchId)` → Return full batch details

**3. Payment Controller** (within `batchController.js`)
- `createPaymentOrder(batchId, stage, amount)`
  - Validate sequence (farmer → transport → distributor)
  - Create Razorpay order OR mock order
  - Save to payments object
  - Return order details

- `verifyPayment(batchId, stage, razorpay_order_id, razorpay_payment_id, razorpay_signature)`
  - Validate signature (or mock)
  - Update payment status to "Paid"
  - Add to paymentHistory with method
  - If distributor payment complete, set batch status = "Completed"
  - Emit status history entry

- `getPaymentHistory()` → Return transactions for current user role
- `exportPaymentsCSV()` → **Not implemented**

**4. User Controller** (`userController.js`)
- `getProfile()` → Return current user profile
- `updateProfile(name, phoneNumber, organization, etc.)` → Update user data
- `getAllUsers()` → Controller exists; **no mounted route**
- `getUsersByRole(role)` → Return all users with specific role (for role dropdowns)
- `getUserByWallet(wallet)` → Return user by wallet address

**5. Blockchain Controller** (`blockchainController.js`)
- `verifyBatch(batchId)` ← PUBLIC endpoint
  - Query MongoDB
   - Call smart contract getBatch()
   - Return combined data + verification status
   - Return an explorer link only when a real network is configured; no Sepolia link exists

- `getTransactionDetails(txHash)` ← PUBLIC endpoint
  - Decode transaction
  - Show status, gas used, confirmations
  - Show emitted events

- `getNetworkInfo()` ← PUBLIC endpoint
  - Return network ID, gas price, block number
  - Show connection status

- `getBatchHistory(batchId)` → Return ownership chain
- `getQualityRecords(batchId)` → Return quality history

#### Services

**1. Blockchain Service** (`blockchainService.js`)
```typescript
class BlockchainService {
  // Initialize connection
  async initialize() → Connect to configured RPC (local Hardhat by default)

  // Batch operations
  async createBatch(batchId, ipfsHash) → Call contract + return txHash
  async transferBatch(batchId, toAddress, msg) → Transfer ownership
  async updateBatchStatus(batchId, status, location) → Record status update
  async confirmDelivery(batchId, recipientName) → Mark delivered
  async recordQuality(batchId, qualityHash) → Quality record

  // Read operations
  async getBatch(batchId) → Get batch from contract
  async getBatchHistory(batchId) → Get ownership chain
  async getQualityRecords(batchId) → Get quality history

  // Utility
  async getNetworkInfo() → Return node info
  async estimateGas() → Estimate gas for operations
}
```

**2. IPFS Service** (`ipfsService.js`)
```typescript
class IPFSService {
  async uploadFile(fileBuffer, fileName) → Return random mock Qm... string (no upload)
  async uploadJSON(data) → Return random mock Qm... string (no upload)
  async retrieveFile(hash) → Return mock metadata; no IPFS download
}
```

**3. QR Service** (`qrService.js`)
```typescript
class QRService {
  async generateQR(batchId) → Generate QR code containing batch URL → return base64/SVG
  async generateQRWithData(data) → Create QR with custom data
}
```

#### Models

**1. Batch Model** (`Batch.js`)
```javascript
{
  batchId: String (unique),
  productName: String,
  quantity: Number,
  unit: String,
  price: Number,
  farmer: ObjectId (ref: User),
  currentOwner: ObjectId (ref: User),
  currentOwnerRole: String,
  ipfsHash: String,
  qrCode: String (base64),
  blockchainTxHash: String,
  status: String,
  payments: {
    farmer: { status, amount, orderId, paymentId, paymentMethod, paidAt, ... },
    transport: { status, amount, orderId, paymentId, paymentMethod, paidAt, ... },
    distributor: { status, amount, orderId, paymentId, paymentMethod, paidAt, ... }
  },
  paymentHistory: [
    { stage, amount, orderId, paymentId, paymentMethod, paidByRole, paidToRole, paidAt, ... }
  ],
  gpsTracking: [{ latitude, longitude, location, timestamp }],
  statusHistory: [{ status, message, updatedBy, blockchainHash, timestamp }],
  transferHistory: [{ from, to, timestamp, blockchainHash }]
}
```

**2. User Model** (`User.js`)
```javascript
{
  name: String,
  email: String (unique),
  password: String (hashed),
  role: String,
  walletAddress: String,
  phoneNumber: String,
  organization: String,
  profilePhoto: { fileData, uploadedAt },
  licenseDocument: { fileData, uploadedAt },
  isVerified: Boolean,
  createdAt: Date,
  updatedAt: Date
}
```

### C. Frontend Module (`/frontend`)

#### Pages & Dashboards

**1. Farmer Dashboard** (`FarmerDashboard.js`)
- **Sections**:
  - Create Batch Form (product, quantity, harvest date, location)
  - Image Upload with Preview
  - Mock IPFS hash display (no upload progress)
  - Generated QR Code Display
  - Blockchain TX Hash Confirmation (when configured)
  - My Batches List with Filters
  - Payment History Table (no CSV export)
  - Batch Details Modal

- **Key Features**:
  - Immediate client-side form validation
  - QR code download capability
  - No explorer link (no Sepolia deployment)
  - Statistics card (total batches, completed, pending)

**2. Distributor Dashboard** (`DistributorDashboard.js`)
- **Sections**:
  - Available Batches from Farmers
  - Batch acceptance workflow
  - Batch transfer to Transport
  - Payment history ledger
  - My transferred batches list
  - GPS history panel (no live map)
  - Statistics (accepted, completed)

- **Key Features**:
  - Accept/Reject batch with reason
  - Assign transport transporter
  - Track batch movement
  - Payment confirmation display
  - Blockchain verification badges

**3. Transport Dashboard** (`TransportDashboard.js` - 1600+ lines)
- **Sections**:
  - Statistics (4 cards, refreshed on load)
    - Assigned batches count
    - In transit count
    - Delivered count
    - Pending deliveries
  
  - Interactive Batch Table
    - Search by batch ID / product
    - Filter by status
    - Sortable columns
    - Status badges with colors
    - Action dropdown (Update Status, Confirm Delivery)
  
  - Status Update Modal
    - 4 stages selectable (Picked Up, In Transit, Reached Destination, Delivered)
    - GPS coordinates input
    - Location/notes text field
    - Client-side validation
    - Local-chain TX when configured (or `dev-mock-*`)
    - Success notification with TX hash
  
  - Delivery Confirmation Modal
    - Recipient name input
    - Signature field (canvas)
    - Delivery notes
    - Proof image upload
    - File size validation
    - Mock proof hash (no IPFS upload progress)
    - Blockchain TX confirmation when configured
  
  - Blockchain Verification Panel
    - Recent transactions list
    - No Etherscan links (no Sepolia deployment)
    - Network info if available (not guaranteed)
    - Confirmation counter if available

  - Payment Ledger
    - Batch ID, Amount, Payer, Method, TX ID
    - No CSV export
    - Date range filter
    - Payment status filter

- **Key Features**:
  - GPS history from manual updates
  - No interactive map integration
  - Transaction confirmation UI
  - Loading states during blockchain calls
  - Toast notifications for errors/success
  - Responsive design for mobile drivers

**4. Retailer Dashboard** (`RetailerDashboard.js`)
- **Sections**:
  - Batches Awaiting Decision (Pending Acceptance)
  - Accepted Batches (Ready for Pickup)
  - Quality inspection form
  - Blockchain verification section
  - Payment to Distributor workflow
  - Inventory management
  - Transport tracking
  - Prerequisites display (Farmer/Transport payment status)

- **Key Features**:
  - Accept/Reject batch decision
  - Quality grading and notes
  - Red warning banner showing missing prerequisites
  - "Await Prior Payments" button state
  - Pay Distributor button enabled regardless of farmer/transport status
  - Payment method display
  - QR scanner for batch lookup

**5. Consumer Dashboard** (`ConsumerDashboard.js`)
- **Sections**:
  - Batch verification form (ID or QR)
  - Complete batch journey visualization
  - Farmer information + certifications
  - Transport timeline with GPS
  - Quality records display
  - Blockchain verification section
  - Transaction hash (no Etherscan link)
  - Public data display (no auth required)

#### Key Components

**1. BlockchainBadge Component**
- Shows "Verified on Blockchain" with checkmark when data exists
- Displays TX hash (not clickable to Etherscan)
- Shows confirmation count if available
- Refreshes on load; no live subscription

**2. TransactionHashDisplay Component**
- Shows TX hash in mono font
- Copy to clipboard button
- No Etherscan link
- Loading state when pending

**3. BlockchainVerification Component**
- Full verification card
- Status, TX hash, gas used, block number
- Events emitted list
- Timeline of actions

**4. StatusTimeline Component**
- Visual timeline of batch journey
- GPS points on map
- Status badges with timestamps
- Quality records inline

**5. ProgressTracker Component**
- Multi-step workflow visualization
- Current step highlighting
- Step completion indicators
- Blockchain overlay showing TX status

**6. DistributorBatchCard Component**
- Batch summary card
- Accept/Reject buttons
- Transfer to transport option
- Payment status display
- TX hash confirmation

**7. BatchCard Component**
- Standard batch card with details
- QR code display
- Status badge
- Action buttons

#### State Management

**AuthContext.js**
- Current user state
- Authentication token
- Role-based access
- Login/logout functions

**BlockchainContext.js**
- Connected network info
- Gas price state
- Recent transactions
- Verification status

## 3.2 Implementation Details

### Payment Sequence Validation

**Current Business Rules:**
```
1. Transport Payment Requirement:
   - Transport payment can only be initiated if Farmer payment is "Paid"
   - Block message: "Complete previous payments before proceeding"
   - Backend check: validatePaymentSequence(batch, 'transport')

2. Distributor Payment Requirement (NEW - RELAXED):
   - Distributor payment CAN be initiated even if Farmer/Transport are "Pending"
   - However, UI shows red warning banner with exact missing stages
   - Example: "Missing prerequisites: Farmer (Pending), Transport (Pending)"
   - Button state: ENABLED but displays warning information

3. Payment Method Tracking:
   - Each payment records method: "Razorpay" or "Mock Payment"
   - Method store in both payments[stage] and paymentHistory[]
   - Distributor dashboard shows method in payment ledger
   - Example row: "BATCH-001 | Rs.1,000 | Farmer to Distributor | Razorpay"
```

### Blockchain Integration Flow

1. **Transaction Signing**
   ```
   User Action → Backend API → Ethers.js Contract Instance
   → Sign Transaction (with backend env key)
   → Send to configured chain (local Hardhat in this prototype)
   → Blockchain Confirmation
   → Save TX hash to MongoDB when configured; otherwise save a `dev-mock-*` hash
   ```

2. **Event Emission**
   ```
   Smart Contract Function Execution
   → Emit Event (e.g., StatusUpdated)
   → Event logged to the local chain
   → Backend verifies escrow receipt logs; no contract.on() listener/indexer
   → Events are not exposed through an Etherscan link in this prototype
   ```

3. **Verification**
   ```
   Consumer provides Batch ID
   → API queries MongoDB
   → API calls smart contract getBatch()
   → Compare onchain vs offchain data
   → Return combined verification result
   ```

### GPS Tracking Implementation

**Data Structure**:
```javascript
batch.gpsTracking = [
  {
    latitude: 19.0760,
    longitude: 72.8777,
    location: "Mumbai Distribution Center",
    timestamp: 2024-01-15T10:30:00Z
  },
  {
    latitude: 19.1136,
    longitude: 72.8691,
    location: "In Transit - Highway",
    timestamp: 2024-01-15T11:45:00Z
  },
  // ... more points
]
```

**Location Updates**:
- Transport submits location manually through the API
- Each update can call blockchain updateStatus() when configured
- There is no 15-minute scheduler and no WebSocket feed
- Frontend displays the recorded coordinates; real-time map animation is not implemented

### QR Code Generation

**Process**:
```
1. Backend generates QR containing:
   - Batch ID
   - Verification URL: http://localhost:3000/verify?batchId=BATCH-001
   
2. QR stored as:
   - Base64 PNG data
   - SVG vector format
   
3. Consumer scanning:
   - Mobile browser opens verification URL
   - Frontend retrieves batch via API
   - Shows journey, farmer info, blockchain verification
```

### IPFS Integration — Native Local Kubo (Phase 9B)

**Uploads**:
1. Batch creation image
2. Delivery proof photo
3. Quality reports with attachments
4. Certification/evidence documents

**Actual process**:
```
File → Frontend → Backend (multipart/form-data)
→ Native local Kubo add/pin → real CID + SHA-256
→ Stored in MongoDB with visibility metadata
→ Retrievable through local gateway/API with integrity checks
```

Local Kubo is not a hosted, redundant, or permanence service; CIDs are real but availability depends on the local node and pinning policy.

## 3.3 Tools Used

### Development Tools
| Tool | Purpose | Version |
|------|---------|---------|
| **Visual Studio Code** | Code editor | Latest |
| **Git/GitHub** | Version control | Latest |
| **Node Package Manager** | Dependency manager | v8+ |
| **Postman** | API testing | Latest |
| **MetaMask** | Web3 wallet | Latest extension |

### Blockchain Tools
| Tool | Purpose | Version |
|------|---------|---------|
| **Hardhat** | Smart contract development | 2.29.1 |
| **Ethers.js** | Blockchain interaction | 6.17.0 |
| **Solidity** | Smart contract language | ^0.8.20 |
| **OpenZeppelin** | Security libraries | 5.6.1 |
| **Infura** | Ethereum RPC provider | Configured but not used (no Sepolia deployment) |
| **Etherscan** | Blockchain explorer | Not used (no Sepolia deployment) |

### Backend Tools
| Tool | Purpose | Version |
|------|---------|---------|
| **Node.js** | Runtime environment | 22.18.0 |
| **Express.js** | Web framework | 4.22.3 |
| **MongoDB** | NoSQL database | 7.0.24 local/test |
| **Mongoose** | ODM for MongoDB | 8.24.5 |
| **JWT** | Token authentication | jsonwebtoken 9.0.3 |
| **bcryptjs** | Password hashing | 2.4.3 |
| **Razorpay SDK** | Payment gateway | 2.9.8 |
| **IPFS Client** | IPFS integration point | 60.0.1 installed; disabled/mocked |
| **QRCode** | QR generation | 1.5.4 |
| **Nodemon** | Auto-restart on changes | Development only |

### Frontend Tools
| Tool | Purpose | Version |
|------|---------|---------|
| **React** | UI library | 18.3.1 |
| **React Router** | Client-side routing | 6.30.6 |
| **Axios** | HTTP client | 1.20.0 |
| **Tailwind CSS** | Styling framework | 3.x |
| **Framer Motion** | Animations | 10.18.0 |
| **Lucide React** | Icon library | 0.303.0 |
| **Chart.js** | Data visualization | 4.5.1 |
| **React QR Code** | QR code display | Installed |
| **Google Maps SDK** | Map integration | Not implemented |

### DevOps & Deployment
| Tool | Purpose |
|------|---------|
| **AWS** | Not configured |
| **GitHub Actions** | Not configured |
| **Docker** | Not implemented |
| **nginx** | Not configured |
| **PM2** | Not configured |

## 3.4 Technology Stack

### Frontend Stack
```
React 18.3.1
├── Routing: React Router v6
├── State: Context API
├── Styling: Tailwind CSS
├── Animations: Framer Motion
├── Icons: Lucide React
├── Charts: Chart.js 4.5.1
├── QR Display: react-qr-code
└── HTTP: Axios
```

### Backend Stack
```
Node.js 22.18.0
├── Framework: Express.js 4.22.3
├── Database: MongoDB 7.0.24 (local/test)
├── ODM: Mongoose 8.24.5
├── Authentication: JWT + bcryptjs (10 rounds)
├── Blockchain: Ethers.js 6.17.0
├── File Storage: Mocked IPFS integration point
├── QR Generation: qrcode npm
├── Payments: Razorpay SDK
└── Security: Helmet, CORS, Rate Limiting
```

### Blockchain Stack
```
Ethereum (local Hardhat; Sepolia config present but not deployed)
├── Smart Contract: Solidity ^0.8.20
├── Development: Hardhat 2.29.1
├── Libraries: OpenZeppelin 5.6.1
├── Client: Ethers.js 6.17.0
├── RPC Provider: local Hardhat / optional Infura config
└── Explorer: not used for Sepolia
```

### Database Schema
```
MongoDB
├── Users Collection
│   ├── Authentication (email, hashedPassword)
│   ├── Profile (name, organization, phone)
│   ├── Wallet (walletAddress)
│   └── Role (Farmer/Distributor/Transport/Retailer/Consumer)
│
├── Batches Collection
│   ├── Identification (batchId, productName)
│   ├── Ownership (farmer, currentOwner, currentOwnerRole)
│   ├── Blockchain (ipfsHash, blockchainTxHash, qrCode)
│   ├── Payments (farmer, transport, distributor statuses)
│   ├── Tracking (gpsTracking[], statusHistory[], transferHistory[])
│   └── Metadata (quantities, prices, certifications)
│
└── Indexes
    ├── batchId (unique)
    ├── batch.farmer (for queries)
    ├── batch.currentOwner (for queries)
    └── batch.email (for user lookup)
```

## 3.5 Key Libraries and Frameworks

### Frontend Libraries

**React Ecosystem**:
- **react**: Core UI library for component-based architecture
- **react-router-dom**: Client-side routing with protected routes
- **react-router-private-route**: Not used; route protection is implemented in application code

**Styling & Animation**:
- **tailwindcss**: Utility-first CSS framework for responsive design
- **framer-motion**: Declarative animation library for smooth transitions
- **postcss**: CSS processing for Tailwind integration

**State Management & HTTP**:
- **Context API**: Built-in React for global state (Auth, Blockchain)
- **axios**: Promise-based HTTP client for API requests

**UI Components & Icons**:
- **lucide-react**: 300+ SVG icons (Store, Package, QrCode, etc.)
- **react-qr-code**: QR code generation as React component
- **chart.js**: Data visualization for statistics

**Blockchain Integration**:
- **ethers**: Ethereum provider and contract interaction
- **@web3-react**: Web3 wallet connections (future enhancement)

### Backend Libraries

**Core Framework**:
- **express**: Minimalist web framework for routing and middleware
- **cors**: Enable cross-origin requests
- **helmet**: Security HTTP headers
- **express-rate-limit**: API rate limiting

**Database**:
- **mongodb**: Database driver
- **mongoose**: Schema-based MongoDB ODM with validation

**Authentication & Security**:
- **bcryptjs**: Password hashing (10 rounds)
- **jsonwebtoken**: JWT token generation and verification
- **dotenv**: Environment variable management

**Blockchain & Storage**:
- **ethers**: Ethereum interaction and contract calls
- **ipfs-http-client**: Used with native local Kubo for add/pin/retrieve
- **qrcode**: QR code generation

**Payments**:
- **razorpay**: Payment gateway integration

**Utilities**:
- **multer**: File upload handling
- **express-validator**: Input validation
- **morgan**: HTTP request logging
- **nodemon**: Development auto-reload

### Blockchain Libraries

**Smart Contract Development**:
- **hardhat**: Development environment and testing framework
- **@nomicfoundation/hardhat-toolbox**: Toolbox of common plugins
- **@openzeppelin/contracts**: Audited smart contract implementations
- **@openzeppelin/hardhat-upgrades**: Not used; contracts are not upgradeable

**Version**:
- **Solidity ^0.8.20**: Latest stable version with:
  - Fixed-size arrays
  - `require`-string validation (no custom errors)
  - Safer overflow/underflow handling

---

# 4. TESTING & RESULTS

## 4.1 Testing Strategy

### Unit Testing

**Blockchain Smart Contract Tests**:
```text
Implemented: blockchain/test/
Run: npx hardhat test
Result: 103 passing across 6 suites
```

**Backend API Tests**:
- Backend unit suite: 76/76 passing across 9 suites.
- Backend integration suites: 33/33 passing across 5 suites.
- Run unit: `npx jest tests/unit --runInBand --forceExit`
- Run integration: `npx jest --config jest.integration.config.js --runInBand --forceExit`

**Frontend Component Tests**:
- No frontend unit suite exists.
- No React Testing Library, Jest component tests, or browser E2E tests are configured.
- Phase 7 frontend verification is HTTP route and bundle based.

### Integration Testing

**Implemented suites**: 5 backend integration suites, 33/33 passing using `mongodb-memory-server` and isolated Hardhat networks.

- `escrow.e2e.js` — 12/12 marketplace escrow.
- `supplyChain.e2e.js` — 7/7 Phase 3 supply-chain lifecycle.
- `passport.e2e.js` — 7/7 Phase 7 public passport, privacy, scans, labels, quality, feedback, recalls, and analytics.
- `finance.e2e.js` — 6/6 Phase 5 finance API.
- `phase6Settlement.e2e.js` — 1/1 Phase 6 reconciliation and idempotency.

**Not implemented**:
- No frontend/browser E2E test exists (Playwright/Puppeteer/Selenium not installed).
- No live browser Geolocation/Web Speech E2E test exists; Phase 9 tracking/voice is covered by API/runtime checks.

**Manual API flow script**: `scripts/run-payment-flow-test.ps1` exists and defines 18 steps (health, 4 registrations, 3 logins, transport lookup, batch creation, 3 payment order/verify pairs, transfer, final status). It was **not executed during this audit**, so its result is `NOT AVAILABLE`; no passing 18/18 artifact exists.

## 4.2 Test Results

### Smart Contract Testing Results

```text
Implemented suites: blockchain/test/
  SupplyChain.test.js                15 passing
  MarketplaceEscrow.test.js          11 passing
  CropSaleSettlement.test.js         20 passing
  Microloan.test.js                  28 passing
  Phase6AutomaticRepayment.test.js   17 passing
  EvidenceRegistry.test.js           12 passing
Total: 103 passing
Gas values are measured separately in audit/gas-results.json.
```

### Backend API Testing Results

```text
Backend unit suites: backend/tests/unit/
Result: 76/76 passing across 9 suites (includes Phase 9 tracking, voice, passport, and sustainability tests)

Backend integration suites: backend/tests/integration/
Result: 33/33 passing across 5 suites
Environment: mongodb-memory-server + isolated Hardhat networks
```

### Frontend Testing Results

```text
No frontend unit suite exists.
Frontend production build passes with 13 hook-dependency warnings only.
Development server serves /scan, /passport/:batchId, and /dashboard/admin/passport with HTTP 200.
The current development bundle contains the Phase 7 screens.
No browser E2E runner is installed.
```

### End-to-End Flow Test Results

```text
Implemented: 5 backend integration suites
Result: 33/33 passing
Environment: mongodb-memory-server + isolated Hardhat networks

Live runtime verifiers:
  Phase 4: 65/65
  Phase 5: 133/133
  Phase 6: 40/40
  Phase 7: 52/52
  Phase 8: 45/45
  Phase 9: 15/15 consolidated, 62/62 evidence, 36/36 tracking/voice

`scripts/run-payment-flow-test.ps1` defines 18 steps but was not run during this audit (result `NOT AVAILABLE`). There is no 40+ frontend test suite and no browser E2E suite.
```

## 4.3 System Verification

### Blockchain Verification

No Sepolia verification exists. The only known on-chain evidence is local Hardhat:

```text
SupplyChain deploy
  tx:   0xe3b21d4e3d33b654bfbe72ef919a5bb63209a92e88884231324790c4ea8475e1
  block: 1
  gas:   2,397,030
  source: hardhat-node.log:100

createBatch("BATCH-TEST-001", "QmTestHash123456789")
  tx:   0x40a8a52d1f652b8f930b8e8697bf87bf20c8119c0829192d7742e0f885e6440f
  block: 6
  gas:   319,107
  source: hardhat-node.log:205

MarketplaceEscrow deploy
  tx:   0x34f8dbc28961e4139fe43f4f70a658071bb41bf595da2c671f4a5232eb9a5dcd
  block: 7
  gas:   1,297,185
  source: hardhat-node.log:269
```

The earlier `BATCH-2026-001` block was illustrative, not a recorded transaction.

### Data Integrity Verification

Runtime verifiers compare MongoDB records with the deployed local chain for settlement, Microloan, and passport flows. In addition:

- Phase 7 passport responses expose `verified`, `partially-verified`, `historical-unverified`, `invalid-inconsistent`, `unavailable`, or `off-chain` rather than assuming success.
- A CID/SHA-256 match is only meaningful when retrieval succeeds; it is not evidence that the document is true or safe.
- Product blockchain anchoring is a fake object with `txHash: ''` and `isMock: true` (`backend/controllers/productController.js:98-104`).
- When blockchain env keys are absent, batch writes store `dev-mock-*` hashes.

### Measured Performance (Audit)

From `audit/gas-results.json`:

```text
Audit run: 17 success + 1 deliberate fail + 100 stress = 118 attempts
Success: 117/118 = 99.15%
Excluding deliberate probe: 117/117 = 100%
Stress: 100/100
Latency: 2.021–5.008 ms
Throughput: 100 createOrder in 263.751 ms = 379.146 tx/s

Gas:
  createBatch             319,047
  recordQuality           148,533 / 131,446
  transferBatch           100,076
  updateStatus             66,518
  assignTransporter       156,330
  confirmDelivery (SC)     64,325
  createOrder             229,094 first / 211,994 subsequent
  confirmDelivery (escrow) 37,457
  releasePayment           54,147
  raiseDispute             39,491
  resolveDispute           54,616
  refund                   54,201
  transferOwnership        24,266
```

Not measured: API response times, database query times, 500+ concurrent users, 1,000+ req/s, 10,000 batches/day, P95/P99 API latency, memory usage, frontend bundle size, Lighthouse score, or Sepolia confirmation time.

## 4.4 Verification Checklist

- [ ] Smart contract deploys successfully to Sepolia — **not deployed; local Hardhat only**
- [x] Implemented contract functions execute in tests
- [x] Events emit on tested contract actions
- [x] IPFS upload works with native local Kubo — **real CID/pinning; no Pinata**
- [x] QR codes generate with correct data
- [x] Canonical passport route `/passport/:batchId` opens without login
- [x] Public passport omits farmer name, phone, wallet, finance, and consumer location
- [x] Passport verification states fail closed when chain evidence is unavailable
- [x] Uploaded quality evidence is labelled `Uploaded`, not certified
- [x] Anonymous feedback stays pending until Admin moderation
- [x] Admin recalls preserve a blockchain snapshot and audit trail
- [x] Passport analytics are aggregate-only
- [x] JWT authentication works in integration tests
- [x] Role-based access control is implemented
- [x] GPS coordinates are stored from manual updates
- [x] Payment sequence validation is implemented
- [~] Blockchain TX hashes stored in MongoDB — only when configured; otherwise `dev-mock-*`
- [x] Read-only verification endpoints are accessible
- [x] Farmer/Transport payment sequence is enforced
- [x] Distributor payment can proceed with warnings
- [x] Payment method field is recorded and displayed
- [ ] Dashboard real-time updates — manual refresh/polling only
- [x] Animations are implemented
- [x] Responsive design is implemented
- [ ] CSV export — **not implemented**
- [x] Payment history filtering is implemented
- [ ] 18/18 E2E — **script exists but was not run; 33/33 backend integration tests and 52/52 Phase 7 runtime checks pass**

Legend: `[x]` verified in code/tests; `[~]` conditional; `[ ]` not implemented.

---

# 5. CONCLUSIONS AND FUTURE SCOPE

## 5.1 Conclusions

This project demonstrates a **working local prototype** of a blockchain-based agricultural supply chain transparency platform. It integrates Solidity smart contracts, a Node.js/Express backend, MongoDB, and React dashboards. It is not a production deployment.

### Key Achievements

1. **Blockchain Integration**: Implemented SupplyChain and MarketplaceEscrow contracts (Solidity ^0.8.20), tested on local Hardhat; Sepolia configuration exists but was not deployed

2. **GPS Tracking**: Records GPS coordinates through manual transport status/location updates; no real-time scheduler or WebSocket feed

3. **Business Logic**: Implements payment sequence rules and an escrow flow:
   - Transport payment requires farmer payment completion
   - Distributor payment can proceed with warnings
   - Mock payment fallback exists for development

4. **Architecture**: Modular layered architecture with:
   - **156** route declarations
   - Role-specific dashboards
   - A large Transport dashboard
   - No verified 500+ concurrency result

5. **Verification**: Provides read-only blockchain verification against the local chain when configured, plus Phase 7 public passports with explicit verification states; not a public immutable verification service

6. **Payment Processing**: Razorpay integration with sequence validation and payment method tracking; escrow receipts verified locally

7. **Testing**: Verified results:
   - 103 smart contract tests
   - 76/76 backend unit tests
   - 33/33 backend integration tests
   - 65/65 Phase 4, 133/133 Phase 5, 40/40 Phase 6, 52/52 Phase 7, 45/45 Phase 8, and 15/15 consolidated Phase 9 runtime checks
   - No frontend unit or browser E2E suite

## 5.2 Achievements

| Category | Verified status |
|----------|-----------------|
| **Blockchain** | Local Hardhat deployment only; no Sepolia deployment |
| **Events** | 13 event types defined; no backend listener/indexer |
| **API** | 156 route declarations with RBAC |
| **Dashboards** | Role-specific dashboards; updates are manual/polling |
| **GPS Tracking** | Consent-gated browser tracking, geofence, analytics, privacy-safe public projection; no background/continuous tracking |
| **Payment Processing** | Razorpay/mock flow with sequence validation |
| **IPFS Integration** | Native local Kubo (real add/pin/retrieve); no hosted pinning |
| **QR Codes** | Unique code generation per batch; Phase 7 canonical passport and label routes |
| **Verification** | Read-only local-chain verification plus digest-only EvidenceRegistry |
| **Testing** | 103 contract tests + 76 backend unit tests + 33/33 integration tests; no frontend/unit E2E suite |
| **Documentation** | Technical documentation present; corrected by this audit |
| **Performance** | No API benchmark; measured contract gas/latency only |
| **Security** | JWT auth, bcrypt (10 rounds), Helmet headers; no audit |
| **Scalability** | Not load-tested |

## 5.3 Limitations

1. **Blockchain Deployment**
   - Only local Hardhat is used; no Sepolia or mainnet deployment exists
   - L2 solutions (Polygon, Optimism) are not integrated
   - Mitigation: deploy and verify on a testnet, then evaluate L2

2. **IPFS Storage**
   - Native local Kubo is used; there is no hosted pinning, replication, or permanence guarantee
   - A CID match proves content integrity only when retrieval succeeds; it does not prove truth or safety
   - Mitigation: configure redundant pinning and test retrieval before any production claim

3. **Payment Integration**
   - Only Razorpay is integrated (not multiple gateways)
   - Mock payment and `dev-mock-*` blockchain hashes remain in the code
   - Mitigation: add more payment providers and require real receipts in production

4. **Scalability**
   - No load test was performed
   - MongoDB may need sharding for >1M batches
   - GPS updates are manual; no WebSocket or 5-second polling feed is implemented
   - Mitigation: add load testing and WebSocket support

5. **Mobile Experience**
   - Frontend optimized but not native mobile app
   - Battery/data usage not optimized for field workers
   - Mitigation: Develop native mobile apps

6. **Regulatory Compliance**
   - GDPR, data privacy rules not fully implemented
   - Mitigation: Add data anonymization and deletion features

## 5.4 Future Enhancements

### Phase 2: Advanced Features

1. **Layer 2 Blockchain Integration**
   - Deploy to Polygon (Matic) for lower costs
   - Implement cross-chain verification
   - Add Arbitrum support

2. **Real-Time Communication**
   - WebSocket implementation for live GPS updates
   - Push notifications for batch status changes
   - Real-time payment confirmations

3. **Advanced Analytics**
   - Dashboard with predictive analytics
   - Supply chain bottleneck identification
   - Farmer yield recommendations
   - Seasonal trend analysis

4. **IoT Integration**
   - Temperature & humidity sensors
   - Blockchain recording of sensor data
   - Automatic alerts on anomalies
   - Cold chain verification

5. **AI/ML Features**
   - Quality prediction using images
   - Fraud detection in transactions
   - Price optimization recommendations
   - Demand forecasting

### Phase 3: Ecosystem Expansion

1. **Mobile Applications**
   - Native Android app for Transport
   - iOS app for Retailers
   - Consumer app for verification

2. **Marketplace Integration**
   - Direct farmer-to-consumer marketplace
   - Transparent pricing based on blockchain
   - Quality-based premium pricing

3. **Financial Services and AgriChain Finance Portal**
   - Build a separate Financier/Investor portal with a dedicated dashboard, navigation, and protected finance routes: `/finance`, loan requests, farmer profiles, loans, repayments, transactions, analytics, and finance profile.
   - Add a farmer-facing Finance/Request Loan section to the existing farmer dashboard, including credit score, eligibility, active loan, outstanding balance, repayment history, and loan application status.
   - Add a transparent 0-100 credit score derived from verified crop sales, revenue stability, profitability, repayment history, delivery success, ratings, and profile verification; show factor weights, data quality, insufficient-data states, and limitations. Scores are advisory, not automatic approval or rejection.
   - Implement the full blockchain microloan lifecycle: request, financier review/approval, farmer terms acceptance, funding, disbursement, active loan tracking, repayment, and completion at zero balance.
   - Automatically split verified crop-sale proceeds between the outstanding loan (principal and interest) and the remaining farmer payment; prevent duplicate repayment, preserve audit evidence, and return the remainder to the farmer.
   - Require the farmer to accept the interest rate, repayment amount/percentage, and terms before funding.
   - Add the `Financier` role and RBAC, finance APIs, loan/credit-score/repayment/ledger models, a `Microloan` contract, verified crop-sale settlement integration, and automated tests.
   - Keep all lending demo-only with local test ETH and non-real INR displays; do not use shared backend private keys, fabricated transaction hashes, or mocked settlement as repayment evidence.
   - Automatic repayment depends on the Phase 0 SupplyChain fixes and a verified crop-sale/payment source.
   - Crop insurance integration remains future work.
   - Detailed design and approval gates: `audit/FINANCE_MODULE_IMPLEMENTATION_PLAN.md`.

4. **Interoperability**
   - Integration with existing ERP systems
   - API for third-party systems
   - EDI (Electronic Data Interchange) support

5. **Governance**
   - DAO governance for rule changes
   - Token-based system for incentives
   - Community-driven dispute resolution

### Phase 4: Scale & Sustainability

1. **Multi-Region Deployment**
   - India: Focus on agricultural states
   - Southeast Asia: Regional expansion
   - Global: International produce tracking

2. **Regulatory Compliance**
   - GDPR implementation
   - ISO 27001 certification
   - Agricultural standard compliance (BIS, FSSAI)

3. **Machine Learning Operations (MLOps)**
   - Automated model training pipelines
   - Real-time model deployment
   - Performance monitoring dashboards

4. **Carbon Footprint Tracking**
   - Calculate transportation emissions
   - Track organic farming practices
   - Carbon credit generation

5. **Stakeholder Sustainability**
   - Fair pricing mechanisms
   - Farmer income protection
   - Consumer education programs

## 5.5 Recommendations

### For Deployment

1. **Security Hardening**
   - Implement API rate limiting per user
   - Add CAPTCHA for sensitive operations
   - Enable two-factor authentication
   - Audit all smart contract functions

2. **Database Optimization**
   - Implement MongoDB compression
   - Add read replicas for high availability
   - Set up automated backups
   - Monitor query performance

3. **Blockchain Optimization**
   - Use batching for multiple updates
   - Implement event indexing
   - Cache smart contract reads
   - Monitor gas prices for optimal transaction timing

4. **Performance Tuning**
   - Implement frontend code splitting
   - Add service worker for offline capability
   - Optimize images for different screen sizes
   - Cache static assets at CDN

### For User Experience

1. **Mobile Optimization**
   - Create native mobile apps
   - Optimize GPS update frequency
   - Implement offline mode for drivers
   - Add voice commands for hands-free operation

2. **Accessibility**
   - Support regional languages
   - Add text-to-speech capability
   - Optimize for low-bandwidth connections
   - Provide offline documentation

3. **Education & Training**
   - Create tutorial videos
   - Provide on-site training
   - Develop user manuals in local languages
   - Run workshops with stakeholders

### For Business Model

1. **Monetization Strategy**
   - Transaction fees (0.5-2% per payment)
   - Premium features for advanced analytics
   - SaaS subscription tiers
   - White-label solution for regional operators

2. **Partnership Development**
   - Collaborate with agricultural cooperatives
   - Partner with exporters for international markets
   - Integrate with insurance companies
   - Work with government agencies

3. **Compliance & Legal**
   - Register as a licensed payment processor
   - Obtain data protection certifications
   - Ensure regulatory compliance per region
   - Create terms of service and privacy policy

---

## REFERENCES

### Technical References

1. **Ethereum Smart Contracts**
   - Solidity Documentation: https://docs.soliditylang.org/
   - OpenZeppelin Contracts: https://docs.openzeppelin.com/contracts/
   - Hardhat Documentation: https://hardhat.org/docs

2. **Blockchain Development**
   - Ethers.js Documentation: https://docs.ethers.org/v6/
   - Sepolia Testnet Faucet: https://sepoliafaucet.com/
   - Etherscan API: https://docs.etherscan.io/

3. **Web Development**
   - React Documentation: https://react.dev/
   - Express.js Guide: https://expressjs.com/
   - Node.js Documentation: https://nodejs.org/docs/
   - MongoDB Documentation: https://docs.mongodb.com/

4. **Frontend Frameworks**
   - Tailwind CSS: https://tailwindcss.com/docs
   - Framer Motion: https://www.framer.com/motion/
   - React Router: https://reactrouter.com/

5. **Decentralized Storage**
   - IPFS Docs: https://docs.ipfs.tech/
   - Pinata API: https://docs.pinata.cloud/

6. **Payment Integration**
   - Razorpay Docs: https://razorpay.com/docs/
   - Payment Processing Standards: PCI DSS Guidelines

### Related Research Papers

1. "Blockchain in Supply Chain: A Systematic Literature Review" - IEEE 2023
2. "Smart Contracts for Agricultural Supply Chains" - Springer 2022
3. "GPS-Blockchain Integration for Track-and-Trace Systems" - ACM 2023
4. "Real-time Verification in Decentralized IoT Systems" - IEEE IoT Journal 2022

### Standards & Certifications

1. ISO 27001 - Information Security Management
2. GDPR - General Data Protection Regulation
3. PCI DSS - Payment Card Industry Data Security Standard
4. BIS/FSSAI - Indian Food Safety Standards
5. WCAG 2.1 - Web Content Accessibility Guidelines

---

## APPENDIX

### A. Installation Quick Reference

```bash
# 1. Install Dependencies
npm run install-all

# 2. Configure Environment
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
cp blockchain/.env.example blockchain/.env

# 3. Deploy Smart Contract (local Hardhat)
cd blockchain && npx hardhat run scripts/deploy.js --network localhost

# 4. Start Services
npm start        # Starts all three services in parallel
```

### B. API Endpoints Summary

| Method | Endpoint | Auth | Purpose |
|--------|----------|------|---------|
| POST | /api/auth/register | No | User registration |
| POST | /api/auth/login | No | User login |
| POST | /api/batch/create | JWT | Create batch |
| POST | /api/batch/transfer | JWT | Transfer ownership |
| POST | /api/batch/payment/order | JWT | Create payment |
| POST | /api/batch/payment/verify | JWT | Verify payment |
| GET | /api/blockchain/verify/:id | No | Public verification |
| GET | /api/passport/:batchId | No | Public product passport |
| GET | /api/passport/:batchId/qr.png | No | Public passport QR |
| POST | /api/passport/:batchId/scan | No | Scan telemetry and warnings |
| POST | /api/passport/:batchId/feedback | Optional | Submit feedback for moderation |
| GET | /api/passport/admin/analytics | Admin | Aggregate scan analytics |
| GET | /api/health | No | Server health |

### C. File Structure

```
. (Root)
├── blockchain/                 # Smart contracts
│   ├── contracts/SupplyChain.sol
│   ├── scripts/deploy.js
│   └── hardhat.config.js
├── backend/                   # Express API
│   ├── controllers/
│   ├── models/
│   ├── routes/
│   ├── services/
│   └── server.js
├── frontend/                  # React app
│   ├── src/pages/Dashboard/
│   ├── src/components/
│   ├── src/context/
│   └── src/services/
├── scripts/                   # Manual verification scripts
│   ├── run-payment-flow-test.ps1
│   └── verify-blockchain-integration.js
├── audit/                     # Audit evidence
│   ├── FINAL_AUDIT.md
│   ├── gas-results.json
│   └── solhint.txt
└── docs/                      # Documentation
    ├── README.md
    ├── DEPLOYMENT.md
    └── TESTING.md
```

---

**Report Generated**: April 8, 2026  
**Audit Updated**: 2026-12-08
**Project Status**: LOCAL PROTOTYPE ���������?" NOT PRODUCTION READY
**Phase 3**: crop supply-chain lifecycle implemented and locally runtime-verified
**Phase 4**: crop-sale settlement deployed and runtime-verified locally on Hardhat `31337`; latest regression **65/65** checks
**Phase 5**: finance portal and `Microloan.sol` deployed and runtime-verified locally; **133/133** runtime checks, including on-chain loan creation, funding, disbursement, partial repayment, and early payoff
**Phase 6**: automatic crop-sale repayment deployed and runtime-verified locally; **40/40** runtime checks, including farmer authorization, sale auto-linking, repayment split, balance reconciliation, and replay idempotency
**Phase 7**: consumer QR verification and digital product passports deployed and runtime-verified locally; **52/52** runtime checks, including public passport privacy, verification states, QR/label access, scan warnings, moderated feedback, recalls, analytics, and frontend routes
**Phase 8**: environmental sustainability and consumer eco-passport implemented and runtime-verified locally; **45/45** runtime checks, including factor management, record validation, deterministic `50 kg CO2e` calculation with one incompatible record excluded, off-chain blockchain caveat, public summary privacy, reports, analytics, and frontend app/bundle. No contract change.
**Phase 9**: consent-gated GPS tracking, native local Kubo IPFS, digest-only EvidenceRegistry, and deterministic English/Tamil voice search implemented and runtime-verified; **15/15** consolidated checks, **62/62** evidence-anchoring checks, and **36/36** tracking/voice API checks
**Test Coverage**: 103 contract tests (28 Microloan + 17 Phase 6 + 20 CropSaleSettlement + 11 MarketplaceEscrow + 15 SupplyChain + 12 EvidenceRegistry), 65/65 Phase 4, 133/133 Phase 5, 40/40 Phase 6, 52/52 Phase 7, 45/45 Phase 8, 15/15 consolidated Phase 9, 62/62 Phase 9 evidence, 36/36 Phase 9 tracking/voice, 76/76 backend unit, 33/33 backend integration; frontend production build passes; no browser E2E suite
**Documentation**: Complete, with verified status corrections and Phase 3/4/5/6/7/8/9 evidence

---

*This report documents a working local prototype of a blockchain-based agricultural supply chain platform combining Solidity contracts, a Node.js/Express backend, MongoDB, and React dashboards. Sepolia, IPFS, event indexing, and production operations are not implemented. See `audit/FINAL_AUDIT.md` for the evidence table.*
