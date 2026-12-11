import { describe, expect, it } from 'vitest'
import { cmsCatalogFor } from '../data/cmsCatalog'
import { sample } from '../data/samples'
import { calc, HOSP, load, SNF } from '../test/fixtures'
import { k } from './address'
import { buildCmsGrid, filterCmsGrid } from './cmsGrid'
import { ecrToReport, parseEcr } from './ecr'
import { buildFreshDom } from './mcrx'
import { cellMap, setCell } from './report'
import { parseXml, serializeXml } from './xml'
import { autoDetect, discover, makeSidecar, patchSourceXml, stageMapping } from './xmlMapper'

const hospital = 'CMS-2552-10'
const snf = 'CMS-2540-10'
const layout = (sheet: string, part: string) => cmsCatalogFor(hospital).worksheets.find((s) => s.sheet === sheet && s.part === part)!

describe('full CMS grids', () => {
  it.each([[hospital, 133, 5395, 980], [snf, 25, 661, 140]] as const)('bundles %s', (form, count, rows, columns) => {
    const { worksheets } = cmsCatalogFor(form)
    expect(worksheets).toHaveLength(count)
    expect(worksheets.reduce((total, sheet) => total + sheet.rows.length, 0)).toBe(rows)
    expect(worksheets.reduce((total, sheet) => total + sheet.columns.length, 0)).toBe(columns)
  })

  it('merges subscripts and preserves zero, false, and parent rows under filtering', () => {
    const report = load(HOSP).parsed.report
    const changed = setCell(setCell(report, k('A', '0-CMS', '030.02', '001.02'), '0'), k('A', '0-CMS', '030.01', '001.01'), '0')
    const full = buildCmsGrid(hospital, layout('A', '0'), cellMap(changed), calc(changed).derived)
    expect(full.rows.filter((row) => row.line.startsWith('030.')).map((row) => row.line)).toEqual(['030.00', '030.01', '030.02'])
    expect(full.columns.slice(1, 5).map((col) => col.col)).toEqual(['001.00', '001.01', '001.02', '002.00'])
    expect(filterCmsGrid(full, true, '').rows.some((row) => row.line === '030.02')).toBe(true)
    expect(filterCmsGrid(full, true, '200').rows).toEqual([])
    const flag = { sheet: 'S', part: 'I-CMS', line: '001.00', col: '001.00', kind: 'boolean' as const, role: 'input' as const, value: 'false' }
    const certification = buildCmsGrid(hospital, layout('S', 'I'), new Map([[k('S', 'I-CMS', 1, 1), flag]]), new Map())
    expect(filterCmsGrid(certification, true, '').rows.map(({ line }) => line)).toEqual(['001.00'])
  })

  it('retains ECR source-only fields, statistical headings, and modeled values', () => {
    const report = ecrToReport(parseEcr(sample('ecr').text), { fullGrid: true }).report!
    const calculated = calc(report)
    const a = buildCmsGrid(hospital, layout('A', '0'), cellMap(report), calculated.derived)
    const stats = buildCmsGrid(hospital, layout('B-1', '0'), cellMap(report), calculated.derived)
    const s = buildCmsGrid(hospital, layout('S', 'I'), cellMap(report), calculated.derived)
    expect(a.cell(a.rows.find((r) => r.line === '060.00')!, a.columns[1]).value).toBe('680000')
    expect(stats.columns.find((c) => c.col === '005.00')?.label).toBe('ADMINISTRATIVE & GENERAL SERVICE UNITS')
    expect(s.cell(s.rows[0], s.columns[0]).value).not.toBeNull()
    expect(calculated.settlement).toBe('175168.48')
    expect(serializeXml(buildFreshDom(report))).toContain('cmsAddress="A/0/060.00/001.00"')
  })

  it('bridges native SNF bad-debt inputs through the published settlement line', () => {
    const doc = parseXml('<mcrx><Item WKSHT_CD="E00A181" LINE_NUM="00600" CLMN_NUM="00100" ITM_VAL="16000"/></mcrx>')
    const discovery = discover(doc)
    const staged = stageMapping(discovery, autoDetect(discovery, snf).mapping!)
    const fixture = load(SNF).parsed.report
    const cells = new Map([...cellMap(fixture), ...cellMap({ ...fixture, cells: staged.cells })])
    const report = { ...fixture, cells: [...cells.values()] }
    const settlement = cmsCatalogFor(snf).worksheets.find((s) => s.sheet === 'E' && s.part === 'I')!
    const grid = buildCmsGrid(snf, settlement, cells, calc(report).derived)
    const badDebt = grid.cell(grid.rows.find((row) => row.line === '006.00')!, grid.columns[0])
    expect(badDebt).toMatchObject({ def: { key: k('E', 'II', 2, 1), role: 'input' }, value: '16000' })
    expect(calc(setCell(report, badDebt.def.key, '17000')).settlement).toBe('16649.96')
  })

  it('edits modeled XML input through its CMS address and patches a lettered column independently', () => {
    const text = '<mcrx><Item WKSHT_CD="A000000" LINE_NUM="06000" CLMN_NUM="00200" ITM_VAL="320000"/><Item WKSHT_CD="B000001" LINE_NUM="06000" CLMN_NUM="4A00" ITM_VAL="12"/></mcrx>'
    const doc = parseXml(text)
    const discovery = discover(doc)
    const mapping = autoDetect(discovery, hospital).mapping!
    const staged = stageMapping(discovery, mapping)
    expect(staged.errors).toEqual([])
    expect(staged.cells).toHaveLength(2)
    const base = load(HOSP).parsed.report
    const stagedMap = cellMap({ ...base, cells: staged.cells })
    const report = { ...base, cells: [...new Map([...cellMap(base), ...stagedMap]).values()] }
    const a = buildCmsGrid(hospital, layout('A', '0'), cellMap(report), calc(report).derived)
    const b = buildCmsGrid(hospital, layout('B', 'I'), cellMap(report), calc(report).derived)
    const other = a.cell(a.rows.find((r) => r.line === '060.00')!, a.columns.find((c) => c.col === '002.00')!)
    const lettered = b.cell(b.rows.find((r) => r.line === '060.00')!, b.columns.find((c) => c.col === '04A.00')!)
    expect(other).toMatchObject({ def: { key: k('A', '0', 60, 3), role: 'input' }, value: '320000' })
    expect(lettered).toMatchObject({ def: { role: 'input' }, value: '12' })
    const edited = setCell(setCell(report, other.def.key, '340000'), lettered.def.key, '14')
    expect(calc(edited).settlement).toBe('179168.68')
    const sidecar = makeSidecar('source.mcrx', new TextEncoder().encode(text), text, doc, discovery, staged, hospital)
    const patched = patchSourceXml(sidecar, { ...edited, cells: edited.cells.filter((c) => stagedMap.has(k(c.sheet, c.part, c.line, c.col))) })
    expect(patched.errors).toEqual([])
    expect(patched.patched).toHaveLength(2)
    expect(patched.xml).toContain('CLMN_NUM="4A00" ITM_VAL="14"')
  })
})
