import { pad } from '../engine/address'
import { A6_RE, decodeWkshtCd, headingDataCode } from '../engine/cmsWorksheets'
import type { Form, Kind } from '../engine/types'

interface Field {
  label: string
  kind: Kind
  role: 'input' | 'derived' | 'mixed'
}

export interface CmsRow {
  line: string
  label: string
  section?: string
  isTotal?: boolean
  isHeader?: boolean
  costCenterCode?: string
  columnOverrides?: Record<string, Partial<Field>>
}

export interface CmsColumn extends Field {
  col: string
  printedCol?: string
  cmsCol?: string
  recordType?: number
  unit?: string
}

export interface CmsWorksheet {
  sheet: string
  part: string
  title: string
  cmsCode: string | null
  cmsCodeVariants?: string[]
  cmsCodePattern?: string
  headingCode?: string
  source: unknown
  rows: CmsRow[]
  columns: CmsColumn[]
}

interface CmsCatalog {
  schemaVersion: number
  form: Form
  chapter: number
  transmittal: number
  source: unknown
  worksheets: CmsWorksheet[]
}

const bundled = import.meta.glob<CmsCatalog>([
  '../../docs/cms-catalog/cms-2552-10.json',
  '../../docs/cms-catalog/cms-2540-10.json',
], { eager: true, import: 'default' })
const catalogs: Record<Form, CmsCatalog> = {
  'CMS-2552-10': bundled['../../docs/cms-catalog/cms-2552-10.json'],
  'CMS-2540-10': bundled['../../docs/cms-catalog/cms-2540-10.json'],
}

function indexWorksheets(catalog: CmsCatalog) {
  const byCode = new Map<string, CmsWorksheet>()
  const byPart = new Map<string, CmsWorksheet>()
  for (const sheet of catalog.worksheets) {
    for (const code of [sheet.cmsCode, sheet.headingCode, ...(sheet.cmsCodeVariants ?? [])])
      if (code && !byCode.has(code)) byCode.set(code, sheet)
    byPart.set(`${sheet.sheet}/${sheet.part}`, sheet)
  }
  return { byCode, byPart }
}

const worksheetIndex = {
  'CMS-2552-10': indexWorksheets(catalogs['CMS-2552-10']),
  'CMS-2540-10': indexWorksheets(catalogs['CMS-2540-10']),
}

export function cmsCatalogFor(form: Form): CmsCatalog {
  return catalogs[form]
}

/** The catalog's Worksheet A columns include the descriptor in their numbering. */
export function cmsColumn(sheet: string, col: CmsColumn): string {
  if (col.cmsCol) return pad(col.cmsCol.trim().replace(/(..)$/, '.$1'))
  if (sheet === 'A' && Number(col.col) >= 2) return pad(Number(col.col) - 1)
  return col.col
}

/**
 * Catalog layout for a seven-character indicator: the worksheet's own code, a listed variant, its Type 2 heading code,
 * or any component/program instance that decodes (Chapter 40 Table 2) to the same sheet and part.
 */
export function cmsWorksheetForCode(form: Form, code: string, line: string): CmsWorksheet | undefined {
  const { byCode, byPart } = worksheetIndex[form]
  if (form === 'CMS-2552-10' && code === 'G200000')
    return byPart.get(line < '029.00' ? 'G-2/I' : 'G-2/II')
  if (A6_RE.test(code)) return byPart.get('A-6/0')
  const exact = byCode.get(code) ?? byCode.get(headingDataCode(code))
  if (exact) return exact
  const decoded = decodeWkshtCd(form, code)
  return decoded ? byPart.get(`${decoded.sheet}/${decoded.part}`) : undefined
}

/** True when the indicator is the layout's own primary code (its records live in `<part>-CMS`). */
export function isPrimaryCmsCode(form: Form, sheet: CmsWorksheet, code?: string): boolean {
  return code === sheet.cmsCode || code === sheet.headingCode
    || (code === 'A6000A0' && sheet.sheet === 'A-6')
    || (form === 'CMS-2552-10' && code === 'G200000' && sheet.sheet === 'G-2')
}

/**
 * Storage part for a source indicator: `<part>-CMS` for the primary code, `<part>-CMS-<code>` for every other
 * component, program, page or organ instance. Type 2 headings of an instance use the instance's data indicator.
 */
export function cmsSourcePart(form: Form, sheet: CmsWorksheet, code?: string): string {
  const data = code && !isPrimaryCmsCode(form, sheet, code) ? headingDataCode(code) : code
  return `${sheet.part}-CMS${data && !isPrimaryCmsCode(form, sheet, data) ? `-${data}` : ''}`
}
