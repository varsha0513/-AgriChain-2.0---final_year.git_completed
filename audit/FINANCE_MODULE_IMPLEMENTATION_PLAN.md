# AgriChain Finance Portal and Blockchain Microloan Implementation Plan

**Status:** Planning only. No finance implementation has been started. Implementation is blocked pending explicit approval.
**Date:** 2026-12-04
**Scope:** Separate Financier portal, farmer-facing finance section, credit scoring, loan lifecycle, blockchain microloan contract, verified crop-sale repayment, and supporting tests.
**Baseline:** Phase 1 is complete. Preserve the Phase 1 fixes, the existing marketplace, and the local Hardhat/MetaMask development model.

## 1. Purpose

Define a safe, testable, locally demonstrable agricultural finance module for AgriChain 2.0 without misrepresenting it as a real lending service.

The module must provide:

- A separate protected finance portal for a `Financier` role.
- A farmer-facing finance section in the existing farmer dashboard.
- An explainable credit score based only on available platform data.
- A loan request, review, approval, terms-acceptance, funding, disbursement, repayment, and completion lifecycle.
- Automatic repayment from verified crop-sale proceeds, with the remaining proceeds returned to the farmer.
- An auditable transaction and repayment history.
- Portfolio analytics for the financier.
- Local test-ETH only, with no real INR disbursement and no fabricated on-chain evidence.

## 2. Non-Goals

The following are explicitly out of scope for the first implementation:

- Real-money lending, regulated credit decisions, or claims of credit-bureau equivalence.
- Real INR disbursement or production payment settlement.
- Shared backend private keys or backend-controlled user wallets.
- Mainnet or public-testnet deployment.
- Multi-investor syndication or pooled lending.
- Crop insurance.
- Carbon/sustainability features.
- Automated legal collection, collateral seizure, or credit-bureau reporting.
- Modifying or redeploying the existing Phase 1 `SupplyChain` or `MarketplaceEscrow` contracts without separate approval.

## 3. Existing Architecture Findings

### 3.1 Authentication and roles

- `backend/models/User.js` supports `Farmer`, `Distributor`, `Transport`, `Retailer`, `Consumer`, `Seller`, and `Admin`.
- No `Financier` or `Investor` role exists.
- `backend/middleware/roles.js` provides generic `authorize(...roles)` and a seller-specific verified check.
- `backend/controllers/authController.js` permits self-registration only for non-privileged roles and provisions admins separately.
- `frontend/src/pages/Auth/Login.js` redirects with `/dashboard/${role.toLowerCase()}`.
- `frontend/src/pages/Auth/Register.js` exposes only the current six self-registration roles.
- `frontend/src/components/PrivateRoute.js` redirects unauthorized users to `/dashboard/${role.toLowerCase()}`.
- `frontend/src/components/Navbar.js` has role-specific links for Seller and Admin only.

### 3.2 Farmer and financial data

- `User.farmerProfile` contains identity, license, farm, land, crop, and document fields. Some fields are sensitive and must not be exposed to financiers without masking.
- `Batch` contains the farmer, product, quantity, price, quantity sold, payment records, payment history, delivery state, transport state, and GPS history.
- `Order` and `Payment` contain marketplace product orders and verified escrow settlement.
- `Rating` contains buyer-to-seller ratings tied to orders.
- `Shipment` contains delivery status and GPS timeline.
- The existing marketplace `Product` categories are `Seeds`, `Fertilizers`, `Pesticides`, `Equipment`, and `Other`. It is primarily an agricultural-input marketplace, not a crop-sale marketplace.
- Crop-sale history should therefore come from `Batch` records and verified batch payments, not only from marketplace orders.
- Current `farmerProfile` does not contain reliable expense data. Profitability needs either farmer-declared expense records or an explicit `Unavailable` state.

### 3.3 Settlement and blockchain

- `MarketplaceEscrow.sol` is the strongest existing verified settlement path.
- `backend/services/escrowService.js` verifies receipts and contract events without holding private keys.
- `backend/controllers/paymentController.js` verifies escrow lock and release transactions.
- Batch payments have a Razorpay path and a mock fallback. The mock path creates `pay_mock_*` and `mock_signature` values and must never trigger loan repayment.
- `SupplyChain.sol` still has the ownership/role-transfer and transporter-assignment defects documented in `audit/AGRICHAIN_2_COMPLETE_AUDIT.md`.
- No microloan, repayment, or credit contract exists.
- There is no persistent event indexer.

### 3.4 Frontend and API patterns

- New API modules generally use Axios in `frontend/src/services/api.js`, with a `{ success, message, data }` response envelope.
- `FarmerDashboard.js` already uses tab state for `batches`, `profile`, and `payments`; a `finance` tab can follow the same pattern.
- `chart.js` and `react-chartjs-2` are already installed.
- The frontend build currently passes with warnings; there is no frontend or E2E test suite.

## 4. Design Principles

1. **Verified evidence only.** Loan repayment may be triggered only by a verified settlement. Mock payments, `legacy-demo` hashes, and client-supplied hashes are never accepted as repayment evidence.
2. **No backend custody.** Users sign with MetaMask. The backend may prepare parameters and verify receipts/events, but must not hold user private keys.
3. **Fail closed.** If contract configuration or verification fails, the finance operation must fail rather than create a synthetic success.
4. **Integer money.** Store finance amounts as integer paise off-chain and wei strings on-chain. Never use floating point for balances.
5. **Idempotency.** Funding, repayment, and settlement processing must be safe to retry and must not double-credit or double-debit.
6. **Explainable credit.** The score must expose factor inputs, weights, missing-data handling, and limitations.
7. **Least privilege.** Farmers see their own loans, financiers see only required loan/farm data, and admins perform verification and override actions.
8. **No PII on-chain.** Contracts hold opaque IDs, addresses, amounts, and statuses only.
9. **Opt-in terms.** A farmer must explicitly accept the principal, interest rate, duration, and automatic-repayment terms before funding.
10. **Demo honesty.** UI copy must label test ETH, simulated INR, and prototype credit scoring. No guaranteed approval, real disbursement, or official credit-bureau claims.

