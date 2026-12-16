// PRM-II §§4030.2, 4033.7 and 4064.1. All postings use CMS coordinates.
import type { Header } from '../types'
import { D, ZERO, type Dec } from '../decimal'
import { componentOf, instFor, lc, r0, r2, r4, r6, titleOf, total, type CmsCtx } from './ctx'

function form(ctx: CmsCtx, sheet: string, part: string, inst = '') {
  const get = (l: number, c = 1) => ctx.read(sheet, part, lc(l), lc(c), inst)
  const key = (l: number, c = 1) => ctx.where(sheet, part, lc(l), lc(c), inst)
  const n = (l: number, c = 1) => get(l, c) ?? ZERO
  const post = (l: number, v: Dec, formula: string, deps: string[], c = 1) =>
    ctx.emit(sheet, part, lc(l), lc(c), v, { formula, deps }, inst)
  const net = (l: number, plus: number[], minus: number[] = [], c = 1) => {
    const sum = (lines: number[]) => total(lines.map(i => n(i, c)))
    post(l, sum(plus).minus(sum(minus)), 'Lines ' + plus.join(' + ') + (minus.length ? ' − ' + minus.join(' − ') : ''),
      [...plus, ...minus].map(i => key(i, c)), c)
  }
  return { get, key, n, post, net }
}

export function sequester(h: Pick<Header, 'fyb' | 'fye'>, amount: Dec, currentRate: Dec) {
  const start = Date.parse(h.fyb), end = Date.parse(h.fye) + 86400000
  if (!(end > start) || amount.lte(0)) return ZERO
  const portion = (from: string, until: string, rate: Dec) => {
    const span = Math.min(end, Date.parse(until)) - Math.max(start, Date.parse(from))
    return span > 0 ? r4(rate.times(r6(new D(span).div(end - start)))) : ZERO
  }
  return r0(amount.times(portion('2013-04-01', '2020-05-01', new D('0.02'))
    .plus(portion('2022-04-01', '2022-07-01', new D('0.01')))
    .plus(portion('2022-07-01', '9999-12-31', currentRate))))
}

export function capitalPayment(ctx: CmsCtx, h: Header) {
  const { get, key, n, post, net } = form(ctx, 'L', 'I')
  if (!get(1) && !get(1.01)) return
  const e = form(ctx, 'E', 'A'), stats = form(ctx, 'S-3', 'I')
  const days = (Date.parse(h.fye) - Date.parse(h.fyb)) / 86400000 + 1
  const lines = h.fyb >= '2013-10-01' ? [14, 30, 32] : [14, 30]
  if (days > 0 && stats.get(14, 8)) {
    const patientDays = total(lines.map(l => stats.n(l, 8))).minus(total([5, 6, 13].map(l => stats.n(l, 8))))
    post(3, r2(patientDays.div(days)), 'Average daily census excluding nursery and swing beds', [...lines, 5, 6, 13].map(l => stats.key(l, 8)))
  }
  if (e.get(18)) post(4, e.n(18).plus(e.n(25)), 'Residents from E Part A', [e.key(18), e.key(25)])
  const urban = n(1).plus(n(1.01))
  const base = urban.plus(n(1, 1.01)).plus(n(1.01, 1.01))
  const deps = [key(1), key(1.01), key(1, 1.01), key(1.01, 1.01)]
  if (n(3).gt(0)) {
    const factor = r4(D.min('1.5', n(4).div(n(3))).times('0.2822').exp().minus(1))
    post(5, factor.times(100), 'Capital IME percentage', [key(3), key(4)])
    post(6, r0(factor.times(base)), 'Capital IME adjustment', [key(5), ...deps])
  }
  if (ctx.text('S-2', 'I', lc(45), lc(2)) === 'Y' || get(10)) {
    if (ctx.text('S-2', 'I', lc(22), lc(2)) === 'Y') {
      post(10, new D('0.1189'), 'Pickle Amendment factor', [ctx.where('S-2', 'I', lc(22), lc(2))])
    } else {
      for (const l of [7, 8]) if (e.get(l + 23)) post(l, e.n(l + 23), 'Transfer from E Part A', [e.key(l + 23)])
      net(9, [7, 8])
      post(10, r4(r4(n(9).times('0.2025')).exp().minus(1)), 'Capital DSH factor', [key(9)])
    }
    post(11, r0(n(10).times(urban)), 'Urban capital DSH payment', [key(1), key(1.01), key(10)])
  }
  post(12, base.plus(n(2)).plus(n(2.01)).plus(n(6)).plus(n(11)), 'Total capital payment', [...deps, key(2), key(2.01), key(6), key(11)])
  e.post(50, n(12), 'Transfer capital payment from L Part I', [key(12)])
}

