// Prototype form catalog — docs/FEATURES_SPEC.md "Cell catalog and calculation order".
import { k, pad, parseKey } from './address'
import type { Address, Form, Kind, Role } from './types'

export type Unit = 'money' | 'ratio' | 'ccr' | 'count' | 'text' | 'date' | 'bool' | 'line'

export interface CellDef {
  key: string
  kind: Kind
  role: Role
  label: string
  unit: Unit
  /** Required for settlement / downstream calculation (missing → null + HFSO-1310E). */
  required?: boolean
}

export interface SheetDef {
  id: string
  part: string
  title: string
  group: 'Statistics & Certification' | 'Trial Balance' | 'Cost Allocation' | 'Settlement' | 'Financial Statements' | 'Medicaid'
  rows: { line: string; label: string }[]
  cols: { col: string; label: string }[]
  dynamic?: boolean
  description: string
  regRefs: string[]
}

export interface FormProfile {
  form: Form
  isHospital: boolean
  label: string
  centers: { line: string; code: 'ADM' | 'ROUT' | 'ANC'; label: string }[]
  agLine: string
  routineLine: string
  ancillaryLine: string
  cPart: string
  ePart: string
}

export function profileOf(form: Form): FormProfile {
  const hospital = form === 'CMS-2552-10'
  const anc = hospital ? pad(60) : pad(44)
  return {
    form,
    isHospital: hospital,
    label: hospital ? 'Hospital CMS-2552-10' : 'SNF CMS-2540-10',
    centers: [
      { line: pad(5), code: 'ADM', label: 'Administrative and general' },
      { line: pad(30), code: 'ROUT', label: 'Routine inpatient' },
      { line: anc, code: 'ANC', label: 'Ancillary services' },
    ],
    agLine: pad(5),
    routineLine: pad(30),
    ancillaryLine: anc,
    cPart: hospital ? 'I' : '0',
    ePart: hospital ? 'A' : 'II',
  }
}

const E_LINES: { line: number; label: string; role: Role; unit: Unit; hospitalOnly?: boolean; required?: boolean }[] = [
  { line: 1, label: 'PPS payment entitlement before add-ons', role: 'input', unit: 'money', required: true },
  { line: 2, label: 'Eligible net bad debt after recoveries', role: 'input', unit: 'money', required: true },
  { line: 3, label: 'Reimbursable bad debt', role: 'derived', unit: 'money' },
  { line: 4, label: 'SSI fraction', role: 'input', unit: 'ratio', hospitalOnly: true, required: true },
  { line: 5, label: 'Eligible Medicaid non-Medicare days', role: 'input', unit: 'count', hospitalOnly: true, required: true },
  { line: 6, label: 'DSH patient percentage (diagnostic)', role: 'derived', unit: 'ratio', hospitalOnly: true },
  { line: 7, label: 'Approved legacy DSH adjustment fraction', role: 'input', unit: 'ratio', hospitalOnly: true, required: true },
  { line: 8, label: 'Traditional DSH', role: 'derived', unit: 'money', hospitalOnly: true },
  { line: 9, label: 'Uncompensated care DSH', role: 'derived', unit: 'money', hospitalOnly: true },
  { line: 10, label: 'Resident FTEs (approved capped/weighted)', role: 'input', unit: 'count', hospitalOnly: true, required: true },
  { line: 11, label: 'Available beds for IME', role: 'input', unit: 'count', hospitalOnly: true, required: true },
  { line: 12, label: 'Operating IME', role: 'derived', unit: 'money', hospitalOnly: true },
  { line: 13, label: 'Interim payments', role: 'input', unit: 'money', required: true },
  { line: 14, label: 'Included gross payable', role: 'derived', unit: 'money' },
  { line: 15, label: 'Balance due provider / (program)', role: 'derived', unit: 'money' },
  { line: 16, label: 'Payable ancillary (from D)', role: 'derived', unit: 'money' },
  { line: 17, label: 'Documented UC share (Factor 3)', role: 'input', unit: 'ratio', hospitalOnly: true, required: true },
]

