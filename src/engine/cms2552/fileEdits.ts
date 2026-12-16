import { julianToIso, mdyToIso } from '../ecr'
import type { FilingRecord, WriterIssue } from '../ecrWriter'
import { lc } from './ctx'

const STANDARD_CC_LINES: Record<number, [number, number]> = {
  1: [100, 149], 2: [200, 249], 3: [300, 300], 4: [400, 419], 30: [3000, 3000],
  40: [4000, 4000], 41: [4100, 4100], 43: [4300, 4300], 44: [4400, 4400], 45: [4500, 4500], 46: [4600, 4600],
  61: [6100, 6100], 62: [6200, 6229], 74: [7400, 7400], 77: [7700, 7700], 78: [7800, 7800],
  92: [9200, 9200], 94: [9400, 9400], 95: [9500, 9500], 100: [10000, 10000], 101: [10100, 10109], 102: [10200, 10200],
  105: [10500, 10500], 106: [10600, 10600], 107: [10700, 10700], 108: [10800, 10800], 109: [10900, 10900],
  110: [11000, 11000], 111: [11100, 11100], 113: [11300, 11300], 114: [11400, 11400], 115: [11500, 11519],
  116: [11600, 11604], 190: [19000, 19019], 191: [19100, 19119], 192: [19200, 19219], 193: [19300, 19319],
}
const isAgCode = (n: number) =>
  [500, 540, 550, 560, 570, 580, 1080, 1140, 1160].includes(n) || (n >= 590 && n <= 599)

// PRM-II §4095 Table 5 nonstandard cost center category ranges (line category: [minLine, maxLine])
type Category = 'GEN' | 'INP' | 'ANC' | 'OUT' | 'OTH' | 'SPC' | 'NON'
function lineCategory(l: number): Category | null {
  if (l >= 1 && l <= 23) return 'GEN'
  if (l >= 30 && l <= 46) return 'INP'
  if (l >= 50 && l <= 78) return 'ANC'
  if (l >= 88 && l <= 93) return 'OUT'
  if (l >= 94 && l <= 102) return 'OTH'
  if (l >= 105 && l <= 117) return 'SPC'
  if (l >= 190 && l <= 194) return 'NON'
  return null
}
function nonstandardCodeCategory(cn: number): Category | null {
  if ((cn >= 505 && cn <= 539) || (cn >= 550 && cn <= 599) || [1080, 1140, 1160].includes(cn) || (cn >= 1850 && cn <= 1899) || (cn >= 2300 && cn <= 2349)) return 'GEN'
  if ([2040, 2060, 2080, 2120, 2140, 2180, 4200, 4510].includes(cn) || (cn >= 2400 && cn <= 2449)) return 'INP'
  if ((cn >= 3020 && cn <= 3650 && cn % 100 !== 0) || (cn >= 3950 && cn <= 3999) || cn === 6250 || (cn >= 7697 && cn <= 7699)) return 'ANC'
  if ([4040, 4050].includes(cn) || (cn >= 4950 && cn <= 4999) || (cn >= 9201 && cn <= 9210)) return 'OUT'
  if ((cn >= 6630 && cn <= 6634) || (cn >= 6730 && cn <= 6734) || (cn >= 9850 && cn <= 9899)) return 'OTH'
  if ((cn >= 6950 && cn <= 6999) || (cn >= 8600 && cn <= 8619)) return 'SPC'
  if (cn >= 7950 && cn <= 7999) return 'NON'
  return null
}

// Valid CMS-2552-10 Table 2/3 7-character worksheet indicator prefix pattern
const VALID_WKSHT_RE = /^(?:S[0-9A-Z]|A[0678]|B[012]|C[01]|D[0-6]|E[0-59]|G[0-3]|H[0-5]|I[1-5]|J[1-4]|K[0-6]|L[01]|M[1-5]|N[1-5]|O[0-8]|U[1-5])[0-9A-Z*]{5}$/

