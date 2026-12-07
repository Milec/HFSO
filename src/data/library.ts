// Regulatory library — docs/REGULATIONS_AND_UPDATES.md "Sources and applicability".

export interface LibraryEntry {
  id: string
  title: string
  authority: string
  summary: string
  url: string
  links: { label: string; url: string }[]
  worksheets: string[]
  tags: string[]
  kind: 'regulation' | 'manual' | 'transmittal' | 'final-rule' | 'state'
}

export const LIBRARY: LibraryEntry[] = [
  {
    id: 'PART413', kind: 'regulation', title: '42 CFR Part 413 — Reasonable cost reimbursement',
    authority: 'Code of Federal Regulations',
    summary: 'Reasonable costs, adequate records and cost reports (§§413.9, 413.20, 413.24), allocation (§413.53) and Medicare bad debts (§413.89). Common eligible bad-debt reimbursement rate is 65% for both modeled provider classes and periods; verify provider category, recoveries and eligibility before applying it.',
    url: 'https://www.ecfr.gov/current/title-42/part-413', links: [],
    worksheets: ['S', 'A', 'A-8', 'B', 'B-1', 'D', 'E'], tags: ['bad debt', 'cost principles', 'certification', 'allocation', '413.89', '413.24'],
  },
  {
    id: 'PRM1', kind: 'manual', title: 'Provider Reimbursement Manual Part 1 (CMS Pub. 15-1)',
    authority: 'CMS', summary: 'Cost principles, offsets, allocation and supporting records.',
    url: 'https://www.cms.gov/regulations-and-guidance/guidance/manuals/paper-based-manuals-items/cms021929', links: [],
    worksheets: ['A', 'A-8', 'B'], tags: ['PRM 15-1', 'offsets', 'records'],
  },
  {
    id: 'PRM2', kind: 'manual', title: 'Provider Reimbursement Manual Part 2 (CMS Pub. 15-2)',
    authority: 'CMS', summary: 'Form instructions, official electronic reporting tables and acceptance edits (Chapter 40 §4095 Table 6 for CMS-2552-10).',
    url: 'https://www.cms.gov/regulations-and-guidance/guidance/manuals/paper-based-manuals-items/cms021935', links: [],
    worksheets: ['S', 'S-2', 'E'], tags: ['PRM 15-2', 'acceptance edits', 'ECR', 'Table 6'],
  },
  {
    id: 'H20', kind: 'transmittal', title: 'Chapter 40 (CMS-2552-10) Transmittals 18–21',
    authority: 'CMS PRM-2 Chapter 40',
    summary: 'Historical Chapter 40 revisions: T18 Dec 2022, T19 Mar 24 2023, T20 Apr 21 2023, T21 Jul 28 2023. T20 updates S-2 identification for Rural Emergency Hospitals (provider type 12) for FYB on or after January 1, 2023. Check later revisions (e.g. T25) before real filing.',
    url: 'https://www.cms.gov/files/document/r20p240i.pdf',
    links: [
      { label: 'T18', url: 'https://www.cms.gov/files/document/r18p240i.pdf' },
      { label: 'T19', url: 'https://www.cms.gov/files/document/r19p240i.pdf' },
      { label: 'T21', url: 'https://www.cms.gov/files/document/r21p240i.pdf' },
      { label: 'T25', url: 'https://www.cms.gov/files/document/r25p240i.pdf' },
    ],
    worksheets: ['S-2', 'S-3', 'A', 'A-6', 'A-8', 'B', 'C', 'D', 'G', 'G-2', 'G-3'], tags: ['hospital', 'REH', 'Table 6', '§4016', '§4018', '§4020', '§4023'],
  },
  {
    id: 'S6', kind: 'transmittal', title: 'Chapter 41 (CMS-2540-10) SNF instructions — T6 / T11',
    authority: 'CMS PRM-2 Chapter 41',
    summary: 'Historical SNF instructions and electronic edits. Chapter 41 T11 sunsets the 2540-10 form set.',
    url: 'https://www.cms.gov/Regulations-and-Guidance/Guidance/Transmittals/Downloads/R6P241.pdf',
    links: [{ label: 'T11', url: 'https://www.cms.gov/medicare/regulations-guidance/transmittals/2025-transmittals/r11p241i' }],
    worksheets: ['S-2', 'S-3', 'A', 'A-6', 'A-8', 'B', 'C', 'D', 'G'], tags: ['SNF', '§4123', 'sunset'],
  },
  {
    id: 'S49', kind: 'transmittal', title: 'Chapter 49 (CMS-2540-24) SNF cost report',
    authority: 'CMS PRM-2 Chapter 49',
    summary: 'CMS-2540-24 applies to SNF cost reporting periods ending on or after September 30, 2025. The filing gate is independent of the selected rule pack.',
    url: 'https://www.cms.gov/files/document/r1p249i.pdf', links: [],
    worksheets: ['S', 'S-2', 'E'], tags: ['SNF', 'filing gate', 'CMS-2540-24'],
  },
  {
    id: 'IP25', kind: 'final-rule', title: 'FY 2025 IPPS Final Rule (CMS-1808-F)',
    authority: 'CMS / Federal Register',
    summary: 'FY-specific IPPS data including Table 18 uncompensated care shares. Payment data uses discharge dates with October 1 boundaries.',
    url: 'https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/fy-2025-ipps-final-rule-home-page', links: [],
    worksheets: ['E'], tags: ['IPPS', 'UC', 'Table 18', 'FY2025'],
  },
  {
    id: 'IP26', kind: 'final-rule', title: 'FY 2026 IPPS Final Rule (CMS-1833-F)',
    authority: 'CMS / Federal Register',
    summary: 'FY 2026 IPPS final rule with corrections and refreshed uncompensated care inputs.',
    url: 'https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/fy-2026-ipps-final-rule-home-page', links: [],
    worksheets: ['E'], tags: ['IPPS', 'UC', 'FY2026'],
  },
  {
    id: 'PPS', kind: 'regulation', title: '42 CFR §§412.105–412.106 — IME and Medicare DSH',
    authority: 'Code of Federal Regulations',
    summary: 'Operating IME (§412.105) and Medicare DSH (§412.106). Modeled periods use the 1.35 operating IME multiplier and a 25% traditional DSH share.',
    url: 'https://www.ecfr.gov/current/title-42/part-412/subpart-G',
    links: [{ label: 'CMS DSH', url: 'https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/disproportionate-share-hospital-dsh' }],
    worksheets: ['E'], tags: ['IME', 'DSH', 'SSI', '412.105', '412.106'],
  },
  {
    id: 'SN25', kind: 'final-rule', title: 'FY 2025 SNF PPS Final Rule (CMS-1802-F)',
    authority: 'CMS', summary: 'Annual headline SNF PPS base rate update of 4.2%. Load PDPM case-mix, wage index and ICD-10 mapping tables for a claims-based estimator.',
    url: 'https://www.cms.gov/newsroom/fact-sheets/fiscal-year-2025-skilled-nursing-facility-prospective-payment-system-final-rule-cms-1802-f', links: [],
    worksheets: ['E'], tags: ['SNF', 'PDPM', 'FY2025'],
  },
  {
    id: 'SN26', kind: 'final-rule', title: 'FY 2026 SNF PPS Final Rule (CMS-1827-F)',
    authority: 'CMS', summary: 'Annual headline SNF PPS base rate update of 3.2%.',
    url: 'https://www.cms.gov/newsroom/fact-sheets/fy-2026-skilled-nursing-facility-snf-prospective-payment-system-final-rule-cms-1827-f', links: [],
    worksheets: ['E'], tags: ['SNF', 'PDPM', 'FY2026'],
  },
  {
    id: 'MD', kind: 'state', title: '42 CFR Part 447 — Medicaid UPL and DSH',
    authority: 'Code of Federal Regulations / Federal Register',
    summary: 'Inpatient UPL §447.272, outpatient UPL §447.321, hospital-specific DSH §447.295, reporting §447.299, audits §455.304. The DSH third-party rule applies beginning October 1, 2021 with a statutory exception. The FY2026 pack flags review of this rule.',
    url: 'https://www.ecfr.gov/current/title-42/part-447',
    links: [
      { label: 'DSH third-party final rule', url: 'https://www.federalregister.gov/d/2024-03542' },
      { label: 'FY 2026 FMAP notice', url: 'https://www.federalregister.gov/d/2024-27910' },
    ],
    worksheets: ['MEDICAID'], tags: ['Medicaid', 'UPL', 'DSH', 'FMAP', '447.272', '447.299'],
  },
]

export const APPROVED_SOURCE_IDS = new Set([
  'PART413', 'PRM1', 'PRM2', 'H18', 'H19', 'H20', 'H21', 'T25', 'S6', 'S11', 'S49', 'IP25', 'IP26', 'PPS', 'SN25', 'SN26', 'MD',
])
