import { julianToIso, mdyToIso } from '../ecr'
import type { FilingRecord, WriterIssue } from '../ecrWriter'
import { lc } from './ctx'

/** Table 6 checks on the serialized records, independent of the import parser's tolerance. */
export function checkRecords(text: string, today: string): WriterIssue[] {
  const issues: WriterIssue[] = []
  const fail = (code: string, row: number, reason: string) =>
    issues.push({ level: 'error', message: code + ' row ' + row + ': ' + reason })
  const rows = text.split(/\r\n|\n|\r/)
  if (!text.endsWith('\r\n') || /\r(?!\n)|(?<!\r)\n/.test(text)) fail('10150', 1, 'Terminate each record with CRLF')
  if (rows.at(-1) === '') rows.pop()
  const h = rows[0] ?? ''
  if (!/^1[A-Z0-9 ]{10} 1   \d{20}1[A-Z0-9]{3}[PM]\d{17}$/.test(h))
    fail('10450', 1, 'Invalid Type 1 record 1 or missing header')
  if (!/^\d{6}$/.test(h.slice(16, 22))) fail('10200', 1, 'CCN must have six digits')
  if (!/^[A-Z0-9]{3}$/.test(h.slice(37, 40))) fail('10400', 1, 'Malformed vendor code')
  const dates = [22, 29, 44, 51].map(i => julianToIso(h.slice(i, i + 7)))
  if (dates.includes(null)) fail('10300', 1, 'Invalid Julian date')
  if (dates.some(d => d && d > today)) fail('11000', 1, 'Header contains a future date')
  if (dates[0] && dates[1] && dates[0] >= dates[1]) fail('10350', 1, 'FYB must precede FYE')
  const ids = new Set<string>(), codes = new Set<string>()
  for (const [index, r] of rows.entries()) {
    const row = index + 1
    if (!/^[1-4]/.test(r)) fail('10000', row, 'Unknown record type')
    if (r.length > 60 || /[^ -~]/.test(r)) fail('10050', row, 'Expected at most 60 printable ASCII characters')
    if (!/^4|^1 {11}3/.test(r) && /[a-z]/.test(r)) fail('10100', row, 'Expected uppercase text')
    const id = r.slice(0, 20)
    if (ids.has(id)) fail('10500', row, 'Duplicate identifier ' + id)
    ids.add(id)
    if (!/^[23]/.test(r)) continue
    const num = (a: number, b: number, optional = false) => {
      const token = r.slice(a, b)
      return (optional && !token.trim()) || /^ *\d+$/.test(token)
    }
    const recon = /^3B[01]0000[012]/.test(r) && /^ *\d+A$/.test(r.slice(15, 18))
    if (!num(10, 13) || !num(13, 15, true) || (!num(15, 18) && !recon) || !num(18, 20, true))
      fail('10650', row, 'Invalid worksheet coordinates')
    if (r.startsWith('2A000000')) {
      const code = r.slice(20, 25)
      if (!/^\d{5}$/.test(code) || codes.has(code)) fail('10655', row, 'Invalid or duplicate cost center code ' + code)
      codes.add(code)
    }
    const value = r.slice(20).trim()
    if (r[0] === '3' && /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(value)) {
      if (value.length !== 10) fail('10250', row, 'Expected MM/DD/YYYY')
      const date = mdyToIso(value)
      if (!date || date > today) fail('11000', row, 'Invalid or future date')
    }
  }
  return issues
}

/** Check typed amounts before display formatting and match variable B columns to A labels. */
export function checkFields(records: FilingRecord[]): WriterIssue[] {
  const issues: WriterIssue[] = []
  const labels = new Set(records.filter(r => r.type === '2' && r.wkshtCd === 'A000000').map(r => r.line))
  const missing = new Set<string>()
  for (const r of records) {
    if (r.type !== '3') continue
    const col = Number(r.colToken)
    if (/^B[01]0000[012]$/.test(r.wkshtCd) && col >= 1 && col <= 23) {
      const line = lc(col + Number(r.subcol) / 100)
      if (!labels.has(line) && !missing.has(line)) {
        missing.add(line)
        issues.push({ level: 'error', address: r.address, message: '10600: Missing Worksheet A label for allocation column ' + line })
      }
    }
    if (r.valueType !== 'numeric') continue
    const ucm = r.wkshtCd === 'B100000' && ['203.00', '205.00', '207.00'].includes(r.line)
    const hvbp = r.wkshtCd === 'E00A18A' && ['070.90', '101.00'].includes(r.line)
    const width = ucm ? 13 : hvbp ? 12 : 11
    if (r.value.length > width) issues.push({ level: 'error', address: r.address,
      message: '10900: ' + r.address + ' exceeds ' + width + ' positions' })
  }
  return issues
}
