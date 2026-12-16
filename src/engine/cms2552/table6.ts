import { clinicChecks, clinicTitles } from './fqhc'
// Additional PRM-II Ch. 40 §4095 Table 6 checks (Transmittal 26).
import type { CmsView } from '../cmsView'
import { dec, ZERO } from '../decimal'
import type { Header } from '../types'
import { lc, total } from './ctx'

const titles = {
  ...clinicTitles,
  '10150S': 'Use a six-character alphanumeric component number',
  '10500S': 'Check the psychiatric facility responses against provider numbers',
  '10550S': 'Check the rehabilitation facility responses against provider numbers',
  '10650S': 'Match the long-term care response to the hospital CCN',
  '10700S': 'Enter Y, N or P for the PPS response on S-2 line 45',
  '10710S': 'Report positive costs for freestanding psychiatric hospital services',
  '11750S': 'Answer the teaching hospital follow-up on line 57',
  '12000S': 'Check the 35% DSH adjustment on E Part A line 33',
  '12005S': 'Report Medicaid days on line 24',
  '12840S': 'Complete dialysis responses on line 145',
  '12850S': 'Check the EHR reporting period start',
  '12855S': 'Check reported EHR days against Medicare days',
  '12906S': 'Reconcile CAH education expenses and teaching status',
  '16500S': 'Report a weighted median charge for at least one MS-DRG on S-12',
  '10050A': 'Review anesthesia costs against the rural CRNA exception',
  '10100A': 'Remove residual expenses from A lines 3, 113 and 114',
  '10150A': 'Other capital costs on line 3 must be zero',
  '10160A': 'Enter delivery days on S-3 Part I line 32',
  '10000D': 'Reconcile outpatient charges on C and all D/V instances',
  '10000G': 'Balance assets against liabilities and fund balances',
  '10050G': 'Reconcile inpatient and outpatient patient revenue',
  '10100G': 'Check the zero net income or loss on G-3',
  '10150G': 'Enter nonnegative contractual allowances',
  '10160G': 'G-3 line 5 must be less than total patient revenue',
  '10200G': 'Describe positive other income entries on G-3',
  '12350S': 'Enter nonnegative S-3 Part I statistics',
  '12400S': 'Program days or visits exceed total days or visits',
  '12500S': 'Program discharges exceed total discharges',
  '12650S': 'S-2 line 71 requires a positive response on line 70',
  '12655S': 'S-2 line 110 requires a negative response on line 22',
  '12800S': 'Reconcile S-2 line 121 with B Part I line 72 cost',
  '12951S': 'Enter a positive amount in S-2 line 171 column 2',
  '12955S': 'Reconcile S-3 program discharges against component totals',
  '14000S': 'Enter Medicaid revenue on S-10 line 5',
  '14005S': 'Charity care charges must be below total charges',
  '14006S': 'Insured charity charges must cover line 25',
  '14007S': 'Part II charity charges exceed Part I',
  '14008S': 'Part II insured charity charges must cover line 25',
  '14010S': 'Zero line 23 when line 22 exceeds line 21',
  '14011S': 'Zero Part II line 23 when line 22 exceeds line 21',
  '14013S': 'Answer line 24 consistently with line 25',
  '14014S': 'Answer Part II line 24 consistently with line 25',
  '14015S': 'Line 27.01 must exceed line 27 without exceeding line 26',
  '14016S': 'Check Part II line 27.01 against lines 26 and 27',
  '14020S': 'Zero line 27.01 when line 26 is zero',
  '14021S': 'Zero Part II line 27.01 when line 26 is zero',
  '10100C': 'Match inpatient charges to inpatient days',
  '10150C': 'Report charges for CAR T-cell therapy costs',
  '10150E': 'Reconcile SSI percentages on E and L',
  '10825E': 'Confirm section 5503 cap slots on S-2 line 61',
  '10830E': 'Weighted and unweighted FTEs must both be positive and weighted FTEs cannot exceed unweighted FTEs',
  '10900E': 'Zero lines 25 through 28 without excess FTEs',
  '10350I': 'Remove obsolete dialysis entries on line 15',
  '10400I': 'Report dialysis treatments and costs together',
  '10401I': 'I-5 line 5 must be zero',
  '10402I': 'I-5 lines 5.01 through 5.03 must be zero',
  '20450': 'Check the cost reporting period length (28–458 days)',
  '20500': 'Dual eligible bad debt exceeds total bad debt',
  '20210S': 'BPCI operating payments should exceed outlier payments',
  '20250S': 'Check TEFRA costs reported for an acute PPS hospital',
  '20300S': 'Complete both geographic reclassification responses',
  '21050S': 'Check discharges and FTEs when Medicare inpatient days are positive',
  '21100S': 'Patient days exceed available bed days',
}
export const extraCatalog = Object.entries(titles).map(([code, title]) => ({
  code, title, level: code.startsWith('1') ? 'I' as const : 'II' as const,
  source: 'PRM-II Ch. 40 §4095 Table 6, T26', remediation: title,
}))

