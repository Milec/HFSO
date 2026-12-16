// Read a report at its original CMS coordinates (sheet / part / line / column as filed).
// ECR imports keep CMS data in three places: engine cells projected from a CMS field (`cmsKey`), source-only
// parts suffixed `-CMS` (base instance) or `-CMS-<indicator>` (another program/reclassification instance),
// and Worksheet A cost center labels in `-LABEL`. Reports built in workstation without a CMS source have no view.
import type { CostReport } from './types'

export interface CmsView {
  /** True when the report carries CMS-coordinate data (ECR / HCRIS import). */
  present: boolean
  /** Value at a CMS coordinate of the base instance; `instance` selects e.g. 'A6000E0'. */
  get(sheet: string, part: string, line: string, col: string, instance?: string): string | null
  /** Every [line, col, value] of one sheet/part instance. */
  cells(sheet: string, part: string, instance?: string): [string, string, string][]
  /** Instances present for a sheet/part: '' (base) plus each `-CMS-<indicator>`. */
  instances(sheet: string, part: string): string[]
  /** Workspace address holding a CMS coordinate (for jump-to), or the coordinate itself when absent. */
  where(sheet: string, part: string, line: string, col: string, instance?: string): string
  /** Worksheet A cost center lines reported on this filing (NNN.SS). */
  aLines: Set<string>
}

const key = (sheet: string, part: string, instance: string) => `${sheet}|${part}|${instance}`

export function cmsView(report: CostReport): CmsView {
  const groups = new Map<string, Map<string, string>>()
  const homes = new Map<string, string>()
  let home = ''
  const put = (sheet: string, part: string, instance: string, line: string, col: string, value: string | null) => {
    homes.set(`${key(sheet, part, instance)}|${line}/${col}`, home)
    if (value === null || value === '') return
    const g = key(sheet, part, instance)
    if (!groups.has(g)) groups.set(g, new Map())
    groups.get(g)!.set(`${line}/${col}`, value)
  }
  let present = false
  for (const c of report.cells) {
    home = `${c.sheet}/${c.part}/${c.line}/${c.col}`
    if (c.cmsKey) {
      const [sheet, part, line, col] = c.cmsKey.split('/')
      present = true
      const [base, instance = ''] = part.split('-CMS-')
      put(sheet, base, instance, line, col, c.value)
      continue
    }
    const m = /^(.*?)-(CMS|LABEL)(?:-([0-9A-Z*]{7}))?$/.exec(c.part)
    if (!m) continue
    present = true
    put(c.sheet, m[1], m[3] ?? '', c.line, c.col, c.value)
  }
  const aLines = new Set<string>()
  for (const cell of groups.get(key('A', '0', ''))?.keys() ?? []) if (cell.endsWith('/000.00')) aLines.add(cell.slice(0, 6))
  return {
    present,
    aLines,
    get: (sheet, part, line, col, instance = '') => groups.get(key(sheet, part, instance))?.get(`${line}/${col}`) ?? null,
    cells: (sheet, part, instance = '') => [...(groups.get(key(sheet, part, instance)) ?? new Map<string, string>())].map(([lc, v]) => [lc.slice(0, 6), lc.slice(7), v] as [string, string, string]),
    where: (sheet, part, line, col, instance = '') =>
      homes.get(`${key(sheet, part, instance)}|${line}/${col}`) ?? `${sheet}/${part}-CMS${instance ? `-${instance}` : ''}/${line}/${col}`,
    instances: (sheet, part) => [...groups.keys()].filter((g) => g.startsWith(`${sheet}|${part}|`)).map((g) => g.split('|')[2]).sort(),
  }
}

/** A Worksheet A line reference as filed ("30", "90.01", "052.00") → NNN.SS, or null. */
export function lineRef(v: string | null): string | null {
  if (v === null) return null
  const t = v.trim()
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null
  const [i, f = ''] = t.split('.')
  return `${i.padStart(3, '0')}.${(f + '00').slice(0, 2)}`
}
