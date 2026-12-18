# AgriChain Phase 5 Finance Portal Report

**Date:** 2026-12-08  
**Scope:** standalone AgriChain Finance portal, deterministic farmer financial health scoring, loan applications/offers, microloan lifecycle, portfolio analytics, reports, and notifications  
**Repository:** `C:\Users\varsh\Downloads\AgriChain A Blockchain-Enabled Agricultural`  
**Local network:** Hardhat `chainId 31337` only  
**Status:** implementation complete and **runtime-verified locally**, including deployed `Microloan.sol` and the full on-chain loan lifecycle. No production deployment, real funds, or real INR is involved.

---

## 1. Objective

Phase 5 adds an independent agricultural financing module without changing the verified Phase 1-4 supply-chain and crop-sale behavior.

Implemented scope:

1. A separate finance portal at `/finance` with dedicated financier login/registration, navigation, and route protection.
2. Financier organization profiles, administrator verification, and verified-financier RBAC.
3. Farmer financial profiles built from blockchain-released crop sales plus self-reported expenses.
4. A transparent deterministic 0-100 financial health estimate with factor weights, missing-data handling, and explanations.
5. Farmer-controlled consent scopes for sharing financial data with verified financiers.
6. Loan applications, financier review, offers, farmer acceptance, installment schedules, repayments, and loan status tracking.
7. A `Microloan` Solidity contract with offered, accepted, funded, active, completed, and cancelled states.
8. Backend receipt/event verification before any on-chain state is persisted to MongoDB.
9. Portfolio analytics, repayment calendar, CSV/PDF reports, and role-aware finance notifications.

Not implemented in this phase:

- Automatic crop-sale repayment deductions (Phase 6 extension point only).
- Real INR settlement, real lending, credit-bureau integration, insurance, or production compliance.
- AI/ML/predictive credit decisions. All scoring is deterministic and formula-based.
- Browser automation for MetaMask signing.

---

## 2. Summary of Results

| Area | Result |
|---|---|
| Finance calculation unit tests | Passed: 9/9 |
| Backend unit suite | Passed: 13/13 |
| `Microloan.sol` contract tests | Passed: 28/28 |
| Finance API integration suite | Passed: 6/6 |
| Frontend production build | Passed with existing warnings, no errors |
| Native MongoDB | Running on `127.0.0.1:27017`, database `supply-chain` |
| Backend runtime | Healthy on `http://127.0.0.1:5000` |
| Frontend runtime | Served HTTP 200 on `http://127.0.0.1:3000` |
| Full `npm run start:phase5` startup | Returned after bounded health checks in 47 seconds |
| Phase 5 full runtime verifier | **Passed: 133/133 checks** |
| Live finance smoke | Register/login, dashboard, profile, consent, application, offer, acceptance, loans, notifications all passed |
| Unverified financier directory access | Correctly rejected with HTTP 403 |
| Microloan deployment | Deployed at `0xA51c1fc2f0D1a1b8494Ed1FE312d7C3a78Ed91C0` |
| On-chain lifecycle | Create, accept, fund, disburse, partial repay, and early payoff all verified; loan reached `Completed` |
| Historical chain evidence | Marked `HistoricalUnverified` and excluded from verified revenue |
| Docker | Not used |
| Existing MongoDB reset/deletion | Not performed |
| AI/ML features | Not introduced |

### 2.1 Verified runtime behavior

The running local backend was exercised with fresh test financier and farmer accounts:

- Public repayment calculator returned HTTP 200 with a deterministic quote.
- Financier registration returned HTTP 201 and login returned HTTP 200.
- Financier dashboard and profile returned HTTP 200.
- An unverified financier was blocked from `/api/finance/farmers` with HTTP 403.
- After administrator-equivalent verification, the farmer granted consent and the financier could list the farmer.
- Farmer application creation returned HTTP 201.
- Financier request listing returned the application.
- Offer creation returned HTTP 201 and farmer acceptance returned HTTP 200.
- The farmer loan book contained one loan, which advanced through `AwaitingOnChain`, `OfferedOnChain`, `AcceptedOnChain`, `Funded`, `Active`, and `Completed`.
- Finance notifications returned HTTP 200.
- The deployed Microloan contract accepted relayer-created loans, farmer acceptance, financier funding, relayer disbursement, partial repayment, and early payoff.
- Verified revenue included only the freshly released crop sale; old chain evidence marked `HistoricalUnverified` was excluded.

