// Dynamic update impact simulation — compute on a cloned input state before Apply.
import { k, shortAddress } from './address'
import { calculate, type CalcOptions, type CalcResult } from './calc'
import { catalogFor, profileOf } from './catalog'
import { canonical, D, dec } from './decimal'
import { runEdits, type EditFinding } from './edits'
import { cloneReport, setHeader } from './report'
import type { RulePack } from './rulepack'
import type { CostReport } from './types'

export interface ImpactLine {
  key: string
  label: string
  group: 'Medicare' | 'Medicaid' | 'Settlement'
  before: string | null
  after: string | null
  delta: string | null
}

export interface Impact {
  from: RulePack
  to: RulePack
  before: CalcResult
  after: CalcResult
  lines: ImpactLine[]
  settlementDelta: string | null
  medicaidDelta: string | null
  editsAdded: EditFinding[]
  editsRemoved: EditFinding[]
  snfSensitivity: { before: string | null; after: string | null; delta: string | null } | null
  applicability: string[]
}

const delta = (a: string | null, b: string | null) => (a !== null && b !== null ? canonical(new D(b).minus(a)) : null)

export function simulateImpact(report: CostReport, from: RulePack, to: RulePack, opts: CalcOptions = {}, scenarioDate?: string): Impact {
  const base = cloneReport(report)
  const staged = setHeader(cloneReport(report), { rulePack: to.id })
  const before = calculate(base, from, opts)
  const after = calculate(staged, to, opts)
  const p = profileOf(report.header.form)
  const cat = catalogFor(report.header.form)
  const keys = [...cat.cells.values()].filter((d) => d.role === 'derived' && (d.key.startsWith('E/') || d.key.startsWith('MEDICAID/') || d.key.startsWith('S/'))).map((d) => d.key)
  // Also include live CMS Worksheet E Part A & S Part III derived lines when present on full CMS filings.
  const cmsImpactKeys = [...new Set([...before.derived.keys(), ...after.derived.keys()])]
    .filter((key) => !cat.cells.has(key) && (key.startsWith('E/A-CMS/') || key.startsWith('S/III-CMS/')))
    .sort()
  const lines: ImpactLine[] = [
    ...keys.map((key) => ({
      key,
      label: `${shortAddress(key)} ${cat.cells.get(key)!.label}`,
      group: (key.startsWith('MEDICAID/') ? 'Medicaid' : key.startsWith('S/') ? 'Settlement' : 'Medicare') as ImpactLine['group'],
      before: before.derived.get(key) ?? null,
      after: after.derived.get(key) ?? null,
      delta: delta(before.derived.get(key) ?? null, after.derived.get(key) ?? null),
    })),
    ...cmsImpactKeys.map((key) => ({
      key,
      label: `${shortAddress(key)} ${before.prov.get(key)?.formula ?? after.prov.get(key)?.formula ?? 'CMS derived line'}`,
      group: (key.startsWith('S/') ? 'Settlement' : 'Medicare') as ImpactLine['group'],
      before: before.derived.get(key) ?? null,
      after: after.derived.get(key) ?? null,
      delta: delta(before.derived.get(key) ?? null, after.derived.get(key) ?? null),
    })),
  ]
  const sig = (f: EditFinding) => `${f.code}|${f.address}|${f.message}`
  const eb = runEdits(base, before, from), ea = runEdits(staged, after, to)
  const sb = new Set(eb.map(sig)), sa = new Set(ea.map(sig))
  const fed = k('MEDICAID', 'STATE', 11, 1)
  const applicability: string[] = []
  if (scenarioDate) {
    const { from: f, to: t } = to.contexts.paymentDate
    if (scenarioDate < f || scenarioDate > t)
      applicability.push(`Scenario date ${scenarioDate} is outside ${to.id} payment window ${f} → ${t}: staged as an explicitly labeled comparison.`)
    else applicability.push(`Scenario date ${scenarioDate} selects ${to.id} (${f} → ${t}).`)
  }
  if (to.contexts.state !== 'US' && report.header.state && report.header.state !== to.contexts.state) applicability.push(`Report state ${report.header.state} differs from pack state ${to.contexts.state}.`)
  if (!p.isHospital && to.formulaChanges.some((c) => c.target === 'SNF_SENSITIVITY'))
    applicability.push('SNF sensitivity reflects the CMS SNF PPS net market basket update and labor-related share; it does not alter E1 directly.')
  if (p.isHospital && to.formulaChanges.some((c) => c.target === 'SNF_SENSITIVITY')) applicability.push('SNF_SENSITIVITY applies to SNF (CMS-2540) reports only.')
  if (!p.isHospital && to.formulaChanges.some((c) => c.target === 'UC')) applicability.push('UC Factor 1 / Factor 2 applies to IPPS hospitals only; no SNF financial delta.')
  if (to.formulaChanges.some((c) => c.target === 'IDENTITY')) applicability.push('IDENTITY: CMS PRM-2 Ch. 40 provider identification & REH rules (type 12 for FYB ≥ 2023-01-01).')
  if (to.formulaChanges.some((c) => c.target === 'DSH_EVIDENCE')) applicability.push('DSH_EVIDENCE: 42 CFR §§447.295, 447.299 third-party payer documentation applies when Medicaid DSH is claimed.')
  return {
    from, to, before, after, lines,
    settlementDelta: delta(before.settlement, after.settlement),
    medicaidDelta: delta(before.derived.get(fed) ?? null, after.derived.get(fed) ?? null),
    editsAdded: ea.filter((f) => !sb.has(sig(f))),
    editsRemoved: eb.filter((f) => !sa.has(sig(f))),
    snfSensitivity: before.snfSensitivity
      ? { before: before.snfSensitivity.value, after: after.snfSensitivity?.value ?? null, delta: delta(before.snfSensitivity.value, after.snfSensitivity?.value ?? null) }
      : null,
    applicability,
  }
}

export function isNonZero(v: string | null): boolean {
  const d = dec(v)
  return !!d && !d.isZero()
}
