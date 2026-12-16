import { expect, it } from 'vitest'
import type { Cell, CostReport } from '../types'
import { cmsView } from '../cmsView'
import { additionalChecks } from './table6'
import { reimbursementTitles } from './reimbursementEdits'
import { lc } from './ctx'

type Entry = [string, number, number, string | number]
function check(entries: Entry[], fyb = '2025-07-01', fye = '2026-06-30') {
  const cells: Cell[] = entries.map(([path, l, c, value]) => {
    const [sheet, part = '0', inst] = path.split('/')
    return { sheet, part: part + '-CMS' + (inst ? '-' + inst : ''), line: lc(l), col: lc(c), value: String(value), kind: 'text', role: 'input' }
  })
  const report = { cells, header: { fyb, fye, ccn: '310111' } } as CostReport
  const cms = cmsView(report)
  const issues = new Map<string, string[]>()
  additionalChecks(cms, report.header, cms.get, (code, target) => {
    if (code in reimbursementTitles) issues.set(code, [...(issues.get(code) ?? []), target])
  })
  return issues
}

it('enforces D-1, D-2, D-3, D-4, D-5 and D Part III/IV edits', () => {
  const issues = check([
    ['S-2/I', 115, 1, 'N'], ['S-3/I', 14, 6, 100], ['D/IV', 200, 11, 50],
    ['S-3/I', 28, 8, 25], ['S-3/I', 5, 8, 20], ['S-3/I', 5, 6, 15], ['S-3/I', 6, 8, 10],
    ['D-1/I', 1, 1, 100], ['D-1/I', 3, 1, 5], ['D-1/I', 5, 1, 10], ['D-1/I', 10, 1, 12], ['D-1/I', 7, 1, 5], ['D-1/I', 87, 1, 20],
    ['D-1/I/D10F181', 85, 1, 200], ['A-8', 25, 2, -100],
    ['D-2', 2, 1, 50], ['D-2', 28, 1, 90],
    ['S-3/I', 1, 6, 100], ['D-3', 77, 2, 10],
    ['D-4', 1, 1, 500], ['D-4', 62, 1, 5], ['D-4', 62, 2, 2], ['D-4', 66, 1, 100], ['D-4', 74, 1, 10], ['D-4', 75, 1, 3],
    ['B/I', 105, 26, 1000],
    ['D-5/III', 1, 1, 2], ['D-5/IV', 20, 1, 5],
    ['D/III', 30, 3, 50], ['D/IV', 30, 4, 50],
    ['S-2/I', 60, 1, 'N'], ['D/III', 30, 1, 100],
    ['S-2/I', 58, 1, 'N'],
  ])
  for (const code of [
    '10050D', '10150D', '10200D', '10201D', '10250D', '10300D', '10350D', '10450D', '10460D',
    '10500D', '10505D', '10540D', '10545D', '10550D', '10560D',
    '20050D', '20100D', '20125D', '20150D', '20200D', '20250D',
  ]) {
    expect(issues.has(code), code).toBe(true)
  }
})

it('enforces PARHM, CHART and multi-title D-1 consistency edits', () => {
  const multi = check([
    ['D-1/I', 21, 1, 1], ['D-1/I', 5, 1, 100],
    ['D-1/I/D10A191', 21, 1, 1], ['D-1/I/D10A191', 5, 1, 120],
  ])
  expect(multi.has('10400D')).toBe(true)

  const parhm = check([
    ['S-2/I', 112, 1, 'Y'], ['S-3/I', 5, 8, 20], ['S-3/I', 5, 6, 5], ['S-3/I', 5, 6.01, 10],
    ['D-1/I', 5, 1, 20], ['D-1/I', 10, 1, 15], ['D-1/I/D10S181', 10, 1, 12],
    ['S-3/I', 1, 6.01, 50],
  ])
  for (const code of ['10205D', '10255D', '10451D']) expect(parhm.has(code), code).toBe(true)

  const chart = check([
    ['S-2/I', 113, 1, 'Y'], ['S-3/I', 5, 8, 20], ['S-3/I', 5, 6, 5], ['S-3/I', 5, 6.01, 10],
    ['D-1/I', 5, 1, 20], ['D-1/I', 10, 1, 15], ['D-1/I/D10H181', 10, 1, 12],
    ['S-3/I', 1, 6.01, 50],
  ])
  for (const code of ['10206D', '10256D', '10452D']) expect(chart.has(code), code).toBe(true)
})

