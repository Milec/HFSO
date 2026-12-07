// Immutable helpers over the normalized CostReport.
import { compareAddress, keyOf, parseKey } from './address'
import { lookupCell } from './catalog'
import { cmsCellDef } from './cmsGrid'
import { canonical, D } from './decimal'
import type { Address, Cell, CostReport, Header, Kind } from './types'

export function cellMap(report: CostReport): Map<string, Cell> {
  const m = new Map<string, Cell>()
  for (const c of report.cells) m.set(keyOf(c), c)
  return m
}

export function getValue(report: CostReport, key: string): string | null {
  const c = report.cells.find((x) => keyOf(x) === key)
  return c ? c.value : null
}

/** Returns a new report with the cell set (created per catalog if missing). value undefined → delete cell. */
export function setCell(report: CostReport, key: string, value: string | null | undefined): CostReport {
  const idx = report.cells.findIndex((c) => keyOf(c) === key)
  const cells = report.cells.slice()
  if (value === undefined) {
    if (idx >= 0) cells.splice(idx, 1)
  } else if (idx >= 0) {
    cells[idx] = { ...cells[idx], value }
  } else {
    const def = lookupCell(report.header.form, key) ?? cmsCellDef(report.header.form, key)
    const a = parseKey(key)
    const importedKind = a.part.includes('-CMS') ? cells.find((c) => c.sheet === a.sheet && c.part === a.part && c.col === a.col)?.kind : undefined
    cells.push({ ...a, kind: def?.kind ?? importedKind ?? 'text', role: def?.role ?? 'input', value })
    cells.sort(compareAddress)
  }
  let header = report.header
  header = syncHeaderFromS2(header, key, value ?? null)
  return { ...report, header, cells }
}

export function setCells(report: CostReport, updates: [string, string | null | undefined][]): CostReport {
  return updates.reduce((r, [k, v]) => setCell(r, k, v), report)
}

// Header ↔ S-2 aliasing: L3 C1 name, L3 C2 CCN, L20 C1 FYB, L20 C2 FYE.
export const S2_ALIASES: [string, keyof Header][] = [
  ['S-2/I/003.00/001.00', 'providerName'],
  ['S-2/I/003.00/002.00', 'ccn'],
  ['S-2/I/020.00/001.00', 'fyb'],
  ['S-2/I/020.00/002.00', 'fye'],
]

function syncHeaderFromS2(header: Header, key: string, value: string | null): Header {
  const alias = S2_ALIASES.find(([k]) => k === key)
  if (!alias || value === null) return header
  return { ...header, [alias[1]]: value }
}

export function setHeader(report: CostReport, patch: Partial<Header>): CostReport {
  let r: CostReport = { ...report, header: { ...report.header, ...patch } }
  for (const [k, h] of S2_ALIASES) {
    if (patch[h] !== undefined) {
      const idx = r.cells.findIndex((c) => keyOf(c) === k)
      if (idx >= 0) {
        const cells = r.cells.slice()
        cells[idx] = { ...cells[idx], value: String(patch[h]) }
        r = { ...r, cells }
      }
    }
  }
  return r
}

/** Normalize a value of the given kind for comparisons. */
export function normalizeValue(kind: Kind, v: string | null): string | null {
  if (v === null) return null
  if (kind === 'decimal') {
    try {
      return canonical(new D(v))
    } catch {
      return v
    }
  }
  return v
}

export function sameValue(kind: Kind, a: string | null, b: string | null): boolean {
  return normalizeValue(kind, a) === normalizeValue(kind, b)
}

export function inputCells(report: CostReport): Cell[] {
  return report.cells.filter((c) => {
    const def = lookupCell(report.header.form, keyOf(c))
    return (def ? def.role : c.role) === 'input'
  })
}

export function rowLines(report: CostReport, sheet: string, part: string): string[] {
  const set = new Set<string>()
  for (const c of report.cells) if (c.sheet === sheet && c.part === part) set.add(c.line)
  return [...set].sort()
}

export function nextRowLine(report: CostReport, sheet: string, part: string): string {
  const lines = rowLines(report, sheet, part)
  const max = lines.length ? Math.floor(Number(lines[lines.length - 1])) : 0
  return `${String(max + 1).padStart(3, '0')}.00`
}

export function cloneReport(r: CostReport): CostReport {
  return { version: 1, header: { ...r.header }, cells: r.cells.map((c) => ({ ...c })) }
}

export function addrEq(a: Address, b: Address): boolean {
  return keyOf(a) === keyOf(b)
}
