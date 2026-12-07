// AAI trial-balance and PS&R summary imports — docs/FEATURES_SPEC.md "Data imports and interactivity".
import { k, shortAddress } from './address'
import { lookupCell, profileOf } from './catalog'
import { canonical, D, dec, type Dec, sum, ZERO } from './decimal'
import { csvObjects } from './csv'
import { getValue, setCells } from './report'
import type { CostReport, Form } from './types'

// ------------------------------------------------------------------ AAI

export const AAI_HEADER = ['ccn', 'account', 'department', 'description', 'expense_type', 'debit', 'credit']

export interface AaiMapping {
  departments: Record<string, string>
  expenseTypes: Record<string, string>
}

export function defaultAaiMapping(form: Form): AaiMapping {
  const p = profileOf(form)
  return {
    departments: { ADM: p.agLine, ROUT: p.routineLine, ANC: p.ancillaryLine },
    expenseTypes: { salary: '002.00', other: '003.00' },
  }
}

const MONEY_RE = /^[0-9]+(\.[0-9]{1,2})?$/

export interface AaiRow {
  rowNo: number
  ccn: string
  account: string
  department: string
  description: string
  expenseType: string
  debit: string
  credit: string
  net: string | null
  status: 'mapped' | 'ignored' | 'error' | 'unmapped'
  target?: string
  message?: string
}

export interface AaiPreview {
  headerError: string | null
  rows: AaiRow[]
  ignoredProviders: { ccn: string; count: number }[]
  errors: string[]
  unmapped: string[]
  deltas: { key: string; label: string; current: string | null; imported: string; delta: string }[]
  control: { fileNet: string; mappedTotal: string; balanced: boolean }
  canApply: boolean
  identical: boolean
}

export function previewAai(text: string, report: CostReport, mapping: AaiMapping = defaultAaiMapping(report.header.form)): AaiPreview {
  const { rows: objs, headerError } = csvObjects(text, AAI_HEADER)
  const empty: AaiPreview = { headerError, rows: [], ignoredProviders: [], errors: [], unmapped: [], deltas: [], control: { fileNet: '0', mappedTotal: '0', balanced: true }, canApply: false, identical: false }
  if (headerError) return empty
  const p = profileOf(report.header.form)
  const ccn = report.header.ccn
  const rows: AaiRow[] = []
  const errors: string[] = []
  const unmapped = new Set<string>()
  const ignored = new Map<string, number>()
  const seen = new Set<string>()
  const totals = new Map<string, Dec>()
  let fileNet = ZERO
  objs.forEach((o, i) => {
    const r: AaiRow = {
      rowNo: i + 2, ccn: o.ccn, account: o.account, department: o.department, description: o.description,
      expenseType: o.expense_type, debit: o.debit, credit: o.credit, net: null, status: 'mapped',
    }
    rows.push(r)
    if (o.ccn !== ccn) {
      r.status = 'ignored'
      r.message = `Provider ${o.ccn} is not the active report CCN ${ccn}`
      ignored.set(o.ccn, (ignored.get(o.ccn) ?? 0) + 1)
      return
    }
    const fail = (m: string) => {
      r.status = 'error'
      r.message = m
      errors.push(`Row ${r.rowNo}: ${m}`)
    }
    if (!MONEY_RE.test(o.debit) || !MONEY_RE.test(o.credit)) return fail('Debit/credit must be nonnegative decimals with at most two fractional digits')
    const uk = `${o.ccn}|${o.account}|${o.department}`
    if (seen.has(uk)) return fail(`Duplicate (ccn, account, department) ${o.ccn}/${o.account}/${o.department}`)
    seen.add(uk)
    const net = new D(o.debit).minus(o.credit)
    r.net = canonical(net)
    fileNet = fileNet.plus(net)
    const line = mapping.departments[o.department]
    const col = mapping.expenseTypes[o.expense_type]
    if (!line || !col || !p.centers.some((c) => c.line === line)) {
      r.status = 'unmapped'
      if (!line) unmapped.add(`department "${o.department}"`)
      if (!col) unmapped.add(`expense_type "${o.expense_type}"`)
      r.message = 'No mapping for department or expense type'
      return
    }
    const target = k('A', '0', line, col)
    r.target = target
    totals.set(target, (totals.get(target) ?? ZERO).plus(net))
  })
  const deltas: AaiPreview['deltas'] = []
  for (const c of p.centers)
    for (const col of ['002.00', '003.00']) {
      const key = k('A', '0', c.line, col)
      const imported = totals.get(key) ?? ZERO
      const current = getValue(report, key)
      const cur = dec(current) ?? ZERO
      deltas.push({ key, label: `${c.label} — ${lookupCell(report.header.form, key)?.label ?? ''} (${shortAddress(key)})`, current, imported: canonical(imported), delta: canonical(imported.minus(cur)) })
    }
  const mappedTotal = sum([...totals.values()])
  const balanced = unmapped.size === 0 && mappedTotal.eq(fileNet)
  return {
    headerError, rows, errors, unmapped: [...unmapped],
    ignoredProviders: [...ignored].map(([c, count]) => ({ ccn: c, count })),
    deltas, control: { fileNet: canonical(fileNet), mappedTotal: canonical(mappedTotal), balanced },
    canApply: errors.length === 0 && unmapped.size === 0 && totals.size > 0,
    identical: deltas.every((d) => d.current !== null && new D(d.delta).isZero()),
  }
}

