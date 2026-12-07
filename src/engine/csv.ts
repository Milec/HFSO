/** RFC-4180-ish CSV parser (quoted fields, CRLF). Returns rows of string cells. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let q = false
  const s = text.replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (q) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"'
          i++
        } else q = false
      } else field += ch
    } else if (ch === '"') q = true
    else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''))
}

export function toCsv(rows: (string | null)[][]): string {
  const esc = (s: string | null) => {
    const v = s ?? ''
    return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
  }
  return rows.map((r) => r.map(esc).join(',')).join('\n') + '\n'
}

export function csvObjects(text: string, expected: string[]): { rows: Record<string, string>[]; headerError: string | null } {
  const all = parseCsv(text)
  if (!all.length) return { rows: [], headerError: 'File is empty' }
  const header = all[0].map((h) => h.trim())
  if (header.join(',') !== expected.join(','))
    return { rows: [], headerError: `Expected header "${expected.join(',')}" but found "${header.join(',')}"` }
  return { rows: all.slice(1).map((r) => Object.fromEntries(expected.map((h, i) => [h, (r[i] ?? '').trim()]))), headerError: null }
}
