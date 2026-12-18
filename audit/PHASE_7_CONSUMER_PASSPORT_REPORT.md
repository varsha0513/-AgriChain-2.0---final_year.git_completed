# Phase 7 Consumer QR Verification and Digital Product Passport Report

Generated: 2026-12-08
Environment: local Hardhat (`chainId 31337`), native MongoDB (`127.0.0.1:27017`), backend `http://127.0.0.1:5000`, frontend `http://127.0.0.1:3000`
Status: **PASSED** - 52/52 Phase 7 runtime checks, 7/7 Phase 7 integration tests, 26/26 backend unit tests, 33/33 backend integration tests, 91/91 contract tests, 40/40 Phase 6 runtime checks, and 133/133 Phase 5 runtime checks.

## Scope

Phase 7 adds a public consumer-facing digital product passport for crop batches. A consumer can open a canonical passport URL from a QR code, see the batch's recorded supply-chain evidence, check whether the on-chain record matches the off-chain record, read uploaded quality documents, submit moderated feedback, and see active recalls. Administrators get scan analytics, feedback moderation, recall controls, and label distribution.

This is a local prototype. It does not claim that a QR label prevents physical counterfeiting, that uploaded quality documents are independently certified, that IPFS storage is live, or that freshness is a safety or expiry guarantee.

## Public Passport

- Canonical route: `/passport/:batchId`; the scan landing page is `/scan`.
- Public read requires no account. Unknown or malformed batch IDs return a clear 404/400 instead of a fabricated passport.
- Verification states are explicit: `verified`, `partially-verified`, `historical-unverified`, `invalid-inconsistent`, `unavailable`, and `off-chain`.
- When chain evidence is unavailable, the passport says so and does not show a success result.
- The public projection omits farmer names, phone numbers, wallet addresses, precise consumer location, finance data, and loan data. The producer organization name may be shown.
- Timeline entries distinguish ownership transfer from custody, preserve timestamps and transaction references, and mark whether evidence is on-chain or off-chain.
- Freshness is elapsed time from the recorded harvest date only and includes a disclaimer that it is not a safety, expiry, or quality guarantee.
- Sustainability is an explicit unavailable placeholder reserved for Phase 8.

## Quality Evidence

- Authorized batch participants can register quality document references.
- Uploaded references are labelled `Uploaded`, not `On-chain verified`, unless they match an on-chain quality record.
- The quality UI states that uploaded evidence is not independent certification.
- IPFS remains hash-only/mocked; the runtime evidence uses a reference hash rather than a real pinned file.

## QR Labels

- QR images resolve to the canonical passport URL, for example `http://localhost:3000/passport/<batchId>`.
- Public QR PNGs are available at `/api/passport/:batchId/qr.png`.
- Label metadata and printable PNG downloads require an authenticated Farmer, Retailer, or Admin account.
- Label metadata warns that a QR label identifies a record but cannot by itself prevent copying or prove that a physical product is genuine.

## Scan Warnings

- Public scan telemetry records source, timestamp, and a salted client hash; raw IP addresses are not stored.
- Warnings are deterministic and privacy-conscious, covering payload/batch mismatch, unknown batches, and limited scan history.
- Warnings are presented as signals only and never assert proof of counterfeiting.

## Consumer Feedback

- Anonymous consumers can submit ratings, freshness/packaging ratings, issue types, and comments.
- Feedback is rate-limited and remains `Pending` until an administrator approves or rejects it.
- Approved feedback is published anonymously and contributes to aggregate rating summaries.
- Verified-purchase status is based on an order linked to the signed-in account, not on a physical product inspection or batch-specific proof.
- Moderation responses do not expose scan client hashes.

## Recalls

- Only administrators can issue, update, or resolve recalls.
- Recall records require a severity, consumer message, action taken, and audit notes.
- The recall record preserves a blockchain registration snapshot, including contract address, chain ID, registration transaction hash, and chain events.
- Active recalls appear prominently on the public passport with the consumer warning.
- Resolved recalls remain readable in the passport history with the resolution note and audit trail.

## Analytics

- `/api/passport/admin/analytics` is Admin-only.
- Analytics are aggregate-only and omit consumer identity, raw IP addresses, precise location, and client hashes.
- The runtime check reported 3 scans in the sample window, all from the `manual` source.

