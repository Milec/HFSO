import { expect, it } from 'vitest'
import { checkRecords } from './fileEdits'
import { specForPeriod } from '../ecrWriter'

const header = '10000000000 1   310111202500120253651A09P00120260012025365\r\n'
const data = '3A000000   30    1                 1\r\n'
it('selects the effective ECR date at a transmittal boundary', () => {
  expect(specForPeriod('2026-06-29')).toBe('2025365')
  expect(specForPeriod('2026-06-30')).toBe('2026181')
  expect(checkRecords(header + data, '2026-01-01')).toEqual([])
})
it.each([
  ['10000', header + '5 INVALID\r\n'],
  ['10050', header + '3'.repeat(61) + '\r\n'],
  ['10100', header + data.toLowerCase()],
  ['10150', header.replace('\r\n', '\n')],
  ['10200', header.replace('310111', 'A10111')],
  ['10300', header.replace('2025001', '2025366')],
  ['10350', header.replace('2025001', '2025365')],
  ['10400', header.replace('A09', '   ')],
  ['10450', data + header],
  ['10500', header + data + data],
  ['10650', header + data.replace('30', '3A')],
  ['10700', header + '2A000000   30    0  09999ADULTS & PEDIATRICS\r\n'],
  ['10750', header + '2A000000   30    0  03000ADULTS & PEDS\r\n3S300001   12 1    8                 5\r\n'],
  ['10800', header + '2A000000    1    0  00100CAP REL BLDG\r\n' + data],
  ['20050', header + '3Z999999   30    1                 1\r\n'],
  ['20150', header + '2A000000   30    0  09999ADULTS & PEDIATRICS\r\n'],
  ['20200', header + '2A000000   50    0  03000WRONG LINE\r\n'],
  ['20250', header + '2A000000   50    0  02060NICU IN ANCILLARY\r\n'],
  ['20350', header + '2A000000   30    0  00500ADMIN & GENERAL\r\n'],
  ['11000', header.replace('2026001', '2026002')],
])('rejects a record violating edit %s', (code, text) => {
  expect(checkRecords(text, '2026-01-01').some(i => i.message.startsWith(code))).toBe(true)
})