The full verifier is `scripts/verify-phase5-runtime.js`. It uses fresh runtime users and wallets, exercises RBAC and duplicate handling, compares database state to chain state, and writes `audit/phase5-runtime-evidence.json`.

---

## 3. Deterministic Finance Rules

### 3.1 Formula set

| Metric | Formula |
|---|---|
| Net Income | `Total Revenue - Total Expenses` |
| Profit Margin | `(Net Income / Revenue) * 100` |
| Income Growth | `((Current - Previous) / Previous) * 100` |
| Debt-to-Income | `(Monthly Debt Payments / Monthly Income) * 100` |
| Net Cash Flow | `Cash Inflows - Cash Outflows` |
| Repayment Rate | `(Amount Repaid / Amount Due) * 100` |

### 3.2 Health score

Weights:

| Factor | Weight |
|---|---|
| Revenue consistency | 30% |
| Profitability | 25% |
| Repayment reliability | 20% |
| Delivery performance | 15% |
| Crop-sale history | 10% |

Rules:

- Missing factors are removed and remaining weights are renormalized.
- Missing loan history uses a neutral `60` rather than zero.
- Scores are advisory. No automatic approval or rejection is performed.
- The UI and API label the score as a prototype estimate, not a credit-bureau score.

### 3.3 Verified revenue

Revenue includes only crop sales that are verified as released on-chain. It excludes:

- Pending escrow sales.
- Refunded, cancelled, or failed sales.
- Distributor resale for farmer revenue attribution.
- Sales marked `isMock`.
- Sales without a real `0x` chain release transaction hash.

### 3.4 Repayment math

Supported interest methods:

- Flat interest.
- Reducing balance with equal principal.

Reducing-balance total interest:

```text
P * rateBps * (n + 1) / (2 * periodsPerYear * 10000)
```

Frequencies and periods-per-year:

| Frequency | Periods per year |
|---|---|
| Monthly | 12 |
| Quarterly | 4 |
| Seasonal | 2 |
| Harvest | 1 |

```text
periods = ceil(durationMonths * periodsPerYear / 12)
```

Microloan amounts use **paise represented in wei**. Funding requires the exact principal value. No real INR is transferred.

---

## 4. Backend Implementation

### 4.1 Models

Added under `backend/models/`:

- `FinanceExpense.js` with categories `InputPurchase`, `Operational`, `Labour`, `Transport`, `Storage`, `Equipment`, `Other`.
- `FinancialConsent.js` with scopes `FinancialProfile`, `HealthScore`, `Applications`, `LoanServicing`.
- `LoanApplication.js`.
- `LoanOffer.js`.
- `Loan.js` with chain fields including `cancelTxHash` and `cancelBlockNumber`.
- `LoanInstallment.js`.
- `FinancialHealthScore.js`.
- `FinanceNotification.js`.
- `FinanceAuditLog.js`.

Updated:

- `User.js` with the `Financier` role and `financierProfile`.
- `BlockchainTransaction.js` with `Loan` entity support.

### 4.2 Services

Added under `backend/services/`:

- `financeCalculationService.js`: formulas, offer quote, installment schedule, affordability, health score.
- `financeProfileService.js`: verified financial profile aggregation and score recomputation.
- `financeLoanService.js`: consent, applications, offers, loan lifecycle, repayments, chain integration.
- `financeAnalyticsService.js`: financier/farmer dashboards, analytics, concentration, calendar.
- `financeReportService.js`: CSV and PDF exports.
- `financeNotificationService.js`: notifications and audit logging.
- `microloanService.js`: deployment loading, network/event/state verification, relayer transactions, `BlockchainTransaction` recording.

### 4.3 API surface

Mounted at `/api/finance` in `backend/server.js`. Routes include:

- Finance auth: `/auth/register`, `/auth/login`.
- Public calculator: `/calculator`.
- Financier profile: `/profile`.
- Admin verification: `/admin/financiers`, `/admin/financiers/:financierId/verify`.
- Farmer discovery: `/verified-financiers`, `/farmers`.
- Consent: `/consents`, `/consents/:financierId`.
- Expenses: `/expenses`, `/expenses/:expenseId`.
- Financial profile and score: `/me/financial-profile`, `/health-score`, `/farmers/:farmerId/profile`, `/farmers/:farmerId/health-score`.
- Applications: `/applications`, `/applications/:applicationId`, `/applications/:applicationId/share`, `/review`, `/withdraw`, `/offers`.
- Offers: `/offers`, `/offers/:offerId/accept`, `/reject`, `/withdraw`.
- Dashboards and analytics: `/dashboard`, `/farmer-dashboard`, `/analytics`.
- Loans and chain actions: `/loans`, `/loans/:loanId`, `/loans/:loanId/chain/status`, `/chain/create`, `/chain/accept`, `/chain/fund`, `/chain/disburse`, `/chain/repay`, `/loans/:loanId/cancel`.
- Repayments, calendar, transactions, notifications, and reports.