## 5. Target Architecture

### 5.1 Layers

Frontend:

- Finance layout and protected pages under `/finance`.
- Farmer dashboard Finance tab and loan request flow.
- Wallet/MetaMask transaction flows for financiers and farmers.

Backend:

- Finance API routes and role middleware.
- Credit scoring service.
- Loan lifecycle service.
- Settlement normalization service.
- Repayment service with idempotency.
- Contract read/verification service.
- Ledger and analytics services.

Database:

- Credit-score snapshots.
- Loans and repayment records.
- Normalized sale settlements.
- Ledger entries.
- Financier profile data and verification state.

Blockchain:

- New `Microloan.sol` contract.
- New crop-sale settlement/split contract, recommended name `CropSaleSettlement.sol`.
- New deployment scripts and deployment JSON files.
- Existing Phase 1 contracts remain untouched.

### 5.2 Recommended end-to-end flow

1. Financier registers and is marked `Pending`.
2. Admin verifies the financier profile.
3. Farmer completes verified profile data and has at least one verified crop sale.
4. Farmer requests a loan from the farmer dashboard.
5. Backend computes and stores an explainable credit score.
6. Financier reviews the request and farmer profile.
7. Financier approves with terms: principal, interest, duration, auto-repayment mode/value, and grace period.
8. Farmer accepts the terms. The accepted terms version and hash are stored.
9. Financier funds the loan through MetaMask.
10. Backend verifies the funding transaction and marks the loan funded.
11. Financier or admin triggers disbursement through the contract; backend verifies the disbursement event.
12. A verified crop sale is settled.
13. Repayment service deducts the configured loan portion, records principal/interest allocation, and returns the remainder to the farmer.
14. Loan completes when outstanding principal and interest reach zero.
15. All events appear in repayment, transaction, and portfolio views.

## 6. Roles and Access Control

### 6.1 New role

Add `Financier` to `User.role`.

Recommended access rules:

- `Financier` can register but starts with `financierProfile.verificationStatus = Pending`.
- Only a `Verified` financier can approve or fund loans.
- `Admin` can verify/reject financiers, recompute credit scores, and resolve exceptional loan states.
- `Farmer` can request loans, accept terms, view their own score, view their own loans, and make manual repayments.
- `Financier` can view loan requests assigned to the platform, masked farmer profiles, their portfolio, repayments, transactions, and analytics.
- No financier can view another financier's portfolio unless an explicit admin role is added later.

### 6.2 Financier profile

Add `User.financierProfile` following the existing seller-profile pattern:

- `organizationName`
- `registrationNumber`
- `licenseNumber`
- `contactNumber`
- `address`, `city`, `state`, `pincode`
- `documents[]` with doc type, file name, file type, data/URL, uploaded time
- `verificationStatus`: `NotSubmitted`, `Pending`, `Verified`, `Rejected`
- `verificationNotes`
- `verifiedBy`, `verifiedAt`
- `profileCompleted`, `completionPercentage`

Do not expose documents or private contact data to farmers.

### 6.3 Routing changes

- Add `requireVerifiedFinancier` middleware.
- Add finance route guards with `protect` and `authorize('Financier')` or `authorize('Financier', 'Admin')`.
- Add a role-home helper so login and unauthorized redirects send:
  - `Financier` to `/finance`
  - Existing roles to `/dashboard/<role>`
- Add `Financier` to the registration role list.
- Add a finance link in `Navbar` for financiers and a finance-specific layout for the portal.

## 7. Database Design

All monetary fields in new finance models use integer paise. On-chain amounts remain strings in wei.

### 7.1 CreditScore

Persist score snapshots so historical decisions remain auditable.

Fields:

- `farmer` reference to `User`
- `score`: number 0-100, or `null` when data is insufficient
- `band`: `Excellent`, `Good`, `Fair`, `NeedsReview`, `InsufficientData`
- `confidence`: `High`, `Medium`, `Low`, `Insufficient`
- `dataQuality`: summary object with counts and missing inputs
- `factors[]`:
  - `key`
  - `label`
  - `weightBps`
  - `effectiveWeightBps`
  - `rawValue`
  - `normalizedScore`
  - `weightedPoints`
  - `status`: `Available`, `Partial`, `Insufficient`, `NoHistory`
  - `explanation`
- `inputsSnapshot`:
  - completed crop sales
  - gross revenue paise
  - declared expenses paise
  - net income paise
  - repayment counts and on-time ratio
  - overdue/default counts
  - delivery success rate
  - dispute/rejection counts
  - average rating and rating count
  - profile verification flags
  - account age and recent activity
  - active loan count
- `eligibility`:
  - `status`: `Eligible`, `ManualReview`, `InsufficientData`
  - `recommendedMaxPrincipalPaise`
  - `suggestedRateRangeBps` (illustrative only)
  - `reasons[]`
- `modelVersion`
- `computedAt`
- `computedBy`
- `isCurrent`
- `supersededAt`

Indexes:

- One current score per farmer: unique partial index on `{ farmer, isCurrent }` where `isCurrent` is true.
- History lookup by farmer and computed time.

Rules:

- Never accept a score from the client.
- Recompute server-side on verified sale, repayment, rating, profile verification, loan status change, daily schedule, or admin request.
- Mark the old snapshot non-current and store a new snapshot.

### 7.2 FarmerFinancialRecord

Needed because the current farmer profile has no reliable expense data.

Fields:

- `farmer`
- `periodStart`, `periodEnd`
- `declaredGrossIncomePaise`
- `declaredExpensesPaise`
- `otherIncomePaise`
- `cropPlan`
- `documents[]`
- `source`: `SelfDeclared`, `Verified`, `Derived`
- `verificationStatus`: `Pending`, `Verified`, `Rejected`, `NotRequired`
- `notes`
- `updatedBy`

