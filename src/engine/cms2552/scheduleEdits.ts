// PRM-II Ch. 40 §4095 Table 6 checks for Schedules A, B, C, H, J, K, L and M.
import type { CmsView } from '../cmsView'
import { dec, type Dec } from '../decimal'
import type { Header } from '../types'
import { codeOf, instFor, titleOf, total } from './ctx'

export const scheduleTitles = {
  '10250A': 'Complete A-6 reclassification columns, uppercase codes and valid salary lines',
  '10300A': 'Report capital asset balances on A-7 for PPS hospitals',
  '10325A': 'Enter an explanation on the first line of each A-6 reclassification code',
  '10351A': 'Report A-7 Part III line 3 column 3 when columns 5 through 7 are positive',
  '10500A': 'Reconcile S-2 line 140 with Worksheet A-8-1 related organization entries',
  '10550A': 'Reconcile A-8-2 physician compensation and RCE columns',
  '10650A': 'Enter A-7 column reference 9 through 14 on A-8 for capital-related lines',
  '10700A': 'Enter A-7 column reference 9 through 14 on A-8-1 for capital-related lines',
  '10750A': 'Reconcile A-8-3 therapy hours on line 51 with line 47',
  '10755A': 'Reconcile A-8-3 lines 33 through 35 with standard therapy lines',
  '10760A': 'Reconcile A-8-3 lines 44 through 46 with standard therapy lines',
  '10800A': 'Reconcile S-2 line 144 with A-8-2 column 3 total',
  '10150B': 'Omit reconciliation amounts on B-1 lines with -1 accumulated cost',
  '10050C': 'Reconcile C Part I line 92 with Title XVIII D-1 line 89 totals',
  '10000H': 'Reconcile H-2 Part II statistics with B-1 line 101',
  '10050H': 'Reconcile H-2 Part I allocated costs with B Part I line 101',
  '10100H': 'Complete H-1 Part II statistics for positive H-1 Part I costs',
  '10150H': 'H-3 total visits must be at least the S-4 unduplicated census count',
  '10175H': 'Reconcile H-3 program visits with H-4 and H-5 totals',
  '10200H': 'Reconcile Worksheet H line 24 with Worksheet A line 101',
  '10250H': 'Reconcile H-3 total visits with S-3 Part I line 22',
  '10300H': 'Reconcile H-3 discipline visits with S-4 and CBSA visit totals',
  '10000J': 'Reconcile J-1 Part I total allocated costs with B Part I line 99',
  '10050J': 'Reconcile J-1 Part II statistics with B-1 line 99',
  '10000K': 'Omit the retired K worksheet series for periods beginning on or after 10/01/2015',
  '10000L': 'Zero L Part I line 11 and set S-2 line 45 column 2 to N for urban hospitals under 100 beds',
  '10050L': 'Omit Worksheet L-1 when S-2 line 46 is N',
  '10150M': 'Reconcile M-1 column 7 expenses with Worksheet A line 88 or 89',
  '20100A': 'Use allowable Worksheet A cost center line numbers on A-8-2 column 1',
  '20000B': 'Complete cost center labels and statistical bases for positive B-1 columns',
  '20050B': 'Keep general service column numbering consistent between B Part I and B-1',
  '20000K': 'Report positive hospice expenses on A line 116 for pre-10/01/2015 periods',
  '20050K': 'Reconcile Worksheet K line 39 with Worksheet A line 116',
  '20100K': 'Reconcile K-5 Part I line 34 with B Part I line 116',
  '20000M': 'Reconcile M-2 total visits with S-3 Part I line 26',
  '20050M': 'M-2 total FTEs should not exceed S-3 Part I line 26 FTEs',
}

interface Field { address: string; value: string | null; flag: string | null; n: Dec }
type Reader = (line: number, col?: number) => Field
const range = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, i) => i + first)
const sum = (get: Reader, lines: number[], col = 1) => total(lines.map(l => get(l, col).n))
const rowSet = (cms: CmsView, sheet: string, part: string, inst = '') =>
  [...new Set(cms.cells(sheet, part, inst).map(([l]) => +l))].filter(n => !Number.isNaN(n)).sort((a, b) => a - b)

