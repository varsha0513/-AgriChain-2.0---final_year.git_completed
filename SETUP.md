# AgriChain - Setup Guide

Blockchain-Based Supply Chain Transparency for Agricultural Produce.

This document reflects the verified setup of this repository on Windows (PowerShell). It supersedes the generic instructions in `README.md`, `QUICKSTART.md`, and `DEPLOYMENT.md` where they differ.

> **Recovery note (2026-12-11):** the previous untracked `SETUP.md` was not present in Git history or the available backups. This guide was rebuilt from the current repository, deployment manifests, scripts, and audit references. It preserves the original intent but replaces obsolete "mocked IPFS" and Docker-based Phase 4 instructions with the current native Windows/Kubo workflow.

---

## 1. Project Overview

AgriChain is a local prototype with three parts:

- `blockchain/` - Hardhat contracts: SupplyChain, MarketplaceEscrow, CropSaleSettlement, Microloan, and the Phase 9 EvidenceRegistry.
- `backend/` - Express/MongoDB API, IPFS, evidence anchoring, tracking, voice parsing, and all phase services.
- `frontend/` - React dashboards, marketplace, finance, passports, sustainability, tracking map, and voice search.

The verified stack is local only: Hardhat chain `31337`, MongoDB, native Kubo IPFS, backend port `5000`, frontend port `3000`.

---

## 2. Prerequisites and Native Windows Installation

- Windows 10/11 with PowerShell 5.1 or later
- Node.js 22.x and npm 10.x from <https://nodejs.org/> (verify with `node -v` and `npm -v`)
- MongoDB Community Server for Windows, or use `scripts\start-native-mongodb.ps1` with a cached `mongod.exe`
- Git (optional)
- Chrome/Edge with MetaMask for on-chain writes

No Docker, Sepolia account, Pinata account, or hosted database is required.

Install local MongoDB on Windows:

1. Download MongoDB Community Server for Windows and install it, or place `mongod.exe` in `%USERPROFILE%\.cache\mongodb-binaries\`.
2. Add the MongoDB `bin` directory to `PATH`, or set `MONGOD_BIN` to the full `mongod.exe` path.
3. Keep the database path outside the repository if you prefer, or use the project-local default `backend\.data\mongodb-phase5`.
4. Do not delete the database directory; it contains the existing development records.

Do not use the Docker-based `scripts\start-phase4-local.ps1`; this environment does not permit Docker. Use the native scripts below instead.

---

## 3. Install

```powershell
cd "C:\Users\varsh\Downloads\AgriChain A Blockchain-Enabled Agricultural"
npm install
npm install --prefix blockchain
npm install --prefix backend
npm install --prefix frontend
```

Phase 9B installs Kubo on first start:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-kubo.ps1
```

Kubo is stored in `tools\kubo` and its repo in `.ipfs`; both are Git-ignored.

---

## 4. Configure Environment

Copy the examples and adjust only local values:

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item blockchain\.env.example blockchain\.env
```

Backend values used locally:

```dotenv
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/supply-chain
JWT_SECRET=replace-with-a-local-secret
FRONTEND_URL=http://127.0.0.1:3000
BLOCKCHAIN_RPC_URL=http://127.0.0.1:8545
CONTRACT_ADDRESS=from blockchain/deployment.json
ESCROW_CONTRACT_ADDRESS=from blockchain/escrow-deployment.json
CROP_SALE_SETTLEMENT_ADDRESS=from blockchain/crop-sale-settlement-deployment.json
MICROLOAN_CONTRACT_ADDRESS=from blockchain/microloan-deployment.json
IPFS_API_URL=http://127.0.0.1:5001
IPFS_GATEWAY=http://127.0.0.1:8082
```

Phase 9C values are written by the deployment script (do not hand-edit after deploying):

```dotenv
EVIDENCE_REGISTRY_ADDRESS=0x...
EVIDENCE_REGISTRY_CHAIN_ID=31337
```

MongoDB:

- Default local URI: `mongodb://127.0.0.1:27017/supply-chain`
- Project-local data directory: `backend\.data\mongodb-phase5`
- Log: `mongodb-phase5.log`
- Do not point the backend at an isolated verification database unless you intend to seed it separately.

Hardhat:

- `blockchain/hardhat.config.js` defines the local `localhost` network at `http://127.0.0.1:8545`, `chainId 31337`.
- `blockchain/hardhat.integration.config.js` is test-only and allows failed transactions to be mined for reverted-transaction tests.
- A Hardhat node is in-memory. Restarting it discards all deployed contracts and state. Do not restart it during a verification run unless you have approval to redeploy.

Important:

- Phase 9B uses native local Kubo IPFS via `backend/services/ipfsService.js`; Pinata is not required.
- Never commit real private keys, JWT secrets, or `.env` files.
- When role private keys are placeholders, blockchain writes fall back to mock results; do not treat those as verified transactions.