Rules:

- Self-declared expenses lower score confidence.
- Derived values must show their source and computation window.
- No farmer financial record is exposed in list endpoints; fetch it only for an authorized detail view.

### 7.3 Loan

Fields:

- `loanId` unique human-readable ID
- `farmer`
- `financier`
- `creditScore` reference and score snapshot
- `request`:
  - `amountPaise`
  - `purpose`
  - `cropSeason`
  - `expectedSaleDate`
  - `farmerNotes`
- `terms`:
  - `principalPaise`
  - `interestRateBps`
  - `durationDays`
  - `totalRepayablePaise`
  - `autoRepaymentMode`: `Percentage` or `FixedAmount`
  - `autoRepaymentValue`
  - `graceDays`
  - `acceptedAt`
  - `termsVersion`
  - `termsHash`
- `status`:
  - `Requested`
  - `UnderReview`
  - `Approved`
  - `Rejected`
  - `TermsAccepted`
  - `Funded`
  - `Active`
  - `Overdue`
  - `Repaid`
  - `Closed`
  - `Cancelled`
  - `Defaulted`
- `approval`:
  - `approvedBy`, `approvedAt`, `decisionNotes`, `rejectionReason`
- `funding`:
  - `fundTxHash`, `fundedAt`, `amountPaise`, `blockNumber`
- `disbursement`:
  - `disburseTxHash`, `disbursedAt`, `blockNumber`
- `balance`:
  - `outstandingPrincipalPaise`
  - `outstandingInterestPaise`
  - `totalRepaidPaise`
  - `nextDueAt`
  - `overdueSince`
- `schedule[]`:
  - due date, principal due, interest due, status
- `contract`:
  - `address`, `chainId`, `onChainLoanId`, `isMock` must remain false
- `timeline[]`
- audit timestamps and `isMock`

Indexes:

- Unique `loanId`.
- `{ farmer, status }`, `{ financier, status }`, `{ createdAt }`.
- Enforce one active loan per farmer in the loan service. A persisted `activeLoanKey` with a unique sparse index may be used if needed.

Rules:

- Terms cannot be changed after the farmer accepts them.
- Funding is not allowed before terms acceptance.
- No float arithmetic.
- No loan can be marked `Repaid` while outstanding principal or interest is non-zero.

### 7.4 SaleSettlement

Normalize every verified sale event before repayment processing.

Fields:

- `settlementId`
- `sourceType`: `BatchPayment`, `OrderEscrow`, `CropSaleEscrow`
- `sourceId`
- `farmer`
- `payer`
- `grossAmountPaise`
- `currency`
- `verification`:
  - `method`
  - `paymentId`
  - `txHash`
  - `signatureVerified`
  - `contractAddress`
  - `chainId`
  - `blockNumber`
- `isMock` must be false for repayment processing
- `status`: `Verified`, `Processing`, `Processed`, `Failed`, `Skipped`
- `processedAt`
- `repayment` reference

Indexes:

- Unique `{ sourceType, sourceId }`.
- Index by farmer and verification time.

Rules:

- Only verified, non-mock settlements can create repayments.
- A settlement without an active loan is marked `Skipped` and leaves the farmer proceeds untouched.

### 7.5 Repayment

Fields:

- `repaymentId`
- `loan`
- `farmer`
- `financier`
- `sourceType`: `CropSaleSettlement`, `Manual`, `AdminAdjustment`
- `saleSettlement` reference
- `grossSaleAmountPaise`
- `amountPaise`
- `principalPaise`
- `interestPaise`
- `farmerRemainderPaise`
- `status`: `Pending`, `Confirmed`, `Failed`, `Reversed`
- `txHash`, `blockNumber`, `chainId`, `contractAddress`
- `idempotencyKey` unique
- `failureReason`
- `recordedBy`
- `confirmedAt`
- audit timestamps

Rules:

- `amountPaise` may not exceed the outstanding total.
- Interest is allocated first, then principal, unless a different documented rule is approved.
- Rounding must preserve total value and never create extra paise.
- Duplicate settlement processing must return the existing repayment, not create another.

### 7.6 LedgerEntry

Single ledger for finance history and analytics.

Fields:

- `entryId`
- `type`: `LoanRequested`, `LoanApproved`, `LoanFunded`, `LoanDisbursed`, `RepaymentReceived`, `FarmerRemainder`, `Fee`, `Adjustment`, `LoanClosed`
- `direction`: `Credit`, `Debit`, `Neutral`
- `farmer`, `financier`, `loan`, `repayment`, `settlement`
- `amountPaise`
- `status`
- `txHash`
- `description`
- `metadata`
- `createdAt`

Rules:

- Ledger entries are append-only for normal operations.
- Corrections use explicit reversal/adjustment entries with an admin audit trail.

## 8. Credit Scoring Methodology

### 8.1 Principles

- Score is an advisory prototype, not an official credit-bureau score.
- The same score and factor explanation should be visible to the farmer and authorized financier.
- Missing data is not treated as zero.
- Insufficient data produces `InsufficientData`, not automatic rejection.
- The financier makes the final approval decision; the score does not auto-approve or auto-reject.

### 8.2 Base factors and weights

| Factor | Weight | Primary inputs |
|---|---:|---|
| Repayment conduct | 30% | on-time repayments, overdue count, defaults |
| Sales and revenue stability | 20% | verified completed crop sales, gross revenue, monthly consistency, recency |
| Profitability | 15% | verified/declared expenses, net income, margin |
| Delivery and fulfillment | 10% | completed deliveries, rejected/disputed sales |
| Ratings and reputation | 10% | average rating and rating count |
| Verification and profile completeness | 10% | verified identity/license, land/crop data, profile completion |
| Tenure and platform activity | 5% | account age, recent verified activity |

