# Medicare and Medicaid cost report workbench

Phase 2 implements an editable subset of each form. Worksheet names follow the forms and grid coordinates in this document define the prototype catalog. A CMS export adapter needs a separate revision-specific crosswalk. The SNF fixture exercises historical Chapter 41 behavior at the requested demonstration FYE. Chapter 49 governs real SNF periods ending on or after September 30, 2025. [CMS PRM Part 2](https://www.cms.gov/regulations-and-guidance/guidance/manuals/paper-based-manuals-items/cms021935), [Chapter 49](https://www.cms.gov/files/document/r1p249i.pdf)

## Feature matrix

| HFS workflow or worksheet | Hospital CMS-2552-10 | SNF CMS-2540-10 | Phase 2 behavior |
| --- | --- | --- | --- |
| S certification and settlement | Certification, filing status, settlement by program | Certification and settlement | Display header status, editable certification confirmation, computed settlement, readiness view |
| S-2 identification | CCN, provider type, CBSA, PPS indicator, FYB/FYE | Facility and payment-system identification, FYB/FYE | Edit period and identification, link period into rule eligibility. Hospital S-2 Part I line 20 is FYB/FYE |
| S-3 statistics | Beds, days, discharges; wage data is a distinct section | SNF facility and program days by level of care | Compare PS&R Medicare days, show utilization; DSH-specific eligibility days are distinct from Medicaid utilization |
| A trial balance | Salary and other expense by cost center | Same, with SNF and distinct NF centers in full form | Import staged balances, inline edit, link pre/post-reclass and post-adjustment expense |
| A-6 reclassifications | Transfer costs across centers | Same | Enter paired transfers, show net-zero reclass delta |
| A-8 adjustments | Signed expense adjustments, supported by schedules | Same | Link evidence to adjustment and show effect on allowable cost |
| B Part I and B-1 | Step-down costs and statistical basis | Step-down costs and statistical basis | Ordered pools, allocation statistics, allocations by receiver and conserved totals |
| C | C Part I costs and gross charges | Unpartitioned C ancillary and outpatient CCR | Show ratio and dependencies. Routine cost uses separate apportionment |
| D | Ancillary and routine apportionment; full form has multiple D schedules | Apportionment including ancillary and outpatient | Aggregate simplified ancillary charges to cost. Pass only the supported allowable payable component to E |
| E | E Part A PPS settlement including DSH, UC, IME and bad debts | E Part I/II reimbursement and settlement | Show payable amounts and interim payments, positive balance due to provider. SNF has no hospital DSH or IME |
| G, G-2, G-3 | Balance sheet, patient revenues/expenses and income statement | Same financial statement family | Show balance equation and income, link operating expense to pre-adjustment trial balance |
| Medicaid | DSH, UPL and state crosswalk | NF UPL and state crosswalk | Display separate demonstration calculations and evidence provenance |
| AAI / PS&R | GL import and program reconciliation | Same with SNF catalog | Preview mappings, errors, control totals and differences before atomic apply |
| Auditor | Original versus adjusted | Original versus adjusted | Clone, ordered adjustments, undo or discard, export overlay and comparison |
| SaFE / MCReF | Filing readiness and source links | Same with form-date gate | Review checklist and export validation report, local workbook and printable summary |

[HFS User Manual](https://www.hfssoft.com/doc/32bitusermanual.pdf), [Hospital Chapter 40](https://www.cms.gov/files/document/r20p240i.pdf), [SNF Chapter 41](https://www.cms.gov/Regulations-and-Guidance/Guidance/Transmittals/Downloads/R6P241.pdf), [CMS MCReF](https://www.cms.gov/medicare/audits-compliance/part-a-cost-report/medicare-cost-report-electronic-filing-mcref)

## Cell catalog and calculation order

Use address `sheet/part/line/column` with padding per the [format spec](MCRX_FORMAT_SPEC.md). In the following catalog columns are ordered starting at 1. Entries in **bold** are derived. All entries are decimals except where stated. Text labels belong to the row catalog. Catalog roles drive editability even when an imported file supplies a derived snapshot. Missing required inputs propagate a null result and an edit. Optional zero applies only where specified. Use decimal arithmetic, rounding half away from zero. Round posted allocations and money to cents, CCR to six decimal places, and other ratios only on display. Preserve full precision for multiplication by ratios except where a saved CCR is the operand.

| Worksheet/part | Lines and columns |
| --- | --- |
| S/I | L1 C1 certification confirmation (boolean), C2 **net settlement** |
| S-2/I | L3 C1 provider name (text), C2 CCN (text), C3 CBSA (text), C4 provider type (text), C5 certification date (date), C7 Medicare payment mechanism (text). L20 C1 FYB and C2 FYE (dates). In the grid, L3 C1/C2 and L20 C1/C2 alias the header and must stay synchronized |
| S-3/I | L1 C1 staffed beds, C2 all inpatient days, C3 Medicare days, C4 Medicaid days, C5 discharges |
| A/0 | Hospital L5 A&G, L30 routine, L60 ancillary. SNF L5 A&G, L30 routine, L44 ancillary. C1 label (text), C2 salary, C3 other, C4 **unadjusted expense**, C5 **net reclass**, C6 **post-reclass expense**, C7 **net adjustment**, C8 **adjusted expense** |
| A-6/0 | Each row C1 from center (text canonical line), C2 to center (same), C3 positive amount, C4 description (text) |
| A-8/0 | Each row C1 center (text canonical line), C2 signed adjustment, C3 basis (text) |
| B-1/0 | One row per receiving center. C1 allocation statistic for the A&G pool. The fixture statistic is directly assigned service units |
| B/I | Same lines as A. C1 **adjusted direct**, C2 **signed transfer for A&G pool**, C3 **post-allocation cost** |
| C/I hospital, C/0 SNF | Ancillary center only. C1 **eligible allocated cost**, C2 gross all-payer charges, C3 **CCR** |
| D/I | Ancillary center only. C1 PS&R allowable Part B ancillary charges, C2 **apportioned cost**, C3 **payable** |
| E/A hospital, E/II SNF | L1 PPS payment entitlement before separately listed add-ons. L2 eligible net bad debt after recoveries. L3 **reimbursable bad debt**. L4 SSI fraction, L5 eligible Medicaid non-Medicare days, L6 **DSH patient percentage**, L7 approved legacy DSH adjustment fraction, L8 **traditional DSH**, L9 **UC DSH**, L10 resident FTEs (approved capped/weighted input), L11 available beds for IME, L12 **operating IME**, L13 interim payments, L14 **included gross payable**, L15 **balance due**, L16 **payable ancillary**, L17 documented UC share. L4–12 and 17 apply only to hospital |
| G/0 | C1 L1 assets, L2 liabilities, L3 equity, L4 **balance difference** |
| G-2/0 | L1 C1 gross patient revenue, C2 contractual deductions (positive) |
| G-3/0 | L1 C1 **net patient revenue**, L2 **operating expense**, L3 other net income (signed), L4 **net income** |
| MEDICAID/STATE | C1 L1 state program label (text), L2 Medicaid eligible units, L3 Medicaid ancillary charges, L4 primary Medicaid payment offsets, L5 uninsured eligible hospital cost net of applicable offsets, L6 aggregate class UPL benchmark, L7 aggregate class applicable payments, L8 proposed supplemental payment, L9 **DSH limit illustration**, L10 **UPL headroom**, L11 **illustrative federal share**, L12 **Medicaid ancillary cost**, L13 source label (text), L14 Medicaid routine cost from a state workpaper, L15 other-payer offset on included Medicaid services. L5, L9 and L15 are hospital-only |

The A columns and B/C addresses above are the application grid contract. For native mapping, consult Chapter 40 §§4013, 4016, 4018, 4020–4027, 4030 and Chapter 41 §§4108–4125. For example the CMS SNF B Part I terminal column is 18 and SNF C column 3 carries the ancillary CCR. Hospital C Part I and downstream D schedules require the cost/charge exclusions and capital handling in their form revision. [Hospital instructions](https://www.cms.gov/files/document/r20p240i.pdf), [SNF instructions](https://www.cms.gov/Regulations-and-Guidance/Guidance/Transmittals/Downloads/R6P241.pdf)

### A to C

1. For center i, `A[i,4] = salary[i] + other[i]`. `A[i,5] = sum(incoming A-6 amounts) - sum(outgoing A-6 amounts)`. `A[i,6] = A[i,4] + A[i,5]`. `A[i,7] = sum(signed A-8 amounts for i)`. `A[i,8] = A[i,6] + A[i,7]`. Empty transfer and adjustment sets sum to zero. Reject self-transfers, orphan references and negative transfer amounts. Do not floor a credit balance on A or B.
2. Initialize `cost[i] = A[i,8]` and snapshot as B C1. For each service pool j in catalog order, eligible recipients are later service pools and final centers, excluding self, closed and nonbenefiting centers. With positive total statistics compute `allocation[j,i] = round2(cost[j] * statistic[j,i] / sum(statistic[j,k]))`. Assign rounding residual to the last eligible positive-statistic recipient sorted by canonical line. Add allocations to recipients and subtract their sum from the pool, which closes at zero. A nonzero pool without a denominator stays unresolved and blocks dependent calculations. For the fixtures there is one pool at L5 with routine and ancillary receivers. B C2 is incoming minus outgoing and B C3 is closing cost. Total B C3 equals total A C8.
3. For the included ancillary center, `C1=max(0,B C3)`, `C3=round6(C1/C2)` for C2 > 0. When C1 and C2 are both zero, return null with no division edit; allow D cost zero only if D charges are also zero. Positive cost or positive program charges with zero denominator produces a blocking edit. Report excluded credit cost separately and retain the gross charges. `D C2=round2(D C1 * C C3)`, `D C3=min(D C2,D C1)` for the supported cost-reimbursed Part B category. PPS-bundled and separately fee-scheduled claims are excluded from this path. Routine Medicare PPS revenue comes from payment entitlement and never from gross charges multiplied by the CCR.

### Settlement and Medicaid

Hospital `E6 = E4 + E5 / S-3 C2` in the single-component fixture. For filing, use the §412.106 day cohort and approved SSI fraction and compute the applicable provider-class DSH adjustment or import the verified result. E7 is that externally approved legacy fraction, so the displayed patient percentage is a reconciliation diagnostic and does not automatically alter E7. Use eligibility implied by positive E7 in the demo. `E8=round2(E1*E7*traditionalDshShare)`, `E9=round2(ucPool*ucFactor2*E17)` for eligible hospital only, otherwise zero. The pooled amount is the already reduced national Factor 1 amount. E17 is a supplied hospital-specific Factor 3. For hospital `E12=round2(E1*imeMultiplier*((1+E10/E11)^0.405-1))`; if FTEs are zero return zero, otherwise require positive available beds. E1 is the eligible operating DRG base for this limited example, entered separately from actual disbursements. Full settlement needs discharge-specific eligibility, exclusions, other payment streams and MAC adjustments. [42 CFR §§412.105–412.106](https://www.ecfr.gov/current/title-42/part-412/subpart-G), [CMS DSH data](https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/disproportionate-share-hospital-dsh)

Both forms compute `E3=round2(E2*badDebtRate)`, `E16=sum(D C3)`, `E14=E1+E3+E16+hospitalApplicable(E8+E9+E12)`, `E15=E14-E13`, and `S C2=E15`. SNF E1 is verified Part A PPS payable, including facility-specific PDPM, case mix, variable per diem, wage and applicable adjustments. Display an annual SNF sensitivity separately as `round2(base * snfPpsUpdateFactor * ((1-laborShare)+laborShare*snfWageIndex))` using optional user-entered prior unadjusted base and labor share. Never add that sensitivity to actual E1. Eligible bad debt excludes unverified write-offs. The example assumes no sequestration adjustments or settlement lines outside the modeled components. [42 CFR §413.89](https://www.ecfr.gov/current/title-42/section-413.89), [CMS SNF PDPM](https://www.cms.gov/medicare/payment/prospective-payment-systems/skilled-nursing-facility-snf/patient-driven-payment-model)

For G, `G L4=assets-liabilities-equity`, `G-3 L1=G-2 C1-G-2 C2`, `G-3 L2=sum(A C4)`, `G-3 L4=L1-L2+L3`. This uses the pre-Medicare-adjustment ledger basis and assumes all fixture operating expenses are mapped.

State crosswalk maps days from S-3 Medicaid or a state eligible-units workpaper, covered ancillary charges from payer extracts, routine costs and offsets from approved workpapers, UPL aggregates and ownership class from the state model. The sample program label `CA-DEMO` uses synthetic state workpapers, benchmark and proposal. `L12=round2(L3*C CCR)`. Hospital `L9=max(0,L12+L14-L4-L15+L5)` with inputs already filtered for the applicable third-party payer methodology. L5 is already net. Current federal rule generally limits the Medicaid cohort to Medicaid primary, with a statutory exception for qualifying hospitals. Use the state and federal eligibility workpapers before applying the formula. Both forms use `L10=max(0,L6*uplCapFactor-L7)` and `L11=round2(min(L8,L10)*fmap)`, illustrating a UPL proposal's share of financial participation. UPL applies to a service/ownership group in aggregate and DSH uses a separate hospital-specific limit. L9 does not cap L11. Full state UPL/DSH allowances require the applicable approved methodology, payments, audits and allotment. [42 CFR §§447.272, 447.295 and 447.299](https://www.ecfr.gov/current/title-42/part-447/subpart-C)

## Data imports and interactivity

- **AAI.** Parse the sample UTF-8 header `ccn,account,department,description,expense_type,debit,credit`. Filter by CCN, require nonnegative decimals with at most two fractional digits and unique `(ccn,account,department)`. Map `ADM,ROUT,ANC` to the active form's A&G, routine and ancillary lines. Map `salary,other` to A C2/C3. Sum debit minus credit per destination. Preview row-level mappings, ignored providers, errors, unmapped values, per-center deltas and control total. Apply replaces the full mapped input bucket within the selected report, with explicit confirmation and undo. Identical reimport is idempotent. Persist mapping locally by form and CCN.
- **PS&R.** Import the fixture summary format `ccn,fyb,fye,report_id,component,metric,amount`. Match the active report period and provider; report ID is retained as provenance. Require one row per component/metric within a single selected report ID. Hospital expects component `HOSP`, SNF expects `SNF`. Map `medicare_days` to S-3/I/1/3, `part_b_ancillary_charges` to D ancillary C1, and `interim_payments` to E L13. Show current report, import, variance = import minus current. Display unmatched rows and require selection before applying selected values atomically. Keep payment entitlement, paid amounts and billed charges distinct. This normalized fixture is fed by a version-specific PS&R extract mapper in an expanded adapter. [CMS PS&R](https://security.cms.gov/pia/provider-statistical-and-reimbursement-system)
- **Worksheet UI.** Clicking a formula reveals dependencies and amount/rate provenance. Keyboard navigation, paste and edit are available on inputs; paste is all-or-nothing. Recalculate A then B then C/D then E/S, with G and Medicaid depending on their own upstream cells. Show last reconciled import, adjustment reason and unresolved cells. Edits and rule changes run the same pipeline and return one undoable transaction.
- **Auditor and readiness.** Compare parallel branches of the same report by cell and show settlement impact. Pre-filing checklist includes period and applicable form/version, certification, current required exhibits, supporting PS&R/GL workpapers, independent file validation and recorded MAC receipt. Display findings by severity, address and remediation. Level I blocks the local readiness indicator, Level II allows acknowledgment with reason. Separately show an unavailable filing package when there is no verified vendor/CMS adapter or the form is obsolete. Native submission requires approved electronic files and authenticated filing through MCReF or the relevant vendor workflow. [HFS SaFE](https://safe.hfssoft.com/Support/whysendfiles.aspx), [CMS electronic exhibits](https://www.cms.gov/medicare/audits-compliance/part-a-cost-report/electronic-cost-report-exhibit-templates)

## Fixture smoke tests

| Check | Hospital | SNF |
| --- | ---: | ---: |
| A pre-adjustment total | 4000000 | 1700000 |
| A adjusted / B allocated total | 3950000 | 1690000 |
| B routine / ancillary | 2470000 / 1480000 | 1412000 / 278000 |
| C ratio | 0.493333 | 0.463333 |
| D payable | 295999.80 | 55599.96 |
| E net settlement | 175168.48 | 15999.96 |
| AAI import | zero deltas | zero deltas |
| PS&R charges/payments delta before apply | +10000 / +5000 | 0 / 0 |

Hospital ships with unconfirmed certification on S, and an unbalanced G. Set S/I L1 C1 to true after confirming supporting documentation and set G L3 to 13000000 to clear the two local edits. Header and S-2 period already agree. For a valid audit exercise add 20000 to hospital A ancillary C3; B ancillary becomes 1500000, CCR becomes 0.5 and D/E payable increases by 4000.20 with unchanged PS&R inputs.
