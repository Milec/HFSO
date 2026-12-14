# Regulatory library, updates, and CMS acceptance edits

## Sources and applicability

| ID | Authority and implementation use |
| --- | --- |
| PART413 | 42 CFR Part 413 — Reasonable costs (§§413.9, 413.20, 413.24), cost allocation (§413.53), officer certification (§413.24(f)(4)(iv)), and Medicare bad debts (§413.89 — 65% reimbursement rate). [42 CFR Part 413](https://www.ecfr.gov/current/title-42/part-413) |
| PRM1 | Provider Reimbursement Manual Part 1 (CMS Pub. 15-1) — cost principles, related organizations (Ch. 10), offsets, and allocation. [PRM Part 1](https://www.cms.gov/regulations-and-guidance/guidance/manuals/paper-based-manuals-items/cms021929) |
| PRM2 | Provider Reimbursement Manual Part 2 (CMS Pub. 15-2) — form instructions, electronic reporting specifications, and Chapter 40 §4095 Table 6 Level I / Level II edits. [PRM Part 2](https://www.cms.gov/regulations-and-guidance/guidance/manuals/paper-based-manuals-items/cms021935) |
| H20 / T25 / T26 | Chapter 40 (CMS-2552-10) Transmittals 18–26. T20 recognizes Rural Emergency Hospitals (provider type 12) for FYB ≥ 2023-01-01; T25 (eff. FYE ≥ 2025-12-31) adds Worksheet S-12 MAO median charges; T26 (eff. FYE ≥ 2026-06-30) adds S-2/I L124.01. [T20](https://www.cms.gov/files/document/r20p240i.pdf), [T25](https://www.cms.gov/files/document/r25p240i.pdf), [T26](https://www.cms.gov/files/document/r26p240i.pdf) |
| S6 / S11 / S49 | Chapter 41 (CMS-2540-10) SNF instructions and Chapter 49 (CMS-2540-24, mandatory for SNF FYE ≥ 2025-09-30). [Chapter 41 T6](https://www.cms.gov/Regulations-and-Guidance/Guidance/Transmittals/Downloads/R6P241.pdf), [Chapter 49 T1](https://www.cms.gov/files/document/r1p249i.pdf) |
| PPS | 42 CFR §§412.105–412.106 — Operating IME (1.35 multiplier, 5-decimal factor rounding per Ch. 40 §4030.1), 25% empirical Medicare DSH, 75% Uncompensated Care pool (§1886(r)), and 2% Medicare sequestration (2 USC §901a). [42 CFR Part 412 Subpart G](https://www.ecfr.gov/current/title-42/part-412/subpart-G) |
| IP25 / IP26 / IP27 | Annual Hospital IPPS Final Rules — **FY 2025** (CMS-1808-F, FR `2024-17021`), **FY 2026** (CMS-1833-F, FR `2025-14681`), **FY 2027** (CMS-1849-F, FR `2026-15833`). [FY 2025](https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/fy-2025-ipps-final-rule-home-page), [FY 2026](https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/fy-2026-ipps-final-rule-home-page), [FY 2027](https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/fy-2027-ipps-final-rule-home-page) |
| SN25 / SN26 / SN27 | Annual SNF PPS Final Rules — **FY 2025** (CMS-1802-F, +4.2%, 72.0% labor share), **FY 2026** (CMS-1827-F, +3.2%, 71.9% labor share), **FY 2027** (CMS-1843-F, +2.4%, 72.0% labor share). [FY 2025](https://www.federalregister.gov/d/2024-16907), [FY 2026](https://www.federalregister.gov/d/2025-14679), [FY 2027](https://www.federalregister.gov/d/2026-15562) |
| MD | 42 CFR Part 447 — Medicaid UPL (§§447.272, 447.321) and Hospital-Specific DSH (§§447.295, 447.299, FR `2024-03542`). [42 CFR Part 447](https://www.ecfr.gov/current/title-42/part-447) |

## Bundled CMS Fiscal-Year Rule Packs (FY 2025 – FY 2027)

Every bundled pack in `src/data/regulations/` carries `mode: "cms-regulation"` with published Federal Register and CFR parameters (no synthetic or demonstration rates):

| Pack | Payment Window | IPPS Final Rule | UC Factor 1 | UC Factor 2 | National UC Pool | SNF PPS Update | SNF Labor Share |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `FY2025` | 2024-10-01 → 2025-09-30 | CMS-1808-F (`2024-17021`) | $10,509,750,000 | 0.5429 | $5,705,743,275 | +4.2% (`1.042`) | 72.0% (`0.720`) |
| `FY2026` | 2025-10-01 → 2026-09-30 | CMS-1833-F (`2025-14681`) | $12,412,500,000 | 0.6214 | $7,713,127,500 | +3.2% (`1.032`) | 71.9% (`0.719`) |
| `FY2027` | 2026-10-01 → 2027-09-30 | CMS-1849-F (`2026-15833`) | $11,825,250,000 | 0.6714 | $7,939,472,850 | +2.4% (`1.024`) | 72.0% (`0.720`) |

Statutory constants across all three packs: bad debt rate `0.65` (42 CFR §413.89), empirical DSH share `0.25` (42 CFR §412.106), operating IME multiplier `1.35` (42 CFR §412.105), Medicare sequestration `0.02` (2 USC §901a), FMAP floor `0.50` (42 USC §1396d(b)), UPL cap factor `1` (42 CFR §447.272), REH effective `2023-01-01` (Ch. 40 T20).

## CMS Acceptance & Regulatory Edits

All validation rules are sourced from CMS PRM Part 2 Chapter 40 §4095 Table 6, Chapter 41/49, and 42 CFR Parts 412, 413, and 447 (all demo `HFSO-*` rules have been removed). Findings evaluate against live recalculated CMS coordinates and map directly to their worksheet badges in the Worksheet Navigator and the **Edits on this worksheet** panel.

| Code | Level | Rule | Authority |
| --- | --- | --- | --- |
| `10000S` | I | S-2/I L1–L2 street address, city, state, and ZIP present | PRM-2 Ch. 40 §4095 Table 6 |
| `10025S` | I | S-2/I L3–19 C3 CBSA five alphanumeric characters | PRM-2 Ch. 40 §4095 Table 6 |
| `10050S` | I | S-2/I L20 C1 FYB on or after 2010-05-01 | PRM-2 Ch. 40 §4095 Table 6 |
| `10100S` | I | S-2/I L21 C1 type of control 1–13 | PRM-2 Ch. 40 §4095 Table 6 |
| `10200S` | I | S-2/I L20 FYB precedes FYE | PRM-2 Ch. 40 §4095 Table 6 |
| `10250S` | I | S-2/I L3 provider name, 6-digit CCN, Table 3B type (incl. REH type 12 for FYB ≥ 2023-01-01), cert. date, payment code P/T/O/N | PRM-2 Ch. 40 §4095 Table 6 |
| `10300S` | I | Short-term acute PPS hospital (CCN 0001–0899, type 1, payment P) reports positive S-3/II L2–43 C2 wages | PRM-2 Ch. 40 §4095 Table 6 |
| `10000A` | I | Worksheet A L200 C1 (salaries) or C2 (other) positive | PRM-2 Ch. 40 §4095 Table 6 |
| `10200A` | I | Worksheet A-6 increases (C4 + C5) equal decreases (C8 + C9) within $1 | PRM-2 Ch. 40 §4095 Table 6 |
| `10400A` | I | Worksheet A-6 / A-8 line references name reported Worksheet A cost centers | PRM-2 Ch. 40 §4095 Table 6 |
| `10425A` | I | Worksheet A-8 L1, 2, 26, 27 capital adjustments complete (C1, C2, C5) | PRM-2 Ch. 40 §4095 Table 6 |
| `10450A` | I | Worksheet A-8-1 Part A lines with amounts include Worksheet A line in C1 | PRM-2 Ch. 40 §4095 Table 6 |
| `10000B` | I | Worksheet B-1 allocation statistics non-negative | PRM-2 Ch. 40 §4095 Table 6 |
| `10050B` | I | Worksheet B Part I L202 C26 total positive | PRM-2 Ch. 40 §4095 Table 6 |
| `10100B` | I | Worksheet B-1 allocated pool has positive diagonal total statistic | PRM-2 Ch. 40 §4095 Table 6 |
| `10000C` | I | Worksheet C Part I amounts non-negative | PRM-2 Ch. 40 §4095 Table 6 |
| `20000S` | II | Worksheet S Part III L200 Title XVIII settlement non-zero | PRM-2 Ch. 40 §4095 Table 6 |
| `20000A` | II | Worksheet A-6 C1 alpha code & A-8 basis/reference completeness | PRM-2 Ch. 40 §4095 Table 6 |
| `20000G` | II | Worksheet G total assets (L36) equal liabilities and fund balances (L60) within $1 | PRM-2 Ch. 40 §4095 Table 6 |
| `413.24-CERT` | I | Officer/administrator certification on Worksheet S Part I | 42 CFR §413.24(f)(4)(iv) |
| `413.24-SYNC` | I | File header identity/period agrees with S-2 Part I | 42 CFR §413.24 |
| `413.53-ALLOC` | I | Step-down pool conservation and allocation basis | 42 CFR §413.53 |
| `413.53-CCR` | I | Gross charges support positive allocated cost / program charges | 42 CFR §413.53 |
| `413.89-BD` | I | Allowable Medicare bad debts non-negative | 42 CFR §413.89 |
| `412.105-IME` | I | Positive resident FTEs require positive available beds | 42 CFR §412.105 |
| `412.106-DSH` | I | DSH/SSI/UC fractions in [0, 1] and payer days within total days | 42 CFR §412.106 |
| `447.272-UPL` | II | Medicaid UPL headroom and DSH third-party payer documentation | 42 CFR §§447.272, 447.295, 447.299 |
| `CH49-2540-24` | GATE | CMS-2540-24 required for SNF FYE ≥ 2025-09-30 | PRM-2 Ch. 49 T1 |
