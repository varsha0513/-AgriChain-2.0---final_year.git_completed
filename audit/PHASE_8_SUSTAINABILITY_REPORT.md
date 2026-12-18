# Phase 8 Environmental Sustainability and Consumer Eco-Passport Report

Generated: 2026-12-10
Environment: local Hardhat (`chainId 31337`), native MongoDB (`127.0.0.1:27017`), backend `http://127.0.0.1:5000`, frontend `http://127.0.0.1:3000`
Status: **PASSED** - 45/45 Phase 8 runtime checks, 10/10 sustainability unit tests, 36/36 backend unit tests, 33/33 backend integration tests, 91/91 contract tests, 52/52 Phase 7 runtime checks, 40/40 Phase 6 runtime checks, and 133/133 Phase 5 runtime checks.

## Scope

Phase 8 adds a data-driven environmental sustainability layer and surfaces it inside the existing public product passport. Batch participants can register emission factors and activity records, compute a deterministic carbon-footprint assessment, download CSV/PDF reports, and publish a privacy-safe consumer eco-summary. Administrators can manage the versioned emission-factor library and read aggregate sustainability analytics.

The feature is intentionally honest about its limits. Totals are a **record-based operational estimate**, not a full life-cycle assessment, certification, or carbon-neutral claim. The assessment is stored **off-chain only** in this release; on-chain anchoring would require an approved smart-contract change and is not performed.

## Methodology

- Methodology version: `1.0.0`.
- Result unit: `kg CO2e`.
- Formula: `emissions_kgCO2e = activity_quantity_in_factor_unit x emission_factor_value_kgCO2e_per_unit`.
- Transport formula: `tonne-km = (weight_kg / 1000) x distance_km`, then `tonne-km x transport factor`.
- Record-based, partial cradle-to-gate boundary. Excludes land-use change, unrecorded on-farm emissions, life-cycle stages without records, water-stress weighting, social/biodiversity/economic impacts, and third-party certification.
- Unit handling uses a documented unit table (mass, volume, energy, distance, count, transport-work). A record is calculated only when its unit matches the factor unit or can be converted; otherwise it is listed as unaccounted and excluded from totals.
- Coverage is **record-count** based: `accounted records / submitted records`. Coverage measures calculated records, not full environmental completeness.
- Data-quality weighting: `measured` = 1, `independently-verified` = 1, `estimated` = 0.5, `self-reported` = 0.25. The weighted score maps to `high` (>=80), `medium` (>=50), or `low` confidence.
- Every assessment stores a deterministic SHA-256 hash over batch, methodology version, factor snapshot, breakdown, totals, coverage, and data quality.

## Emission Factors

- Versioned per key with a unique `key + version` index.
- Fields include category, label, factor value per unit, activity unit, result unit, documented source, source URL, region, effective window, status, verification (`documented-source` or `placeholder-needs-review`), and notes.
- Categories: transport, energy, packaging, waste, water, fertilizer, processing, other.
- Only administrators can create or retire factors. Retiring sets `status=retired` and an `effectiveTo` timestamp.
- Records resolve the highest active, effective factor version for the record date.

## Sustainability Records

- Fields: batch ID, category, stage, factor key, quantity, unit, optional distance/weight, data origin, occurrence time, location, evidence references, notes, and recorder.
- Data origins: `self-reported`, `estimated`, `measured`, `independently-verified`.
- Stages: production, processing, transport, storage, retail, waste, other.
- Evidence references accept a valid IPFS CID or a 64-character SHA-256 document hash.
- Batch managers (Admin, farmer, current owner, assigned transporter, or recipient) can add and list records. Records from different origins are never merged into a single fabricated number.

## Assessments