### 4.4 Security and integrity

- Finance routes require authentication and role authorization.
- Financier discovery, review, offers, and withdrawals require a verified financier.
- Consent must be active and cover the requested scope.
- A farmer can have only one open application and one active or in-progress loan.
- On-chain actions verify network, contract address, sender, receipt, event, and resulting state before MongoDB writes.
- Chain actions fail closed when the Microloan contract is not configured.
- No fabricated transaction hashes or mock settlement evidence are accepted.

---

## 5. Smart Contract Implementation

### 5.1 `Microloan.sol`

Location: `blockchain/contracts/Microloan.sol`

OpenZeppelin 5.6.1 `Ownable`, `Pausable`, and `ReentrancyGuard`.

Lifecycle:

```text
None -> Offered -> Accepted -> Funded -> Active -> Completed
              \-> Cancelled
```

Implemented behavior:

- Owner-managed authorized loan creators.
- Unique loan IDs.
- One active loan per farmer.
- Exact principal funding value.
- Only the assigned farmer can accept or repay.
- Only the assigned financier can fund.
- Funded principal held until disbursement.
- Interest-first allocation for partial repayment.
- Overpayment rejection.
- Cancellation only before funding.
- Owner pause/unpause.
- Events and outstanding-balance getters.

### 5.2 Deployment script

`blockchain/scripts/deployMicroloan.js`:

- Deploys the contract to the configured network.
- Writes `blockchain/microloan-deployment.json`.
- Updates backend `.env` `MICROLOAN_CONTRACT_ADDRESS`.
- Updates frontend `.env` `REACT_APP_MICROLOAN_CONTRACT_ADDRESS`.
- Copies the ABI and address to `frontend/src/contracts/Microloan.json`.

Package scripts:

- `deploy:microloan:local`
- `deploy:microloan:testnet`

The frontend ABI artifact has been replaced with the deployed Microloan address and ABI. The deployment script regenerates that artifact on each deployment.

---

## 6. Frontend Implementation

### 6.1 Portal foundation

- `FinanceLayout.jsx`: independent dark finance shell, role-aware sidebar, wallet connection, notification count, verification banner.
- `FinanceUI.jsx`: shared headers, cards, status badges, progress bars, loading/error/empty states.
- `FinanceCharts.jsx`: Chart.js trend line, comparison bars, status doughnut.
- `LoanCalculator.jsx`: reusable repayment calculator with debounced quote calls.
- `financeFormat.js`: paise/INR, dates, status labels, address shortening.
- `financeApi.js`: finance API client and report download helper.
- `microloanContract.js`: ethers v6 browser wallet helper for local chain `31337`.

### 6.2 Financier pages

- `FinanceDashboard.jsx`: KPIs, disbursement trend, status distribution, recent requests/loans, repayment comparison, alerts.
- `FinanceFarmers.jsx`: consenting-farmer discovery with search, score band, sort.
- `FinanceFarmerProfile.jsx`: verified profile, health factors, data quality, revenue trend, risk indicators, released sales.
- `FinanceApplications.jsx` and `FinanceApplicationDetail.jsx`: role-aware application list/detail, review, offers, accept/decline, withdraw.
- `FinanceOffers.jsx`: offer inbox/sent list with accept/decline/withdraw.
- `FinanceLoans.jsx` and `FinanceLoanDetail.jsx`: loan book, installment schedule, timeline, verified transactions, wallet chain actions.
- `FinanceAnalytics.jsx`: trends, concentration, purpose/season distribution.
- `FinanceReports.jsx`: portfolio, repayment, application, and health report downloads.
- `FinanceNotifications.jsx`: notification inbox and read actions.
- `FinanceProfile.jsx`: organization profile and verification submission.
- `FinanceAdminVerification.jsx`: administrator verification queue.

### 6.3 Farmer pages

- `FarmerFinanceDashboard.jsx`: score, applications, loans, upcoming repayments.
- `FarmerProfile.jsx`: own verified financial profile, factors, data quality, expenses, revenue trend.
- `FarmerApply.jsx`: credit application with verified financier selection and calculator preview.
- `FarmerExpenses.jsx`: add/list/delete self-reported farm expenses.
- `FarmerConsents.jsx`: grant and revoke scoped consent to verified financiers.
- Farmer notifications reuse `FinanceNotifications.jsx`.

