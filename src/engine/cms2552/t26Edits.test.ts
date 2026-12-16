import { expect, it } from 'vitest'
import type { Cell, CostReport } from '../types'
import { cmsView } from '../cmsView'
import { additionalChecks } from './table6'
import { t26Titles } from './t26Edits'
import { lc } from './ctx'

type Entry = [string, number, number, string | number]
function check(entries: Entry[], fyb = '2025-10-01', fye = '2026-09-30') {
  const cells: Cell[] = entries.map(([path, l, c, value]) => {
    const [sheet, part = '0', inst] = path.split('/')
    return { sheet, part: part + '-CMS' + (inst ? '-' + inst : ''), line: lc(l), col: lc(c), value: String(value), kind: 'text', role: 'input' }
  })
  const report = { cells, header: { fyb, fye, ccn: '310111' } } as CostReport
  const cms = cmsView(report)
  const issues = new Map<string, string[]>()
  additionalChecks(cms, report.header, cms.get, (code, target) => {
    if (code in t26Titles) issues.set(code, [...(issues.get(code) ?? []), target])
  })
  return issues
}

it('enforces S-series, A-series, E-90, REH and H-4 Transmittal 26 edits', () => {
  const issues = check([
    ['S/I', 4, 1, 'L'], ['S-2/II', 12, 1, 'Y'],
    ['S-2/I', 56, 1, 'Y'], ['S-2/I', 3, 4, '12'], ['S-3/I', 28, 5, 10],
    ['S-2/I', 124, 1, 'N'], ['E/A', 4, 1, 120], ['E/A', 70.76, 1, 50],
    ['E-90/I', 1, 1, 100], ['E-90/I', 3, 1, 100], ['S-2/I', 140, 1, 'Y'],
    ['S-3/II', 15, 2, 10],
    ['S-8', 13, 1, 'Y'], ['S-8', 13, 3, 'X'],
    ['A-8-2', 1, 1, 2], ['A', 77, 7, 100],
    ['E/B', 28.5, 1, 0],
    ['E-3/VI', 1, 1, 100],
    ['H-4/II', 11, 1, 50],
  ])
  for (const code of [
    '12130S', '12411S', '12810S', '12981S', '13262S', '13455S',
    '10541A', '20160A', '10175E', '10191E', '10192E', '10710E', '10310H',
  ]) {
    expect(issues.has(code), code).toBe(true)
  }

  expect(check([['S-2/I', 56, 1, 'N'], ['S-2/I', 58, 1, 'Y']]).has('12135S')).toBe(true)
  expect(check([['S-2/I', 3, 2, '314001'], ['S-2/I', 21, 1, 2], ['S-2/I', 115, 1, 'Y'], ['S-2/I', 115, 2, 'A']]).has('12160S')).toBe(true)
  expect(check([['S-2/I', 3, 2, '314001'], ['S-2/I', 21, 1, 9], ['S-2/I', 115, 1, 'Y'], ['S-2/I', 115, 2, 'A']]).has('12160S')).toBe(false)
  expect(check([['S-2/II', 12, 1, 'N'], ['E/A', 64, 1, 25]]).has('12410S')).toBe(true)
})

it('enforces D-1 CAR-T, D-4 organ acquisition, D-6 charges and organ certification edits', () => {
  const issues = check([
    ['C/I', 50, 6, 100], ['C/I', 50, 7, 100], ['D-6/I', 50, 2, 100], ['D-6/I', 50, 3, 120],
    ['D-1/I', 55.02, 1, 10], ['D-1/I', 55.03, 1, 20],
    ['D-4', 62, 1, 5], ['D-4', 62, 2, 5], ['D-4', 63, 2, 8],
    ['D-4', 66, 1, 10], ['D-4', 74, 1, 10], ['D-4', 75, 1, 4], ['D-4', 75.01, 1, 1], ['D-4', 75.03, 1, 2],
    ['D-4', 76, 1, 1], ['D-4', 77, 1, 2], ['D-4', 82, 1, 1], ['D-4', 83, 1, 1],
    ['D-4/0/D4H0000', 75.02, 1, 1],
    ['A', 107, 7, 500], ['S-2/I', 128, 1, '01/01/2020'],
  ])
  for (const code of [
    '10005D', '10010D', '10410D', '10412D', '10510D', '10511D', '10512D', '10513D',
    '10514D', '10515D', '10516D', '10517D', '10518D', '10600D', '20060D', '20126D',
  ]) {
    expect(issues.has(code), code).toBe(true)
  }

  expect(check([['D-1/I', 55.03, 1, 20]], '2021-10-01', '2022-09-30').has('10411D')).toBe(true)
})

it('enforces E Part A line 45 per-discharge rate transitions and 10081E effective dates', () => {
  expect(check([['E/A', 70.75, 1, 10]], '2022-01-01', '2022-12-31').has('10081E')).toBe(true)
  expect(check([['E/A', 42, 1, 15], ['E/A', 41.01, 1, 10], ['E/A', 45, 1, 400]], '2023-10-01', '2024-09-30').has('10160E')).toBe(true)
  expect(check([['S/I', 5, 1, '2'], ['E/A', 42, 1, 15], ['E/A', 41.01, 1, 10], ['E/A', 45, 1, 400]], '2023-10-01', '2024-09-30').has('10161E')).toBe(true)
  expect(check([['S/I', 5, 1, '3'], ['E/A', 42, 1, 15], ['E/A', 41.01, 1, 10], ['E/A', 45, 1, 435.6]], '2024-10-01', '2025-09-30').has('10162E')).toBe(true)
  expect(check([['S/I', 5, 1, '4'], ['E/A', 42, 1, 15], ['E/A', 41.01, 1, 10], ['E/A', 45, 1, 821.46]], '2025-10-01', '2026-09-30').has('10163E')).toBe(true)
})
