import { D, ZERO, type Dec } from '../decimal'
import { type CmsCtx, lc, r0, r2, r4, r5, r6, total } from './ctx'

// §4030.1, E Part A. Compute the resident cap before the usual IME ratio.
// The section 422 add-on uses its own multiplier and separate managed care base.
export function imeResidents(ctx: CmsCtx, fyb: string) {
  const read = (l: number) => ctx.read('E', 'A', lc(l), lc(1))
  const n = (l: number) => read(l) ?? ZERO
  const key = (l: number) => ctx.where('E', 'A', lc(l), lc(1))
  const put = (l: number, v: Dec, formula: string, lines: number[]) =>
    ctx.emit('E', 'A', lc(l), lc(1), v, { formula, deps: lines.map(key) })
  const capLines = ctx.cms.cells('E', 'A').filter(([l, c]) => c === lc(1) &&
    ([5, 5.01, 6, 7.02].includes(+l) || (+l >= 6.26 && +l <= 6.49) || (+l >= 8 && +l <= 8.28))).map(([l]) => +l)
  if (capLines.length) put(9, D.max(0, total(capLines.map(n)).minus(n(7)).minus(n(7.01))),
    'Adjusted IME resident cap', [...capLines, 7, 7.01])
  if (read(10) || read(11)) put(12, D.min(n(9), n(10)).plus(n(11)), 'Capped residents plus dental and podiatric residents', [9, 10, 11])
  if ([12, 13, 14].some(l => read(l))) put(15, r2(total([12, 13, 14].map(n)).div(3)), 'Three-year IME average', [12, 13, 14])
  if ([15, 16, 17].some(l => read(l))) put(18, total([15, 16, 17].map(n)), 'Adjusted IME resident count', [15, 16, 17])
  if (!read(10)) return
  put(24, n(10).minus(n(9)), 'Residents over the cap', [10, 9])
  if (!n(4).gt(0) || (!read(23) && !read(28))) return
  put(25, D.max(0, D.min(n(23), n(24))), 'Allowable section 422 FTEs', [23, 24])
  put(26, r6(n(25).div(n(4))), 'Section 422 residents per bed', [25, 4])
  put(27, r5(n(26).plus(1).pow('0.405').minus(1).times('0.66')), 'Section 422 IME factor', [26])
  const bases = [1.01, 1.02, 1.03, 1.04]
  if (fyb < '2014-10-01') bases.push(1, 3)
  put(28, r0(total(bases.map(n)).times(n(27))), 'Section 422 IME payment', [...bases, 27])
  if (fyb >= '2014-10-01') put(28.01, r0(n(3).times(n(27))), 'Section 422 managed care IME', [3, 27])
}

// 42 CFR 412.106(c)–(d), for modern periods without geographic transition relief.
export function dshFactor(share: Dec, capped: boolean, pickle: boolean): Dec {
  if (pickle) return new D('0.35')
  if (share.lte('0.15')) return ZERO
  const factor = share.lte('0.202')
    ? share.minus('0.15').times('0.65').plus('0.025')
    : share.minus('0.202').times('0.825').plus('0.0588')
  return r4(capped ? D.min(factor, '0.12') : factor)
}

export function dshInputs(ctx: CmsCtx, fyb: string) {
  const s = (l: number, c = 1) => ctx.text('S-2', 'I', lc(l), lc(c))
  const e = (l: number) => ctx.read('E', 'A', lc(l), lc(1))
  const days = (l: number) => ctx.read('S-3', 'I', lc(l), lc(8)) ?? ZERO
  const cols = [1, 2, 3, 4, 5, 6]
  const eligible = cols.map(c => ctx.read('S-2', 'I', lc(24), lc(c)))
  const allDays = days(14).plus(days(32)).minus(days(5)).minus(days(6)).plus(days(30))
  if (allDays.gt(0) && eligible.some(v => v !== null)) {
    ctx.emit('E', 'A', lc(31), lc(1), r4(total(eligible).div(allDays)), {
      formula: 'Medicaid days / adjusted patient days',
      deps: [...cols.map(c => ctx.where('S-2', 'I', lc(24), lc(c))), ...[14, 32, 5, 6, 30].map(l => ctx.where('S-3', 'I', lc(l), lc(8)))],
    })
  }
  const share = (e(30) ?? ZERO).plus(e(31) ?? ZERO)
  if (e(30) || e(31)) ctx.emit('E', 'A', lc(32), lc(1), share, {
    formula: 'SSI + Medicaid percentage', deps: [30, 31].map(l => ctx.where('E', 'A', lc(l), lc(1))),
  })
  if (fyb < '2022-10-01' || s(22) !== 'Y' || s(3, 7) !== 'P') return
  const urban = s(27) === '1'
  const beds = e(4)
  if (s(22, 2) !== 'Y' && (!beds || s(26) !== s(27) || (!urban && s(27) !== '2'))) return
  const capped = urban ? !!beds?.lt(100) : !!beds?.lt(500) && s(116) !== 'Y'
  ctx.emit('E', 'A', lc(33), lc(1), dshFactor(share, capped, s(22, 2) === 'Y'), {
    formula: 'Operating DSH factor under 42 CFR 412.106(d)',
    deps: [ctx.where('E', 'A', lc(32), lc(1)), ctx.where('E', 'A', lc(4), lc(1)),
      ...[22, 26, 27, 116].map(l => ctx.where('S-2', 'I', lc(l), lc(1))), ctx.where('S-2', 'I', lc(22), lc(2))],
  })
}
