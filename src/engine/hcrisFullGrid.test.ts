import { describe, expect, it } from 'vitest'
import { cmsSourcePart, cmsWorksheetForCode } from '../data/cmsCatalog'
import { sampleText } from '../test/fixtures'
import { buildCmsGrid } from './cmsGrid'
import { decodeWkshtCd, encodeWkshtCd, headingDataCode, lookupWkshtCd } from './cmsWorksheets'
import { ecrToReport, parseEcr } from './ecr'
import { cellMap } from './report'

const form = 'CMS-2552-10'

describe('CMS-2552-10 HCRIS full grid', () => {
  it('maps every Type 3 record in the bundled hospital cost report', () => {
    const file = parseEcr(sampleText('HCRIS_310111_12312025_836258.ecr'))
    const imported = ecrToReport(file, { fullGrid: true })
    expect(file.data).toHaveLength(5302)
    expect(imported.unmapped.filter(({ record }) => record.type === '3')).toEqual([])
    expect(imported.mapped.filter(({ record }) => record.type === '3')).toHaveLength(file.data.length)

    const source = imported.mapped.find(({ record }) => record.wkshtCd === 'D30A190')!
    const layout = cmsWorksheetForCode(form, source.record.wkshtCd, source.record.line)!
    const instance = cmsSourcePart(form, layout, source.record.wkshtCd)
    const grid = buildCmsGrid(form, layout, cellMap(imported.report!), new Map(), instance)
    const row = grid.rows.find(({ line }) => line === source.record.line)!
    const column = grid.columns.find(({ col }) => col === source.record.colKey)!
    expect(grid.cell(row, column).value).toEqual(source.value)
  })

  it.each([
    ['B000002', 'B', 'II', '000'],
    ['S300005', 'S-3', 'V', '000'],
    ['S110102', 'S-11', 'II', '010'],
    ['A820020', 'A-8-2', '0', '002'],
    ['C000052', 'C', 'II', '005'],
    ['D11D191', 'D-1', 'I', '1D19'],
    ['D4K0000', 'D-4', '0', 'K000'],
    ['E30B183', 'E-3', 'III', 'B18'],
    ['M3DU180', 'M-3', '0', 'DU18'],
    ['N301000', 'N-3', '0', '100'],
  ])('decodes %s to %s/%s (%s)', (code, sheet, part, program) => {
    const decoded = decodeWkshtCd(form, code)
    expect(decoded).toMatchObject({ sheet, part, program })
    expect(encodeWkshtCd(decoded!)).toBe(code)
    expect(cmsWorksheetForCode(form, code, '001.00')).toMatchObject({ sheet, part })
  })

  it('routes component headings to their data instance and keeps legacy A-6 targets', () => {
    const heading = 'H12002*'
    const data = 'H120002'
    expect(headingDataCode(heading)).toBe(data)
    expect(decodeWkshtCd(form, heading)).toMatchObject({ sheet: 'H-1', part: 'II', qualifier: '2', heading: true })
    const layout = cmsWorksheetForCode(form, heading, '001.00')!
    expect(layout).toBe(cmsWorksheetForCode(form, data, '001.00'))
    expect(cmsSourcePart(form, layout, heading)).toBe('II-CMS-H120002')
    expect(lookupWkshtCd(form, 'A600AA0')).toMatchObject({ sheet: 'A-6', part: '0', reclassCode: 'AA' })
  })

  it('uses the line to resolve the shared G-2 indicator', () => {
    expect(cmsWorksheetForCode(form, 'G200000', '028.99')).toMatchObject({ sheet: 'G-2', part: 'I' })
    expect(cmsWorksheetForCode(form, 'G200000', '029.00')).toMatchObject({ sheet: 'G-2', part: 'II' })
  })
})
