# MCR Workstation architecture

MCR Workstation is a client-side React 19 and TypeScript SPA. Vite bundles the application and Tailwind CSS. The browser reads, processes, and exports cost-report files locally. The application has no backend or filing endpoint.

## Module map

| Location | Responsibility |
| --- | --- |
| [src/engine/](../src/engine/) | Report types, addresses, cell catalogs, and immutable input updates (`types.ts`, `address.ts`, `catalog.ts`, `report.ts`), decimal calculation (`decimal.ts`, `calc.ts`), rule pack validation and previews (`rulepack.ts`, `updates.ts`), edit and readiness checks (`edits.ts`, `readiness.ts`), and file adapters (`mcrx.ts`, `mcax.ts`, `xml.ts`, `zip.ts`, `csv.ts`, `fallback.ts`, `imports.ts`). |
| [src/data/](../src/data/) | Bundled regulation packs, regulatory source catalog, and sample files embedded at build time from [docs/samples/](samples/). |
| [src/state/](../src/state/) | React workspace context. Holds open documents, active report and view, report history, pack and audit state, and memoized calculation results. |
| [src/components/](../src/components/) | Worksheet grid and inspector, file workbench, update comparisons, compliance console, reconciliation and audit panels, navigation, and browser downloads. |

Report documents and uploaded packs live in session memory. AAI mapping preferences use browser `localStorage` keyed by form and CCN.

## Calculation and state

1. Ingestion normalizes each report to a versioned header and cells identified by worksheet, part, line, and column. The form catalog defines input and derived roles, value types, and worksheet layouts. Decimal values are stored as strings and missing values can be represented as null.
2. The workspace resolves the pack pinned in the report header, falling back to `v2025.1` when the pack is unavailable. Worksheet commits and validated import batches replace the report in workspace state. Undo and redo use report snapshots.
3. The active report and pack drive a memoized calculation. The engine runs the dependency chain from Worksheet A costs, reclassifications, and adjustments through Worksheet B allocation, C ratios, D payable, and E settlement. It calculates the S summary, G balance checks, and illustrative Medicaid outputs. Derived results carry formula provenance and dependencies. Drift compares stored derived snapshots with calculated values.
4. The workspace reruns acceptance edits against the current inputs and calculation. Level II acknowledgments bind to the pack and finding data, with stale acknowledgments pruned after recalculation. Readiness uses these findings alongside checklist inputs. Rule pack previews calculate both scenarios on copies before any workspace change.

`decimal.ts` clones `decimal.js` with 50 significant digits of working precision and `ROUND_HALF_UP` (ties away from zero). The engine uses two decimal places for monetary postings and six for ratios where required by its formulas. For Worksheet B allocations, the final positive-statistic recipient absorbs the rounding residual. The engine uses null for unresolved results where required inputs or denominators are missing or invalid.

## File ingestion and export

- **XML and ZIP.** The loader detects ZIP by signature and dispatches on XML root name, namespace, and version. The ZIP layer uses `fflate` for compression and decompression and verifies the XML entry's CRC. Ingestion bounds input size, extraction size, entry count, and XML depth. It rejects DTDs and supports UTF-8 and BOM-marked UTF-16. Unsupported parseable XML appears as escaped text.
- **Report sidecar.** A recognized MCR Workstation report retains the original bytes, decoded source, DOM, and original report alongside the editable model. Workspace export refreshes known derived cells and patches a cloned DOM by header attribute and cell address, preserving extension content and comments. A generated report creates a new DOM. Workspace XML can be exported directly or in a single-entry ZIP. Use the original-byte export for byte-for-byte preservation.
- **Audit overlays.** `mcax.ts` uses `@noble/hashes` to compute SHA-256 over canonical UTF-8 JSON containing the version, full report header, and address-sorted input cells with normalized decimal values. Derived snapshots are excluded. Applying an overlay validates its base metadata, digest, input targets, and ordered expected values on a clone. Any conflict prevents the adjusted report from being published to workspace state. The digest identifies the baseline content.
- **Fallback adapters.** Portable CSV carries worksheet cells with separately supplied header data. The HCRIS → ECR converter streams the public release (ZIP or CSVs), extracts one `RPT_REC_NUM` and rebuilds its Type 1–3 ECR records, so HCRIS data reuses the ECR projection (`src/engine/hcrisEcr.ts`, `src/engine/hcrisStream.ts`). Fixed-width ECR supports raw inspection. Structured XML editing supports the MCR Workstation schemas, and native vendor and CMS filing formats require verified adapters. [Wire contracts](MCRX_FORMAT_SPEC.md)

### Adaptive XML and CMS ECR adapters (planned)

- **Adaptive XML.** Start from the bounded XML parser and reuse header validation, catalog lookup and the normal workspace commit path. Discover record paths and scalar selectors by namespace-aware DOM traversal. The preview stages normalized cells and diagnostics. Save only the mapping configuration under the document's structural fingerprint in browser storage. Keep the original DOM and address-to-node bindings in memory. Source-shaped export clones the DOM and patches mapped inputs with DOM value assignments.
- **CMS ECR / EC.** Split source bytes into physical records, detect the form and revision from Type 1, and interpret Type 2 labels and Type 3 data using the corresponding PRM tables. Preserve source addresses, raw records and opaque Type 4 integrity data. Apply a revision-specific semantic projection into the MCR Workstation catalog and then use the same validation and calculation pipeline as the other adapters. Keep the CMS report status separate from the workspace editability flag. Preserve unsupported source fields for inspection.
- **Fixtures.** The [Hospital ECR sample](samples/sample_hospital_2552_10.ecr) exercises the public byte layout and uses selected source CMS fields to reproduce the core Hospital calculation. The analytical fixture crosswalk lives with the wire specification. The running fallback currently exposes raw inspection. [Import specifications](MCRX_FORMAT_SPEC.md)

## Tests

`npm test` runs 64 Vitest tests across five files in jsdom.

| Suite | Coverage |
| --- | --- |
| [calc.test.ts](../src/engine/calc.test.ts) | Decimal rounding, Hospital and SNF benchmarks, rule pack impact, drift, and calculation guards. |
| [edits.test.ts](../src/engine/edits.test.ts) | Acceptance edits, Chapter 49 gate, and acknowledgment invalidation. |
| [imports.test.ts](../src/engine/imports.test.ts) | AAI and PS&R previews and import validation, audit overlay conflicts, and rule pack validation. |
| [mcrx.test.ts](../src/engine/mcrx.test.ts) | XML parsing, DOM round-trips, ZIP integrity, portable CSV, and ECR inspection. |
| [App.test.tsx](../src/App.test.tsx) | View navigation, report recalculation, FY 2026 pack application, and import previews. |

## Static deployment

[Vite configuration](../vite.config.ts) sets `base: './'` so built assets resolve under a Pages repository subpath. `npm run build` type-checks the app and writes the static bundle to `dist/`. Vite copies [public/.nojekyll](../public/.nojekyll) to the build root.

The [GitHub Actions workflow](../.github/workflows/deploy-pages.yml) runs on pushes to `main` or on manual dispatch. The build job uses Node.js 22, runs `npm ci`, `npm test`, and `npm run build`, and uploads `dist/` as a Pages artifact. The deploy job publishes it to the `github-pages` environment and records the live URL.
