// §4024.5: each provider component and program has a separate D Part V.
// Pair subscripted PPS charge columns 2.xx with the corresponding 5.xx.
import { ZERO, type Dec } from '../decimal'
import { type CmsCtx, lc, r0, rowsOf, titleOf, total } from './ctx'

export function outpatient(ctx: CmsCtx, ratios: Map<string, Dec>, allocated: Map<string, Dec>) {
  for (const inst of ctx.cms.instances('D', 'V')) {
    const rows = rowsOf(ctx, 'D', 'V', inst)
    const title = titleOf('D', 'V', inst)
    const key = (l: string, c: string) => ctx.where('D', 'V', l, c, inst)
    const read = (l: string, c: string) => ctx.read('D', 'V', l, c, inst)
    const post = (l: string, c: string, value: Dec, formula: string, deps: string[]) =>
      ctx.emit('D', 'V', l, c, value, { formula, deps }, inst)
    const lines = [...rows.keys()].filter(l => +l >= 50 && +l < 99)
    const charges = new Set([lc(2), lc(3), lc(4)])
    for (const row of rows.values()) for (const c of row.keys()) {
      if (+c >= 2 && +c < 5) charges.add(c)
      if (+c >= 5 && +c < 8) charges.add(lc(+c - 3))
    }
    for (const l of lines) {
      // Retain state-specific ratios on Title V/XIX imports. Medicare components share C/I.
      const filed = read(l, lc(1))
      const ccr = title === '18' ? ratios.get(l) ?? filed : filed ?? ratios.get(l)
      if (!ccr) continue
      if (title === '18' || !filed)
        post(l, lc(1), ccr, 'Cost-to-charge ratio from C Part I', [ctx.where('C', 'I', l, lc(9))])
      for (const col of charges) {
        const amount = read(l, col)
        const target = lc(+col + 3)
        if (!amount && !ctx.hasRaw('D', 'V', l, target, inst)) continue
        const credit = allocated.get(l)?.lt(0)
        post(l, target, credit ? ZERO : r0(ccr.times(amount ?? ZERO)),
          credit ? 'Exclude credit balance on B Part I' : 'Program charges × cost-to-charge ratio',
          [key(l, col), key(l, lc(1)), ctx.where('B', 'I', l, lc(26))])
      }
    }
    if (!lines.length) continue
    for (const c of charges) for (const col of [c, lc(+c + 3)]) {
      const used = lines.filter(l => read(l, col) !== null)
      const subtotal = total(used.map(l => read(l, col)))
      post(lc(200), col, subtotal, 'Sum of D Part V lines 50–98', used.map(l => key(l, col)))
      const adjustment = read(lc(201), col) ?? ZERO
      post(lc(202), col, subtotal.plus(adjustment), 'Subtotal plus signed adjustment', [key(lc(200), col), key(lc(201), col)])
    }
  }
}
