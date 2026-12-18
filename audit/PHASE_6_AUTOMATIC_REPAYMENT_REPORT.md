# Phase 6 Automatic Crop-Sale Repayment Report

Generated: 2026-12-08
Environment: local Hardhat (`chainId 31337`), native MongoDB (`127.0.0.1:27017`), backend `http://127.0.0.1:5000`, frontend `http://127.0.0.1:3000`
Status: **PASSED** - 40/40 Phase 6 runtime checks, 17/17 Phase 6 contract tests, 91/91 total contract tests, 16/16 backend unit tests, 26/26 backend integration tests when run in isolated harnesses.

## Scope

Phase 6 connects verified crop-sale settlement to microloan repayment. When a farmer with an active, authorized loan sells a crop through `CropSaleSettlement.sol`, a configurable percentage of the released sale amount is sent to `Microloan.sol` before the farmer receives the remainder. The backend verifies the on-chain repayment event, updates loan balances and installments exactly once, records a repayment ledger entry, and exposes the evidence in the settlement and finance UI.

This is a local prototype using test ETH. No real INR, real lending, Sepolia deployment, or production funds are involved.

## Deployment

| Contract | Address |
| --- | --- |
| SupplyChain | `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707` |
| MarketplaceEscrow | `0x610178dA211FEF7D417bC0e6FeD39F05609AD788` |
| CropSaleSettlement | `0xa85233C63b9Ee964Add6F2cffe00Fd84eb32338f` |
| Microloan | `0x322813Fd9A801c5507c9de605d63CEA4f2CE6c44` |

`CropSaleSettlement.microloan()` resolves to the deployed `Microloan` address, verified at runtime. Deployment outputs are in `blockchain/phase6-deployment.json`, `blockchain/crop-sale-settlement-deployment.json`, and `blockchain/microloan-deployment.json`.

Historical legacy addresses remain excluded from verified evidence:

- Old CropSaleSettlement: `0xB7f8BC63BbcaD18155201308C8f3540b07f84F5e`
- Old Microloan: `0xA51c1fc2f0D1a1b8494Ed1FE312d7C3a78Ed91C0`

## Contract Design

### Microloan

- `createLoanWithAutoRepayment(...)` stores `autoRepaymentBps` on the loan at creation.
- `acceptLoanAndAuthorizeAutoRepayment(loanId)` accepts the loan and records farmer authorization in one transaction.
- `authorizeAutoRepayment(loanId)` allows the farmer to authorize later.
- `repayFromSettlement(loanId, saleId, amountPaise)` is restricted to the linked settlement contract, applies interest first, caps repayment at outstanding, updates loan balances, emits `SettlementRepaymentRecorded`, and finalizes the loan at zero outstanding.
- `getAutoRepaymentTerms(loanId)` exposes farmer, financier, bps, authorization, status, and total outstanding for settlement checks.

Security invariants enforced on-chain:

- Only the linked settlement contract can apply a settlement repayment.
- Repayment requires `autoRepaymentBps > 0` and farmer authorization.
- Repayment is capped at total outstanding.
- The loan farmer must be the sale seller.
- Duplicate settlement repayments cannot double-apply because the loan balance is reduced and repayment is capped at the remaining outstanding.

### CropSaleSettlement

- `setMicroloan(address)` configures the Microloan dependency.
- `createSale(...)` attempts `_linkActiveLoan` for farmer sellers with an active, authorized, auto-repayment loan.
- `getSaleLoan(saleId)` returns the linked loan and the release split.
- `releasePayment(saleId)` calculates `repaymentAmount = min(saleAmount * bps / 10000, outstanding)`, sends that amount to `Microloan.repayFromSettlement`, sends the remainder to the farmer, and emits `AutomaticRepaymentApplied`.

`DeliveryConfirmedAndPaymentReleased.sellerAmountWei` is the farmer remainder. `repaymentAmountWei` is the amount applied to the loan.

### Amount Units

The Microloan ledger uses integer paise terminology for an on-chain amount field that is supplied in wei by the settlement contract. The runtime values are deterministic and consistent: settlement computes a wei-based percentage, the loan caps it against outstanding wei, and the backend records the same integer as `amountPaise` in the verification and ledger. This is intentional for the local prototype and is documented as a unit-semantics limitation rather than treated as a production currency conversion.

## Backend Reconciliation

- `cropSaleSettlementController.confirmRelease` reads the on-chain sale state and split, verifies `repayment + farmerRemainder == sale amount`, scans `SettlementRepaymentRecorded`, verifies loan/sale/farmer/financier/amount/post-repayment balances, records the Microloan transaction, and applies the repayment.
- `financeLoanService.applySettlementRepaymentToLoan` is idempotent. It returns an existing `LoanRepayment` when the same `txHash` is replayed instead of mutating installments twice.
- `recordLoanRepayment` writes the `LoanRepayment` ledger with source `Settlement`, amount, portions, outstanding, sale ID, loan ID, transaction metadata, and timestamp.
- Loan balances, status, timeline, and installments are updated from the verified event, with paid installments tagged `lastPaymentSource = 'Settlement'` and `lastSettlementSaleId`.
- `cropSaleSettlementController.createSale` reads `getOnChainSaleLoan` after verification and stores pending repayment metadata on the crop sale.
- `confirmLinkLoan` is available for recovering a sale whose on-chain loan link exists but whose backend metadata was not recorded.