---

## 5. Start the Local Stack

### 5.1 Start MongoDB and Hardhat

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start-native-mongodb.ps1
cd blockchain
npx hardhat node
```

MongoDB listens on `127.0.0.1:27017`; Hardhat listens on `http://127.0.0.1:8545` with chain ID `31337`. Leave both running.

### 5.2 Deploy all five contracts

In a second terminal:

```powershell
cd blockchain
npx hardhat run scripts/deploy.js --network localhost
npx hardhat run scripts/deployEscrow.js --network localhost
npx hardhat run scripts/deployPhase6.js --network localhost
npx hardhat run scripts/deployEvidenceRegistry.js --network localhost
```

This deploys:

| Contract | Deployment script | Manifest |
| --- | --- | --- |
| SupplyChain | `deploy.js` | `blockchain/deployment.json` |
| MarketplaceEscrow | `deployEscrow.js` | `blockchain/escrow-deployment.json` |
| CropSaleSettlement | `deployPhase6.js` | `blockchain/crop-sale-settlement-deployment.json` |
| Microloan | `deployPhase6.js` | `blockchain/microloan-deployment.json` |
| EvidenceRegistry | `deployEvidenceRegistry.js` | `blockchain/evidence-registry-deployment.json` and `backend/deployment.evidence-registry.json` |

Read the generated addresses from those manifests and update `backend\.env`. Restart the backend after changing addresses.

### 5.3 Start Kubo IPFS

```powershell
cd ..
powershell -ExecutionPolicy Bypass -File scripts\start-native-ipfs.ps1
```

This uses the project-local repository at `.ipfs`, RPC `127.0.0.1:5001`, and gateway `127.0.0.1:8082`. Do not delete `.ipfs`; it holds the pinned content.

### 5.4 Start the backend and frontend

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start-backend-safe.ps1
cd frontend
npm start
```

Open `http://127.0.0.1:3000`.

### 5.5 MetaMask configuration

1. Add a network named `Hardhat Local`: RPC URL `http://127.0.0.1:8545`, chain ID `31337`, currency `ETH`.
2. Import one of the public Hardhat development accounts printed by `npx hardhat node`. These keys are public and must never be used on a real network.
3. Use the account that owns the relevant contract role. The EvidenceRegistry owner is the deployer account.
4. Switch MetaMask back to a safe network after testing. Never send real funds to a Hardhat account.
5. Restarting Hardhat resets nonces and state; re-add the account only after confirming the new chain.

Do not commit private keys or paste them into source files, screenshots, logs, or documentation.

---

## 6. Local Test Accounts

Seed the demo users with `node backend\scripts\seedUsers.js` after setting `MONGODB_URI`. Demo user credentials are environment-specific; do not publish passwords in documentation, logs, commits, or evidence files.

| Role | Email |
| --- | --- |
| Farmer | `john@example.com` |
| Transport | `tom@example.com` |
| Retailer | `rita@example.com` |
| Distributor | `diana@example.com` |
| Admin | configured through `ADMIN_EMAIL`; password supplied through a secure local environment variable |

Use the password supplied by the local environment or `backend\.env`, not a value copied from a document. Use Hardhat's development accounts in MetaMask when exercising on-chain actions. Phase 9C requires an authorized issuer wallet; the backend never signs for you.

---

## 7. Phase 9 Features

- **9A GPS:** select a shipment, give explicit consent, start tracking, pause/resume/stop, view analytics and a Leaflet map, and optionally configure a geofence. Consumer views show only an approximate last position.
- **9B IPFS:** upload public or private evidence through the IPFS API; CIDs, SHA-256, pinning, and integrity are real. Private documents are filtered from public projections.
- **9C EvidenceRegistry:** prepare, confirm with MetaMask, verify, supersede, and revoke digest-only evidence. Anchoring does not prove document truth or safety.
- **9D Voice search:** choose English or Tamil, speak a query, review parsed filters, then explicitly apply them. Voice input never places an order or moves funds.

Manual browser checks are required for Geolocation permission, Web Speech API support, and map tile rendering. There is no browser automation suite.

---

## 8. Tests

```powershell
# Contracts
cd blockchain
npx hardhat test

# Backend unit tests
cd ..\backend
npm run test:unit

# Backend integration tests
npm run test:integration

# Phase runtime checks (backend + chain + MongoDB must be running)
cd ..
node scripts\verify-phase5-runtime.js
node scripts\verify-phase6-runtime.js
node scripts\verify-phase7-runtime.js
node scripts\verify-phase8-runtime.js
npm run verify:phase9
```

Set `ADMIN_PASSWORD` securely in the process environment before the Phase 5-9 runtime checks. `verify-phase9-runtime.js` accepts `PHASE9_ADMIN_PASSWORD` or `ADMIN_PASSWORD`. These scripts now fail closed if no administrative credential is supplied; do not place the password in a command line, script, log, or evidence file.

