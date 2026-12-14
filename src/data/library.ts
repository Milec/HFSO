// Regulatory library — official CMS regulations, PRM manuals, transmittals, and FY 2025–2027 Final Rules.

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
    summary: 'Reasonable costs, adequate records and cost reports (§§413.9, 413.20, 413.24), cost allocation (§413.53), officer certification (§413.24(f)(4)(iv)), and Medicare bad debts (§413.89 — 65% reimbursement rate for eligible acute hospital and SNF bad debts).',
    url: 'https://www.ecfr.gov/current/title-42/part-413', links: [],
    worksheets: ['S', 'A', 'A-8', 'B', 'B-1', 'D', 'E'], tags: ['bad debt', 'cost principles', 'certification', 'allocation', '413.89', '413.24'],
  },
  {
    id: 'PRM1', kind: 'manual', title: 'Provider Reimbursement Manual Part 1 (CMS Pub. 15-1)',
    authority: 'CMS', summary: 'Cost principles, related-organization rules (Ch. 10), offsets, cost allocation, and supporting records.',
    url: 'https://www.cms.gov/regulations-and-guidance/guidance/manuals/paper-based-manuals-items/cms021929', links: [],
    worksheets: ['A', 'A-8', 'A-8-1', 'B'], tags: ['PRM 15-1', 'offsets', 'related organizations', 'records'],
  },
  {
    id: 'PRM2', kind: 'manual', title: 'Provider Reimbursement Manual Part 2 (CMS Pub. 15-2)',
    authority: 'CMS', summary: 'Cost report form instructions, official electronic reporting specifications, and Table 6 Level I / Level II acceptance edits (Chapter 40 §4095 for CMS-2552-10).',
    url: 'https://www.cms.gov/regulations-and-guidance/guidance/manuals/paper-based-manuals-items/cms021935', links: [],
    worksheets: ['S', 'S-2', 'A', 'A-6', 'A-8', 'B', 'B-1', 'C', 'D', 'E', 'G'], tags: ['PRM 15-2', 'acceptance edits', 'ECR', 'Table 6', '4095'],
  },
  {
    id: 'H20', kind: 'transmittal', title: 'Chapter 40 (CMS-2552-10) Transmittals 18–21',
    authority: 'CMS PRM-2 Chapter 40',
    summary: 'Hospital cost report revisions: T18 (Dec 2022), T19 (Mar 2023), T20 (Apr 2023 — S-2 identification for Rural Emergency Hospitals, provider type 12, effective FYB ≥ 2023-01-01), and T21 (Jul 2023).',
    url: 'https://www.cms.gov/files/document/r20p240i.pdf',
    links: [
      { label: 'T18', url: 'https://www.cms.gov/files/document/r18p240i.pdf' },
      { label: 'T19', url: 'https://www.cms.gov/files/document/r19p240i.pdf' },
      { label: 'T21', url: 'https://www.cms.gov/files/document/r21p240i.pdf' },
    ],
    worksheets: ['S-2', 'S-3', 'A', 'A-6', 'A-8', 'B', 'C', 'D', 'G', 'G-2', 'G-3'], tags: ['hospital', 'REH', 'Table 6', '§4016', '§4018', '§4020', '§4023'],
  },
  {
    id: 'T25', kind: 'transmittal', title: 'Chapter 40 (CMS-2552-10) Transmittal 25',
    authority: 'CMS PRM-2 Chapter 40',
    summary: 'Issued February 27, 2026 (effective for cost reporting periods ending on or after December 31, 2025). Adds Worksheet S-12 for median Medicare Advantage payer-specific negotiated charges and updates Worksheet S certification and Table 6 edits.',
    url: 'https://www.cms.gov/files/document/r25p240i.pdf', links: [],
    worksheets: ['S', 'S-2', 'S-12', 'E'], tags: ['hospital', 'Transmittal 25', 'S-12', 'MAO', 'Table 6'],
  },
  {
    id: 'T26', kind: 'transmittal', title: 'Chapter 40 (CMS-2552-10) Transmittal 26',
    authority: 'CMS PRM-2 Chapter 40',
    summary: 'Issued June 30, 2026 (effective for cost reporting periods ending on or after June 30, 2026). Adds S-2 Part I line 124.01 (edit 16500S trigger for S-12) and updates S-3 Part II wage and low-volume instructions.',
    url: 'https://www.cms.gov/files/document/r26p240i.pdf', links: [],
    worksheets: ['S-2', 'S-3', 'S-12'], tags: ['hospital', 'Transmittal 26', '16500S', 'S-12', 'Table 6'],
  },
  {
    id: 'S6', kind: 'transmittal', title: 'Chapter 41 (CMS-2540-10) SNF instructions — T6 / T11',
    authority: 'CMS PRM-2 Chapter 41',
    summary: 'SNF CMS-2540-10 instructions and electronic edits. Chapter 41 Transmittal 11 sunsets Form CMS-2540-10.',
    url: 'https://www.cms.gov/Regulations-and-Guidance/Guidance/Transmittals/Downloads/R6P241.pdf',
    links: [{ label: 'T11', url: 'https://www.cms.gov/medicare/regulations-guidance/transmittals/2025-transmittals/r11p241i' }],
    worksheets: ['S-2', 'S-3', 'A', 'A-6', 'A-8', 'B', 'C', 'D', 'G'], tags: ['SNF', '§4123', 'sunset'],
  },
  {
    id: 'S49', kind: 'transmittal', title: 'Chapter 49 (CMS-2540-24) SNF cost report',
    authority: 'CMS PRM-2 Chapter 49',
    summary: 'CMS-2540-24 applies to SNF cost reporting periods ending on or after September 30, 2025. The filing gate applies independently of the selected fiscal-year rule pack.',
    url: 'https://www.cms.gov/files/document/r1p249i.pdf', links: [],
    worksheets: ['S', 'S-2', 'E'], tags: ['SNF', 'filing gate', 'CMS-2540-24'],
  },
  {
    id: 'PPS', kind: 'regulation', title: '42 CFR §§412.105–412.106 — IME and Medicare DSH',
    authority: 'Code of Federal Regulations',
    summary: 'Operating IME (§412.105, 1.35 multiplier) and Medicare DSH (§412.106, 25% empirically justified DSH plus 75% uncompensated care pool under §1886(r)). Medicare sequestration of 2% applies under 2 USC §901a (Worksheet E Part A L71.01).',
    url: 'https://www.ecfr.gov/current/title-42/part-412/subpart-G',
    links: [{ label: 'CMS DSH', url: 'https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/disproportionate-share-hospital-dsh' }],
    worksheets: ['E'], tags: ['IME', 'DSH', 'SSI', 'sequestration', '412.105', '412.106'],
  },
  {
    id: 'IP25', kind: 'final-rule', title: 'FY 2025 IPPS Final Rule (CMS-1808-F)',
    authority: 'CMS / Federal Register (2024-17021)',
    summary: 'Effective October 1, 2024 – September 30, 2025. Finalized Factor 1 = $10,509,750,000, Factor 2 = 0.5429 (national UC pool $5,705,743,275), and 3-year FY 2019–2021 S-10 average for Table 18 Factor 3.',
    url: 'https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/fy-2025-ipps-final-rule-home-page',
    links: [{ label: 'FR 2024-17021', url: 'https://www.federalregister.gov/d/2024-17021' }],
    worksheets: ['E'], tags: ['IPPS', 'UC', 'Table 18', 'FY2025', 'CMS-1808-F'],
  },
  {
    id: 'IP26', kind: 'final-rule', title: 'FY 2026 IPPS Final Rule (CMS-1833-F)',
    authority: 'CMS / Federal Register (2025-14681)',
    summary: 'Effective October 1, 2025 – September 30, 2026. Finalized Factor 1 = $12,412,500,000, Factor 2 = 0.6214 (national UC pool $7,713,127,500), and 3-year FY 2020–2022 S-10 average for Table 18 Factor 3.',
    url: 'https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/fy-2026-ipps-final-rule-home-page',
    links: [{ label: 'FR 2025-14681', url: 'https://www.federalregister.gov/d/2025-14681' }],
    worksheets: ['E'], tags: ['IPPS', 'UC', 'Table 18', 'FY2026', 'CMS-1833-F'],
  },
  {
    id: 'IP27', kind: 'final-rule', title: 'FY 2027 IPPS Final Rule (CMS-1849-F)',
    authority: 'CMS / Federal Register (2026-15833)',
    summary: 'Effective October 1, 2026 – September 30, 2027. Finalized Factor 1 = $11,825,250,000, Factor 2 = 0.6714 (national UC pool $7,939,472,850), and 3-year FY 2021–2023 S-10 average for Table 18 Factor 3.',
    url: 'https://www.cms.gov/medicare/payment/prospective-payment-systems/acute-inpatient-pps/fy-2027-ipps-final-rule-home-page',
    links: [{ label: 'FR 2026-15833', url: 'https://www.federalregister.gov/d/2026-15833' }],
    worksheets: ['E'], tags: ['IPPS', 'UC', 'Table 18', 'FY2027', 'CMS-1849-F'],
  },
  {
    id: 'SN25', kind: 'final-rule', title: 'FY 2025 SNF PPS Final Rule (CMS-1802-F)',
    authority: 'CMS / Federal Register (2024-16907)',
    summary: 'Effective October 1, 2024. Net SNF PPS payment update of +4.2% (3.0% 2022-based market basket + 1.7% forecast error − 0.5% productivity) and 72.0% labor-related share.',
    url: 'https://www.cms.gov/newsroom/fact-sheets/fiscal-year-2025-skilled-nursing-facility-prospective-payment-system-final-rule-cms-1802-f',
    links: [{ label: 'FR 2024-16907', url: 'https://www.federalregister.gov/d/2024-16907' }],
    worksheets: ['E'], tags: ['SNF', 'PDPM', 'FY2025', 'CMS-1802-F'],
  },
  {
    id: 'SN26', kind: 'final-rule', title: 'FY 2026 SNF PPS Final Rule (CMS-1827-F)',
    authority: 'CMS / Federal Register (2025-14679)',
    summary: 'Effective October 1, 2025. Net SNF PPS payment update of +3.2% (3.3% market basket + 0.6% forecast error − 0.7% productivity) and 71.9% labor-related share.',
    url: 'https://www.cms.gov/newsroom/fact-sheets/fy-2026-skilled-nursing-facility-snf-prospective-payment-system-final-rule-cms-1827-f',
    links: [{ label: 'FR 2025-14679', url: 'https://www.federalregister.gov/d/2025-14679' }],
    worksheets: ['E'], tags: ['SNF', 'PDPM', 'FY2026', 'CMS-1827-F'],
  },
  {
    id: 'SN27', kind: 'final-rule', title: 'FY 2027 SNF PPS Final Rule (CMS-1843-F)',
    authority: 'CMS / Federal Register (2026-15562)',
    summary: 'Effective October 1, 2026. Net SNF PPS payment update of +2.4% (3.3% market basket − 0.9% productivity) and 72.0% labor-related share.',
    url: 'https://www.federalregister.gov/d/2026-15562',
    links: [{ label: 'CMS SNF PPS', url: 'https://www.cms.gov/medicare/payment/prospective-payment-systems/skilled-nursing-facility-snf' }],
    worksheets: ['E'], tags: ['SNF', 'PDPM', 'FY2027', 'CMS-1843-F'],
  },
  {
    id: 'MD', kind: 'state', title: '42 CFR Part 447 — Medicaid UPL and DSH',
    authority: 'Code of Federal Regulations / Federal Register',
    summary: 'Inpatient UPL §447.272, outpatient UPL §447.321, hospital-specific DSH §447.295, reporting §447.299, audits §455.304. The DSH third-party payer final rule (FR 2024-03542) applies for periods beginning October 1, 2021 with the statutory 97th-percentile exception.',
    url: 'https://www.ecfr.gov/current/title-42/part-447',
    links: [
      { label: 'DSH third-party final rule', url: 'https://www.federalregister.gov/d/2024-03542' },
      { label: 'FY 2026 FMAP notice', url: 'https://www.federalregister.gov/d/2024-27910' },
    ],
    worksheets: ['MEDICAID'], tags: ['Medicaid', 'UPL', 'DSH', 'FMAP', '447.272', '447.299'],
  },
]

export const APPROVED_SOURCE_IDS = new Set([
  'PART413', 'PRM1', 'PRM2', 'H18', 'H19', 'H20', 'H21', 'T25', 'T26', 'S6', 'S11', 'S49',
  'IP25', 'IP26', 'IP27', 'PPS', 'SN25', 'SN26', 'SN27', 'MD',
])
