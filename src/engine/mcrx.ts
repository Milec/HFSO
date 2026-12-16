// workstation v1 interchange (urn:mcrw:cost-report:1) — parse, validate, round-trip export.
import { compareAddress, isValidAddress, keyOf, parseKey, COLUMN_RE, LINECOL_RE, PART_RE, SHEET_RE } from './address'
import { lookupCell } from './catalog'
import { canonical, D, isDecimalLexical } from './decimal'
import { sameValue } from './report'
import { isIsoDate } from './rulepack'
import { FORMS, HEADER_KEYS, type Cell, type CostReport, type Form, type Header, type Issue, type Kind, type Role } from './types'
import { childElements, decodeXmlBytes, FormatError, parseXml, serializeXml, utf8 } from './xml'
import { extractSingleXml, isZip, LIMITS, zipSingle } from './zip'

export const NS_REPORT = 'urn:mcrw:cost-report:1'
export const NS_AUDIT = 'urn:mcrw:audit:1'

const KINDS: Kind[] = ['decimal', 'text', 'date', 'boolean']
const ROLES: Role[] = ['input', 'derived']
const CELL_ATTRS = new Set(['line', 'col', 'kind', 'role', 'nil'])

export const FILENAME_RE = /^(A0|F0)_([0-9]{6})_([0-9]{8})(?:\.([0-9]{6}))?\.mcrx$/i

export interface NameInfo {
  status: 'A0' | 'F0'
  ccn: string
  fye: string
  sequence?: string
}

export function parseFileName(name: string): NameInfo | null {
  const m = FILENAME_RE.exec(name)
  if (!m) return null
  const mmddyyyy = m[3]
  return { status: m[1].toUpperCase() as 'A0' | 'F0', ccn: m[2], fye: `${mmddyyyy.slice(4)}-${mmddyyyy.slice(0, 2)}-${mmddyyyy.slice(2, 4)}`, sequence: m[4] }
}

export function suggestFileName(h: Header, sequence?: string): string {
  const [y, m, d] = h.fye.split('-')
  return `${h.status}_${h.ccn}_${m}${d}${y}${sequence ? `.${sequence}` : ''}.mcrx`
}

export function validateLexical(kind: Kind, v: string): string | null {
  switch (kind) {
    case 'decimal':
      return isDecimalLexical(v) ? null : `"${v}" is not a plain decimal (≤18 integer, ≤8 fraction digits, no leading zeroes)`
    case 'date':
      return isIsoDate(v) ? null : `"${v}" is not a real YYYY-MM-DD date`
    case 'boolean':
      return v === 'true' || v === 'false' ? null : `"${v}" is not lowercase true/false`
    default:
      return null
  }
}

export function validateHeader(h: Record<string, string | undefined>): string[] {
  const errs: string[] = []
  for (const key of HEADER_KEYS) if (h[key] === undefined) errs.push(`Header missing attribute "${key}"`)
  if (errs.length) return errs
  if (!/^[0-9]{6}$/.test(h.ccn!)) errs.push(`Header ccn "${h.ccn}" must be six digits`)
  if (!/^[0-9]{5}$/.test(h.mac!)) errs.push(`Header mac "${h.mac}" must be five digits`)
  if (!/^[A-Z]{2}$/.test(h.state!)) errs.push(`Header state "${h.state}" must be two uppercase letters`)
  if (!isIsoDate(h.fyb)) errs.push(`Header fyb "${h.fyb}" is not a real ISO date`)
  if (!isIsoDate(h.fye)) errs.push(`Header fye "${h.fye}" is not a real ISO date`)
  if (!FORMS.includes(h.form as Form)) errs.push(`Header form "${h.form}" is not a supported form`)
  if (h.status !== 'A0' && h.status !== 'F0') errs.push(`Header status "${h.status}" must be A0 or F0`)
  for (const key of ['vendor', 'vendorVersion', 'providerName', 'rulePack'] as const) if (!h[key]?.trim()) errs.push(`Header ${key} must be nonempty`)
  return errs
}

