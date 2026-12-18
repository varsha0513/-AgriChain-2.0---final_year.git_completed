# Phase 6 Pre-Redeployment Impact Assessment

Date: 2026-12-08
Network: local Hardhat `chainId 31337`, `http://127.0.0.1:8545`
Backup: `backups/phase6-pre-redeploy-20261208-100500`

## Backups Completed

- Existing `Microloan.sol` and `CropSaleSettlement.sol` source files.
- Existing Hardhat artifacts and frontend ABI copies.
- `blockchain/deployment.json`, `blockchain/crop-sale-settlement-deployment.json`,
  `blockchain/microloan-deployment.json`, `backend/.env`, and `frontend/.env`.
- MongoDB database `supply-chain` exported collection-by-collection to EJSON under
  `backups/phase6-pre-redeploy-20261208-100500/mongodb/supply-chain/`.

MongoDB backup counts: users 41, batches 25, cropsales 22, loans 5,
loanapplications 5, loanoffers 9, loaninstallments 30, financialconsents 15,
financialhealthscores 14, financeexpenses 11, financeauditlogs 84,
financenotifications 83, blockchaintransactions 75.

## Current Deployments Preserved

- `SupplyChain.sol`: `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707`
- `MarketplaceEscrow.sol`: `0x610178dA211FEF7D417bC0e6FeD39F05609AD788`
- Current `CropSaleSettlement.sol`: `0xB7f8BC63BbcaD18155201308C8f3540b07f84F5e`
- Current `Microloan.sol`: `0xA51c1fc2f0D1a1b8494Ed1FE312d7C3a78Ed91C0`

Only `CropSaleSettlement.sol` and `Microloan.sol` will be redeployed.

## On-Chain Inspection

- Current Hardhat latest block: 58.
- Current `CropSaleSettlement` balance: 0 wei.
- Current `Microloan` balance: 0 wei.
- No loan exists on the current `Microloan` contract for database loan
  `LN-20261207-334255`; `getLoan` reverts with `Loan does not exist`.
- `activeLoanByFarmer(0x8c485c...8d47)` is empty on the current `Microloan`.
- Database transaction `0x7d346b...735f` for `LN-20261207-334255` is not present
  on the current chain.
- Database transaction `0x0379e4...d237` and lock transaction `0xd77f27...3f62`
  for locked sale `P4S-mxbwyzes-F2D-A` are not present on the current chain.
- The locked sale references old settlement address
  `0x0165878A594ca255338adfa4d48449f69242Eb8F`, which has no bytecode and a
  zero balance on the current chain.
- The old microloan address `0xa513E6E4b8f2a923D98304ec87F64353C4D5C853` also
  has no bytecode and a zero balance on the current chain.

## Database Inspection

Open database records:

- `LN-20261207-4836A6`: `AwaitingOnChain`, no chain contract or transaction.
- `LN-20261207-2B3FC8`: `AwaitingOnChain`, no chain contract or transaction.
- `LN-20261207-334255`: stale `OfferedOnChain`; its referenced transaction is
  absent from the current chain and its old contract has no bytecode.
- `P4S-mxbwtgy5-F2D-A`: stale `Created`, historical/unverified old contract.
- `P4S-mxbwyzes-F2D-A`: stale `Locked`, historical/unverified old contract; no
  funds are held by the current settlement contract.

No active funded/active loan exists on the current Microloan deployment.
No locked escrow funds exist on the current CropSaleSettlement deployment.

## Impact and Decision

Redeploying the two contracts does not strand any funds or active obligations on
the current chain. Historical database records that reference unavailable old
contracts will remain historical/unverified and will not be falsely migrated or
marked settled. Existing MongoDB records will be preserved without deletion or
reseed.

Application traffic will remain pointed at the current addresses until the new
contracts are deployed, linked, authorized, bytecode-checked, and integration
tested. The approved condition to stop for a migration plan is not triggered
because no current on-chain active obligation or locked funds were found.
