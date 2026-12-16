// Full CMS-2552-10 live calculation tests on the real CentraState Medical Center FY2025 HCRIS filing.
import { describe, expect, it } from 'vitest'
import { calc, pack, sampleText } from '../test/fixtures'
import { cellLineage } from './calc'
import { cmsView } from './cmsView'
import { ecrToReport, parseEcr } from './ecr'
import { setCell } from './report'
import { simulateImpact } from './updates'

const REAL = 'HCRIS_310111_12312025_836258.ecr'
const real = ecrToReport(parseEcr(sampleText(REAL), REAL), { fullGrid: true }).report!
const v = cmsView(real)

describe('Full CMS-2552-10 live calculation on CentraState Medical Center (FY2025)', () => {
  const c = calc(real)
  const live = (sheet: string, part: string, line: string, col: string) => c.derived.get(v.where(sheet, part, line, col))

  it('reproduces CentraState Worksheet A, B, C, D, E, S/III, G, G-2, G-3 totals to the exact dollar', () => {
    // Worksheet A
    expect(live('A', '0', '200.00', '001.00')).toBe('155351355')
    expect(live('A', '0', '200.00', '002.00')).toBe('269235557')
    expect(live('A', '0', '200.00', '003.00')).toBe('424586912')
    expect(live('A', '0', '200.00', '006.00')).toBe('-37138655')
    expect(live('A', '0', '200.00', '007.00')).toBe('387448257')
    expect(c.totals.aPre).toBe('424586912')
    expect(c.totals.aAdjusted).toBe('387448257')
    // Worksheet B Part I full 16-pool step-down conserves $387,448,257 exactly
    expect(live('B', 'I', '202.00', '024.00')).toBe('387448257')
    expect(live('B', 'I', '202.00', '026.00')).toBe('380730689')
    expect(c.totals.bAllocated).toBe('387448257')
    // Worksheet E Part A & S Part III
    expect(live('E', 'A', '019.00', '001.00')).toBe('0.077127')
    expect(live('E', 'A', '022.00', '001.00')).toBe('2408639')
    expect(live('E', 'A', '022.01', '001.00')).toBe('1278635')
    expect(live('E', 'A', '032.00', '001.00')).toBe('0.1302')
    expect(live('E', 'A', '047.00', '001.00')).toBe('62370989')
    expect(live('E', 'A', '049.00', '001.00')).toBe('63649624')
    expect(live('E', 'A', '059.00', '001.00')).toBe('69428628')
    expect(live('E', 'A', '061.00', '001.00')).toBe('69410070')
    expect(live('E', 'A', '065.00', '001.00')).toBe('289767')
    expect(live('E', 'A', '067.00', '001.00')).toBe('63444224')
    expect(live('E', 'A', '071.00', '001.00')).toBe('62826892')
    expect(live('E', 'A', '071.01', '001.00')).toBe('1256538')
    expect(live('E', 'A', '074.00', '001.00')).toBe('-2079345')
    expect(c.settlement).toBe('-2079345')
    expect(live('S', 'III', '001.00', '002.00')).toBe('-2079345')
    expect(live('S', 'III', '200.00', '002.00')).toBe('-2079345')
    // Worksheet G / G-2 / G-3
    expect(live('G', '0', '036.00', '001.00')).toBe('488067837')
    expect(live('G', '0', '060.00', '001.00')).toBe('488067837')
    expect(live('G-2', 'I', '028.00', '003.00')).toBe('1627567025')
    expect(live('G-2', 'II', '043.00', '002.00')).toBe('424586912')
    expect(live('G-3', '0', '003.00', '001.00')).toBe('400609871')
    expect(live('G-3', '0', '029.00', '001.00')).toBe('16109993')
  })

  it('editing any Worksheet A cost center (e.g. Operating Room L50) ripples live through A, B, C, D, G-2, and G-3', () => {
    const orSalKey = v.where('A', '0', '050.00', '001.00')
    const beforeSal = Number(v.get('A', '0', '050.00', '001.00')!)
    const edited = setCell(real, orSalKey, String(beforeSal + 1_000_000))
    const c2 = calc(edited)
    const live2 = (sheet: string, part: string, line: string, col: string) => c2.derived.get(v.where(sheet, part, line, col))

    // Worksheet A L50 and L200 increase by $1,000,000
    expect(c2.totals.aPre).toBe('425586912')
    expect(c2.totals.aAdjusted).toBe('388448257')
    expect(c2.totals.bAllocated).toBe('388448257')
    // B Part I L50 and L202 increase by $1,000,000
    // (+$1M direct, plus its share of A&G, which is allocated on accumulated cost per §4020)
    expect(Number(live2('B', 'I', '050.00', '026.00')) - Number(live('B', 'I', '050.00', '026.00'))).toBeGreaterThan(1_000_000)
    // C Part I L50 cost and CCR increase, and D Part V L50 cost increases
    expect(Number(live2('C', 'I', '050.00', '009.00'))).toBeGreaterThan(Number(live('C', 'I', '050.00', '009.00')))
    expect(Number(live2('D', 'V', '050.00', '005.00'))).toBeGreaterThan(Number(live('D', 'V', '050.00', '005.00')))
    // G-2 Part II & G-3 operating expense increase by $1M, net income drops by $1M
    expect(live2('G-3', '0', '004.00', '001.00')).toBe('425586912')
    expect(live2('G-3', '0', '029.00', '001.00')).toBe('15109993')
  })

  it('editing Worksheet E Part A bad debt ripples through L65, L67, L71, 2% sequestration L71.01, L74, and S/III', () => {
    const bdKey = v.where('E', 'A', '064.00', '001.00')
    const edited = setCell(real, bdKey, '545796') // +$100,000 allowable bad debt → +$65,000 reimbursable → +$63,700 net after 2% sequestration
    const c2 = calc(edited)
    const live2 = (sheet: string, part: string, line: string, col: string) => c2.derived.get(v.where(sheet, part, line, col))
    expect(live2('E', 'A', '065.00', '001.00')).toBe('354767')
    expect(live2('E', 'A', '071.00', '001.00')).toBe('62891892')
    expect(live2('E', 'A', '071.01', '001.00')).toBe('1257838')
    expect(c2.settlement).toBe('-2015645')
    expect(live2('S', 'III', '001.00', '002.00')).toBe('-2015645')
  })

  it('Dynamic Updates across FY2025 → FY2026 → FY2027 recomputes live UC payments on a DSH-eligible CMS filing', () => {
    // Enable DSH + Factor 3 on CentraState to verify CMS Final Rule pack switching on a full CMS filing
    let dshHosp = setCell(real, v.where('E', 'A', '033.00', '001.00'), '0.05')
    dshHosp = setCell(dshHosp, v.where('E', 'A', '035.01', '001.00'), '0.0001')
    dshHosp = setCell(dshHosp, v.where('E', 'A', '036.00', '001.00'), '570574')
    const imp26 = simulateImpact(dshHosp, pack('FY2025'), pack('FY2026'))
    const imp27 = simulateImpact(dshHosp, pack('FY2025'), pack('FY2027'))
    // FY2025 UC = 570,574; FY2026 UC = 771,313 (+200,739 before 2% seq → +196,724 net); FY2027 UC = 793,947 (+223,373 before 2% seq → +218,906 net)
    expect(Number(imp26.settlementDelta)).toBeGreaterThan(190_000)
    expect(Number(imp27.settlementDelta)).toBeGreaterThan(Number(imp26.settlementDelta))
  })

  it('reports bidirectional cellLineage (fedBy and feedsInto) across inputs, derived cells, and mirror keys', () => {
    // Direct input: Operating Room salaries (A L50 C1) has no upstream cells and feeds A L50 C3 and A L200 C1
    const orSal = v.where('A', '0', '050.00', '001.00')
    const linSal = cellLineage(c, orSal)
    expect(linSal.fedBy).toEqual([])
    expect(linSal.feedsInto).toContain(v.where('A', '0', '050.00', '003.00'))
    expect(linSal.feedsInto).toContain(v.where('A', '0', '200.00', '001.00'))

    // Intermediate derived cell: A L50 C7 is fed by L50 C5 & C6 and feeds A L118 C7 (subtotal) and B/I L50 C0
    const orNet = v.where('A', '0', '050.00', '007.00')
    const linNet = cellLineage(c, orNet)
    expect(linNet.fedBy).toContain(v.where('A', '0', '050.00', '005.00'))
    expect(linNet.fedBy).toContain(v.where('A', '0', '050.00', '006.00'))
    expect(linNet.feedsInto).toContain(v.where('A', '0', '118.00', '007.00'))
    expect(linNet.feedsInto).toContain(v.where('B', 'I', '050.00', '000.00'))
    // And A L200 C7 is fed by A L200 C5 & A L200 C6
    const linA200 = cellLineage(c, v.where('A', '0', '200.00', '007.00'))
    expect(linA200.fedBy).toContain(v.where('A', '0', '200.00', '005.00'))
    expect(linA200.fedBy).toContain(v.where('A', '0', '200.00', '006.00'))

    // Step-down allocation: B/I L50 C24 is fed by B/I L50 C0 and feeds B/I L50 C26 & L202 C24
    const b50c24 = v.where('B', 'I', '050.00', '024.00')
    const linB24 = cellLineage(c, b50c24)
    expect(linB24.fedBy).toContain(v.where('B', 'I', '050.00', '000.00'))
    expect(linB24.feedsInto).toContain(v.where('B', 'I', '050.00', '026.00'))
    expect(linB24.feedsInto).toContain(v.where('B', 'I', '202.00', '024.00'))

    // Mirror key: E/A L74 queried via EITHER CMS key or engine mirror E/A/015.00/001.00 shows both upstream & downstream S/III
    for (const settleKey of [v.where('E', 'A', '074.00', '001.00'), 'E/A/015.00/001.00']) {
      const linE74 = cellLineage(c, settleKey)
      expect(linE74.fedBy).toContain(v.where('E', 'A', '071.00', '001.00'))
      expect(linE74.fedBy).toContain(v.where('E', 'A', '071.01', '001.00'))
      expect(linE74.fedBy).toContain(v.where('E', 'A', '072.00', '001.00'))
      expect(linE74.feedsInto).toContain(v.where('S', 'III', '001.00', '002.00'))
    }

    // G-3 L4 queried via engine mirror G-3/0/002.00/001.00 chains from G-2/II L43 and feeds G-3 L5
    const linG3L4 = cellLineage(c, 'G-3/0/002.00/001.00')
    expect(linG3L4.fedBy).toContain(v.where('G-2', 'II', '043.00', '002.00'))
    expect(linG3L4.feedsInto).toContain(v.where('G-3', '0', '005.00', '001.00'))
  })
})

