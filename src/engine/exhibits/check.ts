import layouts from '../../data/exhibits/layouts.json'
import { D, ZERO, type Dec } from '../decimal'
import { isIsoDate } from '../rulepack'
import type { Header } from '../types'
import { modernCharity, type Exhibit } from './templates'
import { readWorkbook, type Row, type Notice } from './workbook'

type Totals = Record<string, Dec>
export interface ExhibitResult {
  rows: number
  tabs: number
  errors: number
  warnings: number
  issues: { where: string; message: string; warning: boolean }[]
  totals: Totals
}

function date(value: string | undefined, date1904: boolean) {
  if (!value) return ''
  if (/^\d{1,7}(?:\.0+)?$/.test(value)) {
    const n = Number(value)
    if (n > 2957003 || (!date1904 && (n === 0 || n === 60))) return ''
    const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, n < 60 ? 31 : 30)
    return new Date(base + n * 86400000).toISOString().slice(0, 10)
  }
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return ''
  const iso = value.slice(6) + '-' + value.slice(0, 2) + '-' + value.slice(3, 5)
  return isIsoDate(iso) ? iso : ''
}

const numeric = (s: string) => /^[+-]?(?:\d{1,18}(?:\.\d{0,12})?|\.\d{1,12})$/.test(s)
const money = (s: string) => numeric(s) && new D(s).dp() <= 2
function add(totals: Totals, key: string, v: Dec) { totals[key] = (totals[key] ?? ZERO).plus(v) }
const normalize = (s = '') => s.trim().replace(/:$/, '').replace(/[–—]/g, '-').replace(/\s+/g, ' ').toLowerCase()