export interface ParsedReport {
  report: CostReport
  issues: Issue[]
  unknownCells: string[]
}

/** Parse a DOM whose root is {urn:mcrw:cost-report:1}CostReport version 1. Throws FormatError on schema errors. */
export function parseCostReportDom(doc: Document): ParsedReport {
  const root = doc.documentElement
  const errors: string[] = []
  const issues: Issue[] = []
  if (root.namespaceURI !== NS_REPORT || root.localName !== 'CostReport') throw new FormatError('Root is not {urn:mcrw:cost-report:1}CostReport')
  if (root.getAttribute('version') !== '1') throw new FormatError(`Unsupported CostReport version "${root.getAttribute('version')}"`)
  const known = childElements(root).filter((e) => e.namespaceURI === NS_REPORT)
  const headers = known.filter((e) => e.localName === 'Header')
  if (headers.length !== 1) throw new FormatError(`Expected exactly one Header, found ${headers.length}`)
  const hEl = headers[0]
  if (childElements(hEl).some((c) => c.namespaceURI === NS_REPORT)) errors.push('Header must be empty')
  const h: Record<string, string | undefined> = {}
  for (const a of Array.from(hEl.attributes)) {
    if (a.namespaceURI) continue // foreign-namespaced attributes are opaque extensions
    if (!(HEADER_KEYS as string[]).includes(a.name)) errors.push(`Header has unknown attribute "${a.name}"`)
    else h[a.name] = a.value
  }
  errors.push(...validateHeader(h))
  const header = h as unknown as Header
  const cells: Cell[] = []
  const seenKeys = new Set<string>()
  const seenGroups = new Set<string>()
  const unknownCells: string[] = []
  for (const ws of known.filter((e) => e.localName === 'Worksheet')) {
    const sheet = ws.getAttribute('id') ?? ''
    const part = ws.getAttribute('part') ?? ''
    if (!SHEET_RE.test(sheet)) errors.push(`Worksheet id "${sheet}" is invalid`)
    if (!PART_RE.test(part)) errors.push(`Worksheet part "${part}" is invalid`)
    const group = `${sheet}/${part}`
    if (seenGroups.has(group)) errors.push(`Duplicate worksheet group ${group}`)
    seenGroups.add(group)
    for (const ce of childElements(ws).filter((e) => e.namespaceURI === NS_REPORT && e.localName === 'Cell')) {
      const line = ce.getAttribute('line'), col = ce.getAttribute('col'), kind = ce.getAttribute('kind'), role = ce.getAttribute('role')
      if (line === null || col === null || kind === null || role === null) {
        errors.push(`Cell in ${group} missing required attribute (line, col, kind, role)`)
        continue
      }
      if (!LINECOL_RE.test(line) || !COLUMN_RE.test(col)) {
        errors.push(`Cell ${group} line "${line}" col "${col}" not canonical NNN.NN`)
        continue
      }
      const key = `${group}/${line}/${col}`
      if (seenKeys.has(key)) errors.push(`Duplicate cell address ${key}`)
      seenKeys.add(key)
      if (!KINDS.includes(kind as Kind)) errors.push(`${key}: unknown kind "${kind}"`)
      if (!ROLES.includes(role as Role)) errors.push(`${key}: unknown role "${role}"`)
      if (childElements(ce).length) errors.push(`${key}: known cell must not contain child elements`)
      const nil = ce.getAttribute('nil') === 'true'
      const text = ce.textContent ?? ''
      let value: string | null
      if (nil) {
        if (text.trim() !== '') errors.push(`${key}: nil cell must not contain text`)
        value = null
      } else {
        value = kind === 'text' ? text : text.trim()
        if (kind !== 'text') {
          if (value === '') errors.push(`${key}: empty ${kind} value (use nil="true" for null)`)
          else {
            const lex = validateLexical(kind as Kind, value)
            if (lex) errors.push(`${key}: ${lex}`)
          }
        }
      }
      const cell: Cell = { sheet, part, line, col, kind: kind as Kind, role: role as Role, value }
      const cmsKey = ce.getAttribute('cmsAddress')
      if (cmsKey) {
        if (cmsKey.split('/').length === 4 && isValidAddress(parseKey(cmsKey))) cell.cmsKey = cmsKey
        else errors.push(key + ': invalid CMS address')
      }
      if (header.form && FORMS.includes(header.form)) {
        const def = lookupCell(header.form, key)
        if (!def) unknownCells.push(key)
        else {
          if (def.kind !== kind) errors.push(`${key}: kind "${kind}" conflicts with catalog kind "${def.kind}"`)
          if (def.role !== role) {
            issues.push({ level: 'warning', address: key, message: `Role "${role}" differs from catalog role "${def.role}"; catalog role governs editability` })
            cell.role = def.role
          }
        }
      }
      cells.push(cell)
    }
  }
  if (errors.length) throw new FormatError(`${errors.length} schema error(s) in cost report`, errors)
  if (unknownCells.length) issues.push({ level: 'info', message: `${unknownCells.length} unknown address(es) retained uninterpreted for round-trip` })
  cells.sort(compareAddress)
  return { report: { version: 1, header, cells }, issues, unknownCells }
}

