# MCR Workstation — Multi-Agent Project Orchestration

> **Orchestrator:** Gemini  
> **Research & Documentation Lead:** Codex  
> **Application Implementation Lead:** Claude  
> **Target Deployment:** Static Web Application on GitHub Pages (this repository)

## 1. Mission Statement

Build **MCR Workstation** — a modern, web-based Medicare & Medicaid cost report application for healthcare tax and reimbursement professionals, built directly from the public CMS Provider Reimbursement Manual (PRM-II) specifications. It must produce CMS-conformant electronic cost report (.ECR) and Print Image (.PI) files, code every CMS-2552-10 worksheet and step-down, and implement the CMS Table 6 Level 1 and Level 2 edits.

The application must focus on three core pillars:
1. **Reading & Working with `.mcrx` Files:** Native client-side parsing, inspection, editing, reconciliation, validation, and export of `.mcrx` (XML-based Medicare Cost Report) files, plus `.mcax` audit adjustment overlays and legacy `.ecr` / HCRIS fallback import.
2. **Dynamic Updates:** A live, versioned regulatory & calculation-engine update center — allowing preparers to inspect incoming CMS Transmittals, Federal Register Final Rules, and state Medicaid rule updates, preview impacted worksheets/lines/edits, apply updates dynamically with automatic recalculation, and roll back or compare versions.
3. **Regulations & Compliance Engine:** Built-in CMS regulatory guidance (PRM 15-1 / 15-2, CMS-2552-10 Hospital, CMS-2540-10 SNF, Medicaid DSH/UPL supplements), effective-date applicability tied to Fiscal Year Begin/End (FYB/FYE), and automated **Level I (fatal)** and **Level II (warning)** acceptance edits mirroring MAC/MCReF pre-submission checks.

---

## 2. Multi-Agent Workflow & Ownership Boundaries

Every phase runs on an isolated Cezar task branch forked from the orchestrator's committed tip, with strictly disjoint file scopes.

| Phase | Agent Runner | Role | Owned Paths | Deliverable & Gate |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 0** | **Gemini** | Orchestration & Governance | `ORCHESTRATION.md`, `.gitignore` | Initial architecture, contracts, and clean baseline commit. |
| **Phase 1** | **Codex** | Feature Research, Domain Specs & Sample `.mcrx` Fixtures | `docs/**` | Complete CMS PRM-II feature spec, `.mcrx` parser/schema spec, CMS & Medicaid regulatory rule-pack spec, and realistic sample `.mcrx` files. |
| **Phase 2** | **Claude** | Web Application Implementation | `package.json`, `tsconfig*.json`, `vite.config.ts`, `index.html`, `public/**`, `src/**`, `.github/workflows/deploy-pages.yml` | Full interactive React + TypeScript + Vite prototype implementing all Phase 1 specs, unit tests (`vitest`), and production static build (`dist/`). |
| **Phase 3** | **Codex** | Final User & Developer Documentation | `README.md`, `docs/USER_GUIDE.md`, `docs/ARCHITECTURE.md` | Accurate documentation aligned with the finished prototype, including screenshots/walkthroughs and GitHub Pages usage instructions. |
| **Phase 4** | **Gemini** | Integration, QA Verification & GitHub Pages Deployment | Merge integration & deployment | Verify all tests & production build, review code, confirm GitHub Pages deployment target, and publish live prototype. |

---

## 3. Target Technical Architecture (GitHub Pages Ready)

Because the prototype is deployed via **GitHub Pages**, the application must be a **100% client-side static Single Page Application (SPA)** with zero mandatory backend dependencies:

- **Framework:** React 19 (or 18) + TypeScript + Vite
- **Styling:** Tailwind CSS (clean, high-density financial/accounting workstation UI with desktop tax-prep precision — crisp tables, monospace numeric columns, keyboard-friendly navigation, dark/light or high-contrast professional financial palette)
- **Routing / Base Path:** Configured for GitHub Pages subpath hosting (`base: './'` in `vite.config.ts`, hash routing or single-page tab navigation so deep links never 404 on GitHub Pages)
- **Client-Side File Engine:**
  - Browser `DOMParser` / `XMLSerializer` for `.mcrx` / `.mcax` XML files (plus ZIP/deflate detection fallback if an `.mcrx` archive is zipped, and `.ecr` / HCRIS CSV/fixed-width parser)
  - Built-in bundled sample `.mcrx` files loaded with one click AND drag-and-drop / file picker upload for user `.mcrx` files
  - Export modified `.mcrx` XML, `.mcax` adjustment overlay, Level I/II Edit Report (CSV/JSON), and printable summary