### 8.3 Normalization

- Each available factor is normalized to 0-100.
- Missing factors are marked `Insufficient` or `NoHistory`.
- When a factor is unavailable, its weight is redistributed proportionally across available factors and both base and effective weights are shown.
- The final score is the weighted sum of available factors, rounded to the nearest integer.
- Transparent adjustments may be applied for serious conduct issues, such as an active overdue balance or default history; each adjustment must appear in the factor/explanation list.

### 8.4 Minimum data rules

Return a numeric score only when:

- Identity or license verification is present, and
- The farmer has at least one verified completed crop sale in the scoring window, and
- Profile completion is at least the configured minimum.

Otherwise:

- `score = null`
- `band = InsufficientData`
- `eligibility.status = InsufficientData` or `ManualReview`
- UI explains what data is missing.

A farmer with no loan history can still receive a provisional score if sales and profile data are sufficient. The repayment factor is then `NoHistory`, confidence is capped at `Medium`, and the effective weights are displayed.

### 8.5 Bands and indicative limits

Illustrative only; all limits are configuration values and are not production credit policy.

| Score | Band | Indicative maximum principal |
|---:|---|---|
| 80-100 | Excellent | up to 6x average monthly net income, capped by configuration |
| 65-79 | Good | up to 4x average monthly net income |
| 50-64 | Fair | up to 2x average monthly net income, manual review recommended |
| 0-49 | NeedsReview | underwriting review required; no automatic approval |
| null | InsufficientData | manual review only |

The financier may offer a lower amount or rate. The plan should not hard-code a claim that a score guarantees funding.

### 8.6 Recalculation and audits

Recompute and persist a new snapshot when:

- A verified crop sale is processed.
- A repayment is confirmed.
- A loan changes status.
- A rating or farmer verification changes.
- A daily scheduled recomputation runs.
- An admin requests recomputation.

Each snapshot stores `modelVersion`, input counts, data quality, factor explanations, and the computed time.

## 9. Loan Lifecycle

### 9.1 Request

- Farmer submits amount, purpose, crop season, expected sale date, and notes.
- Backend validates amount bounds and budget, fetches the current credit score, and rejects stale/missing score states with a clear message.
- Backend may allow submission while score is `InsufficientData`, but marks the request for manual review. Do not silently reject.

### 9.2 Review and approval

- Financier views masked farmer identity, verified sales, revenue charts, expense/income data if available, score factors, existing loans, and repayment history.
- Financier approves with terms or rejects with a reason.
- Approval amount may not exceed the requested amount or configured maximum.
- Terms must be explicit and stored server-side.

### 9.3 Farmer terms acceptance

- Farmer sees principal, total repayable, interest rate, duration, automatic repayment mode/value, grace period, and example sale scenarios.
- Farmer accepts. Store `acceptedAt`, `termsVersion`, and a deterministic `termsHash`.
- No funding is possible before acceptance.

### 9.4 Funding and disbursement

- Financier funds through MetaMask using contract parameters returned by the backend.
- Backend verifies the successful receipt and `LoanFunded` event before marking the loan funded.
- Disbursement is a separate verified transaction unless a later approved design combines funding and disbursement.
- Backend verifies the farmer address and disbursement event before marking the loan active.
- No fake transaction hash or backend private-key signing is permitted.

### 9.5 Repayment

- Automatic repayment is triggered only by a verified sale settlement.
- Manual repayment is allowed from the farmer dashboard.
- Partial repayment is allowed.
- Interest is paid before principal by default.
- No amount above the outstanding balance is accepted.
- Once both balances reach zero, mark `Repaid` and append a `LoanClosed` ledger entry.

### 9.6 Overdue and default

- Each loan has a schedule and/or due date.
- If overdue beyond the grace period, mark `Overdue` and notify the farmer and financier.
- Default is an explicit admin action after the configured grace period; it does not trigger seizure or real collection.
- No automatic credit-bureau reporting.
- One active loan per farmer is recommended for the first implementation.

## 10. Automatic Repayment Design

### 10.1 Critical constraint

The existing batch payment flow has a Razorpay path and a mock fallback. The mock path is not a verified sale and must not be used for repayment. Direct Razorpay payments also do not provide automatic split custody in the current code.

The existing marketplace is an input-product marketplace, and product sellers use the `Seller` role, not the `Farmer` role. Do not attach automatic crop-loan repayment to those product orders in the first implementation.

### 10.2 Recommended settlement rails

1. **Recommended for the local demonstration:** add a new `CropSaleSettlement.sol` contract for a verified batch-linked crop sale. The buyer locks test ETH; on delivery confirmation, the contract splits the proceeds between the microloan repayment and the farmer remainder.
2. **Future production path:** use a payment gateway with a supported split/route product, verified webhooks/signatures, and reconciliation. This is not the local demo path.
3. **Not acceptable:** treating mock Razorpay verification, client-entered values, or fake hashes as repayment evidence.

### 10.3 Processing sequence

1. A settlement is verified from a receipt/event or a live gateway signature.
2. Create or find a `SaleSettlement` using the unique source key.
3. Reject or skip if `isMock` is true.
4. Find the farmer's single active loan.
5. If no active loan, mark the settlement `Skipped`; the farmer receives the full verified proceeds.
6. Calculate repayment:
   - `Percentage` mode: `min(gross * autoRepaymentValue, outstandingTotal)`.
   - `FixedAmount` mode: `min(configured amount, outstandingTotal)`.
   - Enforce a configured maximum repayment percentage so the default demo does not sweep the entire sale. A maximum of 50% is recommended for the prototype unless the approved terms explicitly justify otherwise.
7. Allocate repayment to interest first, then principal.
8. Create an idempotent `Repayment` record in `Pending`.
9. Execute the on-chain split or verified gateway split.
10. Verify the receipt/events, then mark the repayment `Confirmed` and update the loan balances and ledger atomically.
11. Send the remainder to the farmer in the same split transaction.
12. If outstanding reaches zero, mark the loan `Repaid` and emit/record `LoanClosed`.