const MCD_LINES: { line: number; label: string; role: Role; unit: Unit; kind?: Kind; hospitalOnly?: boolean }[] = [
  { line: 1, label: 'State program label', role: 'input', unit: 'text', kind: 'text' },
  { line: 2, label: 'Medicaid eligible units', role: 'input', unit: 'count' },
  { line: 3, label: 'Medicaid ancillary charges', role: 'input', unit: 'money' },
  { line: 4, label: 'Primary Medicaid payment offsets', role: 'input', unit: 'money' },
  { line: 5, label: 'Uninsured eligible hospital cost (net)', role: 'input', unit: 'money', hospitalOnly: true },
  { line: 6, label: 'Aggregate class UPL benchmark', role: 'input', unit: 'money' },
  { line: 7, label: 'Aggregate class applicable payments', role: 'input', unit: 'money' },
  { line: 8, label: 'Proposed supplemental payment', role: 'input', unit: 'money' },
  { line: 9, label: 'DSH limit illustration', role: 'derived', unit: 'money', hospitalOnly: true },
  { line: 10, label: 'UPL headroom', role: 'derived', unit: 'money' },
  { line: 11, label: 'Illustrative federal share', role: 'derived', unit: 'money' },
  { line: 12, label: 'Medicaid ancillary cost', role: 'derived', unit: 'money' },
  { line: 13, label: 'Source label (reviewed payer workpaper)', role: 'input', unit: 'text', kind: 'text' },
  { line: 14, label: 'Medicaid routine cost (state workpaper)', role: 'input', unit: 'money' },
  { line: 15, label: 'Other-payer offset on included Medicaid services', role: 'input', unit: 'money', hospitalOnly: true },
]

export interface Catalog {
  profile: FormProfile
  sheets: SheetDef[]
  cells: Map<string, CellDef>
}

const cache = new Map<Form, Catalog>()