it('enforces E Part A DSH, DRG, SCH/MDH and overlapping-period edits', () => {
  const issues = check([
    ['S-2/I', 22, 1, 'Y'], ['S-2/I', 22.01, 1, 'N'], ['S-2/I', 35, 1, 1], ['S-3/I', 14, 6, 100],
    ['E/A', 1, 1, 500], ['E/A', 35.02, 1, 10], ['E/A', 48, 1, 0],
  ])
  for (const code of ['10000E', '10005E', '10010E', '10060E', '10170E']) expect(issues.has(code), code).toBe(true)

  const chartIssues = check([
    ['S-2/I', 113, 1, 'Y'], ['S-2/I', 22, 1, 'N'], ['S-2/I', 35, 1, 1], ['S-3/I', 14, 6, 100],
    ['E/A', 1, 1, 500], ['E/A', 34, 1, 10], ['E/A', 36, 1, 5],
  ])
  for (const code of ['10001E', '10006E', '10061E', '10171E']) expect(chartIssues.has(code), code).toBe(true)

  const overlap = check([['E/A', 35, 1, 100]], '2013-07-01', '2014-06-30')
  expect(overlap.has('10080E')).toBe(true)
})

it('enforces E-3 (IPF, IRF, LTCH, Neoplastic) and E-4 edits', () => {
  const issues = check([
    ['S-2/I', 60, 1, 'N'], ['E/A', 53, 1, 100],
    ['S-2/I', 4, 2, '31S111'], ['S-2/I', 4, 4, '4'], ['S-2/I', 70, 1, 'Y'], ['S-2/I', 71, 1, 'Y'], ['S-2/I', 71, 2, 'N'],
    ['S-3/I', 16, 6, 50], ['E-3/II', 1, 1, 0], ['E-3/II', 7, 1, 10], ['E-3/II', 13, 1, 25],
    ['S-2/I', 5, 2, '31T111'], ['S-2/I', 5, 4, '5'], ['S-2/I', 75, 1, 'Y'], ['S-2/I', 76, 1, 'Y'], ['S-2/I', 76, 2, 'N'],
    ['S-3/I', 17, 6, 40], ['E-3/III', 1, 1, 0], ['E-3/III', 8, 1, 10], ['E-3/III', 14, 1, 25],
    ['S-2/I', 3, 4, '2'], ['S-2/I', 80, 1, 'Y'], ['S-2/I', 87, 1, 'N'], ['S-3/I', 1, 6, 30],
    ['E-3/IV', 1, 1, 0], ['E-3/IV', 1.01, 1, 50],
    ['S-2/I', 56, 2, 'Y'], ['S-3/I', 2, 6, 20], ['E-4', 26, 2, 10],
  ])
  for (const code of ['10180E', '10200E', '10225E', '10226E', '10235E', '10250E', '10350E', '10450E', '10500E', '10600E', '10700E']) {
    expect(issues.has(code), code).toBe(true)
  }

  const neo = check([
    ['S-2/I', 3, 4, '10'], ['S-2/I', 80, 1, 'Y'], ['S-2/I', 87, 1, 'Y'], ['S-3/I', 1, 6, 10],
  ])
  expect(neo.has('10455E')).toBe(true)

  const newTeach = check([
    ['S-3/I', 16, 6, 10], ['S-3/I', 17, 6, 10],
    ['S-2/I', 71, 1, 'N'], ['S-2/I', 71, 2, 'Y'], ['S-2/I', 71, 3, '2'], ['E-3/II', 1, 1, 100],
    ['S-2/I', 76, 1, 'N'], ['S-2/I', 76, 2, 'Y'], ['S-2/I', 76, 3, '2'], ['E-3/III', 1, 1, 100],
  ])
  expect(newTeach.has('10300E')).toBe(true)
  expect(newTeach.has('10650E')).toBe(true)

  const noTeach = check([
    ['S-3/I', 16, 6, 10], ['S-3/I', 17, 6, 10],
    ['S-2/I', 71, 1, 'N'], ['S-2/I', 71, 2, 'N'], ['E-3/II', 6, 1, 10],
    ['S-2/I', 76, 1, 'N'], ['S-2/I', 76, 2, 'N'], ['E-3/III', 7, 1, 10],
  ])
  expect(noTeach.has('10400E')).toBe(true)
  expect(noTeach.has('10750E')).toBe(true)
})