### 10.4 Failure and retry

- If the split transaction fails, do not mark the repayment paid or reduce the loan balance.
- Retry with the same idempotency key.
- Reconcile the settlement, repayment, and chain receipt before retrying.
- If partial settlement is possible, store both the repayment and farmer-remainder legs and reconcile them separately.
- Log failures for admin review; never synthesize success.

### 10.5 Existing batch-payment hook

When live Razorpay verification succeeds for the `farmer` stage:

- Confirm the signature, payment method, recipient farmer, and amount.
- Create a `SaleSettlement`.
- Trigger repayment only if the live-gateway or approved split path is available.
- If the current environment is using mock payment or direct-to-farmer settlement, skip automatic repayment and clearly label the loan as not auto-repayable in that environment.

This preserves honest behavior and prevents fake repayment evidence.

## 11. Smart Contract Design

### 11.1 New contracts only

Do not modify or redeploy the Phase 1 `SupplyChain` or `MarketplaceEscrow` contracts as part of this module. New contracts should be additive.

### 11.2 Microloan.sol

Purpose: record and enforce the on-chain loan lifecycle.

Recommended state:

- Loan ID (opaque bytes or string)
- Farmer address
- Financier address
- Principal
- Interest rate in basis points
- Duration
- Auto-repayment percentage in basis points
- Outstanding principal and interest
- Status
- Created, funded, disbursed, repaid timestamps
- Contract owner/admin
- Paused state

Recommended functions:

- `fundLoan(...)` payable by the approved financier
- `disburseLoan(...)` by financier or admin
- `repayLoan(...)` payable by farmer or an authorized settlement contract
- `quoteRepayment(loanId, grossAmount)` view
- `markDefault(...)` by admin, with audit event
- `pause` / `unpause` by admin
- `getLoan(...)` view
- Ownership/admin transfer

Recommended events:

- `LoanFunded`
- `LoanDisbursed`
- `LoanRepaymentReceived`
- `LoanClosed`
- `LoanDefaulted`
- `LoanPaused` / `LoanUnpaused`

Controls:

- Solidity `^0.8.20`
- OpenZeppelin `ReentrancyGuard`, `Pausable`, and appropriate access control
- Checks-effects-interactions
- Verify financier, farmer, loan status, amount, and duplicate operations
- No PII on-chain

### 11.3 CropSaleSettlement.sol

Purpose: hold verified crop-sale funds and split them automatically at release.

Recommended model:

- Buyer creates a sale with a sale ID, farmer address, amount, and optional loan ID.
- Buyer deposits test ETH.
- Delivery confirmation authorizes release.
- On release:
  - If a valid active loan exists, calculate the repayment, call `Microloan.repayLoan` or an authorized `repayFor` method, and send the remainder to the farmer.
  - If no valid loan exists, send the full amount to the farmer.
- Admin can resolve disputes/refund according to explicit contract rules.
- Emit events for sale creation, repayment applied, farmer remainder, refund, and resolution.

Controls:

- Reentrancy guard
- Checks-effects-interactions
- No duplicate release
- Validate farmer, amount, and loan state
- Authorized settlement contract only for automatic loan repayment
- No fake or off-chain-only settlement event

### 11.4 Deployment

Add:

- `blockchain/scripts/deployMicroloan.js`
- `blockchain/scripts/deployCropSaleSettlement.js`
- Deployment JSON files for local addresses and chain ID
- Contract unit tests

Do not redeploy existing contracts. New addresses must be loaded from configuration and must fail closed when absent.

## 12. Backend APIs

### 12.1 Route groups

- `/api/finance/loans`
- `/api/finance/loan-requests`
- `/api/finance/repayments`
- `/api/finance/transactions`
- `/api/finance/analytics`
- `/api/finance/farmers`
- `/api/finance/profile`

