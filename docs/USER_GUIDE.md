# MCR Workstation user guide

Start with either bundled cost report. Use a separate working copy for each scenario you want to compare. Open reports and edits are kept in memory, so export your work before refreshing or closing the browser tab.

Select **Dark mode** in the command bar to switch themes. Your browser remembers this setting when local storage is available. Printing and PDF exports keep their light backgrounds.

## 1. Open a report in MCRX Workbench

- Under **Bundled samples**, select **Open** for **Hospital (CMS-2552-10)** or **SNF (CMS-2540-10)**. The samples are synthetic and both have a December 31, 2025 fiscal year end.
- Use **Choose file…** or the drop zone for `.mcrx`, `.mcax`, `.xml`, and ZIP containers with one XML report or overlay. MCR Workstation recognizes its own XML formats by root, namespace, and version. Unsupported XML that passes parsing opens in the inspection panel with an original-byte download.
- An MCR Workstation `.mcax` carries adjustments. Open its matching base report, then validate and stage the overlay in **Medicare Auditor**.
- In **CSV · HCRIS · ECR fallback**, select the form and **Import portable CSV…** for a worksheet CSV with columns `sheet,part,line,col,kind,role,value`. The import uses the active report header or demo defaults, with the selected form. Review the imported header before using the results. This panel is also visible when no report is open.
- **Real hospital (CMS-2552-10, public HCRIS)** opens a complete filed cost report: CentraState Medical Center (Freehold, NJ, CCN 310111) for January 1 – December 31, 2025. It was rebuilt from the public CMS HCRIS FY2025 release (`RPT_REC_NUM` 836258) and has 206 Type 2 and 5,302 Type 3 records. Select **Preview ECR**, then **Import into Worksheets**. The Welcome page links to it as well.

### HCRIS → ECR converter

The **HCRIS → ECR converter** panel in **MCRX Workbench** turns any hospital in the public CMS HCRIS release into a CMS ECR file.