Phase 4 uses a separate runtime database and an existing administrator. Set `PHASE4_ADMIN_EMAIL` and `PHASE4_ADMIN_PASSWORD` securely in the environment; never write the password into the command line, logs, docs, or evidence. Do not reset an existing administrator password. If no authorized test administrator is available, request secure credentials or explicit approval to create an isolated test administrator.

Current verified results:

- **103/103 contract tests**
- **76/76 backend unit tests**
- **62/62** Phase 9 evidence-anchoring checks
- **36/36** Phase 9 tracking/voice checks
- **15/15** consolidated Phase 9 runtime checks (captured before the final service restart)
- **45/45** Phase 8, **52/52** Phase 7, **40/40** Phase 6, **133/133** Phase 5 runtime checks
- Five-contract static artifact/manifest check: **PASS**
- **33/33** backend integration tests when run with `--runInBand` and no shared service on the harness ports
- Frontend production build passes; remaining warnings are hook-dependency warnings only

Phase 9 evidence is written to `audit/phase9-evidence.json` and `audit/phase9-runtime-evidence.json`.

---

## 9. Frontend Build

```powershell
cd frontend
npm run build
```

The build output is in `frontend/build`. It is a static local prototype build, not a production deployment.

---

## 10. Troubleshooting

### Backend will not start

- Confirm MongoDB is reachable on `127.0.0.1:27017`.
- Check `backend-phase7.out.log`.
- Use `scripts\start-backend-safe.ps1`; do not launch duplicate backend processes.

### Hardhat RPC unavailable

- Start `npx hardhat node` and keep it running.
- Read deployment addresses from the JSON files; they change on a fresh chain.

### IPFS unavailable

- Run `scripts\start-native-ipfs.ps1`.
- Kubo RPC should answer on `127.0.0.1:5001`.
- The gateway uses `8082` because `8080`/`8081` may be occupied.
- Kubo blocks browser-like User-Agents for health checks; use the helper script.

### EvidenceRegistry unavailable

- Deploy it with `npx hardhat run scripts/deployEvidenceRegistry.js --network localhost`.
- Restart the backend so `.env` changes load.
- Re-authorize an issuer only from the owner account.

### GPS or voice does not work in the browser

- Allow location/microphone permission.
- Use a browser with Web Speech API support for voice (Chrome/Edge).
- Leaflet map tiles require network access; the map shows a fallback when no coordinates exist.

### Integration escrow test fails with "Order already exists"

- The isolated harness starts its own Hardhat node on port `8545` and its own in-memory MongoDB. Stop any shared service on those ports before running the suite, or set `PHASE2_RPC_PORT`/`PHASE2_BACKEND_PORT`.
- Do not reset the shared development chain to fix this. The test now passes in isolation with unique order IDs.

---

## 11. Safe Shutdown and Restart

Use a dedicated terminal per service so Ctrl+C stops the intended process.

1. Frontend: press `Ctrl+C` in the frontend terminal.
2. Backend: stop the process listening on port `5000`, or close the terminal that owns `node server.js`.
3. Hardhat: press `Ctrl+C` in the Hardhat terminal. Remember that this discards the in-memory chain.
4. Kubo: run `tools\kubo\ipfs.exe shutdown` with `IPFS_PATH` set to `.ipfs`, or stop only the process listening on port `5001`.
5. MongoDB: stop only the `mongod` process. Do not delete `backend\.data\mongodb-phase5` or the MongoDB log.

Restart order: MongoDB, Hardhat, contracts (if the chain was reset), Kubo, backend, frontend.

If the chain was reset, deployment addresses and on-chain roles are gone. Redeploying requires explicit approval; do not assume the old manifests still describe the running chain.

---

## 12. Security Notes

- Never expose backend private keys to the frontend.
- Never upload private financial, identity, or GPS data to public IPFS.
- Application-level hiding does not make public IPFS content private.
- A CID does not guarantee permanent availability.
- On-chain anchoring proves a digest commitment by an authorized issuer, not the truth or safety of the document.
- Do not claim continuous background GPS; tracking is consent-gated and tab/device dependent.

---

## 13. Further Documentation

- [`audit/PHASE_9_ADVANCED_INTEGRATION_REPORT.md`](audit/PHASE_9_ADVANCED_INTEGRATION_REPORT.md)
- [`audit/PHASE_8_SUSTAINABILITY_REPORT.md`](audit/PHASE_8_SUSTAINABILITY_REPORT.md)
- [`audit/PHASE_7_CONSUMER_PASSPORT_REPORT.md`](audit/PHASE_7_CONSUMER_PASSPORT_REPORT.md)
- [`TESTING.md`](TESTING.md)
- [`DEPLOYMENT.md`](DEPLOYMENT.md)