export function partB(ctx: CmsCtx, h: Header) {
  for (const inst of ctx.cms.instances('E', 'B')) {
    const { get, n, key, post, net } = form(ctx, 'E', 'B', inst)
    if (!get(40) && !get(43) && !get(30)) continue
    const component = componentOf('E', 'B', inst)
    const d = form(ctx, 'D', 'V', instFor('D', 'V', 'D00' + component + '185'))
    const pass = form(ctx, 'D', 'IV', instFor('D', 'IV', 'D00' + component + '184'))
    const primary = inst === ''
    const cah = primary && ctx.text('S-2', 'I', lc(105), lc(1)) === 'Y'
    if (d.get(202, 6) || d.get(202, 7))
      post(1, d.n(202, 6).plus(d.n(202, 7)), 'Part B costs from D Part V', [d.key(202, 6), d.key(202, 7)])
    if (d.get(202, 5) && !cah)
      post(2, d.n(202, 5).minus(pass.n(200, 13)), 'OPPS costs excluding pass-through', [d.key(202, 5), pass.key(200, 13)])
    if (get(5)) {
      post(6, r0(n(2).times(n(5))), 'Cost × hospital-specific ratio', [key(2), key(5)])
      if (n(6).gt(0)) post(7, n(3).plus(n(4)).plus(n(4.01)).div(n(6)).toDecimalPlaces(3, D.ROUND_HALF_UP), 'OPPS payments / adjusted cost', [3, 4, 4.01, 6].map(i => key(i)))
    }
    if (pass.get(200, 13)) post(9, pass.n(200, 13), 'Outpatient pass-through', [pass.key(200, 13)])
    net(11, [1, 10])
    if (d.get(202, 3) || d.get(202, 4)) post(12, d.n(202, 3).plus(d.n(202, 4)), 'Part B charges', [d.key(202, 3), d.key(202, 4)])
    net(14, [12, 13])
    post(18, n(17).gt(0) ? r0(n(14).times(D.min(1, n(17)))) : n(14), 'Customary charges', [key(14), key(17)])
    post(19, D.max(0, n(18).minus(n(11))), 'Excess charges', [key(18), key(11)])
    post(20, D.max(0, n(11).minus(n(18))), 'Excess cost', [key(11), key(18)])
    const exempt = primary && ctx.text('S-2', 'I', lc(155), lc(3)) === 'Y'
    if (primary || !get(21)) post(21, cah ? r0(n(11).times('1.01')) : exempt ? n(11) : n(11).minus(n(20)),
      'Cost after lower-of-cost-or-charges limit', [key(11), key(20)])
    const payments = ctx.cms.cells('E', 'B', inst).filter(([l, c]) => [3, 4, 4.01, 8, 9].includes(+l) && +c >= 1)
    const selected = new Set([...payments.map(([l, c]) => l + '/' + c), lc(9) + '/' + lc(1)])
    const refs = [...selected].map(x => x.split('/').map(Number))
    post(24, total(refs.map(([l, c]) => n(l, c))), 'OPPS payments and pass-through amounts', refs.map(([l, c]) => key(l, c)))
    net(27, [21, 22, 23, 24], [25, 26])
    const base = [27, 28, 28.5, 29]
    post(30, total(base.flatMap(l => [n(l), n(l, 1.01)])), 'Part B payment including direct GME', base.flatMap(l => [key(l), key(l, 1.01)]))
    net(32, [30], [31])
    if (h.fyb >= '2014-10-01' && get(34)) post(35, r0(n(34).times(ctx.rate('badDebtRate'))), 'Reimbursable bad debt', [key(34)])
    net(37, [32, 33, 35])
    const adjustments = new Set(ctx.cms.cells('E', 'B', inst).map(([l]) => +l).filter(l => l >= 39 && l < 40 && ![39.5, 39.97, 39.98, 39.99].includes(l)))
    net(40, [37, ...adjustments], [38, 39.5, 39.97, 39.99])
    post(40.01, sequester(h, n(40), ctx.rate('sequestrationRate')), 'Period-weighted sequestration', [key(40)])
    net(43, [40], [40.01, 40.02, 41, 42])
  }
}

