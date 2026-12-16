# MCR Workstation

MCR Workstation is a client-side Medicare and Medicaid cost report workstation, built from the public CMS Provider Reimbursement Manual (PRM-II) specifications, for healthcare tax and reimbursement professionals. React, TypeScript, Vite, and Tailwind CSS power the workstation. Report files and imported data stay in the browser. GitHub Pages serves only the static application assets.

Gemini designed the project orchestration, Codex researched the workflows and wrote the documentation, and Claude engineered the prototype. See the [orchestration plan](ORCHESTRATION.md).

## Try MCR Workstation

Run the [local quick start](#quick-start) or use the URL shown by your GitHub Pages deployment.

- **Load a real hospital report.** On the Welcome page (or **MCR Workbench**), choose one of the three bundled FY2025 CMS HCRIS filings — **CentraState Medical Center** (Acute IPPS, CCN 310111), **Hocking Valley Community Hospital** (CAH, CCN 361330), or **The NeuroMedical Center Rehab** (IRF, CCN 193090) — and select **Import into Worksheets**. All filed worksheet records map into the Full CMS Grid.
- **Convert another hospital report.** In **MCR Workbench**, open the **HCRIS → ECR converter** and drop in the CMS hospital release ZIP (`HOSPITAL-2010`) or its RPT, NMRC, and ALPHA CSV files. Select **Read report list**, choose a report, then select **Convert & preview ECR** to open it or **Download .ecr** to save it. The converter runs in your browser. [CMS Cost Reports by Fiscal Year](https://www.cms.gov/data-research/statistics-trends-and-reports/cost-reports/cost-reports-fiscal-year)

## CMS-2552-10 coverage

**For review only. Do not submit workstation output to CMS.** After importing a hospital report, open **MCR Workbench → ECR + Print Image**. The paired text drafts use a shared timestamp and local SHA-256 integrity codes on Worksheet S. The Type 4 layout and Print Image format need verification against vendor specifications. The drafts lack CMS encryption and approval. The HCRIS converter reconstructs public report data for analysis.

[Chapter 40, Transmittal 26, §4095](https://www.cms.gov/files/document/r26p240i.pdf#page=607) defines four record types. Level 1 edit 10000 excludes Type 5. The draft writer limits ECR records to 60 bytes. The [CMS hospital acceptability checklist](https://www.cms.gov/files/document/r13891fm.pdf#page=87) calls for an approved vendor and current specifications.

The Full CMS Grid can display imported cells without having a calculation for every field. Current calculations include B/B-1 step-down allocations, C and D apportionment, D-1 inpatient routine and observation pass-through costs, GME, IME, DSH, S-12 weighted medians, capital and program settlements, Worksheet S transfers and financial statements. The regression suite verifies 2,773 calculated coordinates across 26 worksheet parts against one FY2025 public hospital report (2,723 nonblank values matched to the penny). It does not establish accuracy across all provider types or reporting periods.

**Regulations & Edits** indexes all 411 Transmittal 26 Table 6 identifiers and links each code to its CMS manual page. All **400 active edits** are mapped to local worksheet or serialized-record checks (**327 Level I**, **73 Level II**); the remaining 11 entries in the index are eliminated, moved, or redesignated historical codes. Passing local tests or clearing displayed findings does not replace CMS vendor certification or official acceptance testing.

**MCR Workbench → Supporting exhibits** bundles the official CMS Excel templates and local workbook checks for **Exhibits 2A, 3A, 3B, and 3C** (including the Chapter 40 FYB ≥ 10/01/2025 22-column / insurance status 4 layout for Exhibit 3B) alongside MCReF signature and encryption readiness guidance.

## Workstation views

| View | What you can do |
| --- | --- |
| **Worksheets** | Edit inputs from Worksheet S through Medicaid, trace bidirectional cell lineage (**Fed by** / **Feeds into**) with live grid highlighting and jump links, inspect formula provenance and drift, and undo or redo changes. |
| **MCR Workbench** | Open Hospital or SNF samples or a real filed hospital report, convert any hospital in the public CMS HCRIS release into an ECR file, generate paired `.ECR`/`.PI` review drafts, validate supporting Exhibits 2A/3A/3B/3C, inspect XML and metadata, import portable CSV, and export a full filled cost report PDF, `.ECR` review drafts, or edit reports. |
| **Dynamic Updates** | Compare bundled or custom rule packs, preview settlement and Medicaid impact, and apply or roll back a pack. |
| **Regulations & Edits** | Browse regulatory references, resolve fatal edits, acknowledge warnings with reasons, and review gaps in Table 6 coverage. |
| **AAI · PS&R · Auditor** | Map trial balance data, reconcile PS&R variances, and compare original and adjusted reports with MCR Workstation audit overlays. |

## Quick start

Use Node.js 22, as in CI. Run these commands from the repository root.

```sh
npm ci             # Install locked dependencies
npm run dev        # Start the Vite development server
npm test           # Run the Vitest suite (341 tests across 27 suites)
npm run build      # Type-check and build dist/
npm run preview    # Serve the production build locally
```

Open the URL Vite prints. Stop the development server with Ctrl+C before running the remaining commands in the same terminal.

## GitHub Pages deployment

1. Open the repository's **Settings → Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**. [GitHub Pages configuration](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
2. A push to `main` triggers **Deploy MCR Workstation to GitHub Pages**. You can also run it manually from the **Actions** tab. The workflow installs dependencies, runs tests, builds `dist/`, and publishes that artifact. [Deployment workflow](.github/workflows/deploy-pages.yml)
3. After the deployment succeeds, open the live URL shown in **Settings → Pages** or the workflow's deployment environment.

## Prototype boundaries

The CMS-2540-10 sample demonstrates historical Chapter 41 calculations. MCR Workstation flags fiscal years ending on or after September 30, 2025 with the Chapter 49 gate, which calls for CMS-2540-24. The prototype provides neither the newer form nor a native filing package.

Structured editing and export use MCR Workstation's own versioned XML formats. Native vendor MCRX or MCAX requires a verified adapter. Unsupported, parseable XML can be inspected and downloaded in its original bytes. Rule packs carry published CMS FY 2025–FY 2027 Final Rule parameters and selected CMS Table 6 and CFR checks for analysis.

## Documentation

- [User guide](docs/USER_GUIDE.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Feature specification](docs/FEATURES_SPEC.md)
- [MCRX format specification](docs/MCRX_FORMAT_SPEC.md)
- [Regulations and updates specification](docs/REGULATIONS_AND_UPDATES.md)
