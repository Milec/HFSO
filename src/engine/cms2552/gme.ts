// PRM-II §4034. E-4 uses weighted FTEs for the cap from October 2022,
// or earlier when the provider elected the revised method on S-2 I/68.
import { D, ZERO, type Dec } from '../decimal'
import { lc, r0, r2, r6, total, type CmsCtx } from './ctx'

export function directGme(ctx: CmsCtx, fyb: string) {
  const cells = ctx.cms.cells('E-4', '0')
  if (!cells.length) return
  const key = (l: number, c = 1) => ctx.where('E-4', '0', lc(l), lc(c))
  const read = (l: number, c = 1) => ctx.read('E-4', '0', lc(l), lc(c))
  const n = (l: number, c = 1) => read(l, c) ?? ZERO
  const put = (l: number, c: number, value: Dec, formula: string, deps: string[]) =>
    ctx.emit('E-4', '0', lc(l), lc(c), value, { formula, deps })
  const add = (l: number, c: number, lines: number[]) =>
    put(l, c, total(lines.map(i => n(i, c))), 'Sum of lines ' + lines.join(', '), lines.map(i => key(i, c)))
  const across = (l: number, cols: number[]) =>
    put(l, 3, total(cols.map(c => n(l, c))), 'Sum of columns ' + cols.join(', '), cols.map(c => key(l, c)))
  const weighted = fyb >= '2022-10-01' || ctx.text('S-2', 'I', lc(68), lc(1)) === 'Y'
  if (cells.some(([l]) => Number(l) < 5)) {
    const plus = [1, 1.01, 2, 3.02, 4, ...cells.filter(([l, c]) => c === lc(1) &&
      ((l >= lc(2.26) && l <= lc(2.49)) || (l >= lc(4.01) && l <= lc(4.28)))).map(([l]) => Number(l))]
    put(5, 1, D.max(0, total(plus.map(l => n(l))).minus(n(3)).minus(n(3.01))),
      'Adjusted FTE cap after reductions and affiliation adjustments', [...plus, 3, 3.01].map(l => key(l)))
  }
  if (read(6)) {
    put(7, 1, D.min(n(5), n(6)), 'Lesser of adjusted cap and unweighted FTEs', [key(5), key(6)])
    put(21, 1, n(6).minus(n(7)), 'Unweighted FTEs over cap', [key(6), key(7)])
  }
  if (read(8) || read(8, 2)) {
    across(8, [1, 2])
    const base = weighted ? n(8, 3) : n(6)
    for (const c of [1, 2]) {
      const value = base.gt(n(5)) ? r2(n(8, c).times(n(5)).div(base)) : n(8, c)
      put(9, c, value, 'Cap-adjusted weighted FTEs', [key(8, c), key(5), weighted ? key(8, 3) : key(6)])
    }
    across(9, [1, 2])
    if (read(20)) {
      const extra = weighted ? D.min(n(20), D.max(0, n(8, 3).minus(n(9, 3))))
        : base.gt(0) ? n(8, 3).times(D.min(n(20), n(21))).div(base) : ZERO
      put(22, 1, r2(extra), 'Allowable section 422 FTEs', [key(20), key(21), key(6), key(8, 3), key(9, 3)])
    }
  }
  for (const c of [1, 2]) {
    if (read(9, c) || (c === 2 && read(10, 2))) add(11, c, c === 1 ? [9] : [9, 10])
    const years = [11, 12, 13]
    if (years.some(l => read(l, c))) put(14, c, r2(total(years.map(l => n(l, c))).div(3)),
      'Three-year rolling FTE average', years.map(l => key(l, c)))
    if ([14, 15, 16].some(l => read(l, c))) add(17, c, [14, 15, 16])
    const pra = read(18.01, c) ? 18.01 : 18
    if (read(pra, c)) put(19, c, r0(n(17, c).times(n(pra, c))), 'FTEs × per-resident amount', [key(17, c), key(pra, c)])
  }
  if (read(19) || read(19, 2)) across(19, [1, 2])
  if (read(22)) put(24, 1, r0(n(22).times(n(23))), 'Section 422 GME cost', [key(22), key(23)])
  if (read(19, 3) || read(24)) put(25, 1, n(19, 3).plus(n(24)), 'Total Part A GME cost', [key(19, 3), key(24)])
  const cols = [1, 2, 2.01]
  for (const c of cols) {
    if (n(27, c).gt(0)) put(28, c, r6(n(26, c).div(n(27, c))), 'Program days / total days', [key(26, c), key(27, c)])
    if (read(28, c) && read(25)) put(29, c, r0(n(25).times(n(28, c))), 'GME cost × utilization', [key(25), key(28, c)])
    if (c !== 1 && read(29.01, c)) put(30, c, r0(n(29, c).times(n(29.01, c)).div(100)),
      'MA payment reduction', [key(29, c), key(29.01, c)])
  }
  if (cols.some(c => read(29, c))) {
    across(29, cols)
    across(30, [2, 2.01])
    put(31, 3, n(29, 3).minus(n(30, 3)), 'Net direct GME', [key(29, 3), key(30, 3)])
  }
  if (n(33).gt(0)) {
    put(34, 1, r6(n(32).div(n(33))), 'ESRD cost / charges', [key(32), key(33)])
    put(36, 1, r0(n(34).times(n(35))), 'Medicare ESRD GME', [key(34), key(35)])
  }
  if (read(37) || read(42)) {
    put(41, 1, n(37).plus(n(38)).plus(n(39)).minus(n(40)), 'Part A net costs', [37, 38, 39, 40].map(l => key(l)))
    put(44, 1, n(42).minus(n(43)), 'Part B net costs', [key(42), key(43)])
    add(45, 1, [41, 44])
  }
  if (read(31, 3)) put(48, 1, n(31, 3), 'Net direct GME from line 31', [key(31, 3)])
  for (const [cost, ratio, amount] of [[41, 46, 49], [44, 47, 50]]) {
    if (n(45).gt(0)) put(ratio, 1, r6(n(cost).div(n(45))), 'Share of combined costs', [key(cost), key(45)])
    if (read(ratio) && read(48)) put(amount, 1, r0(n(ratio).times(n(48))), 'Allocated GME', [key(ratio), key(48)])
  }
  // Only one primary settlement receives the combined hospital and subprovider Part A amount.
  for (const [sheet, part, line, source] of [
    ['E', 'A', 52, 49], ['E', 'B', 28, 50], ['E', 'B', 29, 36],
    ['E-3', 'I', 15, 49], ['E-3', 'II', 27, 49], ['E-3', 'III', 28, 49], ['E-3', 'IV', 18, 49],
  ] as const) {
    if (!read(source) || !ctx.cms.cells(sheet, part).length) continue
    if (sheet === 'E-3' && (!ctx.hasRaw(sheet, part, lc(line), lc(1)) || ctx.cms.cells('E', 'A').length)) continue
    ctx.emit(sheet, part, lc(line), lc(1), n(source), { formula: 'Transfer from E-4 line ' + source, deps: [key(source)] })
  }
}