- Each computation creates a new version; status is `draft` or `final`.
- The stored assessment includes the factor snapshot, category breakdown, totals in `kg CO2e` and `t CO2e`, intensity per batch unit, coverage with unaccounted reasons, data quality, recommendations, disclaimers, warnings, and the blockchain evidence block.
- Recommendations are rule-based (largest contributor, unaccounted records, coverage below 100%, low data quality) and additive; they do not alter totals.
- Only `final` assessments are published to the public passport and public summary.

## Consumer Eco-Passport

- The existing public passport (`/passport/:batchId`) now includes a `sustainability` object built from the latest final assessment.
- When no final assessment exists, the passport states: "No finalized sustainability assessment is available for this batch. No environmental score is being claimed." It does not show a score.
- The public projection exposes totals, intensity, boundary, category breakdown, coverage counts/percent, data-quality score/confidence, recommendations, disclaimers, hash, and blockchain status. It never exposes record IDs or unaccounted record references.
- The blockchain block always reports `anchored: false` and `status: not-anchored`. Related supply-chain transaction hashes are listed for transparency only and explicitly described as not independent verification of the environmental claim.
- English and Tamil labels are supported in the eco-summary UI; hashes and identifiers are never translated.

## Blockchain Anchoring Decision

Phase 8 does **not** modify any smart contract. The deployed `SupplyChain.sol` exposes only supply-chain lifecycle writes (for example `recordQuality`) and no generic evidence-anchoring function. The runtime assessment hash is stored off-chain in MongoDB and shown to consumers with an explicit "not anchored" status. Adding on-chain anchoring would require an approved contract change and redeployment and was intentionally deferred.

