// PRM-II §4095 Table 6, T26. Match component indicators per Table 2 notes (a), (j) and (l).
import type { CmsView } from '../cmsView'
import type { Header } from '../types'
import type { Dec } from '../decimal'
import { codeOf, instFor, total } from './ctx'

export const componentTitles = {
  '10000I': 'Reconcile dialysis direct expenses to A',
  '10050I': 'Reconcile dialysis costs to B after resident adjustments',
  '10100I': 'Complete the renal dialysis schedules and treatment statistics',
  '10150I': 'Complete the home program schedules and treatment statistics',
  '10200I': 'Report I-3 statistics for each positive I-2 cost category',
  '10250I': 'Include renal dialysis worksheets for reported expenses',
  '10300I': 'Report treatments on I-4 for positive dialysis costs',
  '20000I': 'Complete both I-1 statistics for positive costs',
  '20050I': 'Reconcile dialysis expenses and program payments',
  '20100I': 'Reconcile historical I-2 cost totals with I-1',
  '20105I': 'Reconcile adjusted I-2 cost totals with I-1',
  '20150I': 'Report treatments for I-2 line 12',
  '20200I': 'Program treatments cannot exceed total treatments',
  '20250I': 'Report I-2 costs for dialysis treatments',
  '10000M': 'Include S-8 and M-1 together for each clinic',
  '10050M': 'Check clinic productivity standards against the exception response',
  '10155M': 'Enter clinic FTEs for visits on M-2',
  '10250M': 'Check the M-3 payment limit',
  '10255M': 'Leave split-year M-3 fields blank for a single calendar year',
  '10300M': 'Remove obsolete M-4 entries on line 13.01',
  '10305M': 'Zero retired M-4 columns',
  '10000N': 'Reconcile total FQHC costs with Worksheet A',
  '10050N': 'Report visits for each positive FQHC cost category',
  '10150N': 'Reconcile FQHC visits with payer categories',
  '10200N': 'Reconcile total FQHC visits with S-11',
  '10250N': 'Reconcile visits on N-2 column 9 with S-11',
  '10300N': 'Reconcile visits on N-2 column 10 with S-11',
  '10305N': 'Reconcile visits on N-2 column 10.01 with S-11',
  '10350N': 'Remove obsolete N-3 entries on line 13.01',
  '10360N': 'Leave retired N-3 columns blank',
  '10400N': 'Report a positive N-4 line 15 when line 1 is positive',
  '10000O': 'Reconcile hospice status, costs and Worksheet O',
  '10030O': 'Match hospice costs on A and O and enter certification details',
  '10050O': 'Reconcile O-5 allocated costs with Worksheet B',
  '10090O': 'Enter the allocation statistic for positive hospice expenses',
  '10100O': 'Match hospice line 52 to adjusted S-9 line 12',
  '10150O': 'Match hospice line 53 to adjusted S-9 line 13',
  '10200O': 'Match hospice line 50 to S-9 line 10',
  '10250O': 'Match hospice line 51 to S-9 line 11',
  '10300O': 'Match hospice line 52 to S-9 line 12',
  '10350O': 'Match hospice line 53 to S-9 line 13',
  '20050O': 'Complete hospice service expenses on O',
}

interface Field { address: string; value: string | null; flag: string | null; n: Dec }
type Reader = (line: number, col?: number) => Field
const range = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, i) => i + first)
const sum = (get: Reader, lines: number[], col = 1) => total(lines.map(l => get(l, col).n))
const both = (get: Reader, line: number) => get(line).n.plus(get(line, 2).n)

