import { SaxesParser } from 'saxes'
import { LIMITS, readZipParts } from '../zip'

export type Row = Record<string, string>
export type Notice = (where: string, message: string, warning?: boolean) => void

function parse(bytes: Uint8Array, open: (tag: string, attrs: Record<string, string>) => void,
  close?: (tag: string) => void, text?: (value: string) => void) {
  const xml = new SaxesParser()
  let depth = 0
  const local = (name: string) => name.slice(name.indexOf(':') + 1)
  xml.on('doctype', () => { throw new Error('Unsupported XML') })
  xml.on('opentag', t => {
    if (++depth > LIMITS.xmlDepth) throw new Error('Invalid XML depth')
    open(local(t.name), t.attributes)
  })
  xml.on('closetag', t => { depth--; close?.(local(t.name)) })
  if (text) {
    xml.on('text', text)
    xml.on('cdata', text)
  }
  xml.write(new TextDecoder('utf-8', { fatal: true }).decode(bytes)).close()
}

// Resolve only internal worksheet relationships. Stream rows to avoid keeping patient records in state.
export function readWorkbook(bytes: Uint8Array, visit: (tab: number, row: number, values: Row, date1904: boolean) => void, note: Notice) {
  const files = readZipParts(bytes, name => /^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(name))
  const part = (path: string) => {
    const file = files.get(path)
    if (!file) throw new Error('Missing part')
    return file
  }
  const paths = new Map<string, string>()
  parse(part('xl/_rels/workbook.xml.rels'), (tag, a) => {
    if (tag !== 'Relationship' || !a.Type?.endsWith('/worksheet') || a.TargetMode === 'External') return
    paths.set(a.Id, a.Target.startsWith('/') ? a.Target.slice(1) : 'xl/' + a.Target.replace(/^\.\//, ''))
  })
  let date1904 = false
  const tabs: string[] = []
  parse(part('xl/workbook.xml'), (tag, a) => {
    if (tag === 'workbookPr') date1904 = ['1', 'true'].includes(a.date1904)
    if (tag === 'sheet') tabs.push(paths.get(a['r:id']) ?? '')
  })
  const shared: string[] = []
  let value = '', capture = false
  if (files.has('xl/sharedStrings.xml')) parse(part('xl/sharedStrings.xml'), tag => {
    if (tag === 'si') value = ''
    if (tag === 't') capture = true
  }, tag => {
    if (tag === 't') capture = false
    if (tag === 'si') shared.push(value)
  }, s => { if (capture) value += s })
  for (const [index, path] of tabs.entries()) {
    const tab = index + 1
    if (!path) { note('Tab ' + tab, 'Unsupported sheet type. Check this tab manually.', true); continue }
    let row = 0, col = '', kind = '', formula = false, warned = false
    let cells: Row = {}
    parse(part(path), (tag, a) => {
      if (tag === 'row') {
        const next = Number(a.r)
        if (!Number.isSafeInteger(next) || next <= row) throw new Error('Invalid row')
        row = next
        cells = {}
      } else if (tag === 'c') {
        const ref = /^([A-Z]{1,3})(\d+)$/.exec(a.r)
        if (!ref || Number(ref[2]) !== row || cells[ref[1]] !== undefined) throw new Error('Invalid cell')
        col = ref[1]
        kind = a.t ?? 'n'
        value = ''
        formula = false
      } else if (tag === 'f') formula = true
      else if (tag === 'v' || tag === 't') capture = true
    }, tag => {
      if (tag === 'v' || tag === 't') capture = false
      if (tag === 'c') {
        const at = 'Tab ' + tab + ' · ' + col + row
        if (kind === 's') {
          if (!/^\d+$/.test(value) || shared[Number(value)] === undefined) throw new Error('Invalid string index')
          value = shared[Number(value)]
        }
        if (kind === 'e' || (formula && !value)) note(at, 'Spreadsheet error or formula without a saved result. Recalculate and save.')
        if (formula && row >= 14 && !warned) { note(at, 'Only saved formula results are checked. Recalculate before review.', true); warned = true }
        if (value.trim()) cells[col] = value.trim()
      } else if (tag === 'row' && Object.keys(cells).length) visit(tab, row, cells, date1904)
    }, s => { if (capture) value += s })
  }
}