/** Table 6 checks on the serialized records, independent of the import parser's tolerance. */
export function checkRecords(text: string, today: string): WriterIssue[] {
  const issues: WriterIssue[] = []
  const fail = (code: string, row: number, reason: string, level: 'error' | 'warning' = 'error') =>
    issues.push({ level, message: code + ' row ' + row + ': ' + reason })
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
  const ids = new Set<string>(), codes = new Set<string>(), aLines = new Set<string>()
  const type3LineRefs: { row: number; lineKey: string }[] = []
  const scuSubsA = new Set<number>()
  const scuRefs: { row: number; sub: number; wksht: string }[] = []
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
    if (r[0] === '3' && !VALID_WKSHT_RE.test(r.slice(1, 8))) {
      fail('20050', row, 'Unknown Table 3 worksheet indicator ' + r.slice(1, 8), 'warning')
    }
    const lineNum = Number(r.slice(10, 13))
    const subNum = Number(r.slice(13, 15).trim() || '0')
    const lineKey = lc(lineNum + subNum / 100)
    if (r.startsWith('2A000000')) {
      const code = r.slice(20, 25)
      if (!/^\d{5}$/.test(code) || codes.has(code)) fail('10655', row, 'Invalid or duplicate cost center code ' + code)
      codes.add(code)
      aLines.add(lineKey)
      if (lineNum === 35 && subNum > 0) scuSubsA.add(subNum)
      if (/^\d{5}$/.test(code)) {
        const cn = Number(code)
        const expected = subNum === 0 ? STANDARD_CC_LINES[lineNum] : undefined
        if (expected && (cn < expected[0] || cn > expected[1])) {
          fail('10700', row, `Standard line ${lineNum} cannot use cost center code ${code}`)
          fail('20150', row, `Standard cost center line ${lineNum} code ${code} modified`, 'warning')
        }
        // Check 20200: if code belongs to a standard line range, it must appear on that line (or its subscript)
        for (const [stdLine, [lo, hi]] of Object.entries(STANDARD_CC_LINES)) {
          if (cn >= lo && cn <= hi && lineNum !== Number(stdLine)) {
            fail('20200', row, `Standard cost center code ${code} belongs on line ${stdLine}`, 'warning')
            break
          }
        }
        // Check 20250: nonstandard cost center codes must stay within their Table 5 category
        const nsCat = nonstandardCodeCategory(cn)
        const lCat = lineCategory(lineNum)
        if (nsCat && lCat && nsCat !== lCat) {
          fail('20250', row, `Nonstandard code ${code} (${nsCat}) cannot be placed on line ${lineNum} (${lCat})`, 'warning')
        }
        if (isAgCode(cn) && lineNum !== 5) {
          fail('20350', row, `A&G cost center code ${code} must appear on line 5 or its subscripts`, 'warning')
        }
      }
    }
    if (r[0] === '3') {
      const w = r.slice(1, 8)
      if (subNum > 0) {
        if ((w === 'S300001' && lineNum === 12) ||
          (/^(B00000[123]|B100000|C000001|D00[A-Z]181|L100001)$/.test(w) && lineNum === 35) ||
          (/^D10[A-Z]181$/.test(w) && lineNum === 47)) {
          scuRefs.push({ row, sub: subNum, wksht: w })
        }
      }
      if (/^(A000000|B000001|C000001)/.test(w) && ((lineNum >= 1 && lineNum <= 117) || (lineNum >= 190 && lineNum <= 194))) {
        type3LineRefs.push({ row, lineKey })
      }
    }
    const value = r.slice(20).trim()
    if (r[0] === '3' && /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(value)) {
      if (value.length !== 10) fail('10250', row, 'Expected MM/DD/YYYY')
      const date = mdyToIso(value)
      if (!date || date > today) fail('11000', row, 'Invalid or future date')
    }
  }
  if (aLines.size > 0) {
    const reported = new Set<string>()
    for (const ref of type3LineRefs) {
      if (!aLines.has(ref.lineKey) && !reported.has(ref.lineKey)) {
        reported.add(ref.lineKey)
        fail('10800', ref.row, 'Missing Type 2 cost center record for line ' + ref.lineKey)
      }
    }
    const reportedScu = new Set<string>()
    for (const ref of scuRefs) {
      const k = `${ref.wksht}:${ref.sub}`
      if (!scuSubsA.has(ref.sub) && !reportedScu.has(k)) {
        reportedScu.add(k)
        fail('10750', ref.row, `Special care subscript .${String(ref.sub).padStart(2, '0')} on ${ref.wksht} missing on Worksheet A line 35`)
      }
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
    if (r.wkshtCd === 'C000001' && ['6', '7'].includes(r.colToken) && Number(r.value) < 0) {
      issues.push({ level: 'warning', address: r.address, message: '20000: Negative value in positive-usage field ' + r.address })
    }
    const ucm = r.wkshtCd === 'B100000' && ['203.00', '205.00', '207.00'].includes(r.line)
    const hvbp = r.wkshtCd === 'E00A18A' && ['070.90', '101.00'].includes(r.line)
    const width = ucm ? 13 : hvbp ? 12 : 11
    if (r.value.length > width) issues.push({ level: 'error', address: r.address,
      message: '10900: ' + r.address + ' exceeds ' + width + ' positions' })
  }
  // 10950: Total must equal sum of its parts (verify C Part I C6 lines 30–117 vs L200)
  const c6Parts = records.filter(r => r.type === '3' && r.wkshtCd === 'C000001' && r.colToken === '6' && Number(r.line) >= 30 && Number(r.line) < 118)
  const c6Tot = records.find(r => r.type === '3' && r.wkshtCd === 'C000001' && r.colToken === '6' && r.line === '200.00')
  if (c6Tot && c6Parts.length > 0) {
    const sumParts = c6Parts.reduce((s, r) => s + Number(r.value), 0)
    if (Math.abs(sumParts - Number(c6Tot.value)) > 1) {
      issues.push({ level: 'error', address: c6Tot.address, message: '10950: C Part I C6 total ' + c6Tot.value + ' does not equal sum of parts ' + sumParts })
    }
  }
  return issues
}