- **Dynamic Updates & Regulatory Rule Engine:**
  - Versioned JSON regulatory rule packs (`src/data/regulations/`) representing CMS Transmittals and Medicaid State Plan updates
  - Simulated + real JSON feed import ("Check for Updates" / load custom rule-pack JSON) showing pending regulatory patches, diffing changed formulas/thresholds/edits, and dynamically applying them to the active cost report with live recalculation and variance deltas
- **Testing & Build Verification:**
  - `vitest` unit tests covering the `.mcrx` parser/serializer, worksheet calculation engine, dynamic regulatory update applicator, and Level I / Level II edit engine
  - `npm run build` must succeed cleanly with zero TypeScript errors

---

## 4. Core Functional Modules

1. **MCRX File Workbench & Inspector**
   - Drag-and-drop `.mcrx` / `.mcax` / `.ecr` loader + built-in sample cost reports (CMS-2552-10 Hospital & CMS-2540-10 SNF + Medicaid supplement)
   - Raw XML tree / schema explorer alongside structured Cost Report metadata (CCN/Provider Number, Form Type, FYB/FYE, Filing Status `A0`/`F0`, MAC code, Software Vendor/Version)
   - Export updated `.mcrx`, export `.mcax` audit adjustments, and compare Original vs. Adjusted ("Auditor Mode")
2. **Interactive Cost Report Worksheets**
   - Left-hand Worksheet Navigator (S, S-2, S-3, A, A-6 Reclassifications, A-8 Adjustments, B Part I Cost Allocation, C Cost-to-Charge Ratios, D/E Settlement Summary, G Balance Sheet/Income Statement, plus Medicaid DSH/UPL Supplement)
   - Editable spreadsheet-grade worksheet grids with formula provenance tooltips, cross-worksheet live recalculation, and audit trail markers
   - Automated Account Interface (AAI) / Trial Balance CSV import & mapping workbench + PS&R reconciliation crosswalk view
3. **Dynamic Updates Center**
   - Live version badge & update notification banner ("Regulatory Update Available")
   - Versioned release channel (e.g., CMS-2552-10 Transmittal 18 -> 19 -> 20 -> 21; FY 2025 -> FY 2026 IPPS/SNF Final Rule; State Medicaid DSH/UPL updates)
   - Impact preview before applying: shows affected worksheets, changed regulatory thresholds/rates, added/modified Level I & II edits, and dollar reimbursement impact on Worksheet E
   - One-click Apply / Rollback + custom JSON rule-pack upload
4. **Regulations & Compliance Center**
   - Searchable regulatory library linked directly to specific worksheets & lines (42 CFR Part 413, PRM 15-1 / 15-2, CMS Transmittals, Medicaid 42 CFR Part 447)
   - Automated **Level I (Fatal)** and **Level II (Warning)** CMS acceptance edit runner with click-to-jump directly to the offending worksheet cell
   - Pre-filing readiness checklist (MCReF electronic filing readiness)

---

## 5. Quality & Verification Gates

Before merging any phase branch into the integration branch (`cez/5de56f50`):
- **Phase 1 (Codex):** All specification markdown files and sample `.mcrx` XML files must be well-formed, internally consistent, and grounded in real CMS-2552-10 / CMS-2540-10 / Medicaid cost reporting domain concepts.
- **Phase 2 (Claude):** `npm test` and `npm run build` must pass with 0 errors; sample `.mcrx` files must parse cleanly; dynamic regulatory update toggle must visibly recalculate worksheet totals and re-run Level I/II edits; GitHub Actions Pages workflow must be configured.
- **Phase 3 (Codex):** `README.md` and `docs/USER_GUIDE.md` must accurately reflect the built application's actual routes, features, commands, and sample files.
- **Phase 4 (Gemini):** Final build verification, smoke test of the built static app, and GitHub Pages deployment.