// §4033.7. Preserve column separation for inpatient and outpatient settlement.
export function statePrograms(ctx: CmsCtx) {
  for (const inst of ctx.cms.instances('E-3', 'VII')) {
    const title = titleOf('E-3', 'VII', inst)
    if (!['05', '19'].includes(title)) continue
    const component = componentOf('E-3', 'VII', inst)
    const { get, n, key, post, net } = form(ctx, 'E-3', 'VII', inst)
    const d = form(ctx, 'D', 'V', instFor('D', 'V', 'D00' + component + title + '5'))
    const d3 = form(ctx, 'D-3', '0', instFor('D-3', '0', 'D30' + component + title + '0'))
    if (d.get(202, 6) || d.get(202, 7))
      post(2, d.n(202, 6).plus(d.n(202, 7)), 'Outpatient costs from D Part V', [d.key(202, 6), d.key(202, 7)], 2)
    if (d3.get(202, 2)) post(9, d3.n(202, 2), 'Inpatient charges from D-3', [d3.key(202, 2)])
    if (d.get(202, 3) || d.get(202, 4)) post(9, d.n(202, 3).plus(d.n(202, 4)), 'Outpatient charges from D Part V', [d.key(202, 3), d.key(202, 4)], 2)
    const cah = component === 'A' && ctx.text('S-2', 'I', lc(105), lc(1)) === 'Y'
    for (const c of [1, 2]) {
      const cost = total([1, 2, 3].map(l => n(l, c)))
      const costDeps = [1, 2, 3].map(l => key(l, c))
      if (get(4, c)) post(4, cost, 'Total program cost', costDeps, c)
      net(7, [1, 2, 3], [5, 6], c)
      net(12, [8, 9, 10, 11], [], c)
      const charge = n(12, c)
      const customary = n(15, c).gt(0) ? r0(charge.times(D.min(1, n(15, c)))) : charge
      post(16, customary, 'Adjusted charges limited to actual charges', [key(12, c), key(15, c)], c)
      const deps = [...costDeps, key(16, c)]
      post(17, D.max(0, customary.minus(cost)), 'Excess charges', deps, c)
      post(18, D.max(0, cost.minus(customary)), 'Excess cost', deps, c)
      const exempt = component === 'A' && ctx.text('S-2', 'I', lc(155), lc(title === '05' ? 1 : 4)) === 'Y'
      post(21, cah || exempt ? cost : D.min(cost, customary), 'Cost subject to charge limit where applicable', deps, c)
      net(27, [22, 23, 24, 25, 26], [], c)
      net(29, [21, 27], [], c)
      net(30, [18], [], c)
      net(31, [19, 20, 29], [5, 6], c)
      net(36, [31, 34, 35], [32, 33], c)
      net(38, [36, 37], [], c)
      net(40, [38, 39], [], c)
      net(42, [40], [41], c)
    }
  }
}