1. Download a hospital release, `HOSP10FYyyyy.ZIP`, from [CMS Cost Reports by Fiscal Year](https://www.cms.gov/data-research/statistics-trends-and-reports/cost-reports/cost-reports-fiscal-year) (select a `HOSPITAL-2010` fiscal year; dataset overview and documentation are on the [CMS Hospital 2552-2010 form](https://www.cms.gov/data-research/statistics-trends-and-reports/cost-reports/hospital-2552-2010-form) page).
2. Drop the ZIP on the panel as downloaded, or drop its `*_rpt.csv`, `*_nmrc.csv` and `*_alpha.csv` tables. HCRIS files dropped on the main Workbench drop zone go to the converter. The files are streamed in the browser and never uploaded.
3. Select **Read report list**. Search by hospital name, CCN or `RPT_REC_NUM`. The list shows the fiscal period, the HCRIS report status and the Medicare utilization.
4. Select a row, then **Convert & preview ECR**, or double-click the row. **Download .ecr** saves the file instead. The ECR preview opens, and **Import into Worksheets** loads the report.

The converter writes each HCRIS row back as the Type 2 label or Type 3 data record it came from. HCRIS keeps no vendor, software or specification fields and no Type 4 integrity trailer. The converter rebuilds the Type 1 header from the RPT row: CCN, fiscal period, vendor code and MAC receipt date as the creation date. It stamps specification `2025365`, so the result is an analytical reconstruction and not a filing. The Full CMS Grid includes the worksheet layouts represented in FY2025 HCRIS, including component and payer variants. Use **Populated only** to focus on the imported fields. The preview's **Unmapped** tab shows any records the app could not place. `node --experimental-strip-types scripts/hcris-to-ecr.ts` runs the same conversion from the command line.

Use **Metadata & Export** to confirm the CCN, form, period and pinned rule pack. **Raw XML Inspector** lets you search the original XML and preview workspace XML. **Export Full Cost Report PDF** (also under **Export ▾** in the top command bar) builds a complete multi-page filled PDF of all populated schedules, cover summary, table of contents, PDF bookmarks, CMS regulatory edits appendix, and active audit adjustments entirely in the browser. **Export workspace .mcrx**, **Export as ZIP**, and **Portable CSV** include the current calculation. **Original bytes** preserves the input file exactly when available. An **F0 filing snapshot** opens as a read-only workspace copy. Use **Clone to A0 for editing** to resume worksheet changes from a snapshot. [File formats](MCRX_FORMAT_SPEC.md)

### Adaptive XML mapping (planned)

The current Workbench opens unknown XML in the Raw XML Inspector. The planned mapper will let you choose a repeating record path and bind worksheet, line, column and value fields. For nested files, you can select a worksheet or row identifier on a parent element. Review the suggested mapping, address preview and editable report header, then resolve duplicates or invalid values before opening the report. You can save a reusable mapping profile in this browser. Report data stays in session memory.

After editing, use source-shaped export for changes to mapped values in the original XML structure. Use workspace export to include new cells or metadata changes, and **Original bytes** to download the original upload. [XML mapping and export specification](MCRX_FORMAT_SPEC.md#adaptive-clean-room-xml--mcrx-explorer--field-mapper)

### Export ECR + PI (.zip)

The ZIP contains the matching ECR and Print Image at its root, for example `EC310111.25A1` and `PI310111.25A1`. Quick export uses A1. Use the Filing panel to change the period letter or filing sequence and generate a new pair. The archive is for review only. The workstation uses a local integrity check and incomplete print layout, so the files are unsuitable for CMS submission.

### CMS ECR / EC import (planned)

The current fixed-width ECR option displays raw records. Download the [synthetic Hospital ECR sample](samples/sample_hospital_2552_10.ecr) to inspect it there. The planned structured import will select a layout from the file's form digit and specification date, then show the provider and reporting period, matched CMS fields, records outside the workstation grid and any validation findings. Confirm the metadata and mapping before replacing an active report.

The sample uses CMS-2552-10 and the December 31, 2025 specification date. With the documented crosswalk and rule pack `v2025.1`, its working copy should show a Medicare settlement of **$175,168.48**. For historical CMS-2540-10, use the Chapter 41 layout and review the form-period gate. The sample has no CMS integrity trailer and is for analytical import testing. [ECR layout and fixture crosswalk](MCRX_FORMAT_SPEC.md#public-cms-ecr--ec-fixed-width-specification-prm-part-2-ch-40-4095--ch-41)

## 2. Review and edit Worksheets

In the **Worksheet Navigator**, select a category heading to collapse or expand it. **Hide empty worksheets** hides sheets with no populated cells and any categories left empty. Zero counts as a value. Neither control changes the open worksheet. To filter rows and columns within that worksheet, use **Populated only**.

1. Use the worksheet tree to move from **S** and **S-2** through **A**, **A-6**, **A-8**, **B**, **C**, **D**, **E**, **G**, and **Medicaid**. The sheets and available inputs follow the active report's form profile.
2. Type in an input cell and press Enter or leave the cell to commit. Use the dropdown for Boolean inputs. You can paste a tab-separated block into editable cells. The whole paste is rejected if it contains an invalid value or targets a non-input cell.
3. Select any cell (input or derived) to inspect its formula provenance and bidirectional cell lineage in the right-hand **Cell inspector**: **Fed by (upstream cells)** lists every cell that feeds into it, and **Feeds into (downstream cells)** lists every calculated cell it feeds. Related cells on the active worksheet are softly highlighted (emerald for upstream, indigo for downstream), and clicking any address jumps directly to that cell. Derived values recalculate automatically when inputs change. A **Δ** marks a stored derived value that differs from recalculation. In **MCRX Workbench → Drift detection**, compare the stored and calculated values and use **jump** to return to the cell. Workspace export refreshes known derived values.
4. Use **Ctrl+Z** and **Ctrl+Y** for workspace undo and redo, or the toolbar buttons. Outside the worksheet grid, other text fields keep their normal text-editing shortcuts.

## 3. Preview and apply Dynamic Updates

1. In **Dynamic Updates**, select a release on the **Release timeline**. Review its changelog, CMS source tags, payment window, and rate and formula changes. Use **Regulations & Edits → Regulatory Library** to open the linked CMS transmittals and rules.
2. Select **FY2026 (2025-10-01)** and choose `v2026.1` to compare it with the pinned pack. The payment-date scenario controls applicability labels. Review them separately from the report's fiscal year end.
3. Read the live **Worksheet E L15 Δ**, **Medicaid federal share Δ (L11)**, projected cell values, and changes in edit outcomes. The preview recalculates the report on a copy using current worksheet inputs. With the untouched Hospital sample, the FY 2026 pack increases E L15 by $11,500.00. Medicaid UPL values and the separate SNF PPS sensitivity are illustrative.
4. Choose **Apply [pack ID] & recalculate** and confirm to change the pinned pack on the working report. **Rollback to [pack ID]** restores the previous pack and payment-date scenario.
5. Choose **Template** for a starter JSON file. Give your pack a distinct ID, then use **Upload custom JSON pack…**. MCR Workstation validates the pack before staging it on the timeline. Review its impact and apply it separately. [Rule pack contract](REGULATIONS_AND_UPDATES.md)

## 4. Resolve edits and review filing readiness

1. In **Regulations & Edits → Level I / II Edit Console**, filter the findings and click a linked cell address to jump to the worksheet. Read the finding, source, and remediation before changing inputs. The console reruns after recalculation.
2. Resolve **Level I (Fatal)** findings to clear the local readiness block. The Hospital sample has a certification finding at **S Part I L1 C1**. Confirm only when the authorized certification is supported.
3. Investigate **Level II (Warning)** findings and correct the inputs where appropriate. For a warning that remains after review, enter a reason and select **Ack**. Changes to the pack or relevant finding data can invalidate an acknowledgment. The Hospital sample also demonstrates a Worksheet G balance-sheet warning.
4. The SNF sample triggers the **Chapter 49** gate because its FYE is on or after September 30, 2025. It remains available for historical CMS-2540-10 analysis. The prototype offers no CMS-2540-24 filing workflow.
5. In **MCReF Readiness**, review the local edit status and the separate checklist for exhibits, supporting workpapers, independent validation, and the MAC receipt. Use **Export validation report** or **Printable summary** to document the review. Native file validation and authenticated submission take place outside MCR Workstation, through the approved vendor or MCReF workflow.

## 5. Reconcile imports and compare audit adjustments

### AAI trial balance

Open **AAI · PS&R · Auditor → AAI · Trial Balance Import**. Load the built-in sample or choose a normalized CSV matching the [sample trial balance](samples/sample_trial_balance.csv). Review the department and bucket mappings for the active provider, row-level results, control totals, and per-center deltas. Correct mapping or data errors before selecting **Apply import (atomic)**. The import replaces mapped Worksheet A buckets with the previewed totals. Mappings are saved in browser storage by form and CCN.

### PS&R crosswalk

In **PS&R Crosswalk**, load the sample or choose a normalized CSV matching the [sample PS&R summary](samples/sample_psr_summary.csv). Check CCN, report period, and expected component, and select the **Report ID** if there are multiple matches. Review the worksheet values, imported amounts, variances, and unmatched rows. Select the metrics to update and click **Apply selected** to post that batch. For the untouched Hospital sample, the summary shows +$10,000 in charges and +$5,000 in payments before applying.

### Medicare Auditor

1. On an A0 report, turn on **Auditor Mode** in **Medicare Auditor**. MCR Workstation captures the current report as the audit baseline. Enter a reason when making worksheet adjustments. For a sample exercise, increase the untouched Hospital report's ancillary **Other** amount at **A L60 C3** by $20,000.
2. Return to **Medicare Auditor** to review **Ordered adjustments**, **Input differences**, **Recalculated differences**, and the original and adjusted settlement. Use **Undo last** to reverse an edit.
3. Select **Export .mcax** to save the ordered changes and base digest. To replay them, open the matching baseline and use **Import .mcax overlay…**. If you opened the overlay in Workbench, use **Validate & stage on active report**. A digest, metadata, or expected-value conflict blocks the entire overlay.
4. Use **Discard adjustments** to return to the audit baseline or **Accept as working copy** to retain the adjusted values and exit Auditor Mode. Export the overlay before accepting if you need the audit trail. To save the adjusted report itself, export the workspace `.mcrx` or ZIP from Workbench.