function isValidA82Line(l: number): boolean {
  const n = Math.floor(l)
  return (n >= 4 && n <= 41) || n === 43 || (n >= 50 && n <= 77) ||
    (n >= 90 && n <= 99) || (n >= 105 && n <= 111) || n === 115
}

const NO_SALARY_LINES = new Set([1, 2, 3, 61, 92, 113])
const validA7ColRef = (n: Dec) => n.isInteger() && n.gte(9) && n.lte(14)

export function scheduleChecks(
  cms: CmsView,
  { fyb, fye }: Pick<Header, 'fyb' | 'fye'>,
  live: CmsView['get'],
  sheet: (name: string, part: string, inst?: string) => Reader,
  fail: (code: keyof typeof scheduleTitles, target: Field, ...related: Field[]) => void,
) {
  const s = sheet('S-2', 'I')
  const stats = sheet('S-3', 'I')
  const a = sheet('A', '0')
  const b = sheet('B', 'I')
  const b1 = sheet('B-1', '0')
  const cah = s(105).flag === 'Y'

  // --- A-6 Reclassifications (10250A, 10325A) ---
  const seenCode = new Set<string>()
  for (const inst of cms.instances('A-6', '0')) {
    const a6 = sheet('A-6', '0', inst)
    for (const l of rowSet(cms, 'A-6', '0', inst)) {
      if (l >= 100) continue
      const code = a6(l, 1)
      const exp = a6(l, 0)
      const hasData = range(2, 9).some(c => a6(l, c).value !== null)
      const inc = a6(l, 4).value !== null || a6(l, 5).value !== null
      const decr = a6(l, 8).value !== null || a6(l, 9).value !== null
      if (inc && (!code.value || !a6(l, 3).value)) fail('10250A', code, a6(l, 3), a6(l, 4), a6(l, 5))
      if (decr && (!code.value || !a6(l, 7).value)) fail('10250A', code, a6(l, 7), a6(l, 8), a6(l, 9))
      if (code.value && /[a-z]/.test(code.value)) fail('10250A', code)
      if (!a6(l, 4).n.isZero() && NO_SALARY_LINES.has(Math.floor(a6(l, 3).n.toNumber()))) fail('10250A', a6(l, 4), a6(l, 3))
      if (!a6(l, 8).n.isZero() && NO_SALARY_LINES.has(Math.floor(a6(l, 7).n.toNumber()))) fail('10250A', a6(l, 8), a6(l, 7))
      if (fyb >= '2011-10-01' && code.value && hasData && !seenCode.has(code.value)) {
        seenCode.add(code.value)
        if (!exp.value?.trim()) fail('10325A', exp, code)
      }
    }
  }

  // --- A-7 Capital Assets (10300A, 10351A) ---
  const a7i = sheet('A-7', 'I')
  const a7iii = sheet('A-7', 'III')
  const anyPps = [3, 4, 5, 6].some(l => s(l, 7).value === 'P')
  const ctrl = s(21).n.toNumber()
  if (anyPps && Number.isInteger(ctrl) && ctrl >= 1 && ctrl <= 6 && (cms.cells('A-7', 'I').length || cms.cells('A-7', 'III').length)) {
    const netEnd = a7i(10, 1).n.plus(a7i(10, 2).n).plus(a7i(10, 3).n).minus(a7i(10, 5).n)
    const capRows = rowSet(cms, 'A-7', 'III').filter(l => l >= 1 && l < 3)
    const capSum = total(capRows.flatMap(l => range(9, 14).map(c => a7iii(l, c).n)))
    if (!netEnd.gt(0) || !capSum.gt(0)) fail('10300A', a7i(10, 1), a7iii(1, 9))
  }
  if (a7iii(3, 5).n.plus(a7iii(3, 6).n).plus(a7iii(3, 7).n).gt(0) && !a7iii(3, 3).n.gt(0)) {
    fail('10351A', a7iii(3, 3), a7iii(3, 5), a7iii(3, 6), a7iii(3, 7))
  }

  // --- A-8 & A-8-1 Related Organizations & Capital Refs (10500A, 10650A, 10700A) ---
  const a8 = sheet('A-8', '0')
  for (const l of rowSet(cms, 'A-8', '0')) {
    if (l >= 50) continue
    const refLine = Math.floor(a8(l, 4).n.toNumber())
    if ((refLine === 1 || refLine === 2) && (a8(l, 1).value || !a8(l, 2).n.isZero()) && !validA7ColRef(a8(l, 5).n)) {
      fail('10650A', a8(l, 5), a8(l, 4))
    }
  }
  const a81 = sheet('A-8-1', '0')
  const a81Rows = rowSet(cms, 'A-8-1', '0')
  const a81Present = a81Rows.length > 0
  if (s(140).flag === 'N' && a81Present) {
    fail('10500A', s(140), a81(1, 1))
  } else if (s(140).flag === 'Y') {
    const aRows = a81Rows.filter(l => l >= 1 && l < 5)
    const amtSum = total(aRows.flatMap(l => [a81(l, 4).n, a81(l, 5).n]))
    const bRows = a81Rows.filter(l => l >= 6 && l <= 10)
    const hasSym = bRows.some(l => /^[A-G]$/.test(a81(l, 1).value ?? ''))
    const badParallel = aRows.some(l => (!a81(l, 4).n.isZero() || !a81(l, 5).n.isZero()) !== (a81(l, 1).value !== null))
    if (!amtSum.gt(0) || !hasSym || badParallel) fail('10500A', s(140), a81(1, 4), a81(6, 1))
  }
  for (const l of a81Rows.filter(r => r >= 1 && r < 5)) {
    const refLine = Math.floor(a81(l, 1).n.toNumber())
    if ((refLine === 1 || refLine === 2) && !validA7ColRef(a81(l, 7).n)) fail('10700A', a81(l, 7), a81(l, 1))
  }

  // --- A-8-2 Provider-Based Physicians (10550A, 10800A, 20100A) ---
  const a82 = sheet('A-8-2', '0')
  const a82Rows = rowSet(cms, 'A-8-2', '0')
  const a82Total = a82(200, 3).value !== null ? a82(200, 3).n : total(a82Rows.filter(l => l < 200).map(l => a82(l, 3).n))
  if (s(144).flag === 'Y' && !a82Total.gt(0)) fail('10800A', s(144), a82(200, 3))
  if (s(144).flag === 'N' && a82Total.gt(0)) fail('10800A', s(144), a82(200, 3))
  for (const l of a82Rows) {
    if (l >= 200) continue
    const c3 = a82(l, 3), c4 = a82(l, 4), c5 = a82(l, 5), c6 = a82(l, 6), c7 = a82(l, 7)
    if (c3.n.lt(c4.n.plus(c5.n))) fail('10550A', c3, c4, c5)
    if (!cah && c5.n.gt(0) && (!c6.n.gt(0) || !c7.n.gt(0))) fail('10550A', c5, c6, c7)
    const lineRef = a82(l, 1)
    if (lineRef.value && lineRef.n.gt(0) && !isValidA82Line(lineRef.n.toNumber())) fail('20100A', lineRef)
  }

  // --- A-8-3 Therapy Services (10750A, 10755A, 10760A) ---
  for (const inst of cms.instances('A-8-3', '0')) {
    const t = sheet('A-8-3', '0', inst)
    if (!cms.cells('A-8-3', '0', inst).length) continue
    const l47 = total([1, 2, 3, 4].map(c => t(47, c).n))
    const l51 = t(51, 5)
    if (l47.isZero()) {
      if (!l51.n.isZero()) fail('10750A', l51, t(47, 1))
    } else if (!l51.n.gt(l47) || l51.n.gt(2080)) {
      fail('10750A', l51, t(47, 1))
    }
    if (t(33).n.gt(0) && !t(33).n.eq(t(28).n)) fail('10755A', t(33), t(28))
    if (t(34).n.gt(0) && !t(34).n.eq(t(27).n.plus(t(31).n))) fail('10755A', t(34), t(27), t(31))
    if (t(35).n.gt(0) && !t(35).n.eq(t(31).n.plus(t(32).n))) fail('10755A', t(35), t(31), t(32))
    if (t(44).n.gt(0) && !t(44).n.eq(t(38).n.plus(t(39).n))) fail('10760A', t(44), t(38), t(39))
    if (t(45).n.gt(0) && !t(45).n.eq(t(39).n.plus(t(42).n))) fail('10760A', t(45), t(39), t(42))
    if (t(46).n.gt(0) && !t(46).n.eq(t(42).n.plus(t(43).n))) fail('10760A', t(46), t(42), t(43))
  }

  // --- B-1 Accumulated Cost vs Reconciliation (10150B) & B/B-1 Consistency (20000B, 20050B) ---
  const b1Cells = cms.cells('B-1', '0')
  const reconByKey = new Map<string, string>()
  for (const [line, col, val] of b1Cells) {
    if (col.endsWith('A.00') || /^[0-9]{2}A/.test(col)) {
      const colNum = parseInt(col, 10)
      if (!Number.isNaN(colNum)) reconByKey.set(`${line}:${colNum}`, val)
    }
  }
  for (const [line, col, val] of b1Cells) {
    const colNum = Number(col)
    if (Number.isNaN(colNum) || colNum < 1 || colNum > 23) continue
    if (dec(val)?.eq(-1)) {
      const recon = reconByKey.get(`${line}:${Math.floor(colNum)}`)
      if (recon && !(dec(recon)?.isZero() ?? true)) {
        const target = b1(+line, colNum)
        fail('10150B', target)
      }
    }
  }
  if (b1Cells.length && cms.cells('B', 'I').length) {
    const bCols = new Set(cms.cells('B', 'I').map(([, c]) => Math.floor(Number(c))).filter(n => n >= 1 && n <= 23))
    for (const c of range(1, 23)) {
      if (!b1(202, c).n.gt(0)) continue
      const hasDesc = [...cms.aLines].some(l => Math.floor(+l) === c)
      if (!hasDesc) fail('20000B', b1(202, c))
      if (!bCols.has(c)) fail('20050B', b1(202, c), b(202, c))
    }
  }

  // --- C Part I Line 92 vs Title XVIII D-1 Line 89 (10050C) ---
  const c1 = sheet('C', 'I')
  const d1Insts = cms.instances('D-1', 'I').filter(i => titleOf('D-1', 'I', i) === '18')
  const d1Obs = d1Insts.map(i => sheet('D-1', 'I', i)(89, 1))
  const d1Sum = total(d1Obs.map(f => f.n))
  if (c1(92, 1).n.gt(0) || d1Sum.gt(0)) {
    if (!c1(92, 1).n.eq(d1Sum)) fail('10050C', c1(92, 1), ...d1Obs)
  }

  // --- H-series Home Health Agency (10000H–10300H) ---
  const hIds = new Set(
    ['H', 'H-1', 'H-2', 'H-3', 'H-4', 'H-5'].flatMap(name =>
      cms.instances(name, name === 'H-1' || name === 'H-2' || name === 'H-3' ? 'I' : '0')
        .map(i => codeOf(name, name === 'H-1' || name === 'H-2' || name === 'H-3' ? 'I' : '0', i).slice(2, 3))
    ).filter(Boolean)
  )
  for (const id of hIds) {
    const idx = '1234567890'.indexOf(id)
    const sub = idx > 0 ? idx / 100 : 0
    const aLine = 101 + sub
    const s3Line = 22 + sub
    const h = sheet('H', '0', instFor('H', '0', `H0${id}0000`))
    const h1i = sheet('H-1', 'I', instFor('H-1', 'I', `H1${id}0001`))
    const h1ii = sheet('H-1', 'II', instFor('H-1', 'II', `H1${id}0002`))
    const h2i = sheet('H-2', 'I', instFor('H-2', 'I', `H2${id}0001`))
    const h2ii = sheet('H-2', 'II', instFor('H-2', 'II', `H2${id}0002`))
    const h3i = sheet('H-3', 'I', instFor('H-3', 'I', `H3${id}0181`))
    const h4 = sheet('H-4', 'I', instFor('H-4', 'I', `H4${id}0181`))
    const h5 = sheet('H-5', '0', instFor('H-5', '0', `H5${id}0000`))
    const s4 = sheet('S-4', '0', instFor('S-4', '0', `S4${id}0000`))

    if (cms.cells('H', '0', instFor('H', '0', `H0${id}0000`)).length) {
      if (!h(24, 10).n.eq(a(aLine, 7).n)) fail('10200H', h(24, 10), a(aLine, 7))
    }
    if (cms.cells('H-2', 'II', instFor('H-2', 'II', `H2${id}0002`)).length) {
      for (const c of range(1, 23)) {
        const sVal = sum(h2ii, range(1, 19), c)
        if (!sVal.eq(b1(aLine, c).n)) { fail('10000H', h2ii(1, c), b1(aLine, c)); break }
      }
    }
    if (cms.cells('H-2', 'I', instFor('H-2', 'I', `H2${id}0001`)).length) {
      for (const c of [0, ...range(1, 23), 25]) {
        const sVal = sum(h2i, range(1, 19), c)
        if (!sVal.eq(b(aLine, c).n)) { fail('10050H', h2i(1, c), b(aLine, c)); break }
      }
    }
    if (cms.cells('H-1', 'I', instFor('H-1', 'I', `H1${id}0001`)).length) {
      for (const c of range(1, 4)) {
        if (h1i(24, c).n.gt(0) && !sum(h1ii, range(1, 24), c).gt(0)) fail('10100H', h1i(24, c), h1ii(1, c))
      }
    }
    const h3Inst = instFor('H-3', 'I', `H3${id}0181`)
    if (cms.cells('H-3', 'I', h3Inst).length) {
      const totVisits = sum(h3i, range(1, 6), 4)
      const s4Census13 = total([1, 2, 3].map(c => s4(2, c).n))
      const s4Census14 = s4Census13.plus(s4(2, 4).n)
      if (s4Census13.gt(0) && totVisits.lt(s4Census14)) fail('10150H', h3i(1, 4), s4(2, 1))
      if (!totVisits.eq(stats(s3Line, 8).n)) fail('10250H', h3i(1, 4), stats(s3Line, 8))
      if (fye >= '2012-06-30') {
        const progVisits = h3i(7, 6).n.plus(h3i(7, 7).n).gt(0)
        const hasH4H5 = h4(22, 1).n.plus(h4(22, 2).n).gt(0) && h5(4, 2).n.plus(h5(4, 4).n).gt(0)
        if (progVisits !== hasH4H5) fail('10175H', h3i(7, 6), h4(22, 1), h5(4, 2))
      }
      const s4Lines = [21, 23, 25, 27, 29, 31]
      for (const [i, l] of range(1, 6).entries()) {
        const h3v = h3i(l, 6).n.plus(h3i(l, 7).n)
        const s4v = total([1, 2, 3, 4].map(c => s4(s4Lines[i], c).n))
        if (!h3v.eq(s4v)) { fail('10300H', h3i(l, 6), s4(s4Lines[i], 1)); break }
        const cbsaLine = 8 + i
        const cbsaRows = rowSet(cms, 'H-3', 'I', h3Inst).filter(r => Math.floor(r) === cbsaLine)
        if (cbsaRows.length) {
          const cbsaSum = total(cbsaRows.flatMap(r => [h3i(r, 2).n, h3i(r, 3).n]))
          if (!cbsaSum.eq(h3v)) { fail('10300H', h3i(cbsaLine, 2), h3i(l, 6)); break }
        }
      }
    }
  }

  // --- J-series CMHC (10000J, 10050J) ---
  for (const inst of cms.instances('J-1', 'I')) {
    if (!cms.cells('J-1', 'I', inst).length) continue
    const id = codeOf('J-1', 'I', inst).slice(2, 3)
    const idx = '1234567890'.indexOf(id)
    const aLine = 99 + (idx > 0 ? idx / 100 : 0)
    const j1i = sheet('J-1', 'I', inst)
    const j1Sum = total([0, ...range(1, 23), 25].map(c => j1i(22, c).n))
    if (!j1Sum.eq(b(aLine, 26).n)) fail('10000J', j1i(22, 0), b(aLine, 26))
  }
  for (const inst of cms.instances('J-1', 'II')) {
    if (!cms.cells('J-1', 'II', inst).length) continue
    const id = codeOf('J-1', 'II', inst).slice(2, 3)
    const idx = '1234567890'.indexOf(id)
    const aLine = 99 + (idx > 0 ? idx / 100 : 0)
    const j1ii = sheet('J-1', 'II', inst)
    for (const c of range(1, 23)) {
      if (!sum(j1ii, range(1, 21), c).eq(b1(aLine, c).n)) { fail('10050J', j1ii(1, c), b1(aLine, c)); break }
    }
  }

  // --- K-series Hospice (10000K, 20000K, 20050K, 20100K) ---
  const kPresent = ['K', 'K-1', 'K-2', 'K-3', 'K-4', 'K-5', 'K-6'].some(name =>
    ['0', 'I', 'II'].some(p => cms.cells(name, p).length > 0)
  )
  if (fyb >= '2015-10-01') {
    if (kPresent) fail('10000K', sheet('K', '0')(1, 1))
  } else if (s(14, 2).value && s(14, 5).value) {
    if (!a(116, 7).n.gt(0)) fail('20000K', a(116, 7), s(14, 2))
    const k = sheet('K', '0')
    if (cms.cells('K', '0').length && !k(39, 10).n.eq(a(116, 7).n)) fail('20050K', k(39, 10), a(116, 7))
    const k5 = sheet('K-5', 'I')
    if (cms.cells('K-5', 'I').length) {
      const k5Sum = total([0, ...range(1, 22), 24].map(c => k5(34, c).n))
      if (!k5Sum.eq(b(116, 26).n)) fail('20100K', k5(34, 0), b(116, 26))
    }
  }

  // --- L-series Capital PPS (10000L, 10050L) ---
  const cbsa = (s(3, 3).value ?? '').trim()
  const urban = cbsa.length > 0 && !cbsa.startsWith('999')
  const ruralReclass = s(26).value === '1' && s(27, 1).value === '2' && cbsa.startsWith('999')
  const ea = sheet('E', 'A')
  const l1 = sheet('L', 'I')
  if (urban && !ruralReclass && ea(4).value !== null && ea(4).n.lt(100)) {
    if (!l1(11).n.isZero() || (s(45, 2).flag !== null && s(45, 2).flag !== 'N')) {
      fail('10000L', l1(11), s(45, 2), ea(4))
    }
  }
  if (s(46).flag === 'N' && ['I', 'II', 'III'].some(p => cms.cells('L-1', p).length > 0)) {
    fail('10050L', s(46), sheet('L-1', 'I')(1, 1))
  }

  // --- M-series RHC/FQHC (10150M, 20000M, 20050M) ---
  const m1Lines = [...range(1, 9), ...range(11, 13), ...range(15, 19), ...range(23, 27), 29, 30]
  for (const inst of cms.instances('M-1', '0')) {
    if (!cms.cells('M-1', '0', inst).length) continue
    const code = codeOf('M-1', '0', inst)
    const isFqhc = code[3] === 'Q'
    if (isFqhc && fyb >= '2014-10-01') continue
    const seq = '1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ'.indexOf(code[2])
    const sub = seq > 0 ? seq / 100 : 0
    const aLine = (isFqhc ? 89 : 88) + sub
    const m1 = sheet('M-1', '0', inst)
    if (!sum(m1, m1Lines, 7).eq(a(aLine, 7).n)) fail('10150M', m1(1, 7), a(aLine, 7))
  }
  for (const inst of cms.instances('M-2', '0')) {
    if (!cms.cells('M-2', '0', inst).length) continue
    const code = codeOf('M-2', '0', inst)
    const isFqhc = code[3] === 'Q'
    if (isFqhc && fyb >= '2014-10-01') continue
    const seq = '1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ'.indexOf(code[2])
    const s3Line = 26 + (seq > 0 ? seq / 100 : 0)
    const m2 = sheet('M-2', '0', inst)
    const visits = sum(m2, [1, 2, 3, 5, 6, 7, 9], 2)
    if (!visits.eq(stats(s3Line, 8).n)) fail('20000M', m2(1, 2), stats(s3Line, 8))
    const ftes = sum(m2, [1, 2, 3, 5, 6, 7], 1)
    if (ftes.gt(stats(s3Line, 10).n)) fail('20050M', m2(1, 1), stats(s3Line, 10))
  }
  void live
}