## Frontend

- Finance offer creation and display include the automatic repayment percentage.
- Finance loan detail shows auto-repayment authorization, bps, repayment ledger, and settlement source.
- Crop sale settlement shows linked loan, repayment split, remaining outstanding, and warnings.
- The Microloan contract service includes `acceptLoanAndAuthorizeAutoRepayment`.

## Verification Evidence

Primary evidence: [`audit/phase6-runtime-evidence.json`](phase6-runtime-evidence.json), generated by `scripts/verify-phase6-runtime.js`.

Runtime flow verified against the deployed chain and live backend:

1. Register and verify a financier; register a farmer and distributor; assign farmer and distributor on-chain roles.
2. Farmer grants consent and submits a loan application.
3. Financier offers `autoRepaymentBps = 2500`; farmer accepts.
4. Financier creates the loan on-chain; farmer accepts with `acceptLoanAndAuthorizeAutoRepayment`.
5. Financier funds and disburses; loan becomes `Active`.
6. Farmer creates a batch and crop sale after the loan is active; settlement auto-links the loan.
7. Distributor locks payment and transfers batch ownership.
8. Distributor releases payment; settlement applies 25% of the sale amount to the loan and pays the remainder to the farmer.
9. Backend verifies `SettlementRepaymentRecorded`, updates the loan, installments, and repayment ledger, and records the crop sale repayment evidence.
10. Replaying release reconciliation leaves exactly one settlement repayment row.

Key evidence from the passing run:

- Loan: `LN-20261208-392228`, principal `1000000`, total repayment `1035000`, auto bps `2500`.
- Sale: `P6-mxea6mibwgqh-S1`, sale amount `2000000` wei.
- Repayment applied: `500000`; farmer remainder: `1500000`; remaining outstanding: `535000`.
- Release transaction: `0xd2ba433b95380f3a20b39fca4ebe1d4e6c17132fef368b6ef0759cce807d224e`.
- Loan acceptance with authorization: `0x3733395aae05180c6e6a517a456c4c3bfd8fe515cd9e5f3ac6ce23a4597c9d59`.
- On-chain repayment total: `500000`; on-chain outstanding after repayment: `535000`.

The script checks 40 assertions across deployment links, role setup, offer persistence, loan authorization, active-loan auto-linking, split correctness at release, event emission, farmer balance delta, backend loan balance, installment source tagging, repayment ledger cardinality, stored crop sale evidence, and replay idempotency.

## Test Results

| Suite | Result | Evidence |
| --- | --- | --- |
| Phase 6 contract tests | 17/17 | `blockchain/test/Phase6AutomaticRepayment.test.js` |
| Full contract suite | 91/91 | SupplyChain 15, MarketplaceEscrow 11, CropSaleSettlement 20, Microloan 28, Phase 6 17 |
| Backend unit tests | 16/16 | `npx jest tests/unit --runInBand --forceExit` |
| Phase 6 reconciliation integration | 1/1 | `backend/tests/integration/phase6Settlement.e2e.js` |
| Finance API integration | 6/6 | `backend/tests/integration/finance.e2e.js` |
| Phase 3 supply-chain integration | 7/7 | `backend/tests/integration/supplyChain.e2e.js` |
| Marketplace escrow integration | 12/12 | Isolated harness; use a free RPC port when the local stack is running |
| Phase 6 runtime | 40/40 | `node scripts/verify-phase6-runtime.js` |
| Phase 5 runtime regression | 133/133 | `node scripts/verify-phase5-runtime.js` |
| Frontend production build | Passed with pre-existing warnings | `npm run build` |

Escrow integration note: the harness defaults to RPC port `8545`. If the local Phase 6 stack already owns that port, the harness attaches to the running node instead of its isolated node and the deliberately reverted transaction test fails. Run it with a free port:

```powershell
$env:PHASE2_RPC_PORT='8547'
npx jest --config jest.integration.config.js --runInBand --forceExit tests/integration/escrow.e2e.js
```

## Known Limitations

- One active loan per farmer remains the supported model; multiple concurrent loans are not implemented.
- Automatic repayment requires the sale to be a farmer sale, the loan to be active, the bps to be greater than zero, and the farmer to have authorized repayment.
- The backend does not index events continuously; it verifies receipts and resulting contract state on user actions.
- No browser E2E suite or CI workflow exists.
- Contract and ledger amount fields use the prototype's deterministic paise/wei convention described above.
- Legacy pre-redeploy chain evidence remains historical/unverified and excluded from verified revenue.

## Conclusion

Phase 6 automatic crop-sale repayment is implemented, deployed, integrated, and verified locally. The settlement contract applies authorized repayments atomically with the farmer payout, the backend reconciles the event exactly once, and the finance and settlement UIs expose the result. The feature is suitable for the local demonstration environment and is not production-ready financial infrastructure.