it('carries the E-4 weighted cap, MA reduction and apportioned DGME into hospital settlements', () => {
  const run = (report: typeof real) => {
    const out = calc(report)
    return (line: string, col = '001.00') => out.derived.get(v.where('E-4', '0', line, col))
  }
  const current = run(real)
  expect(current('031.00', '003.00')).toBe('1563850')
  expect(current('049.00')).toBe('974504')
  expect(current('050.00')).toBe('589346')
  const limited = setCell(real, v.where('E-4', '0', '002.00', '001.00'), '14.03')
  const updated = run(limited)
  expect(updated('005.00')).toBe('10')
  expect(updated('009.00', '003.00')).toBe('10')
  expect(Number(updated('049.00'))).toBeLessThan(974504)
  const result = calc(limited)
  expect(result.derived.get(v.where('E', 'A', '052.00', '001.00'))).toBe(updated('049.00'))
  expect(result.derived.get(v.where('E', 'B', '028.00', '001.00'))).toBe(updated('050.00'))
})

it('keeps Title XIX charges separate and transfers D-3 to the matching capital and pass-through instances', () => {
  const changed = setCell(real, v.where('D-3', '0', '050.00', '002.00', 'D30A190'), '500000')
  const out = calc(changed)
  const d = (p: string, col: string, inst = '') => out.derived.get(v.where('D', p, '050.00', col, inst))
  expect(d('II', '004.00')).toBe('13262948')
  expect(d('II', '004.00', 'D00A192')).toBe('500000')
  expect(d('II', '005.00', 'D00A192')).toBe('12476')
  expect(d('IV', '010.00', 'D00A194')).toBe('500000')
})