type Emit = (code: string, address: string, message: string, values: Record<string, string | null>, related?: string[]) => void
export function additionalChecks(cms: CmsView, h: Header, live: CmsView['get'], emit: Emit) {
  const sheet = (s: string, p: string, inst = '') => (l: number, c = 1) => {
    const value = live(s, p, lc(l), lc(c), inst)
    return { address: cms.where(s, p, lc(l), lc(c), inst), value, n: dec(value) ?? ZERO,
      flag: value === 'true' ? 'Y' : value === 'false' ? 'N' : value }
  }
  type Field = ReturnType<ReturnType<typeof sheet>>
  function fail(code: keyof typeof titles, first: Field, ...others: Field[]) {
    const values = Object.fromEntries([first, ...others].map(f => [f.address, f.value]))
    emit(code, first.address, titles[code] + ' · ' + first.address, values, others.map(f => f.address))
  }
  const { fyb, fye } = h
  clinicChecks(cms, fyb, live, emit)
  const days = (Date.parse(fye) - Date.parse(fyb)) / 86400000 + 1
  const s = sheet('S-2', 'I'), stats = sheet('S-3', 'I'), b = sheet('B', 'I'), cost = sheet('C', 'I')
  if (days <= 27 || days >= 459) fail('20450', s(20), s(20, 2))
  if (s(71).flag === 'Y' && s(70).flag !== 'Y') fail('12650S', s(70), s(71))
  if (s(110).flag === 'Y' && s(22).flag !== 'N') fail('12655S', s(22), s(110))
  if ((s(121).flag === 'Y') !== b(72, 26).n.gt(0)) fail('12800S', s(121), b(72, 26))
  if (fyb >= '2015-10-01' && s(171).flag === 'Y' && !s(171, 2).n.gt(0)) fail('12951S', s(171, 2), s(171))
  if (!!s(26).value !== !!s(27).value) fail('20300S', s(26), s(27))
  const rows = new Set<number>()
  for (const [line, col] of cms.cells('S-3', 'I')) {
    const field = stats(+line, +col)
    if (field.n.lt(0)) fail('12350S', field)
    rows.add(+line)
  }
  function limit(code: keyof typeof titles, max: Field, parts: Field[]) {
    if (total(parts.map(x => x.n)).gt(max.n)) fail(code, max, ...parts)
  }
  for (const line of rows) {
    const l = Math.floor(line)
    if ([1, 22, 24, 25, 26, 28, 30, 31, 32].includes(l) || (l >= 5 && l <= 20))
      limit('12400S', stats(line, 8), [5, 6, 7].map(c => stats(line, c)))
    if ([1, 14, 16, 17, 18].includes(l)) limit('12500S', stats(line, 15), [12, 13, 14].map(c => stats(line, c)))
    if ([1, 8, 9, 10, 11, 12, 16, 17, 18, 19, 20, 21, 24].includes(line)) limit('21100S', stats(line, 3), [stats(line, 8)])
  }
  if (fye >= '2015-12-31') {
    for (const [line, col, target] of [[2, 13, 1], [2, 14, 1], [3, 14, 16], [4, 14, 17]])
      limit('12955S', stats(target, 15), [stats(line, col)])
    limit('12955S', stats(1, 15), [1, 2].flatMap(l => [12, 13, 14].map(c => stats(l, c))))
  }
  if (stats(14, 6).n.plus(stats(14, 6.01).n).gt(0))
    for (const c of [15, 13, 10]) if (!stats(14, c).n.gt(0)) fail('21050S', stats(14, c), stats(14, 6))
  if (rows.size && cms.cells('C', 'I').length) {
    for (const [i, l] of [1, 8, 9, 10, 11, 12].entries())
      if (stats(l, 8).n.gt(0) !== cost(30 + i, 6).n.gt(0)) fail('10100C', cost(30 + i, 6), stats(l, 8))
  }
  if (fyb >= '2022-10-01' && b(78, 26).n.gt(0) && !cost(78, 8).n.gt(0)) fail('10150C', cost(78, 8), b(78, 26))

  const cah = s(105).flag === 'Y'
  if ((cah || s(3, 4).n.eq(1)) && fyb >= '2013-10-01') {
    const first = sheet('S-10', 'I')
    for (const part of ['I', 'II']) {
      const second = part === 'II'
      if ((second && fyb < '2022-10-01') || !cms.cells('S-10', part).length) continue
      const x = sheet('S-10', part)
      if (second) {
        for (const c of [1, 2, 3]) if (x(20, c).n.gt(first(20, c).n)) fail('14007S', x(20, c), first(20, c))
      } else {
        if (fyb >= '2014-10-01' && x(3).flag === 'Y' && x(4).flag === 'N' && x(5).n.isZero()) fail('14000S', x(5), x(3), x(4))
        if (s(115).flag !== 'Y' && x(20, 3).n.gte(cost(200, 8).n)) fail('14005S', x(20, 3), cost(200, 8))
      }
      if (x(20, 2).n.lt(x(25).n)) fail(second ? '14008S' : '14006S', x(20, 2), x(25))
      for (const c of [1, 2]) if (x(22, c).n.gt(x(21, c).n) && !x(23, c).n.isZero())
        fail(second ? '14011S' : '14010S', x(23, c), x(21, c), x(22, c))
      if (second && cah) continue
      if (fyb >= '2017-10-01' && x(24).flag !== (x(25).n.gt(0) ? 'Y' : 'N')) fail(second ? '14014S' : '14013S', x(24), x(25))
      if (x(27.01).n.gt(0) && (x(26).n.lt(x(27.01).n) || x(27).n.gte(x(27.01).n)))
        fail(second ? '14016S' : '14015S', x(27.01), x(26), x(27))
      if (x(26).n.isZero() && !x(27.01).n.isZero()) fail(second ? '14021S' : '14020S', x(27.01), x(26))
    }
  }

  const e = sheet('E', 'A'), gme = sheet('E-4', '0'), l = sheet('L', 'I')
  const a = sheet('A', '0')
  for (const [line, col, value] of cms.cells('S-2', 'I')) {
    const i = Math.floor(+line)
    if (+col === 2 && ((i >= 3 && i <= 10) || (i >= 12 && i <= 19) || i === 140) && !/^[0-9A-Z]{6}$/i.test(value))
      fail('10150S', s(+line, 2))
  }
  for (const [code, line, question, pattern] of [
    ['10500S', 4, 70, /^..(?:4[0-4]\d\d|[SM]...)/],
    ['10550S', 5, 75, /^..(?:30(?:2[5-9]|[3-9]\d)|[TR]...)/],
  ] as const) {
    const applies = cms.cells('S-2', 'I').some(([l, c, v]) => +c === 2 && (+l === 3 || Math.floor(+l) === line) && pattern.test(v))
    if (!applies && s(question).flag !== 'N') fail(code, s(question), s(3, 2))
    if (applies && s(question + 1).flag === 'N' && s(question + 1, 2).flag === 'Y' &&
      !/^[1-6]$/.test(s(question + 1, 3).value ?? '')) fail(code, s(question + 1, 3), s(question + 1), s(question + 1, 2))
  }
  if (s(80).flag !== (/^..2[0-2]\d\d$/.test(h.ccn) ? 'Y' : 'N')) fail('10650S', s(80), s(3, 2))
  if (s(3, 7).value === 'P' && !['Y', 'N', 'P'].includes(s(45, 2).flag ?? '')) fail('10700S', s(45, 2), s(3, 7))
  if (fye >= '2018-08-31' && /^..4[0-4]\d\d$/.test(h.ccn) && s(115).flag !== 'Y')
    for (const l of [60, 73]) if (!b(l, 26).n.gt(0)) fail('10710S', b(l, 26), s(3, 2))
  if (s(56).flag === 'Y' && s(107).flag !== 'Y' && !['Y', 'N'].includes(s(57).flag ?? '')) fail('11750S', s(57), s(56))
  if (s(22, 2).flag === 'Y' && !e(33).n.eq(0.35)) fail('12000S', e(33), s(22, 2))
  if (fye >= '2012-06-30' && s(22).flag === 'Y' && +h.ccn.slice(2) >= 1 && +h.ccn.slice(2) <= 879 && stats(1, 7).n.gt(0) &&
    !total([1, 2, 3, 4, 5, 6].map(c => s(24, c).n)).gt(0)) fail('12005S', s(24), s(22), stats(1, 7))
  if (fye >= '2015-06-30' && a(74, 7).n.gt(0)) {
    if (!['Y', 'N'].includes(s(145).flag ?? '')) fail('12840S', s(145), a(74, 7))
    if (s(145).flag === 'N' && !['Y', 'N'].includes(s(145, 2).flag ?? '')) fail('12840S', s(145, 2), s(145))
  }
  if (s(167).flag === 'Y' && fyb < '2010-10-01') fail('12850S', s(20), s(167))
  if (fyb >= '2015-10-01' && stats(2, 6).n.lt(s(171, 2).n)) fail('12855S', stats(2, 6), s(171, 2))
  if (fye >= '2012-06-30' && cah && sheet('S-2', 'II')(9).flag === 'Y' &&
    (s(56).flag !== 'Y' || !a(21, 7).n.plus(a(22, 7).n).gt(0))) fail('12906S', s(56), a(21, 7), a(22, 7))
  if (fyb >= '2026-01-01' && s(124.01).flag === 'N' &&
    !cms.cells('S-12', '0').some(([l, c, v]) => +l >= 1 && +l <= 997 && +c === 1 && dec(v)?.gt(0)))
    fail('16500S', sheet('S-12', '0')(1), s(124.01))
  if (s(108).flag === 'N' && !a(19, 7).n.isZero()) fail('10050A', a(19, 7), s(108))
  for (const l of [3, 113, 114]) if (!a(l, 7).n.isZero()) fail('10100A', a(l, 7))
  if (!a(3, 7).n.isZero()) fail('10150A', a(3, 7))
  if (fye >= '2017-09-30' && s(3, 7).value === 'P' && a(52, 7).n.gt(0) && !stats(32, 8).n.gt(0))
    fail('10160A', stats(32, 8), a(52, 7))
  if (e(30).value && l(7).value && !e(30).n.eq(l(7).n)) fail('10150E', e(30), l(7))
  if ((e(8.01).n.gt(0) || gme(4.01).n.gt(0)) && s(61).flag !== 'Y') fail('10825E', s(61), e(8.01), gme(4.01))
  const u = gme(6), w = gme(8, 3)
  if (fye >= '2018-01-31' && (u.n.gt(0) || w.n.gt(0)) && (!w.n.gt(0) || w.n.gt(u.n))) fail('10830E', w, u)
  if (e(24).n.lte(0)) for (const line of [25, 26, 27, 28]) if (!e(line).n.isZero()) fail('10900E', e(line), e(24))
  if (s(3, 7).value === 'P' && s(3, 4).n.eq(1)) {
    if (fye >= '2014-10-01' && [1.03, 1.04, 2.02].some(i => !e(i).n.isZero()) &&
      e(1.03).n.plus(e(1.04).n).lte(e(2.02).n)) fail('20210S', e(1.03), e(1.04), e(2.02))
    const tefra = sheet('E-3', 'I')(1)
    if (tefra.value) fail('20250S', tefra, s(3, 7))
  }
  for (const [name, part, line] of [
    ['E', 'A', 66], ['E', 'B', 36], ['E-2', '0', 18], ['E-3', 'I', 13], ['E-3', 'II', 25],
    ['E-3', 'III', 26], ['E-3', 'IV', 16], ['E-3', 'V', 27], ['E-3', 'VI', 9],
    ['H-4', 'II', 28], ['I-5', '0', 7], ['J-3', '0', 23], ['M-3', '0', 24],
  ] as const) {
    for (const inst of cms.instances(name, part)) {
      const x = sheet(name, part, inst)
      if (x(line - 2).n.gte(0) && x(line).n.gt(x(line - 2).n)) fail('20500', x(line), x(line - 2))
    }
  }
  const g = sheet('G-3', '0'), revenue = sheet('G-2', 'I')(28, 3)
  if (fye >= '2020-10-31' && s(21).n.lt(7) && g(2).n.lt(0)) fail('10150G', g(2))
  if (fye >= '2024-06-30' && revenue.value && g(5).n.gte(revenue.n)) fail('10160G', g(5), revenue)
  if (fye >= '2023-03-31') for (let i = 2451; i <= 2460; i++)
    if (g(i / 100).n.gt(0) && !g(i / 100, 0).value) fail('10200G', g(i / 100, 0), g(i / 100))
  for (const name of ['I-2', 'I-3', 'I-4', 'I-5']) for (const inst of cms.instances(name, '0')) {
    const x = sheet(name, '0', inst)
    if (name === 'I-5') {
      if (fyb >= '2017-01-01' && !x(5).n.isZero()) fail('10401I', x(5))
      if (fyb >= '2020-01-01') for (const line of [5.01, 5.02, 5.03]) if (!x(line).n.isZero()) fail('10402I', x(line))
    } else if (name === 'I-4') {
      if (fye >= '2024-01-01') for (const line of new Set(cms.cells(name, '0', inst).map(([line]) => +line)))
        if (x(line).n.gt(0) !== x(line, 2).n.gt(0)) fail('10400I', x(line), x(line, 2))
    } else if (fyb >= '2015-10-01' && !x(15, 6).n.isZero()) fail('10350I', x(15, 6))
  }
}