## API Surface

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/passport/:batchId` | Public | Public product passport |
| GET | `/api/passport/:batchId/qr.png` | Public | QR PNG for the canonical passport URL |
| POST | `/api/passport/:batchId/scan` | Public, rate-limited | Record scan telemetry and return warnings |
| GET | `/api/passport/:batchId/feedback` | Public | Approved feedback summary |
| POST | `/api/passport/:batchId/feedback` | Public/optional auth, rate-limited | Submit feedback for moderation |
| GET | `/api/passport/:batchId/label` | Farmer/Retailer/Admin | Canonical label metadata |
| GET | `/api/passport/:batchId/label.png` | Farmer/Retailer/Admin | Printable label PNG |
| POST | `/api/passport/:batchId/quality-documents` | Batch participant roles | Register a quality document reference |
| POST | `/api/passport/:batchId/recalls` | Admin | Issue a recall |
| PUT | `/api/passport/:batchId/recalls/:recallId` | Admin | Resolve or update a recall |
| GET | `/api/passport/admin/analytics` | Admin | Aggregate scan analytics |
| GET | `/api/passport/admin/recalls` | Admin | Recall register |
| GET | `/api/passport/admin/feedback` | Admin | Feedback moderation queue |
| PUT | `/api/passport/admin/feedback/:feedbackId` | Admin | Approve or reject feedback |

## Frontend

- `/scan` - consumer scan landing page with batch ID entry, language selection, and QR upload/decoding.
- `/passport/:batchId` - public passport with verification state, timeline, freshness, quality evidence, feedback, recalls, and sustainability placeholder.
- `/passport/:batchId/label` - protected printable label page.
- `/dashboard/admin/passport` - administrator analytics, feedback moderation, recall management, and label access.
- English and Tamil are supported in the consumer passport UI; blockchain identifiers and transaction hashes are not translated.
- The development bundle served at `/static/js/bundle.js` contains the Phase 7 screens.

## Configuration

```env
FRONTEND_URL=http://localhost:3000
PASSPORT_HASH_SALT=replace_with_a_unique_local_secret
API_PUBLIC_URL=
```

`PASSPORT_HASH_SALT` is used only to hash anonymous scan client identifiers. `API_PUBLIC_URL` is optional and only affects protected label metadata.

## Runtime Verification Evidence

Primary evidence: [`audit/phase7-runtime-evidence.json`](phase7-runtime-evidence.json), generated by `scripts/verify-phase7-runtime.js` with `npm run verify:phase7`.

The passing run covered:

1. Backend health at `http://127.0.0.1:5000/api`, local chain at `chainId 31337`.
2. Seeded farmer and runtime administrator login and role checks.
3. Direct on-chain `createBatch`, then backend registration of the same batch.
4. Canonical QR URL, public passport read, verified state, privacy projection, producer display, freshness disclaimer, timeline evidence, sustainability placeholder, and unknown-batch 404.
5. Authenticated-only labels, canonical URL, label copying warning, public QR PNG, and printable label download.
6. Public scan recording and deterministic warnings without counterfeit claims.
7. Quality document validation, upload, and `Uploaded` (not certified) presentation.
8. Anonymous feedback submission, pending state, admin moderation, anonymous publication, rating summary, and client-hash hiding.
9. Admin-only aggregate analytics.
10. Admin recall issuance, active consumer warning, audit snapshot, resolution, and preserved recall history.
11. Frontend SPA routes `/scan`, `/passport/<batchId>`, and `/dashboard/admin/passport` returning 200 and the development bundle containing the Phase 7 screens.

Key evidence from the passing run:

- Batch: `P7-mxed6wicgouh-ws6j`
- Registration transaction: `0xdd3d0a0c7f8a285e2a8e687af79b4952649e75bc15a9bab3a5d4b7a77db2ab16`
- Block: `135`
- Verification state: `verified`
- Contract: `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707`
- Label/QR URL: `http://localhost:3000/passport/P7-mxed6wicgouh-ws6j`
- Feedback: rating `4`, freshness `5`, packaging `4`, status `Approved`, displayed as `Anonymous consumer`
- Recall: severity `High`, resolved with `Retested and withdrawn from sale`, 2 audit entries, 1 preserved chain event
- Analytics: 3 scans, source `manual`, aggregate-only privacy notice
- Frontend routes: `/scan` 200, `/passport/P7-mxed6wicgouh-ws6j` 200, `/dashboard/admin/passport` 200
- Development bundle: 7,208,232 bytes

## Test Results

| Suite | Result | Command / Evidence |
| --- | --- | --- |
| Phase 7 runtime | 52/52 | `node scripts/verify-phase7-runtime.js` |
| Phase 7 passport integration | 7/7 | `npx jest --config jest.integration.config.js tests/integration/passport.e2e.js --runInBand --forceExit --testTimeout=300000` |
| Backend unit tests | 26/26 | `npx jest tests/unit --runInBand --forceExit` |
| Backend integration (all suites) | 33/33 | `PHASE2_RPC_PORT=8547 npx jest --config jest.integration.config.js --runInBand --forceExit --testTimeout=300000` |
| Contract tests | 91/91 | `npx hardhat test` |
| Phase 6 runtime regression | 40/40 | `node scripts/verify-phase6-runtime.js` |
| Phase 5 runtime regression | 133/133 | `node scripts/verify-phase5-runtime.js` |
| Frontend production build | Passes with pre-existing warnings | `npm run build` |

Backend integration suites: marketplace escrow 12, Phase 3 supply chain 7, Phase 7 passport 7, finance 6, Phase 6 reconciliation 1.

## Known Limitations

- No browser E2E suite (Playwright/Puppeteer/Selenium not installed); frontend verification is HTTP route and bundle based.
- No continuous event indexer; chain state is verified when a passport is requested.
- QR labels cannot prevent physical copying.
- IPFS is mocked; uploaded quality documents are references, not verified storage.
- Feedback purchase verification is account/order-linked, not batch-specific.
- Scan warnings are signals only, not counterfeit proof.
- `CUSTODY_ROLES` maps chain custody value `3` to `Transporter` while the canonical application role is `Transport`; this is cosmetic only.
- Sustainability metrics are not implemented.
- No real funds, real lending, Sepolia deployment, or production operations.

## Conclusion

Phase 7 is implemented, integrated, and runtime-verified locally. Consumers can open a privacy-safe passport from a QR code, see explicit verification state and recorded evidence, review uploaded quality references, submit moderated feedback, and see recalls. Administrators can manage labels, moderation, recalls, and aggregate scan analytics. The feature remains a local prototype and is not production-ready.