## API Surface

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/sustainability/methodology` | Public | Methodology, categories, origins, stages |
| GET | `/api/sustainability/public/:batchId` | Public | Privacy-safe eco-summary for the latest final assessment |
| GET | `/api/sustainability/factors` | Authenticated | Active emission-factor list |
| GET | `/api/sustainability/admin/factors` | Admin | Full factor register |
| POST | `/api/sustainability/admin/factors` | Admin | Create/version an emission factor |
| PATCH | `/api/sustainability/admin/factors/:factorId/retire` | Admin | Retire an emission factor |
| GET | `/api/sustainability/admin/analytics` | Admin | Aggregate sustainability analytics |
| GET | `/api/sustainability/:batchId/records` | Batch manager | List records with resolved factors |
| POST | `/api/sustainability/:batchId/records` | Batch manager | Add an activity record |
| GET | `/api/sustainability/:batchId/assessments` | Batch manager | Assessment version history |
| POST | `/api/sustainability/:batchId/assessments` | Batch manager | Compute a draft/final assessment |
| GET | `/api/sustainability/:batchId/assessments/latest` | Batch manager | Latest assessment |
| GET | `/api/sustainability/:batchId/assessments/:assessmentId/report/:type` | Batch manager | CSV or PDF report |

## Frontend

- `/sustainability` - authenticated workspace with records, assessments, an admin emission-factor tab, an eco-summary preview, and CSV/PDF downloads.
- `/passport/:batchId` - public passport now renders the `EcoSummary` component instead of a placeholder.
- Navbar link and the admin dashboard link route appropriate roles to the workspace.
- The frontend production build passes; the sustainability-related lint warning (unused icon import) was removed.

## Data Model

- `EmissionFactor` - versioned factor library.
- `SustainabilityRecord` - activity records with origin and evidence.
- `SustainabilityAssessment` - versioned, hash-stamped, off-chain assessment with blockchain evidence block.
- `SustainabilityAuditLog` - audit trail for factor, record, assessment, and download actions.

## Runtime Verification Evidence

Primary evidence: [`audit/phase8-runtime-evidence.json`](phase8-runtime-evidence.json), generated by `scripts/verify-phase8-runtime.js` with `npm run verify:phase8`.

The passing run covered:

1. Backend health and local chain `31337`.
2. Seeded farmer and runtime administrator login and role checks.
3. Direct on-chain `createBatch`, then backend registration of the same batch.
4. Passport shows an explicit "no environmental score" state before any assessment.
5. Non-admin factor creation is rejected; admin can register a documented factor; active factor list includes it.
6. Unauthenticated record creation is rejected; records require an active factor.
7. A measured record and a unit-incompatible record are created; the assessment calculates 100 kWh x 0.5 = 50 kg CO2e and excludes the incompatible record with an `incompatible units` reason.
8. Assessment exposes methodology, boundary, disclaimers, off-chain blockchain status with an environmental-claim caveat, and a valid SHA-256 hash.
9. Latest assessment is version 1 and final.
10. Public summary is available, exposes totals/coverage, hides record IDs and unaccounted reasons, and repeats the environmental-claim caveat.
11. Passport reflects the finalized eco-summary.
12. CSV and PDF reports download successfully; the PDF is a valid `%PDF-` document.
13. Admin analytics returns aggregate counts only and excludes user email; non-admin analytics returns 403.
14. Retiring the factor marks it `retired` and removes it from the active list.
15. Frontend app root serves HTTP 200 and the development bundle contains the sustainability workspace and eco-summary strings.

Key evidence from the passing run:

- Batch: `P8-mxhqe15h8hg6-o73t`
- Registration transaction: `0x2f45617cf29eda38c50d5019b7ed5dab132a9c6295472c2bee7e3b4617642da9`
- Contract: `0x5FbDB2315678afecb367f032d93F642f64180aa3`
- Runtime factor: `runtime.energy.mxhqe15h8hg6` version `1`, `0.5 kg CO2e/kWh`
- Assessment: version `1`, `50 kg CO2e` (`0.05 t CO2e`), coverage `50%` (2 records, 1 accounted, 1 incompatible units)
- Blockchain block: `anchored: false`, `status: not-anchored`
- Runtime checks: 45/45 passed

## Test Results

| Suite | Result | Command / Evidence |
| --- | --- | --- |
| Phase 8 runtime | 45/45 | `node scripts/verify-phase8-runtime.js` |
| Sustainability unit tests | 10/10 | `npx jest tests/unit/sustainabilityCalculation.test.js --runInBand --forceExit` |
| Backend unit tests | 36/36 | `npx jest tests/unit --runInBand --forceExit` |
| Backend integration (all suites) | 33/33 | `$env:PHASE2_RPC_PORT='8547'; npx jest --config jest.integration.config.js --runInBand --forceExit --testTimeout=300000` |
| Contract tests | 91/91 | `npx hardhat test` |
| Phase 7 runtime regression | 52/52 | `node scripts/verify-phase7-runtime.js` |
| Phase 6 runtime regression | 40/40 | `node scripts/verify-phase6-runtime.js` |
| Phase 5 runtime regression | 133/133 | `node scripts/verify-phase5-runtime.js` |
| Frontend production build | Passes with pre-existing warnings | `cd frontend && npm run build` |

## Known Limitations

- No browser E2E suite (Playwright/Puppeteer/Selenium not installed); frontend verification is HTTP and bundle based.
- Assessments are off-chain only. The runtime hash proves data consistency, not independent environmental truth, and is not anchored on-chain.
- Emission-factor values supplied at runtime are fixtures for verification, not an authoritative environmental database.
- The calculation is a partial, record-based estimate and not a full life-cycle assessment or certification.
- Coverage is record-count based and does not measure environmental completeness.
- Recommendations are rule-based only; no AI/ML is used.
- IPFS evidence references are hash-only/mocked.
- No GPS, voice, or Phase 9 work is included.
- No real funds, Sepolia deployment, or production operations.

## Conclusion

Phase 8 is implemented, integrated, and runtime-verified locally. Batch participants can record transparent activity data, compute a versioned and hash-stamped carbon estimate, download reports, and publish a privacy-safe eco-summary inside the consumer passport. Administrators can manage a versioned factor library and read aggregate analytics. The system clearly states its boundary and that the result is an off-chain, record-based estimate rather than a certification or independently verified claim.
