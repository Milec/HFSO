# MCR Workstation

MCR Workstation is a client-side Medicare and Medicaid cost report workstation, built from the public CMS Provider Reimbursement Manual (PRM-II) specifications, for healthcare tax and reimbursement professionals. React, TypeScript, Vite, and Tailwind CSS power the workstation. Report files and imported data stay in the browser. GitHub Pages serves only the static application assets.

Gemini designed the project orchestration, Codex researched the workflows and wrote the documentation, and Claude engineered the prototype. See the [orchestration plan](ORCHESTRATION.md).

## Try MCR Workstation

Open the [live MCR Workstation workstation on GitHub Pages](https://milec.github.io/MCR Workstation/).

- **Load a real hospital report.** On the Welcome page, select **Real hospital (CMS-2552-10, public HCRIS)** and then **Import into Worksheets**. The sample reconstructs CentraState Medical Center's FY2025 report (CCN 310111) from public CMS data. All 5,508 worksheet records map into the Full CMS Grid.
- **Convert another hospital report.** In **MCRX Workbench**, open the **HCRIS → ECR converter** and drop in the CMS hospital release ZIP (`HOSPITAL-2010`) or its RPT, NMRC, and ALPHA CSV files. Select **Read report list**, choose a report, then select **Convert & preview ECR** to open it or **Download .ecr** to save it. The converter runs in your browser. [CMS Cost Reports by Fiscal Year](https://www.cms.gov/data-research/statistics-trends-and-reports/cost-reports/cost-reports-fiscal-year)

The Full CMS Grid covers all 753 worksheet indicators observed in FY2025 HCRIS with live CMS-2552-10 recalculation across Worksheets A, A-6, A-8, A-8-1, A-8-2, B-1, B Part I, C Part I, D Part V, E Part A, S Part III, G, G-2, and G-3. Validation uses official CMS PRM-2 Chapter 40 §4095 Table 6 and 42 CFR regulatory rules alongside the last 3 federal fiscal years of published CMS Final Rules (**FY 2025**, **FY 2026**, and **FY 2027**). Reconstructed ECR files are for auditing, updating, and analysis.

## Workstation views

| View | What you can do |
| --- | --- |
| **Worksheets** | Edit inputs from Worksheet S through Medicaid, trace bidirectional cell lineage (**Fed by** / **Feeds into**) with live grid highlighting and jump links, inspect formula provenance and drift, and undo or redo changes. |
| **MCRX Workbench** | Open Hospital or SNF samples or a real filed hospital report, convert any hospital in the public CMS HCRIS release into an ECR file, inspect XML and metadata, import portable CSV, and export a full filled cost report PDF, workspace `.mcrx`/ZIP files, or edit reports. |
| **Dynamic Updates** | Compare bundled or custom rule packs, preview settlement and Medicaid impact, and apply or roll back a pack. |
| **Regulations & Edits** | Browse regulatory references, resolve fatal edits, acknowledge warnings with reasons, and review MCReF readiness. |
| **AAI · PS&R · Auditor** | Map trial balance data, reconcile PS&R variances, and compare original and adjusted reports with MCR Workstation audit overlays. |

## Quick start

Use Node.js 22, as in CI. Run these commands from the repository root.

```sh
npm ci             # Install locked dependencies
npm run dev        # Start the Vite development server
npm test           # Run the Vitest suite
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

Structured editing and export use MCR Workstation's own versioned XML formats. Native vendor MCRX or MCAX requires a verified adapter. Unsupported, parseable XML can be inspected and downloaded in its original bytes. Rule packs carry published CMS FY 2025–FY 2027 Final Rule parameters and official CMS Table 6 / CFR validation checks for auditing and updating complete filings; official MAC submission takes place outside MCR Workstation.

## Documentation

- [User guide](docs/USER_GUIDE.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Feature specification](docs/FEATURES_SPEC.md)
- [MCRX format specification](docs/MCRX_FORMAT_SPEC.md)
- [Regulations and updates specification](docs/REGULATIONS_AND_UPDATES.md)
