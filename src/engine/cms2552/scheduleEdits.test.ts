import { expect, it } from 'vitest'
import type { Cell, CostReport } from '../types'
import { cmsView } from '../cmsView'
import { additionalChecks } from './table6'
import { scheduleTitles } from './scheduleEdits'
import { lc } from './ctx'

type Entry = [string, number, number | string, string | number]
function check(entries: Entry[], fyb = '2025-07-01', fye = '2026-06-30') {
  const cells: Cell[] = entries.map(([path, l, c, value]) => {
    const [sheet, part = '0', inst] = path.split('/')
    const col = typeof c === 'string' ? c : lc(c)
    return { sheet, part: part + '-CMS' + (inst ? '-' + inst : ''), line: lc(l), col, value: String(value), kind: 'text', role: 'input' }
  })
  const report = { cells, header: { fyb, fye, ccn: '310111' } } as CostReport
  const cms = cmsView(report)
  const issues = new Map<string, string[]>()
  additionalChecks(cms, report.header, cms.get, (code, target) => {
    if (code in scheduleTitles) issues.set(code, [...(issues.get(code) ?? []), target])
  })
  return issues
}

it('enforces A-6, A-7, A-8, A-8-1, A-8-2 and A-8-3 Level I and II edits', () => {
  const issues = check([
    ['A-6', 1, 1, 'a'], ['A-6', 1, 3, 1], ['A-6', 1, 4, 100],
    ['S-2/I', 3, 7, 'P'], ['S-2/I', 21, 1, 2], ['A-7/I', 10, 1, 0], ['A-7/III', 3, 5, 10],
    ['A-8', 1, 1, 'A'], ['A-8', 1, 4, 1], ['A-8', 1, 5, 8],
    ['S-2/I', 140, 1, 'Y'], ['A-8-1', 1, 1, 2], ['A-8-1', 1, 7, 15],
    ['S-2/I', 144, 1, 'Y'], ['A-8-2', 1, 1, 2], ['A-8-2', 1, 3, 50], ['A-8-2', 1, 4, 30], ['A-8-2', 1, 5, 40],
    ['A-8-3', 47, 1, 100], ['A-8-3', 51, 5, 50],
    ['A-8-3', 33, 1, 10], ['A-8-3', 28, 1, 5],
    ['A-8-3', 44, 1, 10], ['A-8-3', 38, 1, 3], ['A-8-3', 39, 1, 2],
  ])
  for (const code of ['10250A', '10300A', '10325A', '10351A', '10500A', '10550A', '10650A', '10700A', '10750A', '10755A', '10760A', '20100A']) {
    expect(issues.has(code), code).toBe(true)
  }
  expect(check([['S-2/I', 144, 1, 'Y']]).has('10800A')).toBe(true)
  expect(check([['S-2/I', 144, 1, 'N'], ['A-8-2', 200, 3, 50]]).has('10800A')).toBe(true)
})

it('enforces B-1 accumulated cost reconciliation, B/B-1 consistency and C/I line 92 to D-1', () => {
  const issues = check([
    ['B-1', 5, 5, -1], ['B-1', 5, '05A.00', 100], ['B-1', 202, 5, 500],
    ['B/I', 202, 1, 500],
    ['C/I', 92, 1, 1000], ['D-1/I', 89, 1, 800],
  ])
  for (const code of ['10150B', '20000B', '20050B', '10050C']) expect(issues.has(code), code).toBe(true)
  const clean = check([
    ['A', 5, 0, 'ADMIN'], ['B-1', 202, 5, 500], ['B/I', 202, 5, 500],
    ['C/I', 92, 1, 800], ['D-1/I', 89, 1, 800],
  ])
  expect(clean.size).toBe(0)
})

it('enforces H-series (HHA) and J-series (CMHC) edits', () => {
  const issues = check([
    ['A', 101, 7, 100], ['H', 24, 10, 90],
    ['B-1', 101, 1, 50], ['H-2/II', 1, 1, 40],
    ['B/I', 101, 0, 100], ['H-2/I', 1, 0, 80],
    ['H-1/I', 24, 1, 100],
    ['S-4', 2, 1, 50], ['S-4', 21, 1, 30], ['S-3/I', 22, 8, 60],
    ['H-3/I', 1, 4, 40], ['H-3/I', 1, 6, 20], ['H-3/I', 7, 6, 20],
    ['B/I', 99, 26, 200], ['J-1/I', 22, 0, 150],
    ['B-1', 99, 1, 100], ['J-1/II', 1, 1, 80],
  ])
  for (const code of ['10000H', '10050H', '10100H', '10150H', '10175H', '10200H', '10250H', '10300H', '10000J', '10050J']) {
    expect(issues.has(code), code).toBe(true)
  }
})

it('enforces K-series, L-series and M-series edits with effective-date boundaries', () => {
  expect(check([['K', 1, 1, 10]]).has('10000K')).toBe(true)
  const oldK = check([
    ['S-2/I', 14, 2, '311500'], ['S-2/I', 14, 5, '2010-01-01'],
    ['A', 116, 7, 0], ['K', 39, 10, 50], ['B/I', 116, 26, 100], ['K-5/I', 34, 0, 80],
  ], '2015-01-01', '2015-12-31')
  for (const code of ['20000K', '20050K', '20100K']) expect(oldK.has(code), code).toBe(true)

  const lIssues = check([
    ['S-2/I', 3, 3, '35620'], ['S-2/I', 45, 2, 'Y'], ['E/A', 4, 1, 80], ['L/I', 11, 1, 50],
    ['S-2/I', 46, 1, 'N'], ['L-1/I', 1, 1, 10],
  ])
  expect(lIssues.has('10000L')).toBe(true)
  expect(lIssues.has('10050L')).toBe(true)

  const mIssues = check([
    ['A', 88, 7, 100], ['M-1', 1, 7, 80],
    ['S-3/I', 26, 8, 500], ['S-3/I', 26, 10, 2],
    ['M-2', 1, 2, 400], ['M-2', 1, 1, 3],
  ])
  for (const code of ['10150M', '20000M', '20050M']) expect(mIssues.has(code), code).toBe(true)
})
