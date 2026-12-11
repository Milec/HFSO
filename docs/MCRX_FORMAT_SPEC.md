# Cost report file workbench

HFS documents XML data for the newer cost report systems and calls the MCAX an adjusted cost report created after audit changes. The public manuals establish the extensions and user-visible behavior. Native element names, version markers, archived layout and overlay representation require representative vendor exports and interoperability tests. The schema below is the HFSO v1 interchange and both repository samples use it. A native HFS XML upload can be inspected and downloaded unchanged. Structured editing and native export require a separately verified adapter for its identified wire version. [HFS User Manual](https://www.hfssoft.com/doc/32bitusermanual.pdf), [HFS MAC User Manual](https://www.hfssoft.com/doc/MAC%20User%20Manual.pdf), [HFS Hospital FAQ](https://hfssoft.com/doc/2552-10FAQs.pdf)

## Identification and ingestion

- Suggest `A0_100001_12312025.mcrx` for the starter report and `F0_100001_12312025.000001.mcrx` for a user-designated filing snapshot. Recognize `^(A0|F0)_([0-9]{6})_([0-9]{8})(?:\.([0-9]{6}))?\.mcrx$` case insensitively. Sequence is an opaque string. These are HFSO naming conventions. Vendor files can have user-selected names. The prefix is an HFSO document flag, with certification and MAC acceptance tracked separately. Header is authoritative. Warn on a matching basename with a conflicting CCN, status or FYE.
- Detect `50 4B 03 04` and ZIP end-of-central-directory signatures by bytes. Accept stored/deflated input with exactly one XML candidate (extension .xml, .mcrx or .mcax) and verify CRC. Ignore extra non-XML files for import with a notice. Reject nested archives, encrypted entries, traversal, ambiguous candidates and unsupported compression. Use a client-side bounded ZIP reader. Limit uploads to 20 MiB, expanded totals to 40 MiB, entries to 64 and XML depth to 64. Stop expansion at the limit.
- Decode UTF-8 (optional BOM) and BOM-marked UTF-16LE/BE with fatal decoding. Reject declaration/encoding conflicts, DTD and external entities. Parse as XML and reject parser errors. Never inject imported markup in HTML. Select adapter by root namespace, local name and version. Unknown roots enter escaped XML inspection with an original-byte download and can enter the adaptive mapping flow below when available.
- All data stays local. Replacing an active working document needs confirmation when edits are pending. A failed import or overlay leaves the active document untouched.

## Normalized data contract

```ts
type Form = "CMS-2552-10" | "CMS-2540-10"
type Kind = "decimal" | "text" | "date" | "boolean"
type Role = "input" | "derived"
interface Address {
  sheet: string
  part: string
  line: string
  col: string
}
interface Cell extends Address {
  kind: Kind
  role: Role
  value: string | null
}
interface Header {
  ccn: string
  form: Form
  fyb: string
  fye: string
  mac: string
  vendor: string
  vendorVersion: string
  status: "A0" | "F0"
  providerName: string
  state: string
  rulePack: string
}
interface CostReport {
  version: 1
  header: Header
  cells: Cell[]
}
interface AuditChange {
  address: Address
  expected: string | null
  replacement: string | null
  reason: string
}
interface AuditOverlay {
  version: 1
  base: Pick<Header, "ccn" | "form" | "fyb" | "fye" | "rulePack">
  baseSha256: string
  changes: AuditChange[]
}
```

Address key is `sheet/part/line/col`. Sheet matches `[A-Z][A-Z0-9-]*`, part matches `[A-Z0-9]+(?:-[A-Z0-9]+)*`. Use part `0` for an unpartitioned sheet and Roman identifiers where shown. Canonical line and col match `[0-9]{3}\.[0-9]{2}`. Short notation in the feature spec (e.g. line 3, col 2) means `003.00/002.00`. Never coerce an address to a floating-point key. Two worksheet instances with different parts have distinct keys. Reject duplicate keys including duplicate sheet/part groups. Header CCN is six digits, MAC five digits, state two uppercase letters, dates real ISO calendar dates, vendor/version/name and rule-pack ID nonempty. Dates parse independently from chronological acceptance checks. CCNs, MACs and text identifiers retain leading zeroes.

Decimal values use signed plain decimal strings, no exponent or grouping, at most 18 integer digits and 8 fractional digits. Reject leading zeroes except `0` itself. Normalize decimal trailing zeros and negative zero for comparisons. Text can be empty, date uses YYYY-MM-DD, boolean uses lowercase `true` or `false`. Omitted address is absent, `nil="true"` means explicit null, and decimal `0` is a populated zero. Missing and null are both unevaluated in formulas unless the feature spec defines a default. Validate known cell types and roles against the form catalog. Unknown addresses in a supported document remain uninterpreted and round-trip.

## XML binding and export

`<CostReport xmlns="urn:hfso:cost-report:1" version="1">` contains one empty `Header` with the exact attribute names above followed by `Worksheet` elements, each with `id` and `part`. Each `Cell` has `line`, `col`, `kind` and `role`. Its sole content is the value as text, with empty content and `nil="true"` for null. Known elements use the namespace URI regardless of prefix. Known cells with child elements, nil cells with text, and missing required attributes are schema errors. Treat foreign namespaces as opaque extensions.

For new documents serialize UTF-8 with XML declaration, explicit namespace, stable sheet/part/address ordering, ISO dates and canonical decimal strings. Use DOM text/attribute writes for escaping. Imported workspace documents keep the original DOM as an in-memory sidecar. On export clone it, patch known attributes and cells by address, append new cells in their worksheet and retain unmapped siblings, comments, extension metadata and ordering. If a deleted known cell has extension descendants or attributes, retain it as explicit nil. Namespace prefixes, whitespace, attribute order and entity spellings may change on edited export. Offer original bytes separately. Imported derived values are snapshots. Recalculate, flag drift in the inspector and update known derived cells on workspace export. Parsing a generated file must yield equal normalized inputs and recomputed outputs. Export XML with an .mcrx suffix; export a changed ZIP only on explicit ZIP selection using one XML entry. Retain status on export and require an explicit action for a filing snapshot. Keep an F0 snapshot immutable and clone to A0 for editing.

## Audit adjustment workflow

Use an HFSO `<AuditOverlay xmlns="urn:hfso:audit:1" version="1">` with one empty `Base` whose attributes equal the five normalized base fields plus `baseSha256`. Each ordered `Change` has address attributes and a nonempty `reason`. Children `Expected` and `Replacement` use the target input cell's lexical type and the same nil convention. Compute the digest over UTF-8 JSON with object keys sorted lexicographically, all input cells sorted by address, decimal strings normalized, and derived cells excluded. Preserve the full header in the hashed object. Require the base and digest to match, all targets already declared as inputs, and every expected value to match the preceding value in the overlay sequence. Repeated changes to one input apply in order. Stage atomically on a clone, recalculate once and show original, adjusted, delta and reason. Show missing or diverged baselines as conflicts. Export these overlays with .mcax and the HFSO namespace. Unsupported vendor adjusted XML can be inspected on its own. HFS comparison functionality is documented in the [HFS Auditor training](https://www.hfssoft.com/download/2025/Day2/Day%202%20-%20HFS%205%20-%20Management%20Reports%20%26%20Auditor%20-%202025.pdf).

## CMS and public data adapters

- CMS ECR/EC filing data uses versioned PRM electronic reporting record layouts. Detect it only with an explicitly selected form/revision and matching record definitions. Follow Chapter 40 §4095 and Chapter 41 electronic reporting specifications for headers, field widths, worksheet codes, field signs and numeric/alpha records. Retain raw lines and unmapped records. If a fixed-width dialect is unsupported, present raw inspection and a structured CSV import path. A filing submission, print-image file and native HFS report each have separate adapters.
- Public HCRIS CSVs are split into report, numeric and alpha tables. Import one user-selected `RPT_REC_NUM` from RPT, then join NMRC and ALPHA rows by that key. Take provider and period from RPT (`PRVDR_NUM`, `FY_BGN_DT`, `FY_END_DT`), keep the original report status, and map `WKSHT_CD`, `LINE_NUM`, `CLMN_NUM` through a versioned form dictionary. Apply the implied two decimal places to line/column codes only. Values use `ITM_VAL_NUM` or `ITM_VAL_ALPHA`. Surface duplicates, unknown worksheet codes and ambiguous reports before commit. The user supplies required metadata absent from the extract. Public releases can contain multiple reports for a period and are analytical imports. HFSO converts a selected report back into ECR records instead of mapping cells directly. `A000000` column `00000` and `B10000*` rows become Type 2 records, and every other row becomes a Type 3 record. Line and column codes split into base and subscript fields, and leading zeros of letter-coded columns are dropped (`02A00` → ` 2A`). Numerics are right-justified in 16 bytes without a leading zero (`0.08` → `.08`). The Type 1 header is rebuilt from RPT and carries specification `2025365`. The output has no Type 4 trailer.
- Lightweight portable fallback CSV uses exactly `sheet,part,line,col,kind,role,value`; metadata is entered or selected separately. Blank value is null for non-text and empty for text. Batch validation precedes changes. [CMS HCRIS releases and documentation](https://www.cms.gov/data-research/statistics-trends-and-reports/cost-reports), [CMS PRM Part 2](https://www.cms.gov/regulations-and-guidance/guidance/manuals/paper-based-manuals-items/cms021935)

## Adaptive Clean-Room XML / `<mcrx>` Explorer & Field Mapper

Run the existing bounded XML decoder first. Dispatch recognized HFSO contracts normally. For other well-formed XML, offer the mapper alongside raw inspection. Perform discovery and preview locally from the parsed DOM, render names and values as escaped text, and keep the current report until the mapping and replacement are confirmed.

### Discovery and saved profiles

- Traverse the tree once. Group elements by absolute path of expanded names (namespace URI plus local name), including groups of one. Rank groups by occurrence count and repeated siblings. Show counts and location so the user can choose one or more record groups. For nested Worksheet → Line → Col, select the Col elements as records and look up the worksheet and line on their ancestors.
- Enumerate record attributes, direct child element paths, the record's direct text or CDATA nodes and ancestor attributes through the root. Allow an explicit child path selected in the tree for deeper fields. The selector UI can display `@line`, `Value/#text`, `../@id` and `../../@code`. Store selectors as namespace-aware steps, with an explicit parent hop and terminal attribute or text selection. Evaluate against the record node. Missing is a separate outcome. Multiple matching nodes are ambiguous unless a user explicitly narrows the selection. Do not flatten mixed content or use descendant text as an editable field.
- Compute a versioned SHA-256 fingerprint of UTF-8 canonical JSON containing the expanded root name and sorted distinct absolute element paths, each with its union of expanded attribute names and a direct Text/CDATA presence flag (exclude indentation-only text). Exclude namespace prefixes, sibling order, multiplicity and all scalar values. Compare the full digest before offering a saved profile. An added optional field can change the fingerprint, so allow manual profile selection and require a fresh preview.
- Persist the selectors, dialect/coordinate modes, form, optional part mapping and profile version in `localStorage` on explicit save. Store no extracted values, original bytes, CCN or report-specific header defaults. Catch unavailable storage and continue with session-only mappings. Validate every saved selector and option on load. Bound suggestion work to the first 200 records per selected group and validate every record at confirmation.

### Scoring and validation

For each role and selector, score `4 × name evidence + 4 × lexical match ratio + 2 × coverage`, with each component in [0,1]. Coverage is the fraction of sample records with one nonempty scalar. Lexical match ratio uses the nonempty scalars as denominator. Name evidence is 1 for a role-specific token, 0.5 for a generic identifier such as `id` qualified by its owner tag, and 0 otherwise. Compare case-insensitively after splitting camel case, punctuation and underscores.

| Role | Name evidence and lexical test |
| --- | --- |
| Worksheet | `worksheet`, `sheet`, `wksht_cd`, or Worksheet's `id`/`code`. Test against the selected form's short names and published indicators. |
| Line | `line`, `row`, `line_num`, or Line's `id`/`number`. Test in the selected coordinate mode. |
| Column | `col`, `column`, `clmn_num`, or Column's `id`/`number`. Test in the selected coordinate mode. |
| Value | `value`, `amount`, `data`, or direct scalar text of a leaf. When address candidates resolve to a catalog cell, test its lexical kind. Otherwise use numeric, Boolean and date likeness only as hints and accept text with explicit mapping. |
| Part / subscript | `part`, `section`, `subline`, `subcolumn` or `subscript`. Test part against the selected sheet's parts and coordinate suffixes against one or two digits. Require the user to place a generic subscript on line or column explicitly. |

A flat row can bind `@sheet`, `@line`, `@col`, `@value`. A child-element record can bind `Worksheet/#text`, `Line/#text`, `Column/#text`, `Value/#text`. A nested `Worksheet[@id]/Line[@number]/Col[@number]` can bind `../../@id`, `../@number`, `@number`, `#text`. Rank distinct-selector assignments by total score and prefer combinations with more unique normalized addresses and catalog matches. Show raw values and resolved addresses in preview. Leave ties and ambiguous assignments for the user to resolve. Never apply a guess silently.

Normalize short worksheet codes by trimming and uppercasing. Infer a missing part only from a unique catalog part, including `0` for unpartitioned sheets. For seven-character indicators use the chosen form's dictionary below, retaining the exact component, program and other non-grid distinctions as source provenance. Explicit Part must agree with the decoded part after normalization. Multiple source variants targeting one grid address require an explicit source selection or semantic crosswalk. Require an explicit mapping for unknown codes and pass through excluded records in the source sidecar.

Use string operations for line and column. In decimal mode, accept 1–3 unsigned integer digits and optionally 1–2 decimal digits. Left-pad the integer to three and right-pad the fraction to two. In implied-hundredths mode, require five digits and insert the point before the last two. A convenience auto mode treats exactly five unpunctuated digits as implied hundredths and the other supported forms as decimal. Thus `5`, `00500` and `5.00` all yield `005.00` in auto mode. A separate subscript retains two digits and left-pads a single digit (`5` means suffix `05`). Require an integer base or agreement with an already encoded suffix. Reject excess precision and signed or out-of-range coordinates. Use the same string-based decimal validation as the normalized contract for numeric **values**, without coordinate padding or implied decimals.

Prepopulate editable metadata from mapped document fields, then use the matching basename convention above for missing CCN and FYE. Validate calendar dates and surface conflicts. A0 is the editable workspace default. An F0 filename can suggest a read-only snapshot. Suggest FYB as the day after the prior-year end only as an editable full-year assumption, with an explicit date choice for short years or ambiguous leap dates. Require the selected form, pinned rule pack, and valid required header fields. Allow editable placeholders for source name/version and prefill provider, state and MAC only from explicit document mappings or user-approved defaults. Show inferred fields and synchronize S-2 header aliases.

Stage the entire import, displaying skipped and unmatched records, field conversion errors, duplicate canonical keys and missing required inputs. Derive kinds and roles from the catalog for mapped known cells. Require explicit kinds for retained unknown addresses. Recalculate after atomic acceptance and retain source derived values as snapshots.

### Source XML export

Keep original bytes and an immutable DOM sidecar with the original value, lexical converter, and a clone-resolvable node locator for each mapped address. A locator uses child-node indices from the document root, plus the expanded attribute name for an attribute target. Validate it against the clone before writing. Require a unique writable target for each mapped input and detect any shared targets during preview.

For source-shaped export, clone the DOM and patch changed input values only by assigning `Attr.value` or direct text/CDATA `nodeValue`. Leave comments, processing instructions, other text nodes, elements, attributes and sibling order intact. Leave unchanged lexical spellings intact. Use the mapped lexical converter on changed values and stage all patches before serialization. Edits with no writable original target, unsupported null conversions, and CDATA that cannot be written safely block source-shaped export with an address-specific message. New cells, metadata edits and recalculated snapshots can go into workspace export. Serialize edited source as XML with a matching encoding declaration. XML serialization may change lexical representation, so expose original bytes separately.

## Public CMS ECR / EC Fixed-Width Specification (PRM Part 2 Ch. 40 §4095 & Ch. 41)

The supported wire families are CMS-2552-10 §4095 and historical CMS-2540-10 §4195. Require Type 1 record 1 at the start of the file. Use its form digit and specification date to select the correct revision of Tables 1–3, 5 and 6. Hospital Transmittal 25 specifies `2025365` for periods ending on or after December 31, 2025 and lists prior specification dates. SNF Transmittal 11 updates the Chapter 41 applicability cutoff to periods ending before September 30, 2025. Its prior approvals include `2021090` from Transmittal 10. Chapter 49 CMS-2540-24 has a separate layout. The .ecr or .ec suffix alone cannot identify the format. [Hospital Table 1](https://www.cms.gov/files/document/r25p240i.pdf#page=469), [SNF Table 1](https://www.cms.gov/files/document/r10p241i.pdf#page=158), [SNF cutoff update](https://www.cms.gov/files/document/r11p241i.pdf#page=160), [Chapter 49](https://www.cms.gov/files/document/r1p249i.pdf)

### Identification and byte layout

Offsets below are inclusive and one-based. Split raw bytes at line endings (CRLF or LF), retaining the source and physical row numbers. Read fixed-width fields before trimming. CMS requires uppercase alpha (with Table 6 exceptions for integrity data and Hospital vendor information), a maximum of 60 characters per record and CRLF on micro systems. Accept printable ASCII for the supported public fields and flag lowercase or LF-only input as a wire-format deviation. Standard filenames use `ECNNNNNN.YYLC` (six-digit CCN, period-ending year, period letter and filing sequence). Preserve opaque trailer bytes independently. Check required widths and reserved spaces, and accept omitted optional trailing padding. Report invalid widths, unsupported revisions and unexpected bytes with physical row and byte positions. Keep raw inspection available for unsupported files. [Hospital Table 1](https://www.cms.gov/files/document/r25p240i.pdf#page=470), [SNF Table 1](https://www.cms.gov/files/document/r10p241i.pdf#page=159)

| Type 1 record 1 bytes | Field |
| --- | --- |
| 1 | `1` |
| 2–11 | Reserved. Hospital remarks allow alphanumerics. SNF specifies numeric, with spaces shown in the CMS sample. |
| 12 | Space |
| 13 | `1` |
| 14–16 | Spaces |
| 17–22 | Six-digit provider CCN, preserving leading zeros |
| 23–29 | Fiscal year beginning, `YYYYDDD` |
| 30–36 | Fiscal year ending, `YYYYDDD` |
| 37 | MCR form digit. `1` = CMS-2552-10, `3` = CMS-2540-10. |
| 38–40 | CMS-assigned vendor code |
| 41 | Equipment code `P` (PC) or `M` (mainframe) |
| 42–44 | Extract software version |
| 45–51 | Creation date, `YYYYDDD` |
| 52–58 | ECR specification date, `YYYYDDD` |

CMS calls these Julian dates. Decode each as the ordinal day of the stated year, checking 001–365 or 001–366 in a leap year, then yield ISO YYYY-MM-DD for the workspace. Require FYB to precede FYE and report revision-specific period edit findings. Preserve creation date, specification date and original header separately from editable workspace metadata. Hospital status is a Type 3 alpha value at `S000001` L5 C1. The historical SNF form places contractor status at `S000001` L4 C1. Preserve source status independently of HFSO's A0/F0 flag. A received or settled status alone cannot certify the HFSO copy. [Hospital Table 3](https://www.cms.gov/files/document/r25p240i.pdf#page=497), [SNF §4103](https://www.cms.gov/files/document/r10p241i.pdf)

Type 1 continuation records have `1` at byte 1, ten spaces at 2–11, record number at 12–13 (right-aligned numeric token), space padding at 14–20, and left-aligned ID information at 21–60. Hospital record 3 is optional vendor information and record 4 is creation time at 21–25 (24-hour `HH:MM`). SNF uses record 7 for creation time at 21–25. Preserve reserved record numbers and their payloads. [Hospital Table 1](https://www.cms.gov/files/document/r25p240i.pdf#page=471), [SNF Table 1](https://www.cms.gov/files/document/r10p241i.pdf#page=160)

| Type 2/3 bytes | Field |
| --- | --- |
| 1 | `2` for label or heading, `3` for non-label data |
| 2–8 | Seven-character alphanumeric worksheet indicator from Table 2 |
| 9–10 | Two spaces |
| 11–13 | Integer line number, numeric |
| 14–15 | Numeric subline |
| 16–18 | Column token, alphanumeric |
| 19–20 | Numeric subcolumn |
| 21–60 | Type-specific payload below |

Trim and validate the coordinate slices independently. CMS examples use space padding, including blank zero subscripts. Normalize a blank subscript to `00` and left-pad nonempty subscript digits to two. Left-pad numeric bases to three digits. Preserve letter-coded columns as source keys until Table 3 supplies an explicit projection. For example, ` 13` + ` 1` yields `013.01`. HCRIS CSV uses five digit implied-hundredths codes for numeric coordinates. ECR uses consecutive base and subscript fields with independent padding. [Hospital Table 1](https://www.cms.gov/files/document/r25p240i.pdf#page=479), [SNF Table 1](https://www.cms.gov/files/document/r10p241i.pdf#page=167)

**Type 2.** Worksheet A labels use column/subcolumn zero and the same line/subline as the cost data. Hospital cost center code is at 21–25 and the label at 26–60. SNF code is at 21–24 and the label at 25–60. The column heading/statistical basis payload uses left-aligned 21–30 and the special indicators in Table 2. Hospital also specifies an I-1 line-statistics label beginning at 21, with the location listed as 21–57 and the size listed as 36. Preserve the raw slice including byte 57 and use Table 3 to interpret the applicable label. Consult Table 5 for cost center codes. [Hospital Type 2](https://www.cms.gov/files/document/r25p240i.pdf#page=472), [SNF Type 2](https://www.cms.gov/files/document/r10p241i.pdf#page=161)

**Type 3.** Alpha data is left-aligned at 21–56, with optional spaces at 57–60. Convert `Y`/`N` to Booleans only for Yes/No fields and real `MM/DD/YYYY` dates to ISO only for date fields. Right-strip space padding and retain text identifiers as text. Numeric data is right-aligned at 21–36. Use left-space padding, a leading minus for negatives, no plus, no grouping, and a literal decimal point when specified. Leading zeros are suppressed and fractional trailing zeros are retained on the wire. Decimal fractions represent percentages (e.g. `.087500` is 8.75%). Omitted zero records remain absent until a specific crosswalk supplies a default. Parse decimals as strings and add a leading zero for workspace lexical validation. Use revision-specific Table 3 usage, size, precision and sign restrictions and Table 6 conventions to distinguish alpha from numeric. Numeric-looking alpha values such as identifiers remain alpha. Preserve unknown fields as raw payloads. [Hospital Type 3](https://www.cms.gov/files/document/r25p240i.pdf#page=479), [SNF Type 3](https://www.cms.gov/files/document/r10p241i.pdf#page=167)

**Type 4.** Byte 1 is `4` per Table 6. Table 1 identifies three integrity records, 1, 1.01 and 1.02, at the end of a completed file. Hospital also names the date/time stamp. These public chapters describe their purpose without publishing the offsets of the remaining fields or an integrity algorithm. Collect consecutive Type 4 rows as opaque only after the Type 1–3 records and report their count and unverified integrity. Flag out-of-order records or unexpected suffix types. Require header and data validation even when an opaque suffix exists. A missing trailer is acceptable in analytical import with an explicit diagnostic. Treat an apparent malformed Type 1–3 row as a diagnostic and avoid silently classifying it as a trailer. [Hospital Type 4](https://www.cms.gov/files/document/r25p240i.pdf#page=482), [Hospital Table 6](https://www.cms.gov/files/document/r25p240i.pdf#page=605), [SNF Type 4](https://www.cms.gov/files/document/r10p241i.pdf#page=168), [SNF Table 6](https://www.cms.gov/regulations-and-guidance/guidance/transmittals/downloads/r7pr241.pdf#page=220)

### Worksheet indicator crosswalk

These tables cover every HFSO worksheet family. The codes identify source worksheets, with component/program variations retained in the source key. A dash denotes a workspace-only schedule. Apply a separate, versioned field projection for lines, columns, kinds and units. The published worksheets can contain different fields at the same coordinates as the HFSO grid.

| HFSO hospital worksheet | CMS-2552-10 source indicators and meaning |
| --- | --- |
| S/I | `S000001` status. `S000002` certification and `S000003` settlement summary supply separate source fields. |
| S-2/I | `S200001` Part I. `S200002` Part II is outside this grid. |
| S-3/I | `S300001` Part I. `S300002`–`S300005` are Parts II–V outside this grid. |
| A/0 | `A000000` |
| A-6/0 | Table 2 pattern `A600?A0` with the two-character reclassification code at indicator positions 5–6. Examples `A6000A0`, `A6000B0`, `A600AA0`, `A600ZZ0`. Validate the code using the revision's rules and preserve it when assembling paired transfers. |
| A-8/0 | `A800000` |
| B/I | `B000001` Part I. `B000002` Part II is outside this grid. |
| B-1/0 | `B100000` data. Literal `B10000*` is for Type 2 headings. |
| C/I | `C000001` Part I. `C000052` and `C000192` are Title V and XIX Part II, outside this grid. |
| D/I | `D00A183` Part III, `D00A184` Part IV, `D00A185` Part V for hospital Title XVIII. Use Part V for the fixture's ancillary program charges. Title V and XIX equivalents for the hospital are `D00A053`–`D00A055` and `D00A193`–`D00A195`. Component variants appear in Table 2. No Hospital D Part I `D000001` in this table. |
| E/A | `E00A18A` Hospital Part A. Table 2 also lists `E00S18A` for PARHM. Keep `E00A18B` and other Part B codes separate. The Part A fixture uses hospital interim payment information from `E10A181`. |
| G/0 | `G000000` |
| G-2/0 | `G200000` shared by Parts I and II. Resolve the part using the source field. |
| G-3/0 | `G300000` |
| MEDICAID/STATE | —. Federal Title XIX worksheet data may be a source for an explicit state workpaper crosswalk. |

[Hospital Table 2 and reclassification footnote](https://www.cms.gov/files/document/r25p240i.pdf#page=483)

| HFSO SNF worksheet | CMS-2540-10 source indicators and meaning |
| --- | --- |
| S/I | `S000001` status. `S000002` certification and `S000003` settlement summary supply separate source fields. |
| S-2/I | `S200001` Part I. `S200002` Part II is outside this grid. |
| S-3/I | `S300001` Part I. `S300002`–`S300005` are Parts II–V outside this grid. |
| A/0 | `A000000` |
| A-6/0 | Table 2 pattern `A600?A0`. Preserve the two-character reclassification code at indicator positions 5–6, such as `0A` in `A6000A0`. |
| A-8/0 | `A800000` |
| B/I | `B000001` Part I. `B000002` Part II is outside this grid. |
| B-1/0 | `B100000` data. Literal `B10000*` is for Type 2 headings. |
| C/0 | `C000000` |
| D/I | `D00A181` Medicare SNF Part I. Additional Part I indicators are `D00A051`/`D00A191` (SNF), `D00B051`/`D00B191` (NF), and `D00I051`/`D00I191` (ICF/MR), for Titles V/XIX. Keep Part II vaccine schedules and D-1 separate. |
| E/II | `E00A181` is the Medicare SNF **source Part I**, including the sequential sections that share this indicator. An explicit projection may populate HFSO E/II. CMS **source Part II** is Titles V/XIX, `E00A052`/`E00A192` (SNF), `E00B052`/`E00B192` (NF), and `E00I052`/`E00I192` (ICF/MR). Keep those program values separate. |
| G/0 | `G000000` |
| G-2/0 | `G200001` Part I (patient revenue), `G200002` Part II (expenses). Project each field by meaning. |
| G-3/0 | `G300000` |
| MEDICAID/STATE | —. Use an explicit state workpaper crosswalk. |

[SNF Table 2 and reclassification footnote](https://www.cms.gov/files/document/r10p241i.pdf#page=168)

Keep the complete CMS source address, type, raw payload and row number. Load the selected revision's Table 2 entries, including published component cases, before looking up Table 3. Where CMS shares an indicator across printed parts, key Table 3 by the full code and source coordinate. Include Table 5 labels and Table 6 rules in the revision data. Keep fully parsed CMS rows outside the HFSO catalog inspectable. Treat unverified aliases in the prototype HCRIS dictionary as legacy compatibility entries and verify them independently before accepting them for ECR. Never guess a component or infer a new seven-character code by zero-padding a short name. Apply Header and Cell validation to the proposed workspace report, show reconciliation totals, and commit it atomically after user review.

### Hospital analytical fixture

[The synthetic ECR sample](samples/sample_hospital_2552_10.ecr) uses uppercase ASCII and CRLF. It uses the public Type 1–3 layout, a synthetic vendor code, and no integrity trailer. Its byte layout and core inputs are for analytical import testing. The source contains selected fields and omits filing-only records. Load with the Hospital `2025365` layout and project these fields.

| CMS source | HFSO destination or transformation |
| --- | --- |
| Type 1 CCN, FYB and FYE, `S200001` L2 C2 and L3 C1 | Header CCN, dates, state and name. Use MAC from `S000001` L7 C2. Pin `v2025.1` to compare with the XML fixture. |
| `S200001` L3 C1–5 and C7, L20 C1–2 | Same S-2/I addresses. Preserve identifiers as strings and convert dates. Compare CCN and dates with Type 1. Source name is uppercase on the wire. |
| `S300001` L1 C2, C8, C6, C7 and C15 | S-3/I L1 C1–5 in that order. |
| `A000000` labels and L5/L30/L60 C1–2 | Worksheet A/0 C1–3 on the same lines. The CMS center labels are Administrative & General, Adults & Pediatrics and Laboratory. The HFSO fixture describes the corresponding groups as Administrative and general, Routine inpatient and Ancillary services. |
| `A6000A0` L1 C0/3/4/7/8 | A-6/0 L1. From center from C7, to center from C3, matching salary amounts in C4 and C8, with description from C0. |
| `A800000` L33 C0/2/4 | A-8/0 L1 with line reference from C4, signed amount from C2, basis text from C0. The source description is shortened to fit 36 bytes. |
| `B100000` L30/L60 C5 | B-1/0 C1 on the same lines. The fixture uses these two allocation weights for its A&G pool. |
| `C000001` L60 C6 and `D00A185` L60 C3 | C/I L60 C2 gross charges (the fixture assigns all to CMS inpatient charges), and D/I L60 C1 program charges. |
| `E00A18A` C1 at L1, L64, L30, L33, L18, L4, and L35.01 | E/A C1 at L1, L2, L4, L7, L10, L11 and L17 respectively. The fixture has a single reporting component for these inputs. |
| `S200001` L24 C1, `E10A181` L1 C2 | E/A L5 C1 eligible days and L13 C1 interim payments. The fixture assumes its reported in-state Medicaid paid days are the entire approved DSH cohort and the interim amount has no additional adjustments. Real reports require reviewed cohort and payment reconciliation. |
| `G000000` L1/L31/L46 C1 | G/0 L1/L2/L3 C1. The fixture places each aggregate into one source account to exercise the projection. For real reports reconcile the appropriate statement totals. |
| `G200000` L28 C3, `G300000` L2/L24 C1 | G-2/0 L1 C1/C2 gross revenue and deductions, and G-3/0 L3 C1 other net income. |

Recompute derived cells. Expected Hospital benchmarks are adjusted expense `3950000`, ancillary allocated cost `1480000`, CCR `0.493333`, and net Medicare settlement `175168.48` with `v2025.1`. Certification remains unconfirmed. The HFSO state-workpaper inputs stay in the XML sample and require a separate import. [Hospital Table 3 data elements](https://www.cms.gov/files/document/r25p240i.pdf#page=497), [Hospital Table 5 center codes](https://www.cms.gov/files/document/r25p240i.pdf#page=601)