### 12.2 Proposed endpoints

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/finance/dashboard` | Financier, Admin | Portfolio KPIs and recent activity |
| GET | `/api/finance/loan-requests` | Financier, Admin | List pending/review requests with filters |
| GET | `/api/finance/loans` | Financier, Admin | List loans with status filters |
| GET | `/api/finance/loans/my` | Farmer | Farmer's own loans |
| GET | `/api/finance/loans/:id` | Participant, Admin | Loan detail and timeline |
| POST | `/api/finance/loans` | Farmer | Submit loan request |
| PATCH | `/api/finance/loans/:id/approve` | Verified Financier, Admin | Set terms and approve |
| PATCH | `/api/finance/loans/:id/reject` | Verified Financier, Admin | Reject with reason |
| POST | `/api/finance/loans/:id/accept-terms` | Farmer owner | Accept terms and hash |
| POST | `/api/finance/loans/:id/fund` | Verified Financier | Return wallet transaction parameters |
| POST | `/api/finance/loans/:id/confirm-funding` | Verified Financier | Verify funding receipt/event |
| POST | `/api/finance/loans/:id/confirm-disbursement` | Financier, Admin | Verify disbursement receipt/event |
| POST | `/api/finance/loans/:id/repay` | Farmer owner or Admin | Prepare manual repayment |
| POST | `/api/finance/loans/:id/confirm-repayment` | Farmer owner or Admin | Verify manual repayment |
| GET | `/api/finance/repayments` | Financier, Farmer, Admin | Role-scoped repayment history |
| GET | `/api/finance/transactions` | Financier, Farmer, Admin | Role-scoped ledger history |
| GET | `/api/finance/analytics` | Financier, Admin | Portfolio and crop-sale analytics |
| GET | `/api/finance/farmers/:id` | Financier, Admin | Masked farmer financial profile |
| GET | `/api/finance/farmers/:id/credit-score` | Financier, Admin, Farmer owner | Current score and factor breakdown |
| POST | `/api/finance/farmers/:id/recompute-score` | Admin | Recompute and persist a snapshot |
| GET | `/api/finance/profile` | Financier | Financier profile |
| PUT | `/api/finance/profile` | Financier | Update financier profile |
| GET | `/api/admin/financiers` | Admin | Pending/verified financier queue |
| PATCH | `/api/admin/financiers/:id/verify` | Admin | Verify or reject a financier |

Internal settlement processing should be a service call, not a public client endpoint. If a retry endpoint is needed, restrict it to Admin.

### 12.3 Services

- `creditScoreService.js`: collect data, normalize factors, persist snapshots.
- `loanService.js`: validate transitions, approval, terms, eligibility.
- `loanContractService.js`: load contracts, verify receipts/events, fail closed.
- `settlementService.js`: normalize verified sale events and prevent duplicates.
- `repaymentService.js`: compute split, allocate interest/principal, update loan and ledger.
- `financeAnalyticsService.js`: aggregate KPIs and chart series.

### 12.4 Validation and response rules

- Validate all amounts, IDs, statuses, and role ownership server-side.
- Use the existing `{ success, message, data }` envelope.
- Paginate list endpoints.
- Return masked farmer data; never return Aadhaar or uploaded document contents in finance list endpoints.
- Return explicit errors for invalid transitions, duplicate settlements, mock evidence, missing contracts, and insufficient balance.

## 13. Frontend Plan

### 13.1 Finance portal routes

The protected finance portal must use the requested routes:

- `/finance`
- `/finance/loan-requests`
- `/finance/farmers/:id`
- `/finance/loans`
- `/finance/loans/:id`
- `/finance/repayments`
- `/finance/transactions`
- `/finance/analytics`
- `/finance/profile`

All finance routes require an authenticated `Financier` or `Admin` role, except the farmer's own finance views which live in the farmer dashboard.

### 13.2 Layout and visual direction

- Create `FinanceLayout` with a dedicated sidebar and header.
- Use a navy, white, and green palette distinct from the farmer dashboard.
- Responsive desktop/tablet/mobile behavior.
- Use existing `Card`, `Button`, `LoadingSpinner`, and chart components where suitable.
- Add consistent empty states, error states, loading skeletons, and transaction status feedback.

### 13.3 Finance pages

Finance Dashboard:

- Available test-wallet balance
- Total funds disbursed
- Outstanding principal
- Active, completed, pending, and overdue loans
- Interest earned
- Recent requests and repayments
- Portfolio charts

Loan Requests:

- Search and status filters
- Farmer summary, requested amount, score band, expected sale date
- Review, approve, reject actions
- Clear warning when score data is insufficient

Farmer Financial Profile:

- Masked identity and verification badges
- Farm location, land area, crop type
- Verified sales and revenue charts
- Declared/verified expenses and net income
- Existing loans and repayment history
- Delivery success, disputes, ratings
- Credit-score factor breakdown
- Data-quality and confidence labels

Loans:

- Active, overdue, completed, rejected views
- Principal, outstanding, interest, next due date
- Loan detail with timeline and contract references

Repayments:

- Automatic vs manual repayment records
- Gross sale, loan deduction, principal, interest, farmer remainder
- Transaction hash and verification status
- Filters by loan, farmer, date, and status

Transactions:

- Ledger entries for funding, disbursement, repayment, remainder, and closure
- Direction and status filters
- No fake or placeholder transactions

Analytics:

- Portfolio concentration
- Disbursement and repayment trends
- Average loan size, interest, duration
- Overdue and completion rates
- Crop/season distribution where verified data allows

Finance Profile:

- Financier organization details
- Verification status and documents
- wallet address
- Profile completion

### 13.4 Farmer dashboard finance section

Add a `Finance` tab to `FarmerDashboard.js` following the existing tab pattern.

Show:

- Credit score with band and factor explanations
- Data-quality/insufficient-data message
- Available loan eligibility or manual-review status
- Request Loan button and form
- Pending applications
- Active loan, outstanding balance, next due date
- Repayment history
- Remaining farmer payment records from auto-repayment
- Terms acceptance flow
- Clear demo-only disclosure

Add a compact finance summary card near the top of the farmer dashboard, not only inside the tab.

### 13.5 Authentication and navigation changes

- Add `Financier` to login/registration pathways.
- Use a shared role-home helper instead of hard-coded `/dashboard/${role}` redirects.
- Add `Financier` role styling and `/finance` link to `Navbar`.
- Ensure unauthorized users are redirected to their correct home route.
- Ensure the finance layout does not expose farmer or marketplace controls that the financier should not use.

### 13.6 Charts and formatting

- Use existing `chart.js` and `react-chartjs-2`.
- Use `Intl.NumberFormat('en-IN')` for display.
- Label all amounts as demo INR/test values.
- Do not display charts when there is no verified data; show an explicit empty state instead.

## 14. Security and Privacy

### 14.1 Access control

- Add and enforce `Financier` role checks at both route and service layers.
- Prevent IDOR by verifying farmer/loan ownership on every detail and mutation.
- Do not trust role, score, outstanding balance, or repayment amount from the client.
- Require verified financier status before approval/funding.

### 14.2 Sensitive data

- Never send Aadhaar, ID documents, or private contact details to financiers by default.
- Show masked identity, verification status, and only financially relevant data.
- Restrict document access to the owner and admin verification views.
- Do not place PII on-chain.
- Add consent language for sharing financial data with the financier.

### 14.3 Financial integrity

- Use integer paise and string wei.
- Use idempotency keys and unique indexes for settlement and repayment.
- Verify contract addresses, chain ID, event names, IDs, amounts, and recipient addresses.
- Fail closed on missing contract configuration.
- Reject mock/legacy-demo transaction evidence.
- Use append-only ledger entries and admin audit trails for corrections.
- Use atomic single-document updates with idempotency; use Mongo transactions only if the deployment supports them.

### 14.4 Blockchain

- Reentrancy guards and checks-effects-interactions.
- Access control for funding, disbursement, settlement, default, pause, and ownership.
- Pause mechanism for incidents.
- No backend private keys for user operations.
- No testnet/mainnet claims.
- Deployment keys remain local/environment-only and are not committed.

### 14.5 API hardening

- Rate-limit finance endpoints.
- Validate and size-limit all inputs.
- Return safe error messages without secrets.
- Log security-relevant actions, not sensitive data.
- Keep existing Helmet/CORS settings and review them before production.

## 15. Testing Plan

### 15.1 Unit tests

- Credit-score factor normalization.
- Missing-data redistribution.
- Insufficient-data behavior.
- Band boundaries.
- Overdue/default adjustments.
- Repayment allocation between interest and principal.
- Rounding and maximum-repayment rules.
- Idempotent settlement and repayment handling.
- Loan state transition guards.

### 15.2 API/integration tests

- Financier registration and verification.
- Farmer loan request.
- Financier approval and rejection.
- Farmer terms acceptance.
- Unauthorized role access.
- Funding confirmation with valid/invalid tx evidence.
- Disbursement confirmation.
- Verified settlement triggers repayment.
- Mock settlement does not trigger repayment.
- Duplicate settlement does not double-repay.
- Remaining payment returns to farmer.
- Loan completion at zero balance.
- Audit and ledger records.

### 15.3 Contract tests

- Fund, disburse, and repay happy path.
- Unauthorized financier/farmer/admin actions.
- Invalid loan status transitions.
- Insufficient funding.
- Duplicate repayment.
- Reentrancy attempt.
- Crop-sale split with and without an active loan.
- Farmer remainder calculation.
- Dispute/refund path.
- Pause behavior.

### 15.4 Frontend checks

- Protected route behavior for Financier, Farmer, and Admin.
- Finance layout responsiveness.
- Empty/loading/error states.
- Wallet transaction success/failure states.
- Farmer terms acceptance.
- No hard-coded financial data.

### 15.5 End-to-end local scenario

1. Start local Hardhat, deploy new contracts.
2. Start MongoDB, backend, and frontend.
3. Create/verify a financier and a farmer.
4. Generate verified crop-sale data.
5. Farmer requests a loan.
6. Financier approves terms and funds.
7. Farmer accepts terms and receives disbursement.
8. Buyer settles a crop sale.
9. Verify automatic repayment, farmer remainder, ledger entries, and loan balance.
10. Complete repayment and confirm the loan closes at zero.

### 15.6 Useful verification commands

- `npx hardhat test` in `blockchain`
- `npm run test:integration` in `backend`
- Targeted backend unit tests with Jest
- `npm run build` in `frontend`
- Contract deployment and receipt checks on local Hardhat only

## 16. Dependencies, Risks, and Constraints

### 16.1 Dependencies

- Phase 0 SupplyChain fixes for any loan logic that depends on reliable batch ownership.
- A verified crop-sale settlement source for automatic repayment.
- MetaMask-connected accounts for financier, farmer, and buyer transactions.
- Local Hardhat deployment and deployment-address configuration.
- Admin verification of financier profiles.
- Reliable farmer expense data for profitability scoring; otherwise use lower confidence.

### 16.2 Key risks

- **Settlement ambiguity:** existing batch payments are not a true escrow and have a mock path. Automatic repayment cannot be honestly demonstrated from mock payments.
- **Marketplace mismatch:** current marketplace product sales are not crop sales and use the Seller role.
- **Sensitive data exposure:** farmer identity documents must not leak into financier APIs or UI.
- **State drift:** chain and database must be reconciled through verified receipts/events.
- **Double repayment:** must be prevented with unique settlement keys and idempotent service design.
- **Score misuse:** a numeric score may be treated as an approval guarantee; UI and API must present it as advisory.
- **Scope growth:** a new crop-sale settlement contract and UI flow are required for trustworthy automatic repayment.
- **No existing frontend test suite:** add route-level and state tests where practical.

### 16.3 Constraints

- No contract redeploy or modification of Phase 1 contracts without approval.
- No DB reset or destructive migration without approval.
- No real INR, real lending, or production compliance claims.
- No shared backend private keys.
- No fabricated transaction hashes.
- No hidden mocks presented as verified evidence.

## 17. Implementation Phases

### Phase F0 - Approval and prerequisites

- Approve this plan and the settlement-rail decision.
- Confirm Phase 0 SupplyChain fixes are complete or explicitly waived for finance-only local work.
- Confirm the new-contract approach.
- Confirm local test-ETH-only behavior.

### Phase F1 - Roles, models, scoring, and APIs

- Add `Financier` role and profile.
- Add finance models and indexes.
- Implement credit-score service and snapshots.
- Implement loan request/approval/terms APIs.
- Add finance RBAC and admin verification endpoints.
- Add backend tests.

### Phase F2 - Finance portal and farmer finance UI

- Add finance layout and protected routes.
- Build dashboard, loan requests, farmer profile, loans, repayments, transactions, analytics, and profile pages.
- Add farmer dashboard Finance tab and request flow.
- Add role-home redirects and navigation.
- Add loading/empty/error states and demo disclosures.

### Phase F3 - Contracts, funding, and disbursement

- Add `Microloan.sol`, deployment script, and tests.
- Add backend contract verification service.
- Add funding and disbursement flows.
- Add transaction/ledger views.
- Verify fail-closed behavior.

### Phase F4 - Automatic repayment

- Add `CropSaleSettlement.sol` or the approved split mechanism.
- Add verified settlement normalization.
- Add repayment service with idempotency and allocation rules.
- Integrate the verified batch/live-gateway hook.
- Add farmer remainder handling and loan closure.
- Add end-to-end tests.

### Phase F5 - Analytics, hardening, and final validation

- Add portfolio and repayment analytics.
- Add security/privacy checks.
- Add rate limiting and audit trails.
- Run contract, backend, and frontend validation.
- Produce an implementation report with evidence and limitations.

## 18. Acceptance Criteria

The module is acceptable only when all of the following are demonstrated:

1. A `Financier` can register, be verified, log in, and reach only the protected `/finance` portal.
2. A farmer can view a transparent credit score and request a loan from the farmer dashboard.
3. A financier can review a masked farmer profile, approve terms, and reject with a reason.
4. A farmer must accept terms before funding.
5. Funding and disbursement require verified local-chain receipts/events.
6. A verified crop sale automatically applies a configured repayment portion to the loan.
7. The entire sale is not swept by default; the remaining amount is returned to the farmer.
8. Mock payments, fake hashes, and legacy-demo evidence cannot trigger repayment.
9. Duplicate settlement processing cannot double-repay.
10. Interest and principal allocation is stored and displayed.
11. The loan closes only when outstanding principal and interest are zero.
12. Financier dashboard shows disbursed, available, outstanding, active, completed, pending, overdue, repayment, and interest totals.
13. Farmer profile shows revenue, expenses where available, net income, repayment history, delivery success, ratings, and score factors.
14. Repayment, transaction, and analytics pages use real database/chain data and show empty states when data is unavailable.
15. Role, ownership, IDOR, duplicate, and invalid-transition tests pass.
16. Existing Phase 1 tests continue to pass.
17. The UI and documentation clearly label test ETH, simulated INR, and prototype credit scoring.
18. No contract redeploy, DB reset, secret exposure, or fabricated evidence is introduced without explicit approval.

## 19. Open Decisions Requiring Approval

1. **Automatic repayment rail:** approve the recommended new `CropSaleSettlement` contract for local demonstration, or choose a different verified rail.
2. **Financier onboarding:** confirm self-registration with admin verification, or require admin-provisioned accounts.
3. **Single financier per loan:** recommended for the first implementation. Confirm that multi-investor funding is deferred.
4. **One active loan per farmer:** recommended. Confirm whether multiple concurrent loans should be allowed later.
5. **Expense data:** confirm farmer-declared expenses with lower confidence are acceptable for profitability scoring.
6. **Repayment cap:** confirm a default maximum automatic repayment percentage, recommended at 50% or less.
7. **Contract changes:** confirm that the new contracts are additive and that existing Phase 1 contracts will not be modified or redeployed.
8. **Admin scope:** confirm the admin verification/recompute endpoints and screens are included in the first implementation.

## 20. File Impact Summary

### New backend files

- `backend/models/CreditScore.js`
- `backend/models/FarmerFinancialRecord.js`
- `backend/models/Loan.js`
- `backend/models/SaleSettlement.js`
- `backend/models/Repayment.js`
- `backend/models/LedgerEntry.js`
- `backend/controllers/financeController.js` or split loan/credit/analytics controllers
- `backend/routes/financeRoutes.js`
- `backend/services/creditScoreService.js`
- `backend/services/loanService.js`
- `backend/services/loanContractService.js`
- `backend/services/settlementService.js`
- `backend/services/repaymentService.js`
- `backend/services/financeAnalyticsService.js`
- Finance and contract tests

### Modified backend files

- `backend/models/User.js`: add role and financier profile
- `backend/middleware/roles.js`: add verified-financier guard
- `backend/controllers/authController.js`: include financier profile and registration role
- `backend/routes/authRoutes.js` or admin routes as needed
- `backend/server.js`: register finance routes
- `backend/controllers/batchController.js`: verified-settlement hook only, no mock repayment
- `backend/controllers/paymentController.js` and/or `orderController.js`: optional verified order hook only where role/data qualify
- `.env.example`: blank finance contract addresses and configuration

### New blockchain files

- `blockchain/contracts/Microloan.sol`
- `blockchain/contracts/CropSaleSettlement.sol`
- `blockchain/scripts/deployMicroloan.js`
- `blockchain/scripts/deployCropSaleSettlement.js`
- Contract tests and local deployment JSON files

### New frontend files

- `frontend/src/layouts/FinanceLayout.js`
- `frontend/src/pages/Finance/FinanceDashboard.js`
- `frontend/src/pages/Finance/FinanceLoanRequests.js`
- `frontend/src/pages/Finance/FinanceFarmerProfile.js`
- `frontend/src/pages/Finance/FinanceLoans.js`
- `frontend/src/pages/Finance/FinanceLoanDetails.js`
- `frontend/src/pages/Finance/FinanceRepayments.js`
- `frontend/src/pages/Finance/FinanceTransactions.js`
- `frontend/src/pages/Finance/FinanceAnalytics.js`
- `frontend/src/pages/Finance/FinanceProfile.js`
- Shared finance components and chart helpers

### Modified frontend files

- `frontend/src/App.js`: protected finance routes
- `frontend/src/pages/Auth/Login.js`: role-home redirect
- `frontend/src/pages/Auth/Register.js`: financier option
- `frontend/src/components/PrivateRoute.js`: role-home redirect
- `frontend/src/components/Navbar.js`: finance link and role styling
- `frontend/src/context/AuthContext.js`: financier profile if needed
- `frontend/src/pages/Dashboard/FarmerDashboard.js`: Finance tab and summary card
- `frontend/src/services/api.js`: finance API client

### Documentation

- `audit/FINANCE_MODULE_IMPLEMENTATION_PLAN.md` (this document)
- `PROJECT_REPORT.md`: finance roadmap requirement
- `audit/AGRICHAIN_2_COMPLETE_AUDIT.md`: roadmap addendum
- A future implementation report after approval and execution

## 21. Approval Gate

No finance code, contract deployment, database reset, or marketplace change should begin until the user explicitly approves this plan and the open decisions in Section 19.

After approval, implementation should proceed in the phase order above, preserving all Phase 1 fixes and existing local development behavior.
