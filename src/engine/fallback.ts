// Portable CSV, HCRIS public extract and ECR raw-inspection fallbacks — MCRX_FORMAT_SPEC.md "CMS and public data adapters".
import { compareAddress, isValidAddress, keyOf, pad } from './address'
import { lookupCell } from './catalog'
import { parseCsv, toCsv } from './csv'
import { validateHeader, validateLexical } from './mcrx'
import type { Cell, CostReport, Header, Kind, Role } from './types'

export const PORTABLE_HEADER = ['sheet', 'part', 'line', 'col', 'kind', 'role', 'value']

export function exportPortableCsv(report: CostReport): string {
  return toCsv([PORTABLE_HEADER, ...report.cells.slice().sort(compareAddress).map((c) => [c.sheet, c.part, c.line, c.col, c.kind, c.role, c.value])])
}

/** Batch-validate a portable CSV; metadata (header) is supplied separately. All-or-nothing. */
export function parsePortableCsv(text: string, header: Header): { report: CostReport | null; errors: string[] } {
  const rows = parseCsv(text)
  const errors: string[] = []
  if (!rows.length || rows[0].map((s) => s.trim()).join(',') !== PORTABLE_HEADER.join(','))
    return { report: null, errors: [`Header must be exactly "${PORTABLE_HEADER.join(',')}"`] }
  errors.push(...validateHeader(header as unknown as Record<string, string>))
  const cells: Cell[] = []
  const seen = new Set<string>()
  rows.slice(1).forEach((r, i) => {
    const n = i + 2
    if (r.length !== 7) return errors.push(`Row ${n}: expected 7 fields`)
    const [sheet, part, line, col, kind, role, rawValue] = r
    const c: Cell = { sheet, part, line, col, kind: kind as Kind, role: role as Role, value: null }
    if (!isValidAddress(c)) return errors.push(`Row ${n}: invalid address ${keyOf(c)}`)
    if (!['decimal', 'text', 'date', 'boolean'].includes(kind)) return errors.push(`Row ${n}: unknown kind "${kind}"`)
    if (!['input', 'derived'].includes(role)) return errors.push(`Row ${n}: unknown role "${role}"`)
    const key = keyOf(c)
    if (seen.has(key)) return errors.push(`Row ${n}: duplicate address ${key}`)
    seen.add(key)
    c.value = kind === 'text' ? rawValue : rawValue.trim() === '' ? null : rawValue.trim()
    if (c.value !== null) {
      const lex = validateLexical(c.kind, c.value)
      if (lex) return errors.push(`Row ${n}: ${lex}`)
    }
    const def = lookupCell(header.form, key)
    if (def && def.kind !== c.kind) return errors.push(`Row ${n}: kind conflicts with catalog (${def.kind})`)
    if (def) c.role = def.role
    cells.push(c)
  })
  if (errors.length) return { report: null, errors }
  return { report: { version: 1, header, cells: cells.sort(compareAddress) }, errors }
}

// ------------------------------------------------------------------ HCRIS

/** Versioned demo dictionary: HCRIS WKSHT_CD → workstation sheet/part (CMS-2552-10 subset). */
export const HCRIS_DICTIONARY_2552_10: Record<string, { sheet: string; part: string }> = {
  S000001: { sheet: 'S', part: 'I' },
  S200001: { sheet: 'S-2', part: 'I' },
  S300001: { sheet: 'S-3', part: 'I' },
  A000000: { sheet: 'A', part: '0' },
  A600000: { sheet: 'A-6', part: '0' },
  A800000: { sheet: 'A-8', part: '0' },
  B000001: { sheet: 'B', part: 'I' },
  B100000: { sheet: 'B-1', part: '0' },
  C000001: { sheet: 'C', part: 'I' },
  D000001: { sheet: 'D', part: 'I' },
  E00A18A: { sheet: 'E', part: 'A' },
  G000000: { sheet: 'G', part: '0' },
  G200000: { sheet: 'G-2', part: '0' },
  G300000: { sheet: 'G-3', part: '0' },
}

export interface HcrisReportRow {
  recNum: string
  provider: string
  fyb: string
  fye: string
  status: string
}

const mdy = (s: string) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim())
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : s.trim()
}

export function hcrisReports(rptCsv: string): HcrisReportRow[] {
  return parseCsv(rptCsv)
    .filter((r) => /^\d+$/.test((r[0] ?? '').trim()))
    .map((r) => ({ recNum: r[0].trim(), provider: (r[2] ?? '').trim(), status: (r[4] ?? '').trim(), fyb: mdy(r[5] ?? ''), fye: mdy(r[6] ?? '') }))
}

export interface HcrisImport {
  cells: Cell[]
  unknownCodes: string[]
  duplicates: string[]
  report: HcrisReportRow | null
  ambiguous: boolean
}

/** Join NMRC/ALPHA rows for one RPT_REC_NUM; line/col codes carry two implied decimals. Analytical import. */
export function importHcris(rptCsv: string, nmrcCsv: string, alphaCsv: string, recNum: string): HcrisImport {
  const reports = hcrisReports(rptCsv).filter((r) => r.recNum === recNum)
  const cells = new Map<string, Cell>()
  const unknown = new Set<string>()
  const dup: string[] = []
  const code = (s: string) => pad((Number(s.trim()) / 100).toFixed(2))
  const take = (csv: string, kind: 'num' | 'alpha') => {
    for (const r of parseCsv(csv)) {
      if ((r[0] ?? '').trim() !== recNum) continue
      const map = HCRIS_DICTIONARY_2552_10[(r[1] ?? '').trim()]
      if (!map) {
        unknown.add((r[1] ?? '').trim())
        continue
      }
      const c: Cell = { ...map, line: code(r[2] ?? '0'), col: code(r[3] ?? '0'), kind: 'text', role: 'input', value: (r[4] ?? '').trim() }
      const key = keyOf(c)
      if (cells.has(key)) dup.push(key)
      const def = lookupCell('CMS-2552-10', key)
      c.kind = def?.kind ?? (kind === 'num' ? 'decimal' : 'text')
      c.role = def?.role ?? 'input'
      cells.set(key, c)
    }
  }
  take(nmrcCsv, 'num')
  take(alphaCsv, 'alpha')
  return { cells: [...cells.values()].sort(compareAddress), unknownCodes: [...unknown], duplicates: dup, report: reports[0] ?? null, ambiguous: reports.length > 1 }
}

// ------------------------------------------------------------------ ECR

export interface EcrInspection {
  lines: { no: number; text: string; recordType: string }[]
  recordTypes: Record<string, number>
  message: string
}

/** Raw inspection only: no verified fixed-width dialect is installed. Raw lines are retained. */
export function inspectEcr(text: string): EcrInspection {
  const lines = text.split(/\r?\n/).filter((l) => l.length).map((t, i) => ({ no: i + 1, text: t, recordType: t.slice(0, 2) }))
  const recordTypes: Record<string, number> = {}
  for (const l of lines) recordTypes[l.recordType] = (recordTypes[l.recordType] ?? 0) + 1
  return {
    lines, recordTypes,
    message: 'CMS ECR fixed-width filing data requires an explicitly selected form/revision with matching PRM record definitions (Ch. 40 §4095 / Ch. 41). No verified dialect adapter is installed, so this file is shown for raw inspection; use the portable CSV path for structured import.',
  }
}