### 6.4 Routing

`frontend/src/App.js` now wires:

- `/finance/login`, `/finance/register`.
- `/finance` overview, farmers, farmer profile, applications, application detail, offers, loans, loan detail, analytics, reports, notifications, organization profile.
- `/finance/admin` verification queue.
- `/finance/farmer`, `/finance/farmer/profile`, `/finance/farmer/apply`, `/finance/farmer/loans`, `/finance/farmer/expenses`, `/finance/farmer/consents`, `/finance/farmer/notifications`.

The finance layout is protected for `Financier`, `Admin`, and `Farmer`, with page-level role guards.

---

## 7. Tests and Verification

### 7.1 Commands

```powershell
cd backend
npx jest tests/unit/financeCalculations.test.js --runInBand

cd ..\blockchain
npx hardhat test test/Microloan.test.js

cd ..\backend
npx jest tests/integration/finance.e2e.js --config jest.integration.config.js --forceExit --runInBand

cd ..\frontend
npm run build
```

### 7.2 Results

- Finance calculation unit test: 9/9 passed.
- Backend unit suite: 13/13 passed.
- Microloan contract suite: 28/28 passed.
- Finance API integration suite: 6/6 passed.
- Frontend production build: compiled successfully with warnings only.
- Phase 5 runtime verifier against the native MongoDB, backend, and deployed contracts: **133/133 checks passed**.
- Regression results after Phase 5 deployment: Hardhat contracts 74/74, backend unit 13/13, escrow integration 12/12, Phase 3 integration 7/7, Phase 4 runtime 65/65.
- Full `npm run start:phase5` startup with frontend: returned in 47 seconds; frontend served HTTP 200 on port 3000.

### 7.3 Warnings

The frontend build still reports pre-existing lint warnings in older Phase 1-4 files. The new finance pages compile without errors. Remaining finance warnings are limited to missing hook dependencies in effect loaders.

---

## 8. Local Runtime

### 8.1 Services

- MongoDB: native `mongod`, `127.0.0.1:27017`, database `supply-chain`, data directory `backend/.data/mongodb-phase5`.
- Backend: `http://127.0.0.1:5000`, health endpoint verified.
- Frontend: `http://127.0.0.1:3000`, HTTP 200 verified.
- Hardhat RPC: `http://127.0.0.1:8545`, chain ID `31337`.

### 8.2 Startup helpers

- `scripts/start-native-mongodb.ps1`: starts native MongoDB in a hidden background process.
- `scripts/start-phase5-local.ps1`: starts native MongoDB, Hardhat, all four deployments, backend, and frontend; returns after bounded health checks.
- `npm run start:phase5`: package-script entry point for the Phase 5 startup helper.

Long-running services are launched independently of the calling terminal. Logs are under `hardhat-phase5.out.log`, `backend-phase5.out.log`, and `frontend-phase5.out.log`.

### 8.3 Current chain status

All four contracts are deployed on the fresh local Hardhat chain:

- SupplyChain: `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707`
- MarketplaceEscrow: `0x610178dA211FEF7D417bC0e6FeD39F05609AD788`
- CropSaleSettlement: `0xB7f8BC63BbcaD18155201308C8f3540b07f84F5e`
- Microloan: `0xA51c1fc2f0D1a1b8494Ed1FE312d7C3a78Ed91C0`

The original in-memory Hardhat state could not be recovered after restart. Existing chain-linked transactions, crop sales, and loans were marked historical/unverified rather than deleted; the finance profile service excludes them from verified revenue.

---

## 9. Approval Gate

The local deployment was completed and verified: `Microloan.sol` is deployed, backend/frontend addresses and ABIs are updated, and the on-chain lifecycle verifier passes. No mainnet or Sepolia deployment is proposed.

---

## 10. Known Limitations and Next Work

- Add a browser E2E suite for MetaMask-style wallet actions if required.
- Old chain evidence cannot be re-verified against the fresh chain; it remains historical/unverified.
- Automatic crop-sale repayment deduction remains Phase 6.
- Existing crop-sale `grossAmountPaise` demo values are very small test values; do not present them as real farmer revenue.
- Finance production hardening, compliance, insurance, and real INR settlement are out of scope.
- Update `PROJECT_REPORT.md` and the roadmap status after deployment verification.
