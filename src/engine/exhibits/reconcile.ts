import type { CalcResult } from '../calc'
import { cmsView } from '../cmsView'
import { lc } from '../cms2552/ctx'
import { dec, ZERO } from '../decimal'
import type { CostReport } from '../types'
import type { ExhibitResult } from './check'
import type { Exhibit } from './templates'

export const guidance: Record<Exhibit, string> = {
  '2A': 'For claimed Medicare bad debts, check S-2 Part II line 12. Separate inpatient and outpatient listings for each CCN.',
  '3A': 'For reported Medicaid days, prepare separate listings by CCN. Use S-2 Part I line 24 for acute and line 25 for rehab.',
  '3B': 'Support S-10 line 20 for each CCN, separating insured and uninsured charity care.',
  '3C': 'For IPPS hospitals eligible for DSH and uncompensated care, support S-10 line 26 with one listing per CCN.',
}

export function exhibitReview(report: CostReport, calc: Pick<CalcResult, 'derived'>, id: Exhibit, results: ExhibitResult[]) {
  const cms = cmsView(report)
  function read(sheet: string, part: string, l: number, c = 1) {
    const key = cms.where(sheet, part, lc(l), lc(c))
    return calc.derived.has(key) ? calc.derived.get(key) : cms.get(sheet, part, lc(l), lc(c))
  }
  const sch = (dec(read('S-2', 'I', 35)) ?? ZERO).gt(0)
  const e47 = dec(read('E', 'A', 47)), e48 = dec(read('E', 'A', 48))
  let exception = ''
  if (id !== '2A' && sch) {
    if (e47 && e48 && e48.gt(e47)) exception = 'Sole community hospital exception indicated. Confirm DSH eligibility and E Part A line 48 exceeding line 47 before preparing this exhibit.'
    else if (!e47 || !e48 || e47.eq(e48)) exception = 'Review the sole community hospital exception against E Part A lines 47 and 48.'
  }
  const comparisons: { label: string; listing: string; report: string; match: boolean }[] = []
  if (!results.length || results.some(r => r.errors) || !cms.present) return { exception, comparisons }
  const compare = (key: string, sheet: string, part: string, l: number, c = 1) => {
    const raw = dec(read(sheet, part, l, c))
    const sum = results.reduce((acc, r) => acc.plus(r.totals[key] ?? ZERO), ZERO)
    if (!raw && sum.isZero()) return
    comparisons.push({
      label: sheet + ' ' + part + ' · L' + l + ' C' + c,
      listing: sum.toString(), report: raw?.toString() ?? 'Blank',
      match: (sheet === 'S-2' ? sum : sum.toDecimalPlaces(0)).eq(raw ?? ZERO),
    })
  }
  if (id === '2A') {
    for (const [key, part, l] of [['IP', 'A', 64], ['OP', 'B', 34]] as const) {
      if (!results.some(r => r.totals[key])) continue
      compare(key, 'E', part, l)
      compare(key + 'dual', 'E', part, l + 2)
    }
  } else if (id === '3A') {
    for (const l of [24, 25]) for (let c = 1; c <= (l === 24 ? 6 : 5); c++) compare(l + '.' + c, 'S-2', 'I', l, c)
  } else if (id === '3B') {
    compare('uninsured', 'S-10', 'I', 20)
    compare('insured', 'S-10', 'I', 20, 2)
    compare('hospitalUninsured', 'S-10', 'II', 20)
    compare('hospitalInsured', 'S-10', 'II', 20, 2)
  } else {
    compare('total', 'S-10', 'I', 26)
    compare('hospital', 'S-10', 'II', 26)
  }
  return { exception, comparisons }
}
