# Phase 9 - Advanced Integration Report

Date: 2026-12-11 (final stabilization update)
Scope: 9A advanced GPS logistics tracking, 9B real IPFS integration, 9C blockchain evidence anchoring, 9D multilingual voice search.

## Status

Phase 9 is implemented. Runtime evidence was captured while the local Hardhat chain, MongoDB, backend, and native Kubo IPFS were available. During final stabilization the backend, MongoDB, and Kubo were restarted, but the shared Hardhat node on `8545` is currently down. Contract manifests and artifacts pass static verification; current on-chain runtime re-verification and Phase 4-8 runtime checks are pending chain restoration. Phase 4 runtime verification is also blocked because no authorized administrator credential was supplied. Phase 10 has not been started.

Evidence files:

- `audit/phase9-evidence.json` - 9C evidence anchoring runtime checks (62 checks).
- `audit/phase9-runtime-evidence.json` - consolidated 9A/9B/9C/9D runtime checks (15 checks).
- `audit/phase9-ipfs-persistence-evidence.json` - 9B IPFS daemon-restart persistence.
- `audit/phase9-contract-static-evidence.json` - five-contract artifact/manifest and cross-link verification.
- `audit/tmp-integration-run.txt` - full isolated backend integration run (33/33).
- `audit/tmp-frontend-build.txt` - production frontend build output.
- `backend/ipfs-api-evidence.json` - 9B IPFS artifact evidence.
- `audit/phase8-runtime-evidence.json`, `audit/phase7-runtime-evidence.json`, `audit/phase6-runtime-evidence.json`, `audit/phase5-runtime-evidence.json` - regression evidence.

## 9A - Advanced GPS logistics tracking

- `backend/services/trackingService.js` contains pure, deterministic helpers for coordinate validation, haversine distance, plausible-speed checks, geofence evaluation, analytics, and privacy-safe projections.
- Batch and Shipment tracking lifecycles support `not-started`, `active`, `paused`, and `stopped`.
- Starting tracking requires explicit consent. The server never runs continuous background tracking and does not record locations before start.
- GPS pings are validated for latitude/longitude bounds, accuracy, speed, heading, timestamp skew, and source. Suspicious points are flagged (`implausible-speed`, `position-jump`, `low-accuracy`) rather than silently trusted.
- Batch manager endpoints expose raw pings and analytics; the public tracking endpoint exposes at most an approximate last position rounded to about one kilometre, plus distance and a privacy note.
- Geofences record enter/exit events only. They never transfer ownership, release escrow, or confirm delivery.
- Frontend: `frontend/src/components/TrackingMap.js` (Leaflet/OpenStreetMap) and a consent-first tracking panel in `TransportDashboard.js`. The map degrades to a clear "no location" state when coordinates are absent.
- Manual verification required: browser Geolocation permission and map tile rendering. No browser automation is installed.

## 9B - Real IPFS integration

- Native Kubo v0.43.2 is installed under `tools/kubo` (Git-ignored), with a local repo at `.ipfs`, RPC on `127.0.0.1:5001`, and gateway on `127.0.0.1:8082`. Ports 8080/8081 were already occupied by an unrelated process.
- `backend/services/ipfsService.js` uses real Kubo add/cat/pin operations, a 10 MB upload cap, MIME allowlisting, SHA-256 integrity checks, and typed errors.
- Private documents remain off public projections. The application does not claim that public IPFS content is confidential merely because the app hides it.
- Daemon-restart persistence was verified with CID `QmcoLeHcS8Bc83S61Eu4jqDcKGBKcDNQzAjgHzZQpfghwJ` (SHA-256 `47040a5e4c27ae5b96e67d546075ebc653069408c4b31db7267af9a6dadb9619`), a recursive pin, backend and gateway retrieval, and `x-content-integrity: verified` after restart.

## 9C - Blockchain evidence anchoring

