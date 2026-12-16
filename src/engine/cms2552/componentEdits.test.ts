import { expect, it } from 'vitest'
import type { Cell, CostReport } from '../types'
import { cmsView } from '../cmsView'
import { additionalChecks } from './table6'
import { componentTitles } from './componentEdits'

import { lc } from './ctx'

type Entry = [string, number, number, string | number]
function allFindings(entries: Entry[], fyb = '2025-07-01', fye = '2026-06-30') {
  const cells: Cell[] = entries.map(([path, l, c, value]) => {
    const [sheet, part = '0', inst] = path.split('/')
    return { sheet, part: part + '-CMS' + (inst ? '-' + inst : ''), line: lc(l), col: lc(c), value: String(value), kind: 'text', role: 'input' }
  })
  const report = { cells, header: { fyb, fye, ccn: '310111' } } as CostReport
  const cms = cmsView(report)
  const issues = new Map<string, string[]>()
  additionalChecks(cms, report.header, cms.get, (code, target) => {
    issues.set(code, [...issues.get(code) ?? [], target])
  })
  return issues
}

function check(...args: Parameters<typeof allFindings>) {
  return new Map([...allFindings(...args)].filter(([code]) => code in componentTitles))
}

it('separates renal dialysis from home costs and observes the October 2015 change', () => {
  const inputs: Entry[] = [
    ['S-2/I', 145, 1, 'N'], ['S-2/I', 145, 2, 'Y'], ['A', 74, 7, 10], ['B/I', 74, 26, 10],
    ['I-1', 1, 1, 10], ['I-1', 31, 1, 11], ['I-2', 1, 3, 10], ['I-2', 12, 11, 3],
    ['I-4/0/I4H0010', 1, 1, 3], ['I-4/0/I4H0010', 1, 4, 4],
  ]
  const issues = check(inputs)
  expect(issues.has('10000I')).toBe(false)
  expect(issues.get('20200I')).toEqual(['I-4/0-CMS-I4H0010/001.00/004.00'])
  for (const code of ['10050I', '10100I', '10150I', '10200I', '10250I', '10300I', '20000I', '20050I', '20105I', '20150I', '20250I'])
    expect(issues.has(code), code).toBe(true)
  const old = check(inputs, '2015-09-30', '2016-09-29')
  expect(old.has('20100I')).toBe(true)
  expect(old.has('20105I')).toBe(false)
  expect(old.has('10050I')).toBe(false)
  expect(check([...inputs, ['I-1', 1, 1, 7]]).has('10000I')).toBe(true)
})

it('checks clinic exceptions and distinguishes an explicit zero from an empty retired field', () => {
  const inputs: Entry[] = [
    ['S-8', 12, 1, 'N'], ['M-2', 1, 2, 10], ['M-3', 16.02, 2, 100], ['M-3', 8, 1, 0],
    ['M-4', 13.01, 2.01, 5], ['M-4', 2, 1, 0], ['N-3', 13.01, 2.01, 5], ['N-3', 2, 1, 0], ['N-4', 1, 1, 10],
  ]
  const issues = check(inputs, '2025-07-01', '2025-12-31')
  for (const code of ['10000M', '10155M', '10250M', '10255M', '10300M', '10350N', '10400N']) expect(issues.has(code), code).toBe(true)
  expect(issues.get('10360N')).toHaveLength(2)
  expect(issues.get('10305M')).toHaveLength(1)
  expect(issues.has('10050M')).toBe(false)
  const old = check(inputs, '2024-01-01', '2024-12-31')
  expect(old.has('10050M')).toBe(true)
  expect(old.has('10360N')).toBe(false)
  expect(old.has('10155M')).toBe(false)
})

it('reconciles a second FQHC to its own visits and the combined Worksheet A expenses', () => {
  const inputs: Entry[] = [
    ['S-2/I', 16.01, 7, 'P'], ['S-11/III/S112003', 2, 2, 3], ['S-11/III/S112003', 4, 2, 1],
    ['S-11/III/S112003', 6, 2, 2], ['S-11/III/S112003', 2, 5, 6],
    ['N-1', 100, 7, 100], ['N-1/0/N102000', 100, 7, 20], ['A', 89, 7, 100], ['N-1/0/N102000', 33, 7, 20],
    ['N-2/0/N202000', 10, 7, 6],
  ]
  expect([...check(inputs).keys()].sort()).toEqual(['10000N', '10050N', '10150N', '10200N', '10250N', '10300N', '10305N'])
  expect(check([...inputs, ['A', 89.01, 7, 20], ['N-2/0/N202000', 10, 2, 6], ['N-2/0/N202000', 11, 2, 6],
    ['N-2/0/N202000', 11, 9, 3], ['N-2/0/N202000', 11, 10, 1], ['N-2/0/N202000', 11, 10.01, 2]]).size).toBe(0)
})

it('compares hospice statistics only for columns with an allocation at that site', () => {
  const inputs: Entry[] = [
    ['S-2/I', 14.01, 2, '311111'], ['S-2/I', 14.01, 5, '2020-01-01'], ['A', 116.01, 7, 9], ['B/I', 116.01, 26, 12],
    ['S-9/0/S920000', 10, 4, 2], ['S-9/0/S920000', 11, 4, 3], ['S-9/0/S920000', 12, 4, 4], ['S-9/0/S920000', 13, 4, 5],
  ]
  expect([...check(inputs).keys()].sort()).toEqual(['10000O', '10030O', '10050O', '20050O'])
  const issues = check([...inputs, ['O-6/II/O620002', 100, 6, 3], ['O-6/II/O620002', 100, 10, 5]])
  for (const code of ['10090O', '10100O', '10150O', '10200O', '10250O', '10300O', '10350O'])
    expect(issues.get(code)?.[0], code).toContain('O620002')
})

it('checks the reporting period and five-percent threshold for wage warnings', () => {
  const wages: Entry[] = [['S-2/I', 3, 7, 'P'], ['S-3/II', 1, 5, 1100], ['S-3/II', 3, 5, 100], ['S-3/II', 9, 5, 50]]
  expect(allFindings(wages).get('21200S')).toHaveLength(2)
  expect(allFindings([...wages, ['S-3/II', 9, 5, 49]]).has('21200S')).toBe(false)
  expect(allFindings(wages, '2025-07-01', '2026-06-29').has('21310S')).toBe(false)
  expect(allFindings(wages).get('21310S')).toHaveLength(2)
  expect(allFindings([...wages, ['S-3/II', 33, 4, 10], ['S-3/II', 34, 4, 10]]).has('21310S')).toBe(false)
})

it('checks PS&R cutoffs, resident subscripts, and bad debt on the correct SNF line', () => {
  const input: Entry[] = [
    ['S-2/II', 16, 3, 'Y'], ['S-2/II', 16, 4, '06/30/2026'],
    ['S-2/I', 63, 1, 'Y'], ['S-2/I', 67.01, 1, 'PROGRAM'], ['S-2/I', 67.01, 3, 3], ['E-4', 6, 1, 4],
    ['E-3/VI', 7, 1, 100], ['E-3/VI', 8, 1, 5], ['E-3/VI', 9, 1, 6],
  ]
  const issues = allFindings(input)
  for (const code of ['20700S', '20460S', '20465S', '20500', '20900E']) expect(issues.has(code), code).toBe(true)
  const fixed = allFindings([...input, ['S-2/II', 16, 4, '07/01/2026'], ['S-2/I', 67.01, 4, 1], ['E-3/VI', 8, 1, 6]])
  for (const code of ['20700S', '20465S', '20500', '20900E']) expect(fixed.has(code), code).toBe(false)
})