// §4003.3. Resolve each source by component and program before totaling S.
// Include newly calculated settlement rows even if absent from the import.
export function settlementSummary(ctx: CmsCtx) {
  const s = form(ctx, 'S', 'III')
  // PARHM has separate S/T indicators. A partial year can also have ordinary A/F instances.
  const rows = new Set(ctx.cms.cells('S', 'III').map(([l]) => +l).filter(l => l >= 1 && l < 200))
  const transfer = (src: ReturnType<typeof form>, line: number, dest: number, col: number, columns = [1]) => {
    if (!columns.some(c => src.get(line, c))) return
    rows.add(dest)
    s.post(dest, total(columns.map(c => src.get(line, c))), 'Settlement transfer under §4003.3', columns.map(c => src.key(line, c)), col)
  }
  const componentLine: Record<string, number> = { A: 1, B: 2, C: 3, F: 5, H: 6, E: 7, G: 8, J: 8 }
  const a = form(ctx, 'E', 'A')
  transfer(a, 74, 1, 2)
  for (const inst of ctx.cms.instances('E', 'A')) {
    if (componentOf('E', 'A', inst) !== 'S') continue
    const demo = form(ctx, 'E', 'A', inst)
    demo.net(74.01, [52, 53, 55, 57, 58, 65], [71.03, 72.01, 73.01])
    transfer(demo, 74.01, 1.01, 2)
  }
  transfer(form(ctx, 'E-1', 'II'), 32, 1, 4)

  for (const inst of ctx.cms.instances('E', 'B')) {
    const b = form(ctx, 'E', 'B', inst)
    const component = componentOf('E', 'B', inst)
    if (component === 'S') {
      b.net(43.01, [9, 10, 22, 28, 29, 35], [40.03, 41.01, 42.01])
      transfer(b, 43.01, 1.01, 3)
    } else if (componentLine[component]) transfer(b, 43, componentLine[component], 3)
  }

  // §§4033.1–6. Net of sequestration, other adjustments and interim payments.
  for (const [part, base] of [['I', 18], ['II', 31], ['III', 32], ['IV', 22], ['V', 30], ['VI', 15]] as const) {
    for (const inst of ctx.cms.instances('E-3', part)) {
      const component = componentOf('E-3', part, inst)
      const row = component === 'S' ? 1.01 : componentLine[component]
      if (!row || (row === 1 && a.get(74))) continue
      const e = form(ctx, 'E-3', part, inst)
      if (e.get(base)) e.net(base + 3, [base], [base + 0.01, base + 0.02, ...(part === 'VI' ? [15.75] : []), base + 1, base + 2])
      if (component === 'S' && part === 'V') {
        e.net(33.01, [2, 3, 18, 26], [30.03, 31.01, 32.01])
        transfer(e, 33.01, 1.01, 2)
      } else transfer(e, base + 3, row, 2)
    }
  }
  for (const inst of ctx.cms.instances('E-3', 'VII')) {
    const row = componentLine[componentOf('E-3', 'VII', inst)]
    const title = titleOf('E-3', 'VII', inst)
    if (row && ['05', '19'].includes(title)) transfer(form(ctx, 'E-3', 'VII', inst), 42, row, title === '05' ? 1 : 5, [1, 2])
  }
  for (const inst of ctx.cms.instances('E-2', '0')) {
    const e = form(ctx, 'E-2', '0', inst)
    const component = componentOf('E-2', '0', inst)
    const row = component === 'T' ? 5.01 : componentLine[component]
    if (!row) continue
    const title = titleOf('E-2', '0', inst)
    for (const c of title === '18' ? [1, 2] : [1]) {
      if (e.get(19, c)) e.net(22, [19], [19.01, 19.02, 19.25, 20, 21], c)
      if (component === 'T' && title === '18') {
        e.net(22.01, [3.01, 17.01], [19.03, 20.01, 21.01], c)
        transfer(e, 22.01, 5.01, c + 1, [c])
      } else transfer(e, 22, row, title === '18' ? c + 1 : title === '05' ? 1 : 5, [c])
    }
  }
  for (let c = 1; c <= 5; c++) {
    const lines = [...rows].filter(l => s.get(l, c) !== null)
    if (lines.length || s.get(200, c)) s.post(200, total(lines.map(l => s.get(l, c))),
      'Sum of S Part III settlement lines', lines.map(l => s.key(l, c)), c)
  }
}
