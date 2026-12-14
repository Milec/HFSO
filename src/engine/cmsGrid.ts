import { cmsCatalogFor, cmsColumn, type CmsColumn, type CmsRow, type CmsWorksheet } from '../data/cmsCatalog'
import { keyOf, pad, parseKey } from './address'
import type { CalcResult } from './calc'
import { lookupCell, type CellDef } from './catalog'
import { projectCms } from './cmsProjection'
import type { Cell, Form } from './types'

function coordinates(coordinate: string): [number, string, number] {
  const [base, sub] = coordinate.split('.')
  return [parseInt(base, 10) || 0, base.replace(/^\d+/, ''), Number(sub)]
}

export function compareCmsCoordinates(a: string, b: string): number {
  const [mainA, letterA, subA] = coordinates(a)
  const [mainB, letterB, subB] = coordinates(b)
  return mainA - mainB || letterA.localeCompare(letterB) || subA - subB
}

function mergeCoordinates<T>(items: T[], observed: Iterable<string>, id: (item: T) => string, make: (key: string, base?: T) => T): T[] {
  const known = new Map(items.map((item) => [id(item), item]))
  const merged = items.slice()
  for (const key of [...new Set(observed)].sort(compareCmsCoordinates)) {
    if (known.has(key)) continue
    const baseKey = key.replace(/\.\d{2}$/, '.00')
    const base = known.get(baseKey)
    const position = base
      ? merged.findIndex((item, index) => index > merged.indexOf(base)
        && (id(item).split('.')[0] !== baseKey.split('.')[0] || compareCmsCoordinates(id(item), key) > 0))
      : merged.findIndex((item) => compareCmsCoordinates(id(item), key) > 0)
    merged.splice(position < 0 ? merged.length : position, 0, make(key, base))
  }
  return merged
}

const numbered = (sheet: string, part: string, line: number, col: number) => `${sheet}/${part}/${pad(line)}/${pad(col)}`

/** Explicit links for outputs whose coordinates differ from the engine's analytical layout. */
const HOSPITAL_LINKS: Record<string, string> = {
  [numbered('E', 'A', 74, 1)]: numbered('E', 'A', 15, 1),
  [numbered('G-3', '0', 3, 1)]: numbered('G-3', '0', 1, 1),
  [numbered('G-3', '0', 4, 1)]: numbered('G-3', '0', 2, 1),
  [numbered('G-3', '0', 29, 1)]: numbered('G-3', '0', 4, 1),
}

export function cmsEngineKey(form: Form, sheet: CmsWorksheet, line: string, col: string): string | undefined {
  const key = `${sheet.sheet}/${sheet.part}/${line}/${col}`
  const hospital = form === 'CMS-2552-10'
  if (hospital && HOSPITAL_LINKS[key]) return HOSPITAL_LINKS[key]
  // These engine entries represent a dedicated analytical measure. Do not overlay them on unrelated printed fields.
  if (sheet.sheet === 'S' || (!hospital && sheet.sheet === 'E' && sheet.part === 'II')) return
  if (hospital && sheet.sheet === 'B' && col === '024.00') return
  if (hospital && sheet.sheet === 'D' && sheet.part === 'V' && col === '001.00')
    return `C/I/${line}/003.00`
  if (sheet.sheet === 'G' && col === '001.00' && !hospital) {
    const target = sheet.rows.find((row) => row.line === line)?.label.match(/^Total (assets|liabilities(?! and)|fund balances)/i)?.[1].toLowerCase()
    if (target) return numbered('G', '0', target === 'assets' ? 1 : target === 'liabilities' ? 2 : 3, 1)
    return
  }
  if (sheet.sheet === 'G-3' && !hospital) return
  if (hospital && sheet.sheet === 'G-3' && col === '001.00' && ['001.00', '002.00', '024.00'].includes(line)) {
    if (line === '001.00') return numbered('G-2', '0', 1, 1)
    if (line === '002.00') return numbered('G-2', '0', 1, 2)
  }
  if (sheet.sheet === 'D' && sheet.part === 'I' && hospital) return
  if (sheet.sheet === 'D' && sheet.part === 'I' && col === '001.00') return `C/0/${line}/003.00`
  const projected = projectCms(form, { sheet: sheet.sheet, part: sheet.part, program: sheet.cmsCode?.slice(3, 6) }, line, col)
  return projected.how === 'retained' || projected.fallback ? undefined : projected.key
}

export interface CmsGridCell {
  def: CellDef
  value: string | null
}