// ------------------------------------------------------------------ export

function cellElementKey(ws: Element, ce: Element): string {
  return `${ws.getAttribute('id')}/${ws.getAttribute('part')}/${ce.getAttribute('line')}/${ce.getAttribute('col')}`
}

function writeCellValue(ce: Element, value: string | null) {
  while (ce.firstChild) ce.removeChild(ce.firstChild)
  if (value === null) ce.setAttribute('nil', 'true')
  else {
    ce.removeAttribute('nil')
    if (value !== '') ce.appendChild(ce.ownerDocument.createTextNode(value))
  }
}

function canonicalValue(c: Cell): string | null {
  if (c.value === null || c.kind !== 'decimal') return c.value
  try {
    return canonical(new D(c.value))
  } catch {
    return c.value
  }
}

/** New document serialization: UTF-8, explicit namespace, stable ordering, canonical decimals. */
export function buildFreshDom(report: CostReport): Document {
  const doc = document.implementation.createDocument(NS_REPORT, 'CostReport', null)
  const root = doc.documentElement
  root.setAttribute('version', '1')
  const hEl = doc.createElementNS(NS_REPORT, 'Header')
  for (const key of HEADER_KEYS) hEl.setAttribute(key, String(report.header[key]))
  root.appendChild(doc.createTextNode('\n  '))
  root.appendChild(hEl)
  const groups = new Map<string, Cell[]>()
  for (const c of [...report.cells].sort(compareAddress)) {
    const g = `${c.sheet}\u0000${c.part}`
    groups.set(g, [...(groups.get(g) ?? []), c])
  }
  for (const [g, cells] of groups) {
    const [id, part] = g.split('\u0000')
    const ws = doc.createElementNS(NS_REPORT, 'Worksheet')
    ws.setAttribute('id', id)
    ws.setAttribute('part', part)
    for (const c of cells) {
      const ce = doc.createElementNS(NS_REPORT, 'Cell')
      ce.setAttribute('line', c.line)
      ce.setAttribute('col', c.col)
      ce.setAttribute('kind', c.kind)
      ce.setAttribute('role', c.role)
      if (c.cmsKey) ce.setAttribute('cmsAddress', c.cmsKey)
      writeCellValue(ce, canonicalValue(c))
      ws.appendChild(doc.createTextNode('\n    '))
      ws.appendChild(ce)
    }
    ws.appendChild(doc.createTextNode('\n  '))
    root.appendChild(doc.createTextNode('\n  '))
    root.appendChild(ws)
  }
  root.appendChild(doc.createTextNode('\n'))
  return doc
}