it('calculates subscripted PPS outpatient charges and cost totals separately', () => {
  const changed = setCell(real, 'D/V-CMS/050.00/002.01', '1000000')
  const out = calc(changed)
  expect(out.derived.get('D/V-CMS/050.00/005.01')).toBe('197897')
  expect(out.derived.get('D/V-CMS/200.00/005.01')).toBe('197897')
  expect(out.derived.get('D/V-CMS/200.00/005.00')).toBe('46129657')
})

it('recalculates IME when the resident cap falls and adds allowable section 422 slots separately', () => {
  const capped = setCell(real, v.where('E', 'A', '006.00', '001.00'), '14.03')
  const c = calc(capped)
  const adjusted = calc(setCell(capped, v.where('E', 'A', '023.00', '001.00'), '1'))
  const at = (l: string) => v.where('E', 'A', l, '001.00')
  expect(c.derived.get(at('009.00'))).toBe('10')
  expect(c.derived.get(at('018.00'))).toBe('16.01')
  expect(adjusted.derived.get(at('025.00'))).toBe('1')
  expect(Number(adjusted.derived.get(at('029.00')))).toBeGreaterThan(Number(c.derived.get(at('029.00'))))
})

it('derives DSH from Medicaid days and SSI, including the special 35 percent factor', () => {
  let r = setCell(real, v.where('S-2', 'I', '022.00', '001.00'), 'Y')
  r = setCell(r, v.where('E', 'A', '030.00', '001.00'), '0.1064')
  const at = (l: string) => v.where('E', 'A', l, '001.00')
  const c = calc(r)
  expect(c.derived.get(at('032.00'))).toBe('0.202')
  expect(c.derived.get(at('033.00'))).toBe('0.0588')
  expect(c.derived.get(at('034.00'))).toBe(String(Math.round(58405419 * 0.0588 * 0.25)))
  const special = calc(setCell(r, v.where('S-2', 'I', '022.00', '002.00'), 'Y'))
  expect(special.derived.get(at('033.00'))).toBe('0.35')
})