export function buildCmsGrid(form: Form, sheet: CmsWorksheet, cells: ReadonlyMap<string, Cell>, derived: CalcResult['derived'], instance?: string) {
  const lineIds = new Set<string>()
  const colIds = new Set<string>()
  const linked = new Map<string, Cell>()
  const lineLabels = new Map<string, string>()
  const colLabels = new Map<string, { line: string; label: string }[]>()
  const usesCenters = ['A', 'B', 'B-1', 'C', 'D'].includes(sheet.sheet)
  const prefix = `${sheet.sheet}/`
  const part = instance ?? sheet.part
  const storagePart = instance ?? `${part}-CMS`
  const source = (line: string, col: string) => `${prefix}${storagePart}/${line}/${col}`
  const publishedColumns = sheet.columns.map((column) => ({ ...column, col: cmsColumn(sheet.sheet, column) }))
  const publishedColumnIds = new Set(publishedColumns.map(({ col }) => col))
  const publishedLineIds = new Set(sheet.rows.map(({ line }) => line))
  let retainedCount = 0
  const pickDirect = (key: string) => !lookupCell(form, key) ? cells.get(key) : undefined

  for (const cell of cells.values()) {
    if (cell.cmsKey) {
      const address = parseKey(cell.cmsKey)
      if (address.sheet === sheet.sheet && address.part === part) {
        linked.set(cell.cmsKey, cell)
        lineIds.add(address.line)
        colIds.add(address.col)
        if (!publishedLineIds.has(address.line) || !publishedColumnIds.has(address.col)) retainedCount++
      }
      if (usesCenters && address.sheet === 'A' && address.part === '0' && address.col === '000.00' && cell.value)
        lineLabels.set(address.line, cell.value)
    }
    if (usesCenters && cell.sheet === 'A' && cell.col === '000.00' && cell.part === '0-CMS' && cell.value)
      lineLabels.set(cell.line, cell.value)
    if (cell.sheet !== sheet.sheet) continue
    if ((cell.part === `${part}-LABEL` || cell.part === `${part}-HEADING`) && cell.value) {
      if (cell.part.endsWith('-HEADING')) {
        const col = cell.col === '000.00' ? cell.line : cell.col
        const segments = colLabels.get(col) ?? []
        segments.push({ line: cell.line, label: cell.value })
        colLabels.set(col, segments)
        colIds.add(col)
      } else {
        lineLabels.set(cell.line, cell.value)
        lineIds.add(cell.line)
      }
    }
    if (!cell.cmsKey && (cell.part === storagePart || (!instance && cell.part === part && !lookupCell(form, keyOf(cell))))) {
      lineIds.add(cell.line)
      colIds.add(cell.col)
      if (!publishedLineIds.has(cell.line) || !publishedColumnIds.has(cell.col)) retainedCount++
    }
    if (!cell.cmsKey && !instance && cell.part === part && publishedColumns.some((column) => cmsEngineKey(form, sheet, cell.line, column.col) === keyOf(cell))) {
      lineIds.add(cell.line)
      if (sheet.sheet === 'A' && cell.col === '001.00' && cell.value) lineLabels.set(cell.line, cell.value)
    }
  }
  if (usesCenters && sheet.sheet !== 'A') {
    for (const cell of cells.values()) {
      if (cell.sheet === 'A' && cell.part === '0' && cell.col === '001.00' && cell.value && !lineLabels.has(cell.line))
        lineLabels.set(cell.line, cell.value)
    }
  }

  const rows = mergeCoordinates(sheet.rows, lineIds, (row) => row.line,
    (line, base): CmsRow => ({ line, label: base ? `${base.label} (${Number(line)})` : `Line ${Number(line)}`, section: base?.section, columnOverrides: base?.columnOverrides }))
    .map((row) => ({ ...row, label: lineLabels.get(row.line) ?? row.label }))
  const columns = mergeCoordinates(publishedColumns, colIds, (col) => col.col,
    (col, base): CmsColumn => ({ col, label: base?.label ?? 'Imported field', kind: base?.kind ?? 'text', role: base?.role ?? 'input' }))
    .map((col) => ({ ...col, label: colLabels.get(col.col)?.sort((a, b) => compareCmsCoordinates(a.line, b.line))
      .map(({ label }) => label).join(' ').replace(/- (?=[A-Za-z])/g, '') ?? col.label }))

  const cell = (row: CmsRow, column: CmsColumn): CmsGridCell => {
    const rawKey = source(row.line, column.col)
    const directKey = `${prefix}${part}/${row.line}/${column.col}`
    const exact = linked.get(directKey)
    const imported = exact ?? cells.get(rawKey) ?? (!instance ? pickDirect(directKey) : undefined)
    const alias = instance ? undefined : cmsEngineKey(form, sheet, row.line, column.col)
    const candidate = exact ? keyOf(exact) : alias
    const candidateCell = candidate ? cells.get(candidate) : undefined
    const engine = candidate && (exact || !candidateCell?.cmsKey || candidateCell.cmsKey === directKey || derived.has(candidate))
      ? lookupCell(form, candidate) : null
    const field = { ...column, ...row.columnOverrides?.[column.col] }
    if (engine && (exact || !imported || engine.role === 'derived' || alias === directKey)) {
      return {
        def: { ...engine, label: field.label },
        value: derived.get(engine.key) ?? cells.get(engine.key)?.value ?? imported?.value ?? null,
      }
    }
    const kind = imported?.kind ?? field.kind
    const key = imported ? keyOf(imported) : rawKey
    const isDerived = derived.has(key)
    const isRatio = isDerived && (
      (sheet.sheet === 'C' && ['009.00', '010.00', '011.00'].includes(column.col))
      || (sheet.sheet === 'D' && column.col === '001.00')
      || (sheet.sheet === 'B-1' && row.line === '203.00')
      || (sheet.sheet === 'E' && ['019.00', '021.00', '032.00'].includes(row.line))
    )
    return {
      def: {
        key,
        kind: isDerived ? 'decimal' : kind,
        label: field.label,
        role: isDerived ? 'derived' : (imported?.role ?? (field.role === 'derived' ? 'derived' : 'input')),
        unit: isDerived ? (isRatio ? 'ccr' : 'count') : (kind === 'decimal' ? 'count' : kind === 'boolean' ? 'bool' : kind),
      },
      value: isDerived ? (derived.get(key) ?? null) : (imported?.value ?? null),
    }
  }
  const countValues = (): number => {
    let candidates = rows
    if (sheet.sheet === 'B' || sheet.sheet === 'B-1') {
      const candidateLines = new Set(lineIds)
      for (const [key, value] of derived) {
        if (value !== null && key.startsWith(prefix)) candidateLines.add(parseKey(key).line)
      }
      candidates = rows.filter((row) => candidateLines.has(row.line))
    }
    return candidates.reduce((sum, row) => sum + columns.filter((col) => hasCmsValue(cell(row, col).value)).length, 0)
  }
  return { rows, columns, cell, countValues, retainedCount }
}