export function catalogFor(form: Form): Catalog {
  const hit = cache.get(form)
  if (hit) return hit
  const p = profileOf(form)
  const H = p.isHospital
  const cells = new Map<string, CellDef>()
  const add = (sheet: string, part: string, line: number | string, col: number | string, d: Omit<CellDef, 'key'>) => {
    const key = k(sheet, part, line, col)
    cells.set(key, { key, ...d })
  }
  const sheets: SheetDef[] = []

  // S
  add('S', 'I', 1, 1, { kind: 'boolean', role: 'input', label: 'Certification confirmed', unit: 'bool' })
  add('S', 'I', 1, 2, { kind: 'decimal', role: 'derived', label: 'Net settlement', unit: 'money' })
  sheets.push({
    id: 'S', part: 'I', title: 'Certification & Settlement Summary', group: 'Statistics & Certification',
    rows: [{ line: pad(1), label: 'Certification / settlement' }],
    cols: [{ col: pad(1), label: 'Certified' }, { col: pad(2), label: 'Net settlement' }],
    description: 'Certification by officer or administrator; settlement summary carried from Worksheet E.',
    regRefs: ['PART413', 'PRM2'],
  })
  // S-2
  const s2: [number, number, Kind, string, Unit][] = [
    [3, 1, 'text', 'Provider name', 'text'], [3, 2, 'text', 'CCN', 'text'], [3, 3, 'text', 'CBSA', 'text'],
    [3, 4, 'text', 'Provider type', 'text'], [3, 5, 'date', 'Certification date', 'date'],
    [3, 7, 'text', 'Medicare payment mechanism (P/T/O/N)', 'text'],
    [20, 1, 'date', 'Fiscal year begin (FYB)', 'date'], [20, 2, 'date', 'Fiscal year end (FYE)', 'date'],
  ]
  for (const [l, c, kind, label, unit] of s2) add('S-2', 'I', l, c, { kind, role: 'input', label, unit })
  sheets.push({
    id: 'S-2', part: 'I', title: 'Provider Identification', group: 'Statistics & Certification',
    rows: [{ line: pad(3), label: 'Provider identity' }, { line: pad(20), label: 'Cost reporting period' }],
    cols: [
      { col: pad(1), label: 'Name / FYB' }, { col: pad(2), label: 'CCN / FYE' }, { col: pad(3), label: 'CBSA' },
      { col: pad(4), label: 'Type' }, { col: pad(5), label: 'Cert. date' }, { col: pad(7), label: 'Payment' },
    ],
    description: 'Identification and period. L3 C1/C2 and L20 C1/C2 alias the file header and must stay synchronized.',
    regRefs: ['H20', 'PRM2'],
  })
  // S-3
  const s3 = ['Staffed beds', 'All inpatient days', 'Medicare days', 'Medicaid days', 'Discharges']
  s3.forEach((label, i) => add('S-3', 'I', 1, i + 1, { kind: 'decimal', role: 'input', label, unit: 'count', required: i === 1 }))
  sheets.push({
    id: 'S-3', part: 'I', title: 'Statistical Data', group: 'Statistics & Certification',
    rows: [{ line: pad(1), label: H ? 'Hospital adults & pediatrics' : 'SNF total' }],
    cols: s3.map((label, i) => ({ col: pad(i + 1), label })),
    description: 'Beds, days and discharges. Medicare days reconcile to PS&R.',
    regRefs: ['H20', 'S6'],
  })
  // A
  const aCols: [string, Role, Unit][] = [
    ['Cost center', 'input', 'text'], ['Salaries', 'input', 'money'], ['Other', 'input', 'money'],
    ['Unadjusted expense', 'derived', 'money'], ['Net reclass (A-6)', 'derived', 'money'],
    ['Post-reclass expense', 'derived', 'money'], ['Net adjustment (A-8)', 'derived', 'money'],
    ['Adjusted expense', 'derived', 'money'],
  ]
  for (const c of p.centers) {
    aCols.forEach(([label, role, unit], i) =>
      add('A', '0', c.line, i + 1, { kind: i === 0 ? 'text' : 'decimal', role, label, unit, required: i === 1 || i === 2 }),
    )
  }
  sheets.push({
    id: 'A', part: '0', title: 'Trial Balance of Expenses', group: 'Trial Balance',
    rows: p.centers.map((c) => ({ line: c.line, label: c.label })),
    cols: aCols.map(([label], i) => ({ col: pad(i + 1), label })),
    description: 'Salary and other expense by cost center, linked through A-6 reclassifications and A-8 adjustments.',
    regRefs: ['PART413', 'PRM1', 'H20'],
  })
  sheets.push({
    id: 'A-6', part: '0', title: 'Reclassifications', group: 'Trial Balance', dynamic: true, rows: [],
    cols: [{ col: pad(1), label: 'From center' }, { col: pad(2), label: 'To center' }, { col: pad(3), label: 'Amount' }, { col: pad(4), label: 'Description' }],
    description: 'Paired transfers between cost centers. Net reclass across all centers is zero.',
    regRefs: ['H20', 'S6'],
  })
  sheets.push({
    id: 'A-8', part: '0', title: 'Adjustments to Expenses', group: 'Trial Balance', dynamic: true, rows: [],
    cols: [{ col: pad(1), label: 'Center' }, { col: pad(2), label: 'Signed adjustment' }, { col: pad(3), label: 'Basis / workpaper' }],
    description: 'Signed expense adjustments supported by schedules and workpapers.',
    regRefs: ['PART413', 'PRM1', 'H20'],
  })
  // B-1
  for (const c of p.centers.slice(1)) add('B-1', '0', c.line, 1, { kind: 'decimal', role: 'input', label: 'A&G statistic', unit: 'count' })
  sheets.push({
    id: 'B-1', part: '0', title: 'Allocation Statistics', group: 'Cost Allocation',
    rows: p.centers.slice(1).map((c) => ({ line: c.line, label: c.label })),
    cols: [{ col: pad(1), label: 'A&G statistic (service units)' }],
    description: 'Statistical basis for stepping down the A&G pool.',
    regRefs: ['PART413', 'H20', 'S6'],
  })
  // B
  for (const c of p.centers) {
    add('B', 'I', c.line, 1, { kind: 'decimal', role: 'derived', label: 'Adjusted direct', unit: 'money' })
    add('B', 'I', c.line, 2, { kind: 'decimal', role: 'derived', label: 'A&G transfer', unit: 'money' })
    add('B', 'I', c.line, 3, { kind: 'decimal', role: 'derived', label: 'Post-allocation cost', unit: 'money' })
  }
  sheets.push({
    id: 'B', part: 'I', title: 'Cost Allocation — Step-down', group: 'Cost Allocation',
    rows: p.centers.map((c) => ({ line: c.line, label: c.label })),
    cols: [{ col: pad(1), label: 'Adjusted direct' }, { col: pad(2), label: 'A&G transfer' }, { col: pad(3), label: 'Post-allocation' }],
    description: 'Ordered pools allocated to later centers; total post-allocation equals total adjusted expense.',
    regRefs: ['PART413', 'H20', 'S6'],
  })
  // C
  add('C', p.cPart, p.ancillaryLine, 1, { kind: 'decimal', role: 'derived', label: 'Eligible allocated cost', unit: 'money' })
  add('C', p.cPart, p.ancillaryLine, 2, { kind: 'decimal', role: 'input', label: 'Gross all-payer charges', unit: 'money', required: true })
  add('C', p.cPart, p.ancillaryLine, 3, { kind: 'decimal', role: 'derived', label: 'Cost-to-charge ratio', unit: 'ccr' })
  sheets.push({
    id: 'C', part: p.cPart, title: H ? 'Cost-to-Charge Ratios (Part I)' : 'Ancillary Cost-to-Charge Ratio', group: 'Cost Allocation',
    rows: [{ line: p.ancillaryLine, label: 'Ancillary services' }],
    cols: [{ col: pad(1), label: 'Allocated cost' }, { col: pad(2), label: 'Gross charges' }, { col: pad(3), label: 'CCR' }],
    description: 'Ratio of allocated ancillary cost to gross charges, rounded to six places.',
    regRefs: ['H20', 'S6'],
  })
  // D
  add('D', 'I', p.ancillaryLine, 1, { kind: 'decimal', role: 'input', label: 'PS&R Part B ancillary charges', unit: 'money', required: true })
  add('D', 'I', p.ancillaryLine, 2, { kind: 'decimal', role: 'derived', label: 'Apportioned cost', unit: 'money' })
  add('D', 'I', p.ancillaryLine, 3, { kind: 'decimal', role: 'derived', label: 'Payable', unit: 'money' })
  sheets.push({
    id: 'D', part: 'I', title: 'Apportionment', group: 'Settlement',
    rows: [{ line: p.ancillaryLine, label: 'Ancillary services' }],
    cols: [{ col: pad(1), label: 'Program charges' }, { col: pad(2), label: 'Apportioned cost' }, { col: pad(3), label: 'Payable' }],
    description: 'Program charges × CCR; payable is the lesser of cost and charges for the supported Part B category.',
    regRefs: ['PART413', 'H20', 'S6'],
  })
  // E
  const eRows: { line: string; label: string }[] = []
  for (const e of E_LINES) {
    if (e.hospitalOnly && !H) continue
    add('E', p.ePart, e.line, 1, { kind: 'decimal', role: e.role, label: e.label, unit: e.unit, required: e.required })
    eRows.push({ line: pad(e.line), label: e.label })
  }
  sheets.push({
    id: 'E', part: p.ePart, title: H ? 'Medicare Settlement — Part A PPS' : 'Medicare Settlement — Part I/II',
    group: 'Settlement', rows: eRows, cols: [{ col: pad(1), label: 'Amount' }],
    description: H
      ? 'PPS entitlement with bad debt, DSH, UC and IME add-ons, plus payable ancillary, less interim payments.'
      : 'Verified Part A PPS payable plus bad debt and payable ancillary, less interim payments. No hospital DSH/IME.',
    regRefs: H ? ['PPS', 'PART413', 'IP25', 'IP26'] : ['PART413', 'SN25', 'SN26', 'S49'],
  })
  // G family
  const gl: [number, string, Role][] = [[1, 'Total assets', 'input'], [2, 'Total liabilities', 'input'], [3, 'Fund balance / equity', 'input'], [4, 'Balance difference', 'derived']]
  for (const [l, label, role] of gl) add('G', '0', l, 1, { kind: 'decimal', role, label, unit: 'money' })
  sheets.push({
    id: 'G', part: '0', title: 'Balance Sheet', group: 'Financial Statements',
    rows: gl.map(([l, label]) => ({ line: pad(l), label })), cols: [{ col: pad(1), label: 'Amount' }],
    description: 'Assets less liabilities less equity must balance.', regRefs: ['H20', 'S6'],
  })
  add('G-2', '0', 1, 1, { kind: 'decimal', role: 'input', label: 'Gross patient revenue', unit: 'money' })
  add('G-2', '0', 1, 2, { kind: 'decimal', role: 'input', label: 'Contractual deductions', unit: 'money' })
  sheets.push({
    id: 'G-2', part: '0', title: 'Patient Revenues', group: 'Financial Statements',
    rows: [{ line: pad(1), label: 'Total patient revenue' }],
    cols: [{ col: pad(1), label: 'Gross revenue' }, { col: pad(2), label: 'Contractual deductions' }],
    description: 'Gross patient revenue and contractual allowances.', regRefs: ['H20', 'S6'],
  })
  const g3: [number, string, Role][] = [[1, 'Net patient revenue', 'derived'], [2, 'Operating expense', 'derived'], [3, 'Other net income', 'input'], [4, 'Net income', 'derived']]
  for (const [l, label, role] of g3) add('G-3', '0', l, 1, { kind: 'decimal', role, label, unit: 'money' })
  sheets.push({
    id: 'G-3', part: '0', title: 'Statement of Revenues & Expenses', group: 'Financial Statements',
    rows: g3.map(([l, label]) => ({ line: pad(l), label })), cols: [{ col: pad(1), label: 'Amount' }],
    description: 'Net income on the pre-Medicare-adjustment ledger basis.', regRefs: ['H20', 'S6'],
  })
  // Medicaid
  const mRows: { line: string; label: string }[] = []
  for (const m of MCD_LINES) {
    if (m.hospitalOnly && !H) continue
    add('MEDICAID', 'STATE', m.line, 1, { kind: m.kind ?? 'decimal', role: m.role, label: m.label, unit: m.unit })
    mRows.push({ line: pad(m.line), label: m.label })
  }
  sheets.push({
    id: 'MEDICAID', part: 'STATE', title: H ? 'Medicaid DSH / UPL Supplement' : 'Medicaid NF UPL Supplement', group: 'Medicaid',
    rows: mRows, cols: [{ col: pad(1), label: 'Value' }],
    description: 'State crosswalk demonstration: DSH limit illustration, UPL headroom and illustrative federal share.',
    regRefs: ['MD'],
  })

  const cat: Catalog = { profile: p, sheets, cells }
  cache.set(form, cat)
  return cat
}

