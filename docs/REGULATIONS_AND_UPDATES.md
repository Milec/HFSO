# Regulatory library, updates and acceptance edits

## Sources and applicability

| ID | Authority and implementation use |
| --- | --- |
| PART413 | Reasonable costs, adequate records and cost reports (§§413.9, 413.20, 413.24), allocation (§413.53), Medicare bad debts (§413.89). Common eligible bad debt reimbursement rate is 65% for both modeled provider classes and periods. Verify provider category, recoveries and eligibility before applying it. [42 CFR Part 413](https://www.ecfr.gov/current/title-42/part-413) |
| PRM1 | Cost principles, offsets, allocation and supporting records. [Provider Reimbursement Manual Part 1](https://www.cms.gov/regulations-and-guidance/guidance/manuals/paper-based-manuals-items/cms021929) |
| PRM2 | Form instructions, official electronic reporting tables and acceptance edits. [Provider Reimbursement Manual Part 2](https://www.cms.gov/regulations-and-guidance/guidance/manuals/paper-based-manuals-items/cms021935) |
| H18–H21 | Historical Chapter 40 revisions. T18 December 2022, T19 March 24, 2023, T20 April 21, 2023, T21 July 28, 2023. Compare effective clauses per change and check later revisions before real filing. T20 updates S-2 identification for Rural Emergency Hospitals for FYB on or after January 1, 2023. [T18](https://www.cms.gov/files/document/r18p240i.pdf), [T19](https://www.cms.gov/files/document/r19p240i.pdf), [T20](https://www.cms.gov/files/document/r20p240i.pdf), [T21](https://www.cms.gov/files/document/r21p240i.pdf), [T25](https://www.cms.gov/files/document/r25p240i.pdf) |
| S6/S11/S49 | Historical SNF instructions and electronic edits in Chapter 41. The Chapter 41 T11 sunsets the 2540-10 form set. Chapter 49 CMS-2540-24 applies beginning at FYE September 30, 2025. Keep the filing gate independent of the selected pack. [Chapter 41 T6](https://www.cms.gov/Regulations-and-Guidance/Guidance/Transmittals/Downloads/R6P241.pdf), [Chapter 41 T11](https://www.cms.gov/medicare/regulations-guidance/transmittals/2025-transmittals/r11p241i), [Chapter 49 T1 revised](https://www.cms.gov/files/document/r1p249i.pdf) |
| IP25/IP26 | CMS-1808-F and CMS-1833-F with corrections and FY-specific data, including Table 18 hospital UC shares. Annual payment data uses discharge dates, with October 1 boundaries. [FY 2025](https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/fy-2025-ipps-final-rule-home-page), [FY 2026](https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/fy-2026-ipps-final-rule-home-page) |
| PPS | Operating IME §412.105 and Medicare DSH §412.106. Use the 1.35 operating IME multiplier and traditional DSH share of 25% for modeled periods. [42 CFR Part 412 Subpart G](https://www.ecfr.gov/current/title-42/part-412/subpart-G), [CMS DSH](https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/disproportionate-share-hospital-dsh) |
| SN25/SN26 | CMS-1802-F and CMS-1827-F, annual headline PPS base rate updates of 4.2% and 3.2%. Load period-specific PDPM case-mix, wage index and ICD-10 mapping tables for a claims-based estimator. [FY 2025](https://www.cms.gov/newsroom/fact-sheets/fiscal-year-2025-skilled-nursing-facility-prospective-payment-system-final-rule-cms-1802-f), [FY 2026](https://www.cms.gov/newsroom/fact-sheets/fy-2026-skilled-nursing-facility-snf-prospective-payment-system-final-rule-cms-1827-f) |
| MD | Inpatient UPL §447.272, outpatient UPL §447.321, hospital-specific DSH §447.295, reporting §447.299, audits §455.304. The DSH third-party rule has provisions applicable beginning October 1, 2021 and a statutory exception. The FY2026 pack refreshes inputs and flags review of this rule. [42 CFR Part 447](https://www.ecfr.gov/current/title-42/part-447), [DSH third-party final rule](https://www.federalregister.gov/d/2024-03542), [FY 2026 FMAP notice](https://www.federalregister.gov/d/2024-27910) |

## Pack contract

Each JSON object is a complete immutable snapshot. Copy objects from the array below to the implementation's pack directory. Validate exact keys, version 1, distinct IDs, same-ID content equality by digest, approved source IDs, known forms/states and known formula/enablement IDs. Use decimal strings (see format spec). Require rates representing fractions in [0,1], remaining multipliers positive, and money nonnegative. Flags are booleans. Dates are ISO calendar dates with inclusive bounds. TypeScript shape:

```ts
interface RulePack {
  schemaVersion: 1
  id: string
  title: string
  published: string
  mode: "demo"
  supersedes: string | null
  contexts: {
    paymentDate: { from: string; to: string }
    rehFybFrom: string | null
    state: "CA"
  }
  rates: Record<
    "badDebtRate" | "traditionalDshShare" | "ucPool" | "ucFactor2" |
    "imeMultiplier" | "snfPpsUpdateFactor" | "snfWageIndex" |
    "fmap" | "uplCapFactor", string
  >
  flags: { allowReh: boolean; reviewDshPrimaryPayer: boolean }
  formulaChanges: { target: string; summary: string; sources: string[] }[]
  changelog: string[]
  sources: string[]
}
```

Select packs against a chosen payment-date scenario, FYB for the REH catalog rule, and the state for Medicaid. The same fiscal year end can span multiple federal payment years. Preserve the chosen scenario as workspace metadata and display its date. Do not infer payment applicability from FYE alone. Stage unmatched packs as explicitly labeled comparisons. For real reporting, segment discharges into payment-year cohorts with provider-specific inputs and apply Medicaid effective dates using the relevant service, expenditure or state plan rate period. This prototype consumes one scenario per preview. The fixture starts in the FY2025 scenario, with recommended preview date June 30, 2025. October 1, 2025 selects the FY2026 scenario.

Bad debt, traditional DSH share, IME multiplier and California regular FMAP stay constant across these examples. SNF factors are annual headline rates for the separate sensitivity only. UC pool and Factor 2 and the wage indices are synthetic for the change demo. Factor 3 is a fixture input. UPL factor 1 represents the supplied benchmark without a multiplier, subject to the state methodology. The Medicaid figures and flags convey no new federal or state entitlement. T20 in this timeline is a historical revision demonstrated in a 2025 release, with no reimbursement-rate changes attributed to T20.

```json
[
  {
    "schemaVersion": 1,
    "id": "v2025.1",
    "title": "FY2025 baseline",
    "published": "2025-01-01",
    "mode": "demo",
    "supersedes": null,
    "contexts": {"paymentDate": {"from": "2024-10-01", "to": "2025-09-30"}, "rehFybFrom": null, "state": "CA"},
    "rates": {"badDebtRate": "0.65", "traditionalDshShare": "0.25", "ucPool": "10000000000", "ucFactor2": "0.60", "imeMultiplier": "1.35", "snfPpsUpdateFactor": "1.042", "snfWageIndex": "1.02", "fmap": "0.50", "uplCapFactor": "1"},
    "flags": {"allowReh": false, "reviewDshPrimaryPayer": false},
    "formulaChanges": [],
    "changelog": ["Establish the demonstration formulas and FY2025 payment scenario."],
    "sources": ["PART413", "PPS", "IP25", "SN25", "MD"]
  },
  {
    "schemaVersion": 1,
    "id": "v2025.2",
    "title": "Historical Hospital Transmittal 20 demonstration",
    "published": "2025-02-01",
    "mode": "demo",
    "supersedes": "v2025.1",
    "contexts": {"paymentDate": {"from": "2024-10-01", "to": "2025-09-30"}, "rehFybFrom": "2023-01-01", "state": "CA"},
    "rates": {"badDebtRate": "0.65", "traditionalDshShare": "0.25", "ucPool": "10000000000", "ucFactor2": "0.60", "imeMultiplier": "1.35", "snfPpsUpdateFactor": "1.042", "snfWageIndex": "1.02", "fmap": "0.50", "uplCapFactor": "1"},
    "flags": {"allowReh": true, "reviewDshPrimaryPayer": false},
    "formulaChanges": [{"target": "IDENTITY", "summary": "Recognize REH type 12 for hospital FYB on or after 2023-01-01. PPS settlement unavailable for REH.", "sources": ["H20"]}],
    "changelog": ["Add the REH provider type and stop PPS projection for REH. The acute PPS sample has no financial delta."],
    "sources": ["PART413", "PPS", "H20", "IP25", "SN25", "MD"]
  },
  {
    "schemaVersion": 1,
    "id": "v2026.1",
    "title": "FY2026 Final Rules and Medicaid DSH review",
    "published": "2025-10-01",
    "mode": "demo",
    "supersedes": "v2025.2",
    "contexts": {"paymentDate": {"from": "2025-10-01", "to": "2026-09-30"}, "rehFybFrom": "2023-01-01", "state": "CA"},
    "rates": {"badDebtRate": "0.65", "traditionalDshShare": "0.25", "ucPool": "11000000000", "ucFactor2": "0.65", "imeMultiplier": "1.35", "snfPpsUpdateFactor": "1.032", "snfWageIndex": "1.04", "fmap": "0.50", "uplCapFactor": "1"},
    "flags": {"allowReh": true, "reviewDshPrimaryPayer": true},
    "formulaChanges": [
      {"target": "UC", "summary": "Recompute hospital E9 with the FY2026 scenario inputs.", "sources": ["IP26"]},
      {"target": "SNF_SENSITIVITY", "summary": "Recompute the separate SNF illustrative payment estimate with refreshed inputs.", "sources": ["SN26"]},
      {"target": "DSH_EVIDENCE", "summary": "Prompt review of the hospital Medicaid payer cohort and exceptions.", "sources": ["MD"]}
    ],
    "changelog": ["Refresh UC scenario, SNF sensitivity inputs and Medicaid review visibility."],
    "sources": ["PART413", "PPS", "H20", "IP26", "SN26", "MD"]
  }
]
```

Check Updates reads bundled releases and a user-selected JSON file. Validate before staging. Diff rates, flags, worksheet targets and edit outcomes against the active pack on a cloned input state. Never evaluate imported expressions. The supported targets are `IDENTITY`, `UC`, `SNF_SENSITIVITY` and `DSH_EVIDENCE`. They are UI trace labels and implementation-owned calculation logic consumes only validated rates and flags. Show source and synthetic/official provenance. Apply swaps the pinned pack after calculation and validation, then saves the previous pack and scenario date for rollback. When FY2026 is applied to the hospital fixture as a whole-report sensitivity, E9 and E15 rise by 11500. Rollback restores both baseline values. Report applicability and any unsupported inputs separately.

## Acceptance and readiness edits

CMS Chapter 40 §4095 Table 6 is authoritative for its code set and effective conditions. Imported hospital filings use the supported CMS-coordinate edits listed below. This is a partial implementation of the published acceptance suite. The `HFSO-` codes are modeled readiness checks informed by the cited authorities. Report Level I as locally blocking and Level II as review required. Do not call these a predicted MAC rejection. Each emitted occurrence includes code, severity, address, measured values, source, message and remediation. Skip downstream checks when a required antecedent is unresolved, keeping the upstream edit visible.

| Code | Level | Trigger (demo catalog) | Authority / remediation |
| --- | --- | --- | --- |
| 10200S | I | Hospital S-2/I L20 FYB ≥ FYE | H20 Table 6. Correct dates from report period workpapers. |
| 10250S | I | Hospital S-2/I L3 name blank, CCN malformed, CBSA missing/malformed, provider type absent/invalid, certification date invalid, or payment code outside P/T/O/N in this subset. Type 1 supported for acute and type 12 allowed with matching flag and FYB. | H20 Table 6 and S-2 instructions. Verify identifiers and classification. The demo catalog covers these two classes. |
| HFSO-1000S | I | S/I L1 certification false/missing | PART413 §413.24 and PRM2 certification. Confirm authorized certification. |
| HFSO-1015S | I | SNF FYB ≥ FYE, or either form's header differs from S-2 identity projection | PART413 §413.24 and S11. Synchronize identity/date fields with source. |
| HFSO-1020S | II | Medicare plus Medicaid days exceed total days in the mutually exclusive fixture cohorts | H20 S-3, S6 S-3. Reconcile covered/noncovered categories and source cutoffs. |
| HFSO-1050A | I | A-6 amount ≤ 0, from/to same, or mapped center absent | H20 §4016 and S6 A-6. Repair both sides of the transfer. |
| HFSO-2010A | II | Nonzero A-8 adjustment with blank supporting basis | H20 §4018 and S6 A-8. Supply workpaper reference. |
| HFSO-1100B | I | Negative allocation statistic, unresolved pool with nonzero cost and zero total statistic, or allocated total differs from adjusted A total | H20 §4020 and S6 B/B-1. Correct statistics or allocation order and recalculate. |
| HFSO-1200C | I | Gross charges negative, or eligible allocated cost/Medicare/Medicaid ancillary charges positive with gross charges zero | H20 §4023 and S6 §4123. Reconcile gross charges and cost center mapping. |
| HFSO-2020C | II | CCR > 1 when defined | H20 §4023 and S6 §4123. Confirm charge exclusions, crosswalk and denominator. |
| HFSO-1300E | I | E2 eligible net bad debt negative, or hospital FTE > 0 with beds ≤ 0 | PART413 §413.89 and PPS §412.105. Verify recoveries and IME denominators. |
| HFSO-1310E | I | Required active inputs missing or numerically invalid after schema validation, or hospital E4/E7/E17 outside [0,1], E5 outside [0,total days], or FTE negative | PPS and PRM2. Enter source values within supported domains. Report first invalid address rather than duplicate downstream edits. |
| HFSO-2050G | II | Absolute G L4 exceeds 1.00 | H20 G instructions and S6 G. Reconcile assets, liabilities and fund balance. |
| HFSO-2100M | II | Medicaid proposal > UPL headroom, or the payer-review flag is on for hospital and L13 lacks a source label | MD. Check state class aggregate support and identify reviewed payer methodology workpaper. |

Always surface unsupported form applicability, missing exhibits and unverified export capability in the readiness checklist. These remain visible independently of scenario acceptance edits. Store Level II acknowledgments against a hash of pack ID, code, address and offending values so recalculation invalidates stale acknowledgments.

### Additional CMS acceptance checks for a native hospital adapter

Apply these Level I checks to the CMS coordinates after the installed adapter has supplied the corresponding Table 3 fields. Apply the financial edits when the filing includes full financial worksheets. Abbreviated low- or no-utilization filings without Worksheet A financial data bypass these checks. The portable sample catalog uses the local readiness checks above. Codes, conditions and original applicability markers are from [Chapter 40 §4095, Table 6, pp. 40-815 and 40-825 through 40-827](https://www.cms.gov/files/document/r20p240i.pdf).

| CMS code | Failure condition on the native report | Remediation |
| --- | --- | --- |
| 10025S | CBSA on a reported S-2/I L3–19 C3 fails the five-character alphanumeric constraint. | Use the correct CBSA entry from the applicable geographic tables. |
| 10050S | S-2/I L20 C1 predates May 1, 2010. | Correct FYB or use the appropriate earlier form. |
| 10100S | S-2/I L21 C1 is blank or outside control codes 1–13. | Select the documented legal ownership and control class. |
| 10300S | Eligible short-term PPS hospital has S-2/I L3 C7 = P and S-3/II L2–43 C2 sums to zero or less. HFSO applies this check to General Short Term hospitals with CCN sequences 0001–0899. | Reconcile wage schedule totals and confirm PPS classification. |
| 10000A | Neither A L200 C1 nor C2 is positive. | Verify GL expense mapping and A totals. |
| 10200A | C4 + C5 detail total across all A-6 instances differs from the C8 + C9 detail total by more than one dollar. | Pair transfers and reconcile both sides to the signed workpaper. |
| 10425A | On A-8 L1, 2, 26 or 27, some but not all of C1, C2 and C5 are populated. | Supply the missing adjustment fields from the workpaper. |
| 10050B | B/I L202 C26 is zero or negative. | Verify allowable expenses and step-down totals. |
| 10100B | A B-1 allocation column 1–23 with positive L202 has a nonpositive corresponding diagonal total statistic. | Enter the supported basis for that pool and rerun cost allocation. |
| 10000C | Any reported C/I amount is negative. | Reconcile cost transfers, charges and applicable exclusions. |
