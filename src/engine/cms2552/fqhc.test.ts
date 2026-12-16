import { expect, it } from 'vitest'
import { cmsView } from '../cmsView'
import type { Cell, CostReport } from '../types'
import { clinicChecks } from './fqhc'
import { lc } from './ctx'

function clinic() {
  const cells: Cell[] = []
  function add(sheet: string, part: string, rows: Record<string, string[]>) {
    for (const [line, cols] of Object.entries(rows)) cols.forEach((value, c) => {
      if (value) cells.push({ sheet, part: part + '-CMS', line: lc(+line), col: lc(c), value, kind: 'text', role: 'input' })
    })
  }
  add('S-2', 'I', { 16: ['', '', '311001', '', '', '2012-01-01', '', 'P'] })
  add('S-11', 'I', {
    1: ['', 'PRIMARY', '1'], 2: ['', '123 MAIN ST'], 3: ['', 'TRENTON', 'NJ', '08601', 'MERCER', 'U'],
    4: ['', 'N'], 8: ['', 'Y', '', '', '1'], 9.01: ['', 'SECOND', '311002', '12345', '10/01/2015', '10/02/2015'],
    10: ['', '2'], 11: ['', 'N'], 13: ['', 'N'], 14: ['', 'N'],
  })
  add('S-11', 'II', {
    1: ['', 'SECOND', '2015-10-03', '11'], 2: ['', '55 MAIN ST'], 3: ['', 'TRENTON', 'NJ', '08601', 'MERCER', 'U'],
    4: ['', '3', 'AB'], 5: ['', 'Y'], 6: ['', '3', '2016-01-01', 'GU01'], 7: ['', 'N'], 8: ['', 'Y', '10', '2'],
  })
  add('S-11', 'III', { 1.01: ['311002'], 3.01: ['311002'], 4: ['', '', '5'], 5.01: ['311002'] })
  add('N-1', '0', { 1: ['', '1'] })
  return cells
}
function check(cells: Cell[]) {
  const view = cmsView({ cells } as CostReport)
  const codes: string[] = []
  clinicChecks(view, '2025-01-01', view.get, code => codes.push(code))
  return codes
}
it('accepts a primary clinic with one consolidated FQHC', () => expect(check(clinic())).toEqual([]))
it.each([
  ['I', 3, 3, '123', '15000S'], ['I', 9.01, 2, '311999', '15100S'], ['I', 1, 2, '12', '15150S'],
  ['I', 9.01, 3, 'BAD', '15250S'], ['I', 8, 4, '2', '15450S'], ['I', 10, 1, '1', '15500S'],
  ['II', 1, 2, '2030-05-10', '15350S'], ['II', 4, 2, 'E', '15800S'], ['II', 6, 1, '8', '15900S'],
  ['III', 3.01, 0, '311003', '16100S'],
] as const)('checks S-11 %s line %s column %s', (part, line, col, value, code) => {
  const cells = clinic()
  cells.find(c => c.sheet === 'S-11' && c.part === part + '-CMS' && c.line === lc(line) && c.col === lc(col))!.value = value
  expect(check(cells)).toContain(code)
})
