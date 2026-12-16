// PRM-II §4025 Worksheet D-1 (Computation of Inpatient Operating Cost, Parts I, II & IV).
import { ZERO, type Dec } from '../decimal'
import { type CmsCtx, componentOf, instFor, lc, r0, r2, r6, titleOf, total } from './ctx'

const SPECIAL_CARE: [number, number, number][] = [
  [43, 31, 8],
  [44, 32, 9],
  [45, 33, 10],
  [46, 34, 11],
  [47, 35, 12],
]

export function inpatientRoutine(ctx: CmsCtx) {
  for (const inst of ctx.cms.instances('D-1', 'I')) {
    if (!ctx.cms.cells('D-1', 'I', inst).length) continue
    const title = titleOf('D-1', 'I', inst)
    const component = componentOf('D-1', 'I', inst)
    const get = (l: number, c = 1) => ctx.read('D-1', 'I', lc(l), lc(c), inst)
    const n = (l: number, c = 1) => get(l, c) ?? ZERO
    const key = (l: number, c = 1) => ctx.where('D-1', 'I', lc(l), lc(c), inst)
    const post = (l: number, c: number, v: Dec, formula: string, deps: string[]) =>
      ctx.emit('D-1', 'I', lc(l), lc(c), v, { formula, deps }, inst)

    // Part I — General Inpatient Routine Service Cost
    if (get(1) !== null) {
      const l2 = n(1).plus(n(3))
      post(2, 1, l2, 'Total general inpatient routine days (L1 + L3)', [key(1), key(3)])
    }
    if (get(21) !== null) {
      const l27 = n(21).minus(n(26))
      post(27, 1, l27, 'General inpatient routine cost net of swing-bed (L21 − L26)', [key(21), key(26)])
      const l37 = l27.minus(n(36))
      post(37, 1, l37, 'General inpatient routine cost net of private room diff (L27 − L36)', [key(27), key(36)])
      if (n(2).gt(0)) {
        const l38 = r2(l37.div(n(2)))
        post(38, 1, l38, 'Average per diem general inpatient routine cost (L37 ÷ L2)', [key(37), key(2)])
        if (get(9) !== null) {
          const l39 = r0(l38.times(n(9)))
          post(39, 1, l39, 'Program general inpatient routine service cost (L38 × L9)', [key(38), key(9)])
          const l41 = l39.plus(n(40))
          post(41, 1, l41, 'Total program general inpatient routine cost (L39 + L40)', [key(39), key(40)])
        }
      }
    }

    // Part II — Hospital and Subproviders Only (Special Care Units, Ancillary, Capital)
    const s3ProgCol = title === '05' ? 5 : title === '19' ? 7 : 6
    const scCosts: Dec[] = []
    const scDeps: string[] = []
    for (const [d1Line, bLine, s3Line] of SPECIAL_CARE) {
      const c1 = ctx.read('B', 'I', lc(bLine), lc(26))
      const c2 = ctx.read('S-3', 'I', lc(s3Line), lc(8))
      const c4 = ctx.read('S-3', 'I', lc(s3Line), lc(s3ProgCol))
      if (c1 === null && get(d1Line, 1) === null) continue
      if (c1 !== null) post(d1Line, 1, c1, 'Special care cost from B Part I C26', [ctx.where('B', 'I', lc(bLine), lc(26))])
      if (c2 !== null) post(d1Line, 2, c2, 'Special care total days from S-3 Part I C8', [ctx.where('S-3', 'I', lc(s3Line), lc(8))])
      if (n(d1Line, 2).gt(0)) {
        const perDiem = r2(n(d1Line, 1).div(n(d1Line, 2)))
        post(d1Line, 3, perDiem, 'Special care average per diem (C1 ÷ C2)', [key(d1Line, 1), key(d1Line, 2)])
        if (c4 !== null) post(d1Line, 4, c4, 'Special care program days from S-3 Part I', [ctx.where('S-3', 'I', lc(s3Line), lc(s3ProgCol))])
        if (get(d1Line, 4) !== null) {
          const progCost = r0(perDiem.times(n(d1Line, 4)))
          post(d1Line, 5, progCost, 'Program special care routine cost (C3 × C4)', [key(d1Line, 3), key(d1Line, 4)])
          scCosts.push(progCost)
          scDeps.push(key(d1Line, 5))
        }
      }
    }

    const d3Inst = instFor('D-3', '0', 'D30' + component + title + '0')
    const ancCost = ctx.read('D-3', '0', lc(200), lc(3), d3Inst)
    if (ancCost !== null) {
      post(48, 1, ancCost, 'Program inpatient ancillary cost from D-3 L200 C3', [ctx.where('D-3', '0', lc(200), lc(3), d3Inst)])
    }

    if (get(41) !== null || get(48) !== null || scCosts.length > 0) {
      const nurseryCost = get(42) !== null && n(15).gt(0) && get(16) !== null
        ? r0(r2(n(42).div(n(15))).times(n(16)))
        : ZERO
      const l49 = n(41).plus(nurseryCost).plus(total(scCosts)).plus(n(48))
      post(49, 1, l49, 'Total program inpatient cost (L41 + Nursery + L43–47 + L48)', [key(41), ...scDeps, key(48)])

      const d1CapInst = instFor('D', 'I', 'D00' + component + title + '1')
      const d2CapInst = instFor('D', 'II', 'D00' + component + title + '2')
      const capRout = ctx.read('D', 'I', lc(200), lc(7), d1CapInst)
      const capAnc = ctx.read('D', 'II', lc(200), lc(5), d2CapInst)
      if (capRout !== null) post(50, 1, capRout, 'Program inpatient routine capital from D Part I L200 C7', [ctx.where('D', 'I', lc(200), lc(7), d1CapInst)])
      if (capAnc !== null) post(51, 1, capAnc, 'Program inpatient ancillary capital from D Part II L200 C5', [ctx.where('D', 'II', lc(200), lc(5), d2CapInst)])
      const l52 = n(50).plus(n(51))
      post(52, 1, l52, 'Total program inpatient capital cost (L50 + L51)', [key(50), key(51)])
      const l53 = l49.minus(l52)
      post(53, 1, l53, 'Inpatient operating cost (L49 − L52)', [key(49), key(52)])
    }

    // Part IV — Observation Bed Pass-Through Cost
    const obsDays = ctx.read('S-3', 'I', lc(28), lc(8))
    if (obsDays !== null && obsDays.gt(0) && get(38) !== null) {
      post(87, 1, obsDays, 'Total observation bed days from S-3 Part I L28 C8', [ctx.where('S-3', 'I', lc(28), lc(8))])
      post(88, 1, n(38), 'Adjusted general inpatient routine cost per diem (L38)', [key(38)])
      const l89 = r0(obsDays.times(n(38)))
      post(89, 1, l89, 'Total observation bed cost (L87 × L88)', [key(87), key(88)])
      const capB30 = ctx.read('B', 'II', lc(30), lc(26))
      if (capB30 !== null) post(90, 1, capB30, 'Adults & Pediatrics capital cost from B Part II L30 C26', [ctx.where('B', 'II', lc(30), lc(26))])
      for (const l of [90, 91, 92, 93]) {
        if (get(21) !== null) post(l, 2, n(21), 'General inpatient routine cost (L21)', [key(21)])
        post(l, 4, l89, 'Total observation bed cost (L89)', [key(89)])
        if (get(l, 1) !== null && n(l, 2).gt(0)) {
          const ratio = r6(n(l, 1).div(n(l, 2)))
          post(l, 3, ratio, 'Observation pass-through ratio (C1 ÷ C2)', [key(l, 1), key(l, 2)])
          post(l, 5, r0(ratio.times(l89)), 'Observation pass-through cost (C3 × C4)', [key(l, 3), key(l, 4)])
        }
      }
    }
  }
}