export function componentChecks(cms: CmsView, { fyb, fye }: Pick<Header, 'fyb' | 'fye'>,
  sheet: (name: string, part: string, inst?: string) => Reader,
  fail: (code: keyof typeof componentTitles, target: Field, ...related: Field[]) => void) {
  const a = sheet('A', '0'), b = sheet('B', 'I'), s = sheet('S-2', 'I')
  const present = (name: string, inst = '') => cms.cells(name, '0', inst).length > 0
  const byCode = (name: string, code: string, part = '0') => sheet(name, part, instFor(name, part, code))
  const modern = fyb >= '2015-10-01'
  const s5 = sheet('S-5', '0')
  for (const home of [false, true]) {
    const inst = (i: number) => home ? 'I' + i + 'H00' + (i === 4 ? '10' : '00') : ''
    const [i1, i2, i3, i4] = [1, 2, 3, 4].map(i => sheet('I-' + i, '0', inst(i)))
    const parts = [1, 2, 3, 4].map(i => present('I-' + i, inst(i)))
    const complete = parts.every(Boolean) && present('S-5') && present('I-5')
    const line = home ? 94 : 74
    const active = b(line, 26).n.gt(0)
    const exempt = s(145).flag === 'Y' || s(145, 2).flag === 'N'
    const direct = [...range(1, 8), ...range(10, 16)]
    const allocated = [...direct, ...range(18, 26)]
    if (home ? range(1, 6).some(c => !s5(1, c).n.isZero()) : !exempt) {
      if (!sum(i1, direct).eq(a(line, 7).n)) fail('10000I', i1(1), a(line, 7))
      const expected = modern ? b(line, 24).n.minus(b(line, 21).n).minus(b(line, 22).n) : b(line, 26).n
      if (!sum(i1, allocated).eq(expected)) fail('10050I', i1(31), b(line, modern ? 24 : 26))
    }
    const treatments = i3(17, 3).n.gt(0)
    if (home) {
      const required = active || i4(11, 4).n.gt(0)
      if (required !== (complete && treatments) || (!required && parts.some(Boolean))) fail('10150I', i3(17, 3), b(94, 26))
    } else if (s(145).flag === 'N' && !exempt) {
      if (s(145, 2).flag === 'Y' && (active !== (complete && treatments) || (!active && parts.some(Boolean))))
        fail('10100I', i3(17, 3), b(74, 26))
      if (a(74, 7).n.gt(0) && !(parts.every(Boolean) && present('I-5'))) fail('10250I', a(74, 7))
    }
    if (!parts.some(Boolean)) continue
    for (const c of range(1, 8)) if (i2(1, c).n.gt(0) && !sum(i3, range(2, 16), c).gt(0)) fail('10200I', i3(2, c), i2(1, c))
    const reported = i1(31).n.gt(0)
    const treated = sum(i4, range(1, 10)).gt(0)
    if (reported && !treated) fail('10300I', i4(1), i1(31))
    for (const l of range(1, 6)) if (i1(l).n.gt(0) && (i1(l, 3).n.isZero() || i1(l, 4).n.isZero())) fail('20000I', i1(l), i1(l, 3), i1(l, 4))
    const payments = cms.cells('I-4', '0', inst(4)).filter(([l, c]) => +l >= 1 && +l < 11 && +c >= 7 && +c < 8)
    if (reported !== total(payments.map(([l, c]) => i4(+l, +c).n)).gt(0)) fail('20050I', i4(1, 7), i1(31))
    if (modern) {
      if (!i2(19, 11).n.plus(i2(14, 6).n).eq(i1(31).n)) fail('20105I', i2(19, 11), i2(14, 6), i1(31))
    } else if (!sum(i2, [...range(2, 16), 18], 11).eq(sum(i1, [...allocated, 28, 29, 30]))) fail('20100I', i2(18, 11), i1(31))
    if (i2(12, 11).n.gt(0) && !i3(12, 0).n.gt(0)) fail('20150I', i3(12, 0), i2(12, 11))
    for (const l of range(1, 10)) if (i4(l, 4).n.gt(i4(l).n)) fail('20200I', i4(l, 4), i4(l))
    if (treated && !sum(i2, range(2, 11), 11).gt(0)) fail('20250I', i2(2, 11), i4(1))
  }

  // RHCs can continue into a second group of indicators (U) after the 36th site.
  const clinics = new Set(['S-8', 'M-1', 'M-2'].flatMap(name => cms.instances(name, '0').map(i => codeOf(name, '0', i).slice(2, 4))))
  for (const id of clinics) {
    const s8 = byCode('S-8', 'S8' + id + '000'), m2 = byCode('M-2', 'M2' + id + '000')
    if (present('S-8', instFor('S-8', '0', 'S8' + id + '000')) !== present('M-1', instFor('M-1', '0', 'M1' + id + '000')))
      fail('10000M', s8(1), byCode('M-1', 'M1' + id + '000')(1))
    if (fye <= '2024-12-31' && (id[1] !== 'Q' || fyb < '2014-10-01')) {
      const standard = [4200, 2100, 2100].every((v, i) => m2(i + 1, 3).n.eq(v))
      if ((s8(12).flag === 'N' && !standard) || (s8(12).flag === 'Y' && (standard || [1, 2, 3].some(l => !m2(l, 3).n.gt(0)))))
        fail('10050M', m2(1, 3), s8(12))
    }
    if (fye >= '2025-12-31') for (const l of range(1, 8)) if (m2(l, 2).n.gt(0) && !m2(l).n.gt(0)) fail('10155M', m2(l), m2(l, 2))
  }
  for (const inst of cms.instances('M-3', '0')) {
    const m3 = sheet('M-3', '0', inst)
    if ((inst[3] !== 'Q' || fyb < '2014-10-01') && both(m3, 16.02).gt(both(m3, 16.01))) fail('10250M', m3(16.02), m3(16.01))
    if (fyb >= '2025-01-01' && fyb.slice(0, 4) === fye.slice(0, 4))
      for (const l of range(8, 16)) for (const c of [1, 3]) if (m3(l, c).value !== null) fail('10255M', m3(l, c))
  }
  for (const name of ['M-4', 'N-3']) for (const inst of cms.instances(name, '0')) {
    const x = sheet(name, '0', inst)
    const n = name === 'N-3'
    if (fyb >= '2022-01-01') for (const c of [2.01, 2.02])
      if (!x(13.01, c).n.isZero()) fail(n ? '10350N' : '10300M', x(13.01, c))
    if (fyb >= '2025-07-01') for (const [l, c] of cms.cells(name, '0', inst))
      if (+l >= 1 && +l < 15 && [1, 2, 2.01, 2.02, 2.03].includes(+c) && (n || !x(+l, +c).n.isZero()))
        fail(n ? '10360N' : '10305M', x(+l, +c))
  }

  let checkFqhcCosts = false
  if (fyb >= '2014-10-01') for (const [line, col, value] of cms.cells('S-2', 'I')) {
    if (+line < 16 || +line >= 17 || +col !== 7 || value !== 'P') continue
    const id = '1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.round((+line - 16) * 100)]
    if (!id) continue
    const stats = byCode('S-11', 'S11' + id + '003', 'III')
    const n1 = byCode('N-1', 'N10' + id + '000'), n2 = byCode('N-2', 'N20' + id + '000')
    if (!sum(stats, [2, 4, 6], 2).gt(0)) continue
    checkFqhcCosts = true
    for (const l of range(1, 10)) {
      const expense = n1(l === 10 ? 33 : l + 22, 7)
      if (expense.n.gt(0) && !n2(l, 2).n.gt(0)) fail('10050N', n2(l, 2), expense)
      const payers = [7, 8, 8.01].map(c => n2(l, c))
      if (!n2(l, 2).n.eq(total(payers.map(x => x.n)))) fail('10150N', n2(l, 2), ...payers)
    }
    if (!n2(11, 2).n.eq(sum(stats, [2, 4, 6], 5))) fail('10200N', n2(11, 2), stats(2, 5), stats(4, 5), stats(6, 5))
    for (const [code, c, l] of [['10250N', 9, 2], ['10300N', 10, 4], ['10305N', 10.01, 6]] as const) {
      if (l === 6 && fye < '2024-01-01') continue
      if (!n2(11, c).n.eq(stats(l, 2).n)) fail(code, n2(11, c), stats(l, 2))
    }
  }
  if (checkFqhcCosts) {
    const expenses = cms.cells('A', '0').filter(([l, c]) => +l >= 89 && +l < 90 && +c === 7).map(([l]) => a(+l, 7))
    const centers = cms.instances('N-1', '0').map(i => sheet('N-1', '0', i)(100, 7))
    if (!total(expenses.map(x => x.n)).eq(total(centers.map(x => x.n)))) fail('10000N', a(89, 7), ...centers)
  }
  if (fye >= '2022-04-01') for (const inst of cms.instances('N-4', '0')) {
    const n4 = sheet('N-4', '0', inst)
    if (n4(1).n.gt(0) && !n4(15).n.gt(0)) fail('10400N', n4(15), n4(1))
  }

  if (fye < '2016-09-30') return
  for (const id of range(1, 5)) {
    const offset = (id - 1) / 100
    const site = 14 + offset, line = 116 + offset
    const o = byCode('O', 'O0' + id + '0000')
    const o5 = byCode('O-5', 'O5' + id + '0000')
    const o6 = byCode('O-6', 'O6' + id + '0002', 'II')
    const s9 = byCode('S-9', 'S9' + id + '0000')
    const certified = !!s(site, 2).value && !!s(site, 5).value
    const expense = a(line, 7).n.gt(0)
    if ((certified && expense) !== present('O', instFor('O', '0', 'O0' + id + '0000'))) fail('10000O', o(100, 7), s(site, 2), s(site, 5), a(line, 7))
    if (expense && (!certified || !o(100, 7).n.eq(a(line, 7).n))) fail('10030O', o(100, 7), a(line, 7))
    if (!o5(100, 3).n.eq(b(line, 26).n)) fail('10050O', o5(100, 3), b(line, 26))
    if (certified) for (const l of [3, 4, 5, 13, 14, 28, 37, 38, 41]) {
      if (l === 5 && [o(66, 7), ...[3, 4].map(i => byCode('O-' + i, 'O' + i + id + '0000')(100, 7))].every(x => x.n.isZero())) continue
      if (o(l, 7).value === null) fail('20050O', o(l, 7), s(site, 2))
    }
    for (const c of range(1, 17)) {
      const cost = o6(100, c)
      if (cost.n.gt(0) && !o6(c, c).n.gt(0)) fail('10090O', o6(c, c), cost)
      if (cost.n.isZero()) continue
      if ([6, 8, 17].includes(c)) for (const l of [12, 13]) {
        if (!o6(l + 40, c).n.eq(s9(l, 4).n.minus(s9(l + 3, 4).n)))
          fail(l === 12 ? '10100O' : '10150O', o6(l + 40, c), s9(l, 4), s9(l + 3, 4))
      }
      if ([10, 11, 15].includes(c)) for (const [i, code] of (['10200O', '10250O', '10300O', '10350O'] as const).entries())
        if (!o6(50 + i, c).n.eq(s9(10 + i, 4).n)) fail(code, o6(50 + i, c), s9(10 + i, 4))
    }
  }
}