/** Patch a clone of the imported DOM: known header attributes and cells by address; retain everything else. */
export function patchDom(original: Document, report: CostReport): Document {
  const doc = original.cloneNode(true) as Document
  const root = doc.documentElement
  const prefix = root.prefix
  const qn = (local: string) => (prefix ? `${prefix}:${local}` : local)
  const known = childElements(root).filter((e) => e.namespaceURI === NS_REPORT)
  const hEl = known.find((e) => e.localName === 'Header')!
  for (const key of HEADER_KEYS) if (hEl.getAttribute(key) !== String(report.header[key])) hEl.setAttribute(key, String(report.header[key]))
  const wsByGroup = new Map<string, Element>()
  const cellByKey = new Map<string, Element>()
  for (const ws of known.filter((e) => e.localName === 'Worksheet')) {
    wsByGroup.set(`${ws.getAttribute('id')}/${ws.getAttribute('part')}`, ws)
    for (const ce of childElements(ws).filter((e) => e.namespaceURI === NS_REPORT && e.localName === 'Cell')) cellByKey.set(cellElementKey(ws, ce), ce)
  }
  const wanted = new Map(report.cells.map((c) => [keyOf(c), c]))
  // Deleted cells: remove, or retain as explicit nil when they carry extension content.
  for (const [key, ce] of cellByKey) {
    if (wanted.has(key)) continue
    const hasExt = childElements(ce).length > 0 || Array.from(ce.attributes).some((a) => !CELL_ATTRS.has(a.name))
    if (hasExt) {
      for (const n of Array.from(ce.childNodes)) if (n.nodeType === 3) ce.removeChild(n)
      ce.setAttribute('nil', 'true')
    } else {
      const prev = ce.previousSibling
      if (prev && prev.nodeType === 3 && !(prev.textContent ?? '').trim()) prev.parentNode?.removeChild(prev)
      ce.parentNode?.removeChild(ce)
    }
  }
  for (const c of [...report.cells].sort(compareAddress)) {
    const key = keyOf(c)
    const ce = cellByKey.get(key)
    if (ce) {
      const nil = ce.getAttribute('nil') === 'true'
      const cur = nil ? null : c.kind === 'text' ? ce.textContent ?? '' : (ce.textContent ?? '').trim()
      if (!sameValue(c.kind, cur, c.value)) writeCellValue(ce, canonicalValue(c))
      if (ce.getAttribute('kind') !== c.kind) ce.setAttribute('kind', c.kind)
      if (ce.getAttribute('role') !== c.role) ce.setAttribute('role', c.role)
      continue
    }
    const group = `${c.sheet}/${c.part}`
    let ws = wsByGroup.get(group)
    if (!ws) {
      ws = doc.createElementNS(NS_REPORT, qn('Worksheet'))
      ws.setAttribute('id', c.sheet)
      ws.setAttribute('part', c.part)
      ws.appendChild(doc.createTextNode('\n  '))
      root.appendChild(doc.createTextNode('  '))
      root.appendChild(ws)
      root.appendChild(doc.createTextNode('\n'))
      wsByGroup.set(group, ws)
    }
    const ne = doc.createElementNS(NS_REPORT, qn('Cell'))
    ne.setAttribute('line', c.line)
    ne.setAttribute('col', c.col)
    ne.setAttribute('kind', c.kind)
    ne.setAttribute('role', c.role)
    if (c.cmsKey) ne.setAttribute('cmsAddress', c.cmsKey)
    writeCellValue(ne, canonicalValue(c))
    // insert in address order among existing known cells
    const siblings = childElements(ws).filter((e) => e.namespaceURI === NS_REPORT && e.localName === 'Cell')
    const after = siblings.find((s) => cellElementKey(ws!, s) > key)
    const indent = doc.createTextNode('\n    ')
    if (after) {
      ws.insertBefore(ne, after)
      ws.insertBefore(indent, after)
    } else {
      const last = ws.lastChild
      if (last && last.nodeType === 3) {
        ws.insertBefore(indent, last)
        ws.insertBefore(ne, last)
      } else {
        ws.appendChild(indent)
        ws.appendChild(ne)
      }
    }
    cellByKey.set(key, ne)
  }
  return doc
}