/** Replace the full mapped input bucket (A C2/C3 for every center). Idempotent on identical reimport. */
export function applyAai(report: CostReport, preview: AaiPreview): CostReport {
  if (!preview.canApply) throw new Error('AAI preview has errors; nothing applied')
  return setCells(report, preview.deltas.map((d) => [d.key, d.imported] as [string, string]))
}

export function aaiMappingStorageKey(form: Form, ccn: string): string {
  return `hfso.aai.mapping.${form}.${ccn}`
}

// ------------------------------------------------------------------ PS&R

export const PSR_HEADER = ['ccn', 'fyb', 'fye', 'report_id', 'component', 'metric', 'amount']

export function psrTargets(form: Form): Record<string, { key: string; label: string }> {
  const p = profileOf(form)
  return {
    medicare_days: { key: k('S-3', 'I', 1, 3), label: 'Medicare days (S-3/I L1 C3)' },
    part_b_ancillary_charges: { key: k('D', 'I', p.ancillaryLine, 1), label: `Part B ancillary charges (D/I L${Number(p.ancillaryLine)} C1)` },
    interim_payments: { key: k('E', p.ePart, 13, 1), label: `Interim payments (E/${p.ePart} L13)` },
  }
}

export interface PsrLine {
  metric: string
  key: string
  label: string
  current: string | null
  imported: string
  variance: string
}

export interface PsrPreview {
  headerError: string | null
  component: string
  reportIds: string[]
  selectedReportId: string | null
  lines: PsrLine[]
  unmatched: { rowNo: number; text: string; reason: string }[]
  errors: string[]
  canApply: boolean
}

export function previewPsr(text: string, report: CostReport, selectedReportId?: string | null): PsrPreview {
  const { rows: objs, headerError } = csvObjects(text, PSR_HEADER)
  const h = report.header
  const component = profileOf(h.form).isHospital ? 'HOSP' : 'SNF'
  const base: PsrPreview = { headerError, component, reportIds: [], selectedReportId: null, lines: [], unmatched: [], errors: [], canApply: false }
  if (headerError) return base
  const targets = psrTargets(h.form)
  const matched: { rowNo: number; o: Record<string, string> }[] = []
  objs.forEach((o, i) => {
    const rowNo = i + 2
    const text = Object.values(o).join(',')
    if (o.ccn !== h.ccn) return base.unmatched.push({ rowNo, text, reason: `Provider ${o.ccn} ≠ ${h.ccn}` })
    if (o.fyb !== h.fyb || o.fye !== h.fye) return base.unmatched.push({ rowNo, text, reason: `Period ${o.fyb}–${o.fye} ≠ report ${h.fyb}–${h.fye}` })
    if (o.component !== component) return base.unmatched.push({ rowNo, text, reason: `Component ${o.component} ≠ expected ${component}` })
    if (!targets[o.metric]) return base.unmatched.push({ rowNo, text, reason: `Unknown metric "${o.metric}"` })
    matched.push({ rowNo, o })
  })
  base.reportIds = [...new Set(matched.map((m) => m.o.report_id))]
  const sel = selectedReportId && base.reportIds.includes(selectedReportId) ? selectedReportId : base.reportIds.length === 1 ? base.reportIds[0] : null
  base.selectedReportId = sel
  if (!sel) {
    if (base.reportIds.length > 1) base.errors.push('Multiple PS&R report IDs match; select one')
    return base
  }
  const seen = new Set<string>()
  for (const { rowNo, o } of matched) {
    if (o.report_id !== sel) {
      base.unmatched.push({ rowNo, text: Object.values(o).join(','), reason: `Report ID ${o.report_id} not selected` })
      continue
    }
    const ck = `${o.component}|${o.metric}`
    if (seen.has(ck)) {
      base.errors.push(`Row ${rowNo}: duplicate ${o.component}/${o.metric} in report ${sel}`)
      continue
    }
    seen.add(ck)
    const amt = dec(o.amount)
    if (!amt || !/^-?[0-9]+(\.[0-9]{1,8})?$/.test(o.amount)) {
      base.errors.push(`Row ${rowNo}: amount "${o.amount}" is not a decimal`)
      continue
    }
    const t = targets[o.metric]
    const current = getValue(report, t.key)
    const cur = dec(current) ?? ZERO
    base.lines.push({ metric: o.metric, key: t.key, label: t.label, current, imported: canonical(amt), variance: canonical(amt.minus(cur)) })
  }
  base.canApply = base.errors.length === 0 && base.lines.length > 0
  return base
}

/** Apply selected PS&R values atomically. */
export function applyPsr(report: CostReport, preview: PsrPreview, metrics: string[]): CostReport {
  if (!preview.canApply) throw new Error('PS&R preview has errors; nothing applied')
  const chosen = preview.lines.filter((l) => metrics.includes(l.metric))
  if (!chosen.length) throw new Error('Select at least one PS&R value to apply')
  return setCells(report, chosen.map((l) => [l.key, l.imported] as [string, string]))
}
