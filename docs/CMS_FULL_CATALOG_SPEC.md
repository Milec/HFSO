# CMS cost report worksheet catalogs

MCR Workstation should open each supported worksheet in **Full CMS grid** mode. Load the catalog for the report’s form and worksheet part, render the rows and columns in catalog order, then overlay the report’s values and supported subscripted coordinates. Show empty preprinted fields, calculated lines, and applicable component and program worksheets.

## Sources and scope

- CMS-2552-10 uses PRM Part 2 Chapter 40, transmittal 25. Each worksheet’s source lists one-based form PDF pages. S-10 uses the transmittal 17 layout for periods beginning before October 1, 2022. For applicable periods beginning on or after that date, use Parts I and II. [Chapter 40 forms and instructions](https://www.cms.gov/regulations-and-guidance/guidance/manuals/downloads/p152_40.zip), [Transmittal 17 forms](https://www.cms.gov/files/document/r17p240f.pdf)
- CMS-2540-10 uses PRM Part 2 Chapter 41, transmittal 11. Each worksheet’s source lists Excel tabs. Select the form from report metadata. CMS uses CMS-2540-24 for SNF cost reporting periods ending on or after September 30, 2025. [Chapter 41 forms and instructions](https://www.cms.gov/regulations-and-guidance/guidance/manuals/downloads/p152_41.zip), [Medicare Financial Management Manual, Chapter 8](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/Downloads/fin106c08.pdf)

CMS numbering has gaps, reserved lines, and fixed subscripts. Hospital S-2/II ends at line 43, S-3/I includes line 34, and S-3/II includes column 6 for average hourly wage. Hospital A-8 jumps from line 33 to total line 50. Hospital B/I prints column 4A and skips column 3. SNF B/I ends at column 18 and prints subtotal column 3A. Render the listed coordinates.

## JSON contract

| Object | Fields |
|---|---|
| Catalog | `schemaVersion`, `form`, `chapter`, `transmittal`, `source`, `worksheets[]` |
| Worksheet | `sheet`, `part`, `title`, `cmsCode`, `source`, `rows[]`, `columns[]`, optional `cmsCodeVariants`, `cmsCodePattern`, `headingCode` |
| Row | `line`, `label`, optional `section`, `isTotal`, `isHeader`, `costCenterCode`, `columnOverrides` |
| Column | `col`, `label`, `kind` (`decimal`, `text`, `date`, `boolean`), `role` (`input`, `derived`, `mixed`), optional `unit`, `printedCol`, `cmsCol`, `recordType` |

- Keep identifiers as strings. Numeric rows and columns use `NNN.NN`, so printed line 5.01 becomes `005.01`. CMS also uses alphanumeric columns. For example, Hospital B/I column 4A uses catalog ID `04A.00`, displays as `4A`, and has the five-position ECR coordinate ` 4A00`. Preserve the letter for import or export. Printed cost center descriptors are represented by line ID, row label, and optional cost center code.
- Column types and roles are display defaults. A row’s `columnOverrides` may override the column’s `label`, `kind`, or `role`. Shared questionnaire columns may hold dates, flags, identifiers, or quantities. Use the chapter’s field-level instructions and Table 3 for entry validation and applicability. Enable editing for fields authorized by that metadata.
- `section` groups rows. `isHeader` marks a printed parent instruction with sublines, such as E-1 line 3. `isTotal` is a presentation hint. Keep calculation and rounding rules in the engine.

## CMS worksheet indicators

Chapter 40 §4095 and Chapter 41 §4195 Table 2 define the electronic indicators. Select a layout by `(form, sheet, part)`. Store source values with the concrete seven-character indicator, line, and column. Preserve the component, payer, and reclassification occurrence.

- `cmsCodeVariants` lists explicit program and component variants. Where Table 2 permits recurring components or subproviders, decode the instance with the chapter’s rule and retain the concrete indicator.
- `A6000A0` represents one A-6 indicator. `cmsCodePattern` records the variable two-character reclassification code. The B-1 `headingCode`, `B10000*`, is the literal Type 2 headings indicator. Bind those records to allocation and statistical column labels.
- Hospital G-2/I and G-2/II share `G200000`. Route lines 1–28 to Part I and 29–43 to Part II, including applicable subscripts. SNF uses `G200001` and `G200002` and restarts line numbering in Part II.
- A null `cmsCode` identifies a calculated printed part without a dedicated Table 2 indicator. Hospital D/I and D/II are listed in Chapter 40 Table 3A. SNF prints D/III with D/II, whose `D00A182` covers vaccine apportionment. Display calculated parts from the engine.

## Subscripted lines and columns

1. Start with the published coordinates. Keep preprinted sublines such as Hospital S/III `005.01` and S-10 `025.01` visible when empty.
2. Merge report-specific lines by worksheet instance and full line identifier. Insert `030.01` after `030.00` and before `030.02` or `031.00`. Sort by integer main number and integer subscript. Preserve imported lines whose base line is absent. For columns, retain the printed base order and insert subcolumns within their base group.
3. Prefer an exact imported Type 2 label or a matching Worksheet A cost center label where the chapter uses a common cost center list. For newly observed coordinates use the available base description and show the subscript. Include applicable Type 2 statistical headings and imported cost pool subcolumns.
4. Permit insertion wherever the chapter allows it and enforce its range and propagation rules. E-1’s `dynamicLineRanges` illustrate distinct payment directions and reserve `.99` for subtotals. Preserve historical or unfamiliar coordinates and values for inspection.

## UI rendering

Use the row and column arrays to build the grid. Keep headers, line numbers, section names, and totals visible while navigating. Leave absent cells blank and show recorded zero and boolean false explicitly. Distinguish applicable blank entries, calculated values, and unavailable fields when the engine supplies that state. The catalogs cover the cited print layouts. Shaded cells, formulas, and historical applicability require the chapter instructions and report-period metadata.

Offer **Populated only** as a reversible display filter. Keep rows and columns with entered, imported, or calculated values, including zero and false. Retain the related labels and section context. Preserve source coordinates, edit state, and export payloads across view changes.

## FY2025 hospital imports

The hospital catalog covers all worksheet indicators observed in the FY2025 HCRIS numeric and alphanumeric files. The Full CMS Grid uses the indicator's worksheet and part for its print layout and keeps each component, program, service type and repeated page in its own worksheet instance. For example, `D30A180` uses the primary D-3 layout and `D30A190` uses that same layout with separate Title XIX values. Worksheet parts that share an indicator and use continuous numbering, such as D-1 Parts I–IV, show the printed parts as row sections of one grid.

Source-only values use `<part>-CMS` for the primary indicator or `<part>-CMS-<indicator>` for other instances. A modeled field can link back to the same printed coordinate via `cmsKey`. Type 2 headings follow the corresponding data instance. For example, `H12002*` supplies column labels for `H120002`. The worksheet navigator uses the catalog and the report's instance parts to display both primary and component grids.
