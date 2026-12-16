// §§4024.1–4, 4027. Keep each component/program instance independent.
import { ZERO, type Dec } from '../decimal'
import { type CmsCtx, componentOf, instFor, lc, r0, r2, r6, rowsOf, titleOf, total } from './ctx'

export function inpatient(ctx: CmsCtx) {
  for (const part of ['0', 'I', 'II', 'III', 'IV']) {
    const sheet = part === '0' ? 'D-3' : 'D'
    for (const inst of ctx.cms.instances(sheet, part)) {
      const title = titleOf(sheet, part, inst)
      const component = componentOf(sheet, part, inst)
      const d3 = instFor('D-3', '0', 'D30' + component + title + '0')
      const routine = part === 'I' || part === 'III'
      const lines = [...rowsOf(ctx, sheet, part, inst).keys()].filter(l =>
        routine ? +l >= 30 && +l < 47 : +l >= 50 && +l < 99)
      if (!lines.length) continue
      const key = (l: string, c: number) => ctx.where(sheet, part, l, lc(c), inst)
      const read = (l: string, c: number) => ctx.read(sheet, part, l, lc(c), inst)
      const post = (l: string, c: number, v: Dec, formula: string, deps: string[]) =>
        ctx.emit(sheet, part, l, lc(c), v, { formula, deps }, inst)
      for (const l of lines) {
        const value = (c: number) => read(l, c) ?? ZERO
        const put = (c: number, v: Dec, formula: string, cols: number[]) =>
          post(l, c, v, formula, cols.map(i => key(l, i)))
        const transfer = (c: number, src: string, p: string, col: number, instance = '', line = l) => {
          const v = ctx.read(src, p, line, lc(col), instance)
          if (v !== null) post(l, c, v, 'Transfer from ' + src + ' ' + p + ' C' + col, [ctx.where(src, p, line, lc(col), instance)])
        }
        const ratio = (out: number, numerator: number, denominator: number, perDiem = false) => {
          if (!value(denominator).gt(0)) return
          const v = value(numerator).div(value(denominator))
          put(out, perDiem ? r2(v) : r6(v), perDiem ? 'Cost per patient day' : 'Cost-to-charge ratio', [numerator, denominator])
        }
        const product = (out: number, rate: number, units: number) => {
          if (read(l, rate) !== null) put(out, r0(value(rate).times(value(units))), 'Program units × rate', [rate, units])
        }
        if (part === '0') {
          if (Math.floor(+l) === 95) continue
          // S-2 payment mechanisms are program-specific. Retain an imported ratio
          // for other components when the component-to-S-2 mapping is unavailable.
          const col = { '05': 6, '18': 7, '19': 8 }[title]
          if (component === 'A' && col) {
            const method = ctx.text('S-2', 'I', lc(3), lc(col))
            const source = title === '18' ? '' : 'C000' + title + '1'
            const c = method === 'P' ? 11 : method === 'T' ? 10 : 9
            if (ctx.cms.instances('C', 'I').includes(source)) transfer(1, 'C', 'I', c, source)
            else if (title === '18') transfer(1, 'C', 'I', c)
          }
          product(3, 1, 2)
        } else if (part === 'I') {
          transfer(1, 'B', 'II', 26)
          put(3, value(1).minus(value(2)), 'Capital less swing-bed adjustment', [1, 2])
          ratio(5, 3, 4, true)
          product(7, 5, 6)
        } else if (part === 'II') {
          if (l === lc(92)) transfer(1, 'D-1', 'IV', 5, instFor('D-1', 'IV', 'D10' + component + title + '4'), lc(90))
          else transfer(1, 'B', 'II', 26)
          transfer(2, 'C', 'I', 8)
          transfer(4, 'D-3', '0', 2, d3)
          ratio(3, 1, 2)
          product(5, 3, 4)
        } else if (part === 'III') {
          put(5, value(1).plus(value(2)).plus(value(3)).minus(value(4)), 'Net routine pass-through costs', [1, 2, 3, 4])
          const di = instFor('D', 'I', 'D00' + component + title + '1')
          transfer(6, 'D', 'I', 4, di)
          transfer(8, 'D', 'I', 6, di)
          ratio(7, 5, 6, true)
          product(9, 7, 8)
        } else {
          const outpatient = value(2).plus(value(3)).plus(value(4))
          put(5, outpatient.plus(value(1)), 'Inpatient pass-through costs', [1, 2, 3, 4])
          put(6, outpatient, 'Outpatient pass-through costs', [2, 3, 4])
          transfer(7, 'C', 'I', 8)
          transfer(10, 'D-3', '0', 2, d3)
          ratio(8, 5, 7)
          ratio(9, 6, 7)
          product(11, 8, 10)
          product(13, 9, 12)
        }
      }
      const sums = { '0': [2, 3], I: [1, 2, 3, 4, 6, 7], II: [1, 2, 4, 5], III: [1, 2, 3, 4, 5, 6, 8, 9], IV: [1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13] }
      for (const c of sums[part as keyof typeof sums]) {
        const active = lines.filter(l => read(l, c) !== null)
        post(lc(200), c, total(active.map(l => read(l, c))), 'Total for ' + sheet + ' ' + part, active.map(l => key(l, c)))
      }
      if (part === '0') post(lc(202), 2, (read(lc(200), 2) ?? ZERO).minus(read(lc(201), 2) ?? ZERO),
        'Net inpatient charges', [key(lc(200), 2), key(lc(201), 2)])
    }
  }
}
