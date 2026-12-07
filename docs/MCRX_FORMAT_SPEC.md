# Cost report file workbench

HFS documents XML data for the newer cost report systems and calls the MCAX an adjusted cost report created after audit changes. The public manuals establish the extensions and user-visible behavior. Native element names, version markers, archived layout and overlay representation require representative vendor exports and interoperability tests. The schema below is the HFSO v1 interchange and both repository samples use it. A native HFS XML upload can be inspected and downloaded unchanged. Structured editing and native export require a separately verified adapter for its identified wire version. [HFS User Manual](https://www.hfssoft.com/doc/32bitusermanual.pdf), [HFS MAC User Manual](https://www.hfssoft.com/doc/MAC%20User%20Manual.pdf), [HFS Hospital FAQ](https://hfssoft.com/doc/2552-10FAQs.pdf)

## Identification and ingestion

- Suggest `A0_100001_12312025.mcrx` for the starter report and `F0_100001_12312025.000001.mcrx` for a user-designated filing snapshot. Recognize `^(A0|F0)_([0-9]{6})_([0-9]{8})(?:\.([0-9]{6}))?\.mcrx$` case insensitively. Sequence is an opaque string. These are HFSO naming conventions. Vendor files can have user-selected names. The prefix is an HFSO document flag, with certification and MAC acceptance tracked separately. Header is authoritative. Warn on a matching basename with a conflicting CCN, status or FYE.
- Detect `50 4B 03 04` and ZIP end-of-central-directory signatures by bytes. Accept stored/deflated input with exactly one XML candidate (extension .xml, .mcrx or .mcax) and verify CRC. Ignore extra non-XML files for import with a notice. Reject nested archives, encrypted entries, traversal, ambiguous candidates and unsupported compression. Use a client-side bounded ZIP reader. Limit uploads to 20 MiB, expanded totals to 40 MiB, entries to 64 and XML depth to 64. Stop expansion at the limit.
- Decode UTF-8 (optional BOM) and BOM-marked UTF-16LE/BE with fatal decoding. Reject declaration/encoding conflicts, DTD and external entities. Parse as XML and reject parser errors. Never inject imported markup in HTML. Select adapter by root namespace, local name and version. Unknown roots enter escaped XML inspection with original-byte download and an unsupported-format message.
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
- Public HCRIS CSVs are split into report, numeric and alpha tables. Import one user-selected `RPT_REC_NUM` from RPT, then join NMRC and ALPHA rows by that key. Take provider and period from RPT (`PRVDR_NUM`, `FY_BGN_DT`, `FY_END_DT`), keep the original report status, and map `WKSHT_CD`, `LINE_NUM`, `CLMN_NUM` through a versioned form dictionary. Apply the implied two decimal places to line/column codes only. Values use `ITM_VAL_NUM` or `ITM_VAL_ALPHA`. Surface duplicates, unknown worksheet codes and ambiguous reports before commit. The user supplies required metadata absent from the extract. Public releases can contain multiple reports for a period and are analytical imports.
- Lightweight portable fallback CSV uses exactly `sheet,part,line,col,kind,role,value`; metadata is entered or selected separately. Blank value is null for non-text and empty for text. Batch validation precedes changes. [CMS HCRIS releases and documentation](https://www.cms.gov/data-research/statistics-trends-and-reports/cost-reports), [CMS PRM Part 2](https://www.cms.gov/regulations-and-guidance/guidance/manuals/paper-based-manuals-items/cms021935)