export function serializeReport(report: CostReport, originalDom?: Document | null): string {
  return serializeXml(originalDom ? patchDom(originalDom, report) : buildFreshDom(report))
}

export function exportReportBytes(report: CostReport, originalDom: Document | null, zip: boolean, entryName: string): Uint8Array {
  const xml = utf8(serializeReport(report, originalDom))
  return zip ? zipSingle(entryName, xml) : xml
}

// ------------------------------------------------------------------ ingestion dispatcher

export type Loaded =
  | { type: 'cost-report'; name: string; bytes: Uint8Array; text: string; dom: Document; parsed: ParsedReport; zipped: boolean; notices: string[]; nameInfo: NameInfo | null }
  | { type: 'audit'; name: string; bytes: Uint8Array; text: string; dom: Document; zipped: boolean; notices: string[] }
  | { type: 'unsupported'; name: string; bytes: Uint8Array; text: string; reason: string; zipped: boolean; notices: string[]; root: string; dom: Document }

/** Load bytes: ZIP detection by signature, safe decoding, adapter selection by root namespace/local name/version. */
export function loadBytes(name: string, bytes: Uint8Array): Loaded {
  if (bytes.length > LIMITS.uploadBytes) throw new FormatError('Upload exceeds the 20 MiB limit')
  let data = bytes
  let zipped = false
  const notices: string[] = []
  if (isZip(bytes)) {
    const x = extractSingleXml(bytes)
    data = x.data
    zipped = true
    notices.push(`ZIP archive: extracted "${x.name}" (CRC verified)`, ...x.notices)
  }
  const { text, encoding } = decodeXmlBytes(data)
  if (encoding !== 'UTF-8') notices.push(`Decoded ${encoding}`)
  const doc = parseXml(text)
  const root = doc.documentElement
  const rootId = `{${root.namespaceURI ?? ''}}${root.localName} v${root.getAttribute('version') ?? '?'}`
  if (root.namespaceURI === NS_REPORT && root.localName === 'CostReport' && root.getAttribute('version') === '1') {
    const parsed = parseCostReportDom(doc)
    const nameInfo = parseFileName(name)
    if (nameInfo) {
      const h = parsed.report.header
      const conflicts: string[] = []
      if (nameInfo.ccn !== h.ccn) conflicts.push(`CCN ${nameInfo.ccn} ≠ header ${h.ccn}`)
      if (nameInfo.status !== h.status) conflicts.push(`status ${nameInfo.status} ≠ header ${h.status}`)
      if (nameInfo.fye !== h.fye) conflicts.push(`FYE ${nameInfo.fye} ≠ header ${h.fye}`)
      if (conflicts.length) parsed.issues.push({ level: 'warning', message: `File name conflicts with authoritative header: ${conflicts.join('; ')}` })
    }
    return { type: 'cost-report', name, bytes, text, dom: doc, parsed, zipped, notices, nameInfo }
  }
  if (root.namespaceURI === NS_AUDIT && root.localName === 'AuditOverlay' && root.getAttribute('version') === '1')
    return { type: 'audit', name, bytes, text, dom: doc, zipped, notices }
  return {
    type: 'unsupported', name, bytes, text, zipped, notices, root: rootId, dom: doc,
    reason: `Unsupported format ${rootId}. No verified adapter exists for this wire version: inspect it as escaped XML, download the original bytes, or map it with the adaptive field mapper (preview before import).`,
  }
}

export function isValidCellAddress(c: Cell): boolean {
  return isValidAddress(c)
}
