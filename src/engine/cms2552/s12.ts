import { parseCsv } from '../csv'
import { canonical, D, type Dec } from '../decimal'
import { lc, r2 } from './ctx'

// §4012.50. Inputs are crosswalked MS-DRGs with matched MAO dollar charges.
// Use discharge ranks so memory use depends on payer rows, not discharge count.
export function s12Charges(text: string): [string, string][] {
  const [header, ...rows] = parseCsv(text.replace(/^\uFEFF/, ''))
  if (header?.map(x => x.trim().toLowerCase()).join(',') !== 'ms_drg,mao,charge,discharges,capitated')
    throw new Error('Expected columns ms_drg,mao,charge,discharges,capitated')
  const groups = new Map<number, { charge: Dec; count: number }[]>()
  const seen = new Set<string>()
  for (const [i, row] of rows.entries()) {
    const [code, mao, amount, discharges, flag] = row.map(s => s.trim())
    const error = (why: string) => new Error('Row ' + (i + 2) + ' — ' + why)
    if (row.length !== 5 || !/^\d{1,3}$/.test(code) || +code < 1 || +code > 997 || !mao || !/^[YN]$/i.test(flag))
      throw error('Supply an MS-DRG from 001 to 997, a payer and Y or N for capitated.')
    if (flag.toUpperCase() === 'Y') continue
    if (!/^\d{1,9}$/.test(discharges)) throw error('Discharges must be a nonnegative integer.')
    if (+discharges === 0) continue
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(amount) || !new D(amount).gt(0))
      throw error('Supply a positive negotiated dollar charge with up to two decimals.')
    const id = +code + '/' + mao.toUpperCase()
    if (seen.has(id)) throw error('Combine discharges into one row per payer and MS-DRG.')
    seen.add(id)
    const group = groups.get(+code) ?? []
    group.push({ charge: new D(amount), count: +discharges })
    groups.set(+code, group)
  }
  if (!groups.size) throw new Error('No eligible discharges.')
  return [...groups].sort(([a], [b]) => a - b).map(([code, group]) => {
    group.sort((a, b) => a.charge.cmp(b.charge))
    const size = group.reduce((n, r) => n + r.count, 0)
    const at = (rank: number) => {
      for (const row of group) {
        if (rank < row.count) return row.charge
        rank -= row.count
      }
      throw new Error('Invalid discharge rank')
    }
    const median = at(Math.floor((size - 1) / 2)).plus(at(Math.floor(size / 2))).div(2)
    return ['S-12/0-CMS/' + lc(code) + '/001.00', canonical(r2(median))]
  })
}
