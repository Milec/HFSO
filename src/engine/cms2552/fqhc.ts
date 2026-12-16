// §4095 Table 6, S-11 (hospital-based and consolidated FQHCs).
import type { CmsView } from '../cmsView'
import { isIsoDate } from '../rulepack'
import { instFor, lc } from './ctx'

export const clinicTitles = {
  '15000S': 'Complete primary clinic identification and address',
  '15050S': 'Reconcile S-11 Parts I and III with N-1',
  '15100S': 'Use a valid consolidated clinic CCN',
  '15150S': 'Enter primary clinic control code 1–11',
  '15200S': 'Complete primary clinic Y/N questions',
  '15250S': 'Enter a five-character CBSA',
  '15300S': 'Reconcile entity ownership and address',
  '15350S': 'Check clinic certification date against period start',
  '15400S': 'Reconcile consolidated count, request and approval',
  '15450S': 'Reconcile the consolidated clinic roster',
  '15500S': 'Check primary enrollment type and subcategories',
  '15550S': 'Reconcile primary grant type, award date and number',
  '15600S': 'Verify primary malpractice coverage date',
  '15650S': 'Reconcile primary clinic positive amounts',
  '15700S': 'Complete consolidated clinic identification and address',
  '15750S': 'Enter consolidated clinic control code 1–11',
  '15800S': 'Check consolidated enrollment type and subcategories',
  '15850S': 'Complete consolidated clinic Y/N questions',
  '15900S': 'Reconcile consolidated grant type, award date and number',
  '15950S': 'Verify consolidated malpractice coverage date',
  '16000S': 'Reconcile consolidated clinic positive amounts',
  '16050S': 'Report nonnegative primary clinic statistics',
  '16100S': 'Match clinic CCNs in Part III to the Part I roster',
}

function date(s: string) {
  const iso = s.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$1-$2')
  return isIsoDate(iso) ? iso : ''
}
const zip = /^\d{5}(-\d{4})?$/
const state = /^[A-Z]{2}$/
const yn = /^[YN]$/
const control = /^(?:[1-9]|1[01])$/

export function clinicChecks(cms: CmsView, fyb: string, live: CmsView['get'],
  emit: (code: string, address: string, msg: string, values: Record<string, string | null>) => void) {
  if (fyb < '2014-10-01') return
  const sites = cms.cells('S-2', 'I').filter(([l, c, v]) => +l >= 16 && +l < 17 && +c === 7 && v === 'P')
  for (const [site] of sites) {
    const id = '1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.round((+site - 16) * 100)]
    if (!id) continue
    const part = (p: string, indicator: string) => {
      const inst = instFor('S-11', p, indicator)
      const get = (l: number, c = 1) => {
        const v = live('S-11', p, lc(l), lc(c), inst)
        return v === 'true' ? 'Y' : v === 'false' ? 'N' : v?.trim() ?? ''
      }
      const fail = (code: keyof typeof clinicTitles, l: number, c = 1) =>
        emit(code, cms.where('S-11', p, lc(l), lc(c), inst), clinicTitles[code] + ' · ' + indicator + ' L' + l + ' C' + c, { value: get(l, c) })
      return { get, fail, cells: cms.cells('S-11', p, inst) }
    }
    const primary = part('I', 'S11' + id + '001')
    const stats = part('III', 'S11' + id + '003')
    if (!(+stats.get(4, 2) > 0)) continue
    const { get, fail } = primary
    const cert = date(live('S-2', 'I', site, lc(5)) ?? '')
    if (cert <= '1966-01-01' || cert > fyb)
      emit('15350S', cms.where('S-2', 'I', site, lc(5)), clinicTitles['15350S'], { certification: cert })
    if (!primary.cells.length || !cms.cells('N-1', '0', instFor('N-1', '0', 'N10' + id + '000')).length) fail('15050S', 1)
    const checkSite = (x: ReturnType<typeof part>, child: boolean) => {
      const { get, fail } = x
      for (const [l, c, pattern] of [[1, 1, /./], [2, 1, /./], [3, 1, /./], [3, 2, state], [3, 3, zip], [3, 4, /./], [3, 5, /^[RU]$/]] as const)
        if (!pattern.test(get(l, c))) fail(child ? '15700S' : '15000S', l, c)
      if (!control.test(get(1, child ? 3 : 2))) fail(child ? '15750S' : '15150S', 1, child ? 3 : 2)
      for (const l of child ? [5, 7, 8] : [4, 8, 11, 13, 14]) if (!yn.test(get(l))) fail(child ? '15850S' : '15200S', l)
      const org = child ? 4 : 10
      if (get(org) === '2' ? !!get(org, 2) : !/^[13]$/.test(get(org)) || !/^[A-D]+$/.test(get(org, 2)))
        fail(child ? '15800S' : '15500S', org, 2)
      const grant = org + 2
      const awards = new Set([grant, ...x.cells.map(([l]) => +l).filter(l => Math.floor(l) === grant)])
      for (const l of awards) {
        const valid = /^[1-5]$/.test(get(l)) && date(get(l, 2)) && get(l, 3)
        if (get(grant - 1) === 'Y' ? !valid : [1, 2, 3].some(c => get(l, c))) fail(child ? '15900S' : '15550S', l)
      }
      const cover = org + 3
      if (get(cover) === 'Y' ? !date(get(cover, 2)) : !!get(cover, 2)) fail(child ? '15950S' : '15600S', cover, 2)
      for (const c of [2, 3]) if ((get(cover + 1) === 'Y') !== (+get(cover + 1, c) > 0))
        fail(child ? '16000S' : '15650S', cover + 1, c)
    }
    checkSite(primary, false)
    const entity = primary.cells.some(([l]) => +l >= 5 && +l < 8)
    if (get(4) === 'Y' ? !(get(5) && get(6) && get(6, 3) && get(7) && state.test(get(7, 2)) && zip.test(get(7, 3))) : entity)
      fail('15300S', 4)
    for (const [l, c, v] of stats.cells) if (+l >= 1 && +l <= 4 && +c >= 1 && +c <= 4 && +v < 0) stats.fail('16050S', +l, +c)
    const roster = new Set(primary.cells.map(([l]) => +l).filter(l => l > 9 && l < 10))
    const consolidated = get(8) === 'Y'
    if (consolidated !== (+get(8, 4) >= 1) || (consolidated && cert >= '2014-10-01' && (!date(get(8, 2)) || !date(get(8, 3)))))
      fail('15400S', 8, 4)
    if (consolidated ? +get(8, 4) !== roster.size || !roster.has(9.01) : roster.size > 0) fail('15450S', 8)
    for (const line of roster) {
      const seq = lc(line).slice(-2)
      const child = part('II', 'S11' + seq + '02')
      const ccn = get(line, 2)
      if (!/^\d{2}(?:1[01]\d\d|18\d\d|19[0-8]\d)$/.test(ccn)) fail('15100S', line, 2)
      if (!/^[A-Z0-9]{5}$/.test(get(line, 3))) fail('15250S', line, 3)
      const childCert = date(child.get(1, 2))
      if (childCert <= '1966-01-01' || childCert > fyb) child.fail('15350S', 1, 2)
      if (!get(line) || !ccn || !get(line, 3) || (childCert >= '2014-10-01' && (!date(get(line, 4)) || !date(get(line, 5)))))
        fail('15450S', line)
      checkSite(child, true)
      for (const base of [1, 3, 5]) {
        const row = base + Number(seq) / 100
        if (ccn && stats.get(row, 0) !== ccn) stats.fail('16100S', row, 0)
      }
    }
  }
}
