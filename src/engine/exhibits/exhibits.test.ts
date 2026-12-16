import { readFileSync } from 'node:fs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { expect, it } from 'vitest'
import { load, HOSP } from '../../test/fixtures'
import { setCells } from '../report'
import { checkExhibit } from './check'
import { exhibitReview } from './reconcile'
import { exhibits, prepareTemplate, templateName, type Exhibit } from './templates'
import { readWorkbook } from './workbook'
import layouts from '../../data/exhibits/layouts.json'

const report = load(HOSP).parsed.report
const header = { ...report.header, providerName: 'A & B <test>', ccn: '001234', fyb: '2025-01-01', fye: '2025-12-31' }
const newer = { ...header, fyb: '2025-10-01', fye: '2026-09-30' }
const blank = (id: Exhibit) => new Uint8Array(readFileSync(__dirname + '/../../data/exhibits/' + id + '.xlsx'))
const base = { A: 'PrivateLast', B: 'PrivateFirst', C: '01/03/2025', D: '01/04/2025', E: 'PrivateAccount' }
const data = {
  '2A': { F: 'TEST', I: '02/01/2025', M: 'QMB', N: '01/04/2025', O: 'N', Q: '02/03/2025', R: '02/04/2025', U: '50', W: '10', X: '40' },
  '3A': { F: 'TEST', G: 'AA', H: 'R2', I: '3', J: '2', L: '1' },
  '3B': { F: '1', I: '100', Q: '30', S: '20', T: '50', U: '02/01/2025' },
  '3C': { F: '1', I: 'IP', J: '100', K: '25', L: '10', M: '10', N: '0', O: '5', P: '02/01/2025', Q: '80' },
}

// Populate synthetic rows in the actual CMS files, preserving the shared string table and styles.
function listing(id: Exhibit, changes: Record<string, string> = {}, h = header, second = false) {
  const parts = unzipSync(prepareTemplate(blank(id), id, h))
  const target = 'xl/worksheets/sheet' + (second ? 2 : 1) + '.xml'
  const cells = { ...base, ...data[id], ...changes }
  const start = layouts[id].start
  let xml = strFromU8(parts[target])
  for (const [ref, value] of Object.entries(id === '2A' ? { B9: 'Preparer', B10: '02/01/2026' } : { B8: 'Preparer', B9: '02/01/2026' })) {
    xml = xml.replace(new RegExp('<c r="' + ref + '"[^>]*/>'), '<c r="' + ref + '" t="inlineStr"><is><t>' + value + '</t></is></c>')
  }
  const row = Object.entries(cells).filter(([, value]) => value).map(([c, v]) => '<c r="' + c + start + '" t="inlineStr"><is><t>' + v + '</t></is></c>').join('')
  xml = xml.replace(new RegExp('<row r="' + start + '".*?</row>'), '<row r="' + start + '">' + row + '</row>')
  parts[target] = strToU8(xml)
  return zipSync(parts, { level: 1 })
}
it.each(exhibits)('prefills every %s template tab and keeps blank listings out of totals', id => {
  const book = prepareTemplate(blank(id), id, header)
  const names: string[] = []
  readWorkbook(book, (_, row, v) => {
    if (row === 3) names.push(v.B)
    if (row === 4) expect(v.B).toBe('001234')
  }, (_, msg) => { throw new Error(msg) })
  expect(names).toEqual(Array(id === '2A' || id === '3A' ? 2 : 1).fill(header.providerName))
  const checked = checkExhibit(book, templateName(id, header), id, header)
  expect(checked.rows).toBe(0)
  expect(checked.errors).toBe(1)
})
it.each(exhibits)('reads populated %s workbooks, ignores blank tabs and keeps patient values out of findings', id => {
  const result = checkExhibit(listing(id), templateName(id, header), id, header)
  expect(result.errors, JSON.stringify(result.issues)).toBe(0)
  expect(result.rows).toBe(1)
  expect(result.tabs).toBe(1)
  expect(JSON.stringify(result)).not.toContain('Private')
  expect(result.warnings).toBeGreaterThan(0) // Templates still have cached totals of zero.
})
it('checks collection dates, prior recoveries, debt ceiling and IP/OP classification', () => {
  const invalid = checkExhibit(listing('2A', { O: 'Y', Q: '03/01/2025', X: '41' }), 'Other.xlsm', '2A', header)
  expect(invalid.errors).toBe(3)
  expect(invalid.totals).toEqual({})
  const other = checkExhibit(listing('2A', { S: '20', T: '12/31/2024', X: '-20', N: '', I: '' }, header, true), 'MedicareBD.xlsx', '2A', header)
  expect(other.errors).toBe(0)
  expect(other.totals.OP.toString()).toBe('-20')
})
it('checks rehab columns, eligible days and the original date sequence', () => {
  const bad = checkExhibit(listing('3A', { I: '6', D: '01/02/2025' }, header, true), 'MedicaidEligDays.xlsx', '3A', header)
  expect(bad.errors).toBeGreaterThanOrEqual(2)
  const acute = checkExhibit(listing('3A'), 'MedicaidEligDays.xlsx', '3A', header)
  expect(acute.totals['24.3'].toString()).toBe('3')
})
it('uses the revised insurance code and transaction code only for applicable FYBs', () => {
  const data = { F: '4', G: 'Test', Q: '', S: '50', V: 'A-01' }
  const book = listing('3B', data, newer)
  const result = checkExhibit(book, 'Charity.xlsx', '3B', newer)
  expect(result.errors, JSON.stringify(result.issues)).toBe(0)
  expect(result.totals.insured.toString()).toBe('50')
  expect(strFromU8(unzipSync(book)['xl/worksheets/sheet1.xml'])).toContain('SUMIF(F15:F1048576,"4"')
  expect(checkExhibit(listing('3B', data), 'Charity.xlsx', '3B', header).errors).toBeGreaterThan(0)
  expect(checkExhibit(listing('3B', { ...data, V: '' }, newer), 'Charity.xlsx', '3B', newer).errors).toBe(1)
})
it('checks the 3C allocation cap and suppresses invalid totals', () => {
  const result = checkExhibit(listing('3C', { Q: '80.01' }), 'TotalBD.xlsx', '3C', header)
  expect(result.errors).toBe(1)
  expect(result.issues[0].where).toContain('Q14')
  expect(result.totals).toEqual({})
})
it('sums separate hospital and component workbooks and reads recalculated report values', () => {
  const file = listing('3C')
  const parts = unzipSync(file)
  const path = 'xl/worksheets/sheet1.xml'
  parts[path] = strToU8(strFromU8(parts[path]).replace(/<c r="B5"[^>]*\/>/, '<c r="B5" t="inlineStr"><is><t>111111</t></is></c>'))
  const results = [file, zipSync(parts)].map(x => checkExhibit(x, 'TotalBD.xlsx', '3C', header))
  const total = 'S-10/I-CMS/026.00/001.00'
  const r = setCells(report, [[total, '80'], ['S-10/II-CMS/026.00/001.00', '80']])
  const { comparisons } = exhibitReview(r, { derived: new Map([[total, '160']]) }, '3C', results)
  expect(comparisons.map(c => [c.listing, c.match])).toEqual([['160', true], ['80', true]])
})
it('rejects unreadable archives without echoing any content', () => {
  const result = checkExhibit(strToU8('PrivateRecord'), 'TotalBD.xlsx', '3C', header)
  expect(result.errors).toBeGreaterThan(0)
  expect(JSON.stringify(result)).not.toContain('Private')
})