export function filterCmsGrid(grid: ReturnType<typeof buildCmsGrid>, populated: boolean, query: string) {
  const search = query.trim().toLowerCase()
  const columns = populated ? grid.columns.filter((col) => grid.rows.some((row) => hasCmsValue(grid.cell(row, col).value))) : grid.columns
  const rows = grid.rows.filter((row) =>
    (!search || `${row.line} ${Number(row.line)} ${row.label} ${row.section ?? ''} ${row.costCenterCode ?? ''}`.toLowerCase().includes(search))
    && (!populated || row.isHeader || columns.some((col) => hasCmsValue(grid.cell(row, col).value))))
  return { rows, columns }
}

export const hasCmsValue = (value: string | null): boolean => value !== null && value !== ''

/** Recognize ECR and adaptive XML component/program storage parts. */
export function cmsInstance(part: string, base: string): boolean {
  return part.startsWith(`${base}-`) && !/-(CMS|LABEL|HEADING)$/.test(part)
}

export function cmsCellDef(form: Form, key: string): CellDef | null {
  const { sheet, part, line, col } = parseKey(key)
  const layout = cmsCatalogFor(form).worksheets.find((s) => s.sheet === sheet && (part === `${s.part}-CMS` || cmsInstance(part, s.part)))
  const column = layout?.columns.find((c) => cmsColumn(sheet, c) === col)
    ?? layout?.columns.find((c) => cmsColumn(sheet, c) === col.replace(/\.\d{2}$/, '.00'))
  if (!column) return null
  const row = layout?.rows.find((r) => r.line === line)
    ?? layout?.rows.find((r) => r.line === line.replace(/\.\d{2}$/, '.00'))
  const field = { ...column, ...row?.columnOverrides?.[col] }
  return { key, label: field.label, kind: field.kind, role: field.role === 'derived' ? 'derived' : 'input',
    unit: field.kind === 'decimal' ? 'count' : field.kind === 'boolean' ? 'bool' : field.kind }
}
