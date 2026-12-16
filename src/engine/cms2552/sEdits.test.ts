import { expect, it } from 'vitest'
import type { Cell, CostReport } from '../types'
import { cmsView } from '../cmsView'
import { additionalChecks } from './table6'
import { sTitles } from './sEdits'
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
    if (code in sTitles) issues.set(code, [...(issues.get(code) ?? []), target])
  })
  return issues
}

it('enforces S-2 component completeness, CCN ranges, SCH/MDH, HRRP/HVBP and status rules', () => {
  const issues = check([
    ['S-2/I', 3, 1, 'TEST HOSP'], ['S-2/I', 3, 2, '319999'], ['S-2/I', 3, 3, '35620'], ['S-2/I', 3, 4, '1'], ['S-2/I', 3, 5, '01/01/2000'],
    ['S-2/I', 4, 2, '310111'], // detail without component name -> 10350S
    ['S-2/I', 105, 1, 'Y'], ['S-2/I', 56, 1, 'Y'],
    ['S-2/I', 26, 1, '2'], ['S-2/I', 27, 1, '2'], ['S-2/I', 45, 2, 'Y'],
    ['S-2/I', 35, 1, '3'], ['S-2/I', 37, 1, '1'], ['S-2/I', 37.01, 1, 'Y'],
    ['S-2/I', 39, 1, 'N'], ['S-2/I', 39, 2, 'N'], ['E/A', 70.96, 1, 10],
    ['S-2/I', 40, 1, 'Y'], ['E/A', 70.99, 1, 0],
    ['S-2/I', 115, 1, 'Y'], ['S-2/I', 115, 2, 'Z'],
    ['S-2/I', 47, 2, 'Y'],
    ['S-2/I', 90, 2, 'Y'],
    ['S-2/I', 71, 1, 'Y'], ['S-2/I', 76, 1, 'Y'],
    ['S-2/I', 75, 1, 'Y'],
    ['S-2/I', 140, 1, 'Y'], ['S-2/I', 140, 2, 'HOME'], ['S-2/I', 141, 3, '00000'],
    ['S-3/I', 17, 7, 15],
  ])
  for (const code of [
    '10350S', '10600S', '12015S', '12030S', '12040S', '12050S', '12100S', '12105S',
    '12110S', '12115S', '12150S', '12200S', '12300S', '12550S', '12830S',
  ]) {
    expect(issues.has(code), code).toBe(true)
  }
})

it('enforces S-3 wage index edits (13000S–13275S, 21250S) for IPPS short-term hospitals', () => {
  const issues = check([
    ['S-2/I', 3, 2, '310111'], ['S-2/I', 3, 4, '1'], ['S-2/I', 3, 7, 'P'],
    ['A', 21, 1, 1000], ['A', 44, 1, 500], ['A', 40, 1, 400], ['A', 1, 1, 200],
    ['S-3/II', 1, 2, 10000], ['S-3/II', 1, 5, 100],
    ['S-3/II', 2, 2, -5], ['S-3/II', 2, 5, -1],
    ['S-3/II', 7, 2, 800], ['S-3/II', 7, 5, 0],
    ['S-3/II', 9, 2, 300], ['S-3/II', 9, 5, 20],
    ['S-3/II', 10, 2, 100], ['S-3/II', 10, 5, 20],
    ['S-3/II', 14, 2, 50], ['S-3/II', 16, 2, 50], ['S-3/II', 17, 2, 0], ['S-3/II', 18, 4, 10],
    ['S-3/III', 1, 4, 0], ['S-3/III', 1, 5, 0],
    ['S-3/IV', 8, 1, 10], ['S-3/IV', 24, 1, 0],
  ])
  for (const code of [
    '12450S', '13000S', '13050S', '13100S', '13150S', '13200S',
    '13250S', '13255S', '13260S', '13265S', '13267S', '13270S', '13275S', '21250S',
  ]) {
    expect(issues.has(code), code).toBe(true)
  }
})

it('enforces S-4, S-5, S-8, S-9, REH and Level II S-series edits', () => {
  const issues = check([
    ['S-2/I', 3, 2, '310111'], ['S-2/I', 3, 4, '12'], ['S-2/I', 26, 1, '1'], ['S-2/I', 27, 1, '2'],
    ['S-3/I', 1, 1, 5], ['S-3/I', 15.1, 4, 10], ['S-3/I', 14, 9, 5], ['B-1', 30, 21, 0],
    ['S-4', 20, 1, '123'],
    ['S-5', 10.01, 1, 'Y'], ['S-5', 10.02, 1, 'N'], ['S-5', 13, 1, 10], ['S-5', 22, 2, 5], ['S-5', 23, 2, 10],
    ['S-8', 13, 1, 'N'], ['S-8', 13, 2, 'X'],
    ['S-9', 10, 4, 10], ['S-9', 11, 4, 10], ['S-9', 12, 1, 5], ['S-9', 12, 4, 10],
    ['S-9', 13, 1, 5], ['S-9', 13, 4, 10], ['S-9', 15, 1, 8], ['S-9', 15, 4, 8], ['S-9', 16, 1, 8], ['S-9', 16, 4, 8],
  ])
  for (const code of [
    '12975S', '12980S', '13350S', '13375S', '13376S', '13380S', '13385S', '13450S',
    '13705S', '13710S', '13715S', '13720S', '13725S', '13730S', '13735S', '20325S', '21150S',
  ]) {
    expect(issues.has(code), code).toBe(true)
  }
})