- `blockchain/contracts/EvidenceRegistry.sol` is a digest-only registry. It stores commitments, issuer, category, version, lifecycle status, and supersession/revocation links, not PII, GPS, or financial data.
- Current local deployment: `0x09635F643e140090A9A8Dcd712eD6285858ceBef` on chain 31337.
- The backend prepares calldata and never signs. The user submits from an authorized issuer wallet. The backend verifies the receipt, chain, contract, sender authorization, event, and evidence contents.
- Canonicalization version 1: stable key ordering, sorted and stringified input record IDs, and SHA-256. Digest comparisons normalize the `0x` prefix.
- Only finalized evidence can be anchored: quality documents that are not rejected and sustainability assessments with `status='final'`.
- Lifecycle states are Active, Superseded, and Revoked. Duplicate prepare is idempotent (`alreadyAnchored`).
- Registry state at verification time: 18 evidence commitments, owner `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`.

## 9D - Multilingual voice search

- `backend/services/voiceSearchService.js` is a deterministic English/Tamil parser. It uses keyword maps and spoken-number parsing; it does not call an LLM or external AI service.
- Supported languages: `en-US`, `ta-IN`, `en`, `ta`.
- The parser returns filters, sort, confidence, warnings, `requiresConfirmation: true`, and an empty `actionsPerformed` list. It never places an order, transfers funds, accepts a loan, or signs a transaction.
- `POST /api/product/voice-parse` returns parsed filters plus matching marketplace products.
- Frontend marketplace includes language selection, microphone control, a review panel, and an explicit "Apply parsed filters" action. Browsers without Web Speech API receive a typed search fallback.
- Manual verification required: microphone permission and browser Web Speech support (Chrome/Edge recommended).

## Automated verification

| Check | Result |
| --- | --- |
| Contract tests (Hardhat) | 103/103 |
| Backend unit tests | 76/76 |
| Five-contract static artifact/manifest check | PASS (4 runtime hashes matched; EvidenceRegistry links intact) |
| 9C evidence E2E | 62/62 |
| 9B IPFS E2E | 22/22 |
| 9B IPFS restart persistence | PASS |
| 9A/9D API checks | 36/36 |
| `npm run verify:phase9` | 15/15 (captured before final restart) |
| Phase 8 runtime | 45/45 |
| Phase 7 runtime | 52/52 |
| Phase 6 runtime | 40/40 |
| Phase 5 runtime | 133/133 |
| Backend integration suites | 33/33 |
| Frontend production build | Passed; 13 hook-dependency warnings remain |

Integration note: the earlier report captured **32/33** with `escrow.e2e.js` failing in the reverted-transaction simulation (`Order already exists`). The rerun passed **12/12** in isolation and **33/33** as a full suite. No test was skipped or weakened and no production escrow code changed. The test deliberately reuses an escrow order ID to force a reverted transaction, so `Order already exists` is the expected on-chain revert; the previous failure did not reproduce in the isolated stack. The exact initial environment/state cause was not proven. The harness already uses its own ephemeral Hardhat node, in-memory MongoDB, unique databases, and a separate backend port.

Phase 4 runtime verification was not rerun: `scripts/verify-phase4-runtime.js` requires `PHASE4_ADMIN_PASSWORD`, and no authorized test administrator credential was supplied. The Docker-based Phase 4 helper must not be used in this environment. Do not reset existing administrator passwords.

Contract verification note: `SupplyChain`, `MarketplaceEscrow`, `CropSaleSettlement`, and `Microloan` artifact runtime hashes match the deployment manifests. `CropSaleSettlement` required linking its `immutable` SupplyChain address before hashing. Cross-links match (`CropSaleSettlement.supplyChainAddress`, `CropSaleSettlement.microloanAddress`, `Microloan.authorizedSettlement`). The EvidenceRegistry deployment preserved all four prior contract addresses and code hashes before and after deployment, so it did not invalidate the existing deployment. Runtime bytecode checks still require the chain to be restored.