// Return only aggregate figures and cell references. Do not log patient values, worksheet names or filenames.
export function checkExhibit(bytes: Uint8Array, filename: string, id: Exhibit, h: Header): ExhibitResult {
  const result: ExhibitResult = { rows: 0, tabs: 0, errors: 0, warnings: 0, issues: [], totals: {} }
  const note: Notice = (where, message, warning = false) => {
    if (warning) result.warnings++
    else result.errors++
    if (result.issues.length < 80) result.issues.push({ where, message, warning })
  }
  const { start, cells, prefix } = layouts[id]
  if (!/\.xls[mx]$/i.test(filename)) note('File', 'Select an .xlsx or .xlsm workbook.')
  if (!filename.startsWith(prefix)) note('File', 'Begin the filename with ' + prefix + ' for bulk upload or select the type manually in MCReF.', true)
  const modern = id === '3B' && modernCharity(h.fyb)
  const last = { '2A': 'Y', '3A': 'R', '3B': modern ? 'V' : 'U', '3C': 'Q' }[id]
  let tab = 0, head: Row = {}, sums: Totals = {}, active = false
  const at = (ref: string) => 'Tab ' + tab + ' · ' + ref
  function finish() {
    if (!active) return
    const headerTotals = { '2A': ['B11', 'B12'], '3A': ['B10', 'B11'], '3B': ['B10', 'B11'], '3C': ['B10'] }[id]
    headerTotals.forEach(ref => {
      if (!head[ref]) return
      if (!money(head[ref])) note(at(ref), 'Enter a numeric total with up to two decimal places.')
      else if (!(sums[ref] ?? ZERO).eq(head[ref])) note(at(ref), 'Header total differs from the sum of the listed rows.', true)
    })
  }
  function header(date1904: boolean) {
    const expected: Row = { ...cells }
    if (modern) { expected.V13 = 'Payment Transaction Codes'; expected.V14 = '22' }
    for (const [ref, label] of Object.entries(expected)) {
      const actual = normalize(head[ref])
      if (actual === normalize(label)) continue
      // DOCX and Excel captions differ slightly in the published files.
      if (id === '3A' && ({ A13: 'patient last name', B13: 'patient first name', R13: 'comments' } as Row)[ref] === actual) continue
      if (id === '3C' && ref === 'E12' && actual === 'patient account number') continue
      note(at(ref), 'Expected “' + label + '”.')
    }
    const begin = id === '3A' ? 5 : 6
    const prepared = id === '2A' ? 9 : 8
    for (const ref of ['B3', 'B' + prepared]) if (!head[ref]) note(at(ref), 'Required header value is missing.')
    if (head.B4?.length !== 6) note(at('B4'), 'Enter a six-character provider number.')
    else if (head.B4 !== h.ccn) note(at('B4'), 'Provider differs from the open hospital. Verify component or CCN.', id === '3A')
    if (id !== '3A' && head.B5 && head.B5.length !== 6) note(at('B5'), 'Enter a six-character component number.')
    for (const [ref, value] of [['B' + begin, h.fyb], ['B' + (begin + 1), h.fye]])
      if (date(head[ref], date1904) !== value) note(at(ref), 'Fiscal date must match the open report.')
    if (!date(head['B' + (prepared + 1)], date1904)) note(at('B' + (prepared + 1)), 'Enter a preparation date.')
    if (id === '2A' && !['IP', 'OP'].includes(head.B8)) note(at('B8'), 'Use IP or OP.')
    if (id === '3A' && !['24', '25'].includes(head.B7)) note(at('B7'), 'Select S-2 line 24 or 25.')
    if (modern) note(at('V13'), 'Chapter 40 adds column 22 and insurance status 4. Confirm acceptance with your MAC because the published Excel layout differs.', true)
  }

  try {
    readWorkbook(bytes, (index, row, v, date1904) => {
      if (tab !== index) {
        finish()
        tab = index
        head = {}
        sums = {}
        active = false
      }
      if (row < start) {
        for (const [col, val] of Object.entries(v)) head[col + row] = val
        return
      }
      if (!Object.keys(v).some(c => c.length === 1 && c <= last)) return
      if (!active) {
        active = true
        result.tabs++
        header(date1904)
      }
      result.rows++
      const error = (c: string, msg: string) => note(at(c + row), msg)
      const need = (cols: string) => { for (const c of cols) if (!v[c]) error(c, 'Required field is empty.') }
      const n = (c: string) => numeric(v[c]) ? new D(v[c]) : ZERO
      const amount = (cols: string) => {
        for (const c of cols) if (v[c] && !money(v[c])) error(c, 'Use an amount with at most two decimal places.')
      }
      const choose = (c: string, allowed: string[]) => {
        if (v[c] && !allowed.includes(v[c])) error(c, 'Expected ' + allowed.join(' or ') + '.')
      }
      const dt = (c: string) => date(v[c], date1904)
      const dates = (cols: string) => {
        for (const c of cols) if (v[c] && !dt(c)) error(c, 'Enter a valid Excel date or MM/DD/YYYY.')
      }
      const order = (first: string, end: string) => {
        if (dt(first) && dt(end) && dt(first) > dt(end)) error(end, 'Date precedes ' + first + row + '.')
      }
      const hospital = !head.B5 || head.B5 === h.ccn
      need('ABCDE')
      dates('CD')
      order('C', 'D')
      if (id === '2A') {
        need('FX')
        dates('IKNPQRT')
        if (v.J !== 'AD') dates('J')
        if (v.M !== 'QMB') dates('M')
        if (v.L !== 'QMB') amount('L')
        amount('SUVWX')
        for (const c of 'HO') choose(c, ['Y', 'N'])
        if (v.S) need('T')
        if (v.O === 'Y') need('P')
        if (!v.T || dt('T') === h.fye) {
          need('INOQR')
          if (!v.J) need('M')
          if (!v.U && !v.V) error('U', 'Report deductible or coinsurance.')
        }
        for (const c of 'NPQ') order(c, 'R')
        if (dt('T') && dt('T') < h.fyb) {
          if (!v.S || !n('X').eq(n('S').negated())) error('X', 'Report the prior-period recovery as a negative amount.')
        } else if (n('X').gt(n('U').plus(n('V')).minus(n('S')).minus(n('W')))) error('X', 'Allowable debt exceeds deductible and coinsurance less payments.')
        add(sums, 'B11', n('X'))
        if (v.G) add(sums, 'B12', n('X'))
        if (hospital && ['IP', 'OP'].includes(head.B8)) {
          add(result.totals, head.B8, n('X'))
          add(result.totals, head.B8 + 'dual', v.G ? n('X') : ZERO)
        }
      } else if (id === '3A') {
        need('FGHI')
        if (v.H && !/^[RU][1-9]$/.test(v.H)) error('H', 'Use R1–R9 or U1–U9 for electronic processing.')
        choose('I', head.B7 === '25' ? ['1','2','3','4','5'] : ['1','2','3','4','5','6'])
        choose('O', ['A', 'B'])
        dates('PQ')
        order('P', 'Q')
        if (!v.J && !v.K && !v.L) error('J', 'Report eligible, labor and delivery, or newborn days.')
        for (const c of 'JKL') if (v[c] && !numeric(v[c])) error(c, 'Enter numeric days.')
        if ((v.I === '6' && (!n('J').isZero() || !n('L').isZero())) || (v.I !== '6' && !n('K').isZero()))
          error('I', 'Use line 24 column 6 only for labor and delivery days.')
        add(sums, 'B10', n('J').plus(n('L')))
        add(sums, 'B11', n('K'))
        if (/^2[45]$/.test(head.B7) && /^[1-6]$/.test(v.I)) add(result.totals, head.B7 + '.' + v.I, v.I === '6' ? n('K') : n('J').plus(n('L')))
      } else {
        need('F')
        choose('F', modern ? ['1','2','3','4'] : ['1','2','3'])
        if (['2','3','4'].includes(v.F)) need('G')
        if (id === '3B') {
          if (n('L').isZero() && n('O').isZero()) need('ITU')
          if (v.F === '3') need('K')
          if (modern && !n('T').isZero()) need('V')
          dates('U')
          amount('IJKLMNOPQRST')
          if (v.F === '1' && !n('M').isZero()) error('M', 'Uninsured patients cannot have a contractual allowance.')
          if (['3','4'].includes(v.F) && !n('Q').isZero()) error('Q', 'Insured patients cannot have an uninsured discount.')
          if (!n('T').eq(n('Q').plus(n('R')).plus(n('S')))) error('T', 'Charity amount must equal columns Q through S.')
          const insured = ['3','4'].includes(v.F)
          add(sums, insured ? 'B11' : 'B10', n('T'))
          add(result.totals, insured ? 'insured' : 'uninsured', n('T'))
          if (hospital) add(result.totals, insured ? 'hospitalInsured' : 'hospitalUninsured', n('T'))
        } else {
          need('IJKLMNOPQ')
          if (v.H) need('G')
          choose('I', ['IP','OP'])
          dates('P')
          amount('JKLMNOQ')
          const gross = n('J').plus(n('K'))
          const offsets = n('L').plus(n('M')).plus(n('N')).plus(n('O'))
          if (gross.isZero()) error('J', 'Cannot calculate a ratio when combined charges are zero.')
          else if (n('Q').gt(n('J').minus(n('J').div(gross).times(offsets)).toDecimalPlaces(2)))
            error('Q', 'Bad debt exceeds the charge less allocated payments and allowances.')
          add(sums, 'B10', n('Q'))
          add(result.totals, 'total', n('Q'))
          if (hospital) add(result.totals, 'hospital', n('Q'))
        }
      }
    }, note)
    finish()
    if (!result.rows) note('Workbook', 'No populated listing rows found.')
  } catch {
    note('Workbook', 'Cannot read this workbook. Check the Excel format, archive limits and encryption.')
  }
  if (result.errors) result.totals = {}
  return result
}