it('carries Part B payments to S independently of Medicare Part A and Title XIX', () => {
  const report = setCell(real, v.where('E', 'B', '041.00', '001.00'), '29269079')
  const c = calc(report)
  const at = (col: string) => c.derived.get(v.where('S', 'III', '200.00', col))
  expect(at('002.00')).toBe('-2079345')
  expect(at('003.00')).toBe('761108')
  expect(at('005.00')).toBe('186178')
})

it('settles IPF, IRF, SNF and swing beds without a hospital Part A worksheet or prefilled totals', () => {
  let r = { ...real, cells: real.cells.filter(c => c.sheet !== 'E' && c.sheet !== 'S') }
  for (const [part, line, amount] of [
    ['II-CMS-E30B182', '031.00', '300'], ['II-CMS-E30B182', '032.00', '120'],
    ['III-CMS-E30C183', '032.00', '500'], ['III-CMS-E30C183', '032.02', '15'],
    ['VI-CMS', '015.00', '200'], ['VI-CMS', '015.75', '50'],
  ]) r = setCell(r, 'E-3/' + part + '/' + line + '/001.00', amount)
  r = setCell(r, 'E-2/0-CMS/019.00/001.00', '80')
  r = setCell(r, 'E-2/0-CMS/019.00/002.00', '60')
  const out = calc(r)
  const at = (l: string, col = '002.00') => out.derived.get(cmsView(r).where('S', 'III', l, col))
  expect(at('002.00')).toBe('180')
  expect(at('003.00')).toBe('485')
  expect(at('005.00')).toBe('80')
  expect(at('007.00')).toBe('150')
  expect(at('200.00')).toBe('895')
  expect(at('200.00', '003.00')).toBe('60')
})

it('keeps PARHM pass-throughs separate from the full hospital Part A balance', () => {
  let r = setCell(real, v.where('S-2', 'I', '112.00', '001.00'), 'Y')
  r = setCell(r, 'E/A-CMS-E00S18A/052.00/001.00', '250')
  r = setCell(r, 'E/A-CMS-E00S18A/071.03/001.00', '100')
  const out = calc(r)
  const amount = out.derived.get(v.where('E', 'A', '074.01', '001.00', 'E00S18A'))
  expect(amount).toBe('150')
  expect(out.derived.get(v.where('S', 'III', '200.00', '002.00'))).toBe('-2079195')
  expect(out.derived.get(v.where('E', 'A', '074.00', '001.00'))).toBe('-2079345')
  expect(out.derived.get(v.where('S', 'III', '001.01', '002.00'))).toBe(amount)
})