## Manual browser checklist

Automated tests cannot exercise browser permissions, speech recognition, or map tiles. Run these checks interactively before claiming full manual verification:

| Area | Check | Status |
| --- | --- | --- |
| GPS | Allow location, start tracking, confirm pings appear and the Leaflet map renders | Pending |
| GPS | Deny location; confirm a clear error and no tracking lifecycle starts | Pending |
| GPS | Start without consent; confirm the backend rejects or does not record | Pending |
| GPS | Pause, resume, stop; confirm no pings are accepted while paused/stopped | Pending |
| GPS | Confirm consumer view shows only the approximate last position, not raw tracks | Pending |
| GPS | Confirm geofence enter/exit events do not change ownership, delivery, or escrow | Pending |
| Voice | English and Tamil queries parse expected filters and require explicit Apply | Pending |
| Voice | Spoken numbers and unsupported phrases produce reviewable filters/warnings | Pending |
| Voice | Deny microphone or use an unsupported browser; confirm typed-search fallback | Pending |
| Voice | Confirm voice never creates an order, loan, payment, or transaction | Pending |
| MetaMask | Wrong chain/account is rejected; rejecting the signature leaves no anchored record | Pending |
| Evidence | Prepare, confirm, verify, supersede, and revoke with an authorized issuer | Pending |
| Map | Tiles load or the no-location fallback appears; stale points are labelled | Pending |

## Security and privacy properties

- No private keys, financial profiles, loan balances, or private identity data are placed on-chain or in public IPFS.
- Voice transcripts are parsed server-side with rules and do not trigger actions.
- GPS data is off-chain, consent-gated, and privacy-projected for consumers.
- Geofence events are informational only.
- Blockchain anchoring proves a digest was registered by an authorized issuer; it does not prove the underlying document is true, safe, or scientifically accurate.

## Known limits

- The shared Hardhat node on `8545` is currently down. Phase 4-8 runtime checks and on-chain runtime bytecode checks require restarting it and redeploying, which needs approval because the chain is in-memory.
- Phase 4 runtime verification remains blocked on secure authorized administrator credentials.
- Browser-only behaviors (Geolocation, Web Speech, Leaflet tiles, MetaMask prompts) require the manual checklist above; no browser automation is installed.
- IPFS availability depends on a running local Kubo daemon; a CID alone does not guarantee permanent availability.
- Chain-unavailable behavior is covered by typed error handling and unit paths, but was not exercised by stopping Hardhat during this stabilization because the shared chain state must not be destroyed without approval.
- No CI or browser E2E suite is configured.
- The frontend production build passes with 13 `react-hooks/exhaustive-deps` warnings. They are behavior-sensitive review items, not build failures; no blanket suppression was added.

## Setup recovery and documentation

`SETUP.md` was not present in Git history (`git log --follow --all -- SETUP.md` returned nothing) and `git fsck` found no recoverable object. It was rebuilt from the current repository, deployment manifests, scripts, and audit references. The rebuilt guide covers native Windows installation, MongoDB/Hardhat/Kubo setup, all five deployment scripts, MetaMask configuration, test accounts without published passwords, safe shutdown/restart, and the current verification results. It supersedes the older instructions that described IPFS as mocked and used Docker for Phase 4.

## Commands

```powershell
# Start native IPFS, backend, and print service status
npm run start:phase9

# Consolidated Phase 9 runtime verification
npm run verify:phase9

# Full targeted tests
cd backend; npm run test:unit
cd ../blockchain; npx hardhat test
cd ../backend; npm run test:integration

# Frontend (separate terminal)
cd frontend; npm start
```

Set `ADMIN_PASSWORD` (or `PHASE9_ADMIN_PASSWORD`) securely in the environment before Phase 5-9 runtime checks. The verifier scripts fail closed when no administrative credential is supplied; do not write credentials into commands, logs, docs, or evidence.