/** Catalog lookup including the pattern rows of A-6 and A-8. Returns null for unknown addresses. */
export function lookupCell(form: Form, key: string): CellDef | null {
  const cat = catalogFor(form)
  const hit = cat.cells.get(key)
  if (hit) return hit
  const a = parseKey(key)
  if (a.part !== '0') return null
  if (a.sheet === 'A-6') {
    const map: Record<string, [Kind, string, Unit]> = {
      '001.00': ['text', 'From center', 'line'], '002.00': ['text', 'To center', 'line'],
      '003.00': ['decimal', 'Amount', 'money'], '004.00': ['text', 'Description', 'text'],
    }
    const m = map[a.col]
    return m ? { key, kind: m[0], role: 'input', label: m[1], unit: m[2] } : null
  }
  if (a.sheet === 'A-8') {
    const map: Record<string, [Kind, string, Unit]> = {
      '001.00': ['text', 'Center', 'line'], '002.00': ['decimal', 'Signed adjustment', 'money'], '003.00': ['text', 'Basis', 'text'],
    }
    const m = map[a.col]
    return m ? { key, kind: m[0], role: 'input', label: m[1], unit: m[2] } : null
  }
  return null
}

export function sheetOf(form: Form, sheet: string, part?: string): SheetDef | undefined {
  return catalogFor(form).sheets.find((s) => s.id === sheet && (part === undefined || s.part === part))
}

export function sheetKey(s: Pick<Address, 'sheet' | 'part'>): string {
  return `${s.sheet}/${s.part}`
}
