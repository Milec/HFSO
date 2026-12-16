import { cmsCatalogFor, cmsSourcePart, cmsWorksheetForCode } from '../data/cmsCatalog'
// Adaptive clean-room XML / <mcrx> explorer and field mapper — docs/MCRX_FORMAT_SPEC.md
// "Adaptive Clean-Room XML / <mcrx> Explorer & Field Mapper". Works on any well-formed XML that no
// verified adapter recognizes: structural discovery, schema fingerprint, heuristic role scoring,
// worksheet/coordinate normalization, saved profiles and non-destructive source-shaped export.
import { compareAddress, keyOf, pad, PART_RE } from './address'
import { catalogFor, lookupCell } from './catalog'
import { resolveWkshtCd, type WkshtSource } from './cmsWorksheets'
import { cmsSignal, defaultCmsPart, projectCms, PROJECTION_MODES, type Projected, type ProjectionMode } from './cmsProjection'
import { canonical, D, isDecimalLexical } from './decimal'
import { sha256Hex } from './mcax'
import { parseFileName, validateHeader } from './mcrx'
import { sameValue, setHeader } from './report'
import { isIsoDate } from './rulepack'
import type { Cell, CostReport, Form, Header, Kind } from './types'
import { serializeXml } from './xml'

// ------------------------------------------------------------------ selectors

export interface NameRef {
  ns: string | null
  local: string
}

/** Namespace-aware selector evaluated against a record element: parent hops, child steps, then @attr or #text. */
export interface Selector {
  up: number
  path: NameRef[]
  target: { attr: NameRef } | { text: true }
}

const XMLNS = 'http://www.w3.org/2000/xmlns/'
const expanded = (n: NameRef) => (n.ns ? `{${n.ns}}${n.local}` : n.local)
const nameOf = (el: Element | Attr): NameRef => ({ ns: el.namespaceURI || null, local: el.localName })

/** Display form: `@line`, `Value/#text`, `../@id`, `../../@code`, `#text`. */
export function selectorLabel(s: Selector): string {
  const parts = [...Array(s.up).fill('..'), ...s.path.map((p) => p.local)]
  parts.push('attr' in s.target ? `@${s.target.attr.local}` : '#text')
  return parts.join('/')
}

/** Stable identity including namespaces. */
export function selectorId(s: Selector): string {
  return `${s.up}|${s.path.map(expanded).join('/')}|${'attr' in s.target ? `@${expanded(s.target.attr)}` : '#text'}`
}

export function isSelector(x: unknown): x is Selector {
  if (!x || typeof x !== 'object') return false
  const s = x as Selector
  const okName = (n: unknown) => !!n && typeof (n as NameRef).local === 'string' && (n as NameRef).local.length > 0 && ((n as NameRef).ns === null || typeof (n as NameRef).ns === 'string')
  if (!Number.isInteger(s.up) || s.up < 0 || s.up > 64 || !Array.isArray(s.path) || !s.path.every(okName) || !s.target) return false
  return 'attr' in s.target ? okName(s.target.attr) : (s.target as { text: true }).text === true
}

export type Outcome =
  | { status: 'ok'; value: string; raw: string; node: Attr | Text | null; owner: Element }
  | { status: 'missing' }
  | { status: 'ambiguous'; count: number }
  | { status: 'mixed' }

function directTextNodes(el: Element): Text[] {
  const out: Text[] = []
  for (let i = 0; i < el.childNodes.length; i++) {
    const n = el.childNodes[i]
    if (n.nodeType === 3 || n.nodeType === 4) out.push(n as Text)
  }
  return out
}
const hasElementChild = (el: Element) => Array.from(el.childNodes).some((n) => n.nodeType === 1)

type SelectorCache = WeakMap<Element, Map<string, Element[]>>

/** Evaluate a selector against one record node. Missing and ambiguous are distinct outcomes; mixed content is never flattened. */
export function evalSelector(record: Element, s: Selector, cache?: SelectorCache): Outcome {
  let el: Element | null = record
  for (let i = 0; i < s.up; i++) {
    const p: Node | null = el.parentNode
    if (!p || p.nodeType !== 1) return { status: 'missing' }
    el = p as Element
  }
  for (const step of s.path) {
    let children: Map<string, Element[]> | undefined = cache?.get(el!)
    if (!children) {
      children = new Map<string, Element[]>()
      for (const child of Array.from(el!.children)) {
        const name = expanded(nameOf(child))
        const siblings = children.get(name)
        if (siblings) siblings.push(child)
        else children.set(name, [child])
      }
      cache?.set(el!, children)
    }
    const hits: Element[] = children.get(expanded(step)) ?? []
    if (!hits.length) return { status: 'missing' }
    if (hits.length > 1) return { status: 'ambiguous', count: hits.length }
    el = hits[0]
  }
  const owner = el!
  if ('attr' in s.target) {
    const t = s.target.attr
    const a = t.ns ? owner.getAttributeNodeNS(t.ns, t.local) : Array.from(owner.attributes).find((x) => !x.namespaceURI && x.localName === t.local) ?? null
    return a ? { status: 'ok', value: a.value.trim(), raw: a.value, node: a, owner } : { status: 'missing' }
  }
  const texts = directTextNodes(owner)
  const raw = texts.map((t) => t.nodeValue ?? '').join('')
  if (hasElementChild(owner)) return raw.trim() ? { status: 'mixed' } : { status: 'missing' }
  const meaningful = texts.filter((t) => (t.nodeValue ?? '').trim() !== '')
  return { status: 'ok', value: raw.trim(), raw, node: meaningful.length === 1 ? meaningful[0] : texts.length === 1 ? texts[0] : null, owner }
}

// ------------------------------------------------------------------ discovery

export interface FieldInfo {
  selector: Selector
  label: string
  /** Local name of the element that owns the attribute or text. */
  owner: string
  samples: string[]
}

export interface RecordGroup {
  id: string
  path: string
  local: string
  ns: string | null
  count: number
  /** Largest number of same-named siblings under one parent. */
  maxSiblings: number
  depth: number
  attributes: string[]
  childTags: string[]
  hasText: boolean
  elements: Element[]
  fields: FieldInfo[]
}

export interface Discovery {
  rootName: string
  groups: RecordGroup[]
  fingerprint: string
  fingerprintPayload: string
  elementCount: number
}

export const SAMPLE_LIMIT = 200

const recordSamples = new WeakMap<Element[], Element[]>()

function stratifiedSample(records: Element[]): Element[] {
  if (records.length <= SAMPLE_LIMIT) return records
  const cached = recordSamples.get(records)
  if (cached) return cached
  const strata = new Map<string, Element[]>()
  const contexts = new WeakMap<Element, string>()
  const worksheetField = /^(?:worksheet|sheet|wksht|wkst|ws|schedule)(?:code|cd|id|name)?$/

  const contextOf = (el: Element): string => {
    const existing = contexts.get(el)
    if (existing !== undefined) return existing
    const attr = Array.from(el.attributes).find((a) => worksheetField.test(fieldName(a.localName)))
    const tag = fieldName(el.localName)
    const label = attr?.value
      || (worksheetField.test(tag) && (el.getAttribute('id') || el.getAttribute('name') || (!hasElementChild(el) && el.textContent)))
      || Array.from(el.children).find((c) => worksheetField.test(fieldName(c.localName)) && !hasElementChild(c))?.textContent
      || (el.parentElement ? contextOf(el.parentElement) : '')
    const key = label.trim().toUpperCase()
    contexts.set(el, key)
    return key
  }
  for (const record of records) {
    const key = contextOf(record)
    const stratum = strata.get(key)
    if (stratum) stratum.push(record)
    else strata.set(key, [record])
  }
  const even = <T>(elements: T[], count: number) => Array.from({ length: Math.min(elements.length, count) }, (_, i) =>
    elements[Math.round(i * (elements.length - 1) / Math.max(1, Math.min(elements.length, count) - 1))])
  const buckets = [...strata.values()]
  const quota = Math.max(1, Math.floor(SAMPLE_LIMIT / buckets.length))
  const selected = new Set(even(buckets, SAMPLE_LIMIT).flatMap((bucket) => even(bucket, quota)))
  for (const record of even(records, SAMPLE_LIMIT)) {
    if (selected.size === SAMPLE_LIMIT) break
    selected.add(record)
  }
  const sample = records.filter((record) => selected.has(record))
  recordSamples.set(records, sample)
  return sample
}

/** Single traversal: group by absolute expanded path, enumerate fields, compute the structural fingerprint. */
export function discover(doc: Document): Discovery {
  const root = doc.documentElement
  const groups = new Map<string, RecordGroup>()
  const shape = new Map<string, { attrs: Set<string>; text: boolean }>()
  const sibMax = new Map<string, number>()
  let elementCount = 0
  const stack: [Element, string, string, number][] = [[root, expanded(nameOf(root)), `/${root.localName}`, 1]]
  while (stack.length) {
    const [el, id, path, depth] = stack.pop()!
    elementCount++
    let g = groups.get(id)
    if (!g) {
      g = { id, path, local: el.localName, ns: el.namespaceURI || null, count: 0, maxSiblings: 0, depth, attributes: [], childTags: [], hasText: false, elements: [], fields: [] }
      groups.set(id, g)
    }
    g.count++
    g.elements.push(el)
    let sh = shape.get(id)
    if (!sh) shape.set(id, (sh = { attrs: new Set(), text: false }))
    for (const a of Array.from(el.attributes)) {
      if (a.namespaceURI === XMLNS || a.name === 'xmlns' || a.name.startsWith('xmlns:')) continue
      sh.attrs.add(expanded(nameOf(a)))
      if (!g.attributes.includes(a.localName)) g.attributes.push(a.localName)
    }
    if (directTextNodes(el).some((t) => (t.nodeValue ?? '').trim() !== '')) {
      sh.text = true
      g.hasText = true
    }
    const kids = Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1)
    const sib = new Map<string, number>()
    for (const c of kids) sib.set(expanded(nameOf(c)), (sib.get(expanded(nameOf(c))) ?? 0) + 1)
    for (const [cid, n] of sib) {
      sibMax.set(`${id}/${cid}`, Math.max(sibMax.get(`${id}/${cid}`) ?? 0, n))
      const local = cid.replace(/^\{[^}]*\}/, '')
      if (!g.childTags.includes(local)) g.childTags.push(local)
    }
    for (let i = kids.length - 1; i >= 0; i--) stack.push([kids[i], `${id}/${expanded(nameOf(kids[i]))}`, `${path}/${kids[i].localName}`, depth + 1])
  }
  for (const g of groups.values()) {
    g.maxSiblings = sibMax.get(g.id) ?? 1
    g.fields = enumerateFields(g)
  }
  const payload = JSON.stringify({
    v: 1,
    root: expanded(nameOf(root)),
    paths: [...shape.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([p, s]) => [p, [...s.attrs].sort(), s.text]),
  })
  const ordered = [...groups.values()].sort((a, b) => b.count - a.count || b.maxSiblings - a.maxSiblings || b.depth - a.depth || (a.path < b.path ? -1 : 1))
  return { rootName: expanded(nameOf(root)), groups: ordered, fingerprint: `xfp1:${sha256Hex(payload)}`, fingerprintPayload: payload, elementCount }
}

function enumerateFields(g: RecordGroup): FieldInfo[] {
  const sample = stratifiedSample(g.elements)
  const seen = new Map<string, FieldInfo>()
  const add = (selector: Selector, owner: string, value: string | null) => {
    const id = selectorId(selector)
    let f = seen.get(id)
    if (!f) seen.set(id, (f = { selector, label: selectorLabel(selector), owner, samples: [] }))
    if (value !== null && value !== '' && f.samples.length < 5 && !f.samples.includes(value)) f.samples.push(value)
  }
  const ancestorChildren = new WeakMap<Element, Element[]>()
  for (const el of sample) {
    for (const a of Array.from(el.attributes)) {
      if (a.namespaceURI === XMLNS || a.name === 'xmlns' || a.name.startsWith('xmlns:')) continue
      add({ up: 0, path: [], target: { attr: nameOf(a) } }, el.localName, a.value.trim())
    }
    if (!hasElementChild(el)) add({ up: 0, path: [], target: { text: true } }, el.localName, (el.textContent ?? '').trim())
    const kids = Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1)
    for (const c of kids) {
      const step = [nameOf(c)]
      for (const a of Array.from(c.attributes)) {
        if (a.namespaceURI === XMLNS || a.name === 'xmlns' || a.name.startsWith('xmlns:')) continue
        add({ up: 0, path: step, target: { attr: nameOf(a) } }, c.localName, a.value.trim())
      }
      if (!hasElementChild(c)) add({ up: 0, path: step, target: { text: true } }, c.localName, (c.textContent ?? '').trim())
    }
    let anc: Node | null = el.parentNode
    for (let up = 1; anc && anc.nodeType === 1; up++, anc = anc.parentNode) {
      const ae = anc as Element
      for (const a of Array.from(ae.attributes)) {
        if (a.namespaceURI === XMLNS || a.name === 'xmlns' || a.name.startsWith('xmlns:')) continue
        add({ up, path: [], target: { attr: nameOf(a) } }, ae.localName, a.value.trim())
      }
      let leaves = ancestorChildren.get(ae)
      if (!leaves) {
        const children = Array.from(ae.children)
        const counts = new Map<string, number>()
        for (const c of children) {
          const name = expanded(nameOf(c))
          counts.set(name, (counts.get(name) ?? 0) + 1)
        }
        leaves = children.filter((c) => counts.get(expanded(nameOf(c))) === 1 && !hasElementChild(c))
        ancestorChildren.set(ae, leaves)
      }
      for (const c of leaves) {
        if (c !== el) add({ up, path: [nameOf(c)], target: { text: true } }, c.localName, (c.textContent ?? '').trim())
      }
    }
  }
  return [...seen.values()]
}

/** Parse a user-typed selector (`../@id`, `Value/#text`, `@line`) relative to a group, resolving namespaces from its fields. */
export function parseSelectorLabel(label: string, group?: RecordGroup): Selector | null {
  const hit = group?.fields.find((f) => f.label === label.trim())
  if (hit) return hit.selector
  const parts = label.trim().split('/').filter(Boolean)
  if (!parts.length) return null
  let up = 0
  while (parts[0] === '..') {
    up++
    parts.shift()
  }
  const last = parts.pop()
  if (!last) return null
  const target = last === '#text' ? ({ text: true } as const) : last.startsWith('@') && last.length > 1 ? { attr: { ns: null, local: last.slice(1) } } : null
  if (!target) return null
  if (!parts.every((p) => /^[A-Za-z_][\w.-]*$/.test(p))) return null
  const ns = group?.ns ?? null
  return { up, path: parts.map((local) => ({ ns, local })), target }
}

// ------------------------------------------------------------------ normalization

export type CoordMode = 'auto' | 'decimal' | 'implied'

/** String-only coordinate normalization: `5`, `00500`, `5.00` → `005.00` in auto mode. */
export function normalizeCoord(raw: string, mode: CoordMode = 'auto'): string | null {
  const s = raw.trim()
  const implied = () => (/^[0-9]{5}$/.test(s) ? `${s.slice(0, 3)}.${s.slice(3)}` : null)
  const decimal = () => {
    const m = /^([0-9]{1,3})(?:\.([0-9]{1,2}))?$/.exec(s)
    return m ? `${m[1].padStart(3, '0')}.${(m[2] ?? '').padEnd(2, '0')}` : null
  }
  if (mode === 'implied') return implied()
  if (mode === 'decimal') return decimal()
  return /^[0-9]{5}$/.test(s) ? implied() : decimal()
}

function normalizeColumn(raw: string, mode: CoordMode): string | null {
  const text = raw.trim().toUpperCase()
  const implied = /^(\d{1,2}[A-Z])(\d{2})$/.exec(text)
  if (mode !== 'decimal' && implied) return pad(`${implied[1]}.${implied[2]}`)
  if (mode !== 'implied' && /^\d{1,2}[A-Z](?:\.\d{1,2})?$/.test(text)) return pad(text)
  return normalizeCoord(raw, mode)
}

const COORD_TOKEN = String.raw`\d+[A-Z]?(?:\.\d{1,2})?`
const COORD_RANGE = String.raw`${COORD_TOKEN}(?:\s*[-–]\s*|\s+(?:THRU|TO)\s+)${COORD_TOKEN}`
const COORD_LIST_ITEM = `(?:${COORD_RANGE}|${COORD_TOKEN})`
const NON_CELL_COORD = new RegExp(
  String.raw`^(?:ALL|\*|ANY|NONE|TOTAL|SUBTOTAL|HEADER|FOOTER|999\.99|${COORD_RANGE}|${COORD_LIST_ITEM}(?:\s*,\s*${COORD_LIST_ITEM})+)$`,
  'i',
)

function isRangeOrWildcardCoord(raw: string): boolean {
  return NON_CELL_COORD.test(raw.trim())
}

export interface SheetRef {
  sheet: string
  part: string | null
  source: 'short' | 'cms'
  code?: string
  cms?: WkshtSource
  explicitPart?: boolean
  inGrid: boolean
  meaning?: string
}

const ROMAN_PARTS = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX']

function normalizePart(raw: string): string {
  const part = raw.trim().toUpperCase().replace(/^(?:PART|PT)[\s.:_-]*(?=[0-9IVXAB])/, '')
  return /^0*[0-9]$/.test(part) ? ROMAN_PARTS[Number(part)] : part
}

const SUPPLEMENTAL_SHEETS = ['A-7', 'A-8-1', 'A-8-2', 'B-2', 'D-1', 'D-3', 'D-4', 'E-1', 'E-2', 'E-3', 'E-4', 'S-1', 'S-10']

/** Short worksheet labels, combined sheet and part labels, and CMS worksheet indicators. */
export function normalizeWorksheet(raw: string, form: Form): SheetRef | null {
  const label = raw.trim().toUpperCase().replace(/^(?:WORKSHEET|WKSHT|WKST|SCHEDULE|WS)[\s.:_-]*/, '')
  const sheets = catalogFor(form).sheets
  const partsOf = (id: string) => sheets.filter((s) => s.id === id).map((s) => s.part)
  const find = (name: string) => {
    const compact = name.replaceAll('-', '')
    return sheets.find((s) => s.id.replaceAll('-', '') === compact)?.id
      ?? cmsCatalogFor(form).worksheets.find((s) => s.sheet.replaceAll('-', '') === compact)?.sheet
      ?? SUPPLEMENTAL_SHEETS.find((id) => id.replaceAll('-', '') === compact)
  }
  const short = (id: string, part?: string): SheetRef => {
    const parts = partsOf(id)
    const resolved = part ?? (parts.length === 1 ? parts[0] : defaultCmsPart(form, id))
    return { sheet: id, part: resolved, explicitPart: part !== undefined, source: 'short', inGrid: parts.includes(resolved) }
  }
  const exact = /^A-?0$/.test(label) ? 'A' : find(label)
  if (exact) return short(exact)
  const cms = resolveWkshtCd(form, label, partsOf)
  if (cms) return { sheet: cms.sheet, part: cms.part, source: 'cms', code: label, cms: cms.src, inGrid: cms.inGrid && !cms.labelOnly, meaning: cms.meaning }
  const combined = /^([A-Z][0-9-]*?)(?:[ ,/_-]*(?:PART|PT|P)[ .:_-]*|[ ,/_-]+)([IVX]+|[AB]|[0-9]+)$/.exec(label)
  const id = combined && find(combined[1])
  return id && combined ? short(id, normalizePart(combined[2])) : null
}

export function formParts(form: Form): Set<string> {
  return new Set(catalogFor(form).sheets.map((s) => s.part))
}

// ------------------------------------------------------------------ scoring

export type MapRole = 'worksheet' | 'line' | 'col' | 'value' | 'part'
export const ROLES: MapRole[] = ['worksheet', 'line', 'col', 'value', 'part']

const ROLE_TOKENS: Record<MapRole, string[]> = {
  worksheet: ['worksheet', 'sheet', 'wksht', 'wkst', 'ws', 'schedule'],
  line: ['line', 'row', 'ln'],
  col: ['col', 'column', 'clmn', 'cl'],
  value: ['value', 'amount', 'data', 'amt', 'val'],
  part: ['part', 'section', 'subline', 'subcolumn', 'subscript'],
}
const GENERIC = new Set(['id', 'code', 'cd', 'number', 'num', 'no', 'nbr', 'key', 'ref'])

export function tokens(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((t) => t.toLowerCase())
}

export function nameEvidence(role: MapRole, f: Pick<FieldInfo, 'selector' | 'owner'>): number {
  const term = 'attr' in f.selector.target ? f.selector.target.attr.local : f.owner
  const tt = tokens(term)
  if (tt.some((t) => ROLE_TOKENS[role].includes(t)) || ROLE_TOKENS[role].includes(term.toLowerCase())) return 1
  // Direct scalar text of the record leaf itself (e.g. <Col number="1">1600000</Col>).
  if (role === 'value' && 'text' in f.selector.target && f.selector.up === 0 && f.selector.path.length === 0) return 1
  if ('attr' in f.selector.target && tt.length && tt.every((t) => GENERIC.has(t)) && tokens(f.owner).some((t) => ROLE_TOKENS[role].includes(t))) return 0.5
  return 0
}

const NUMERIC_RE = /^[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)$/
const looksValue = (v: string) => decimalLexeme(v) !== null || /^(true|false|y|n)$/i.test(v) || isIsoDate(v) || /^[0-9]{2}\/[0-9]{2}\/[0-9]{4}$/.test(v)

export interface Candidate {
  role: MapRole
  selector: Selector
  label: string
  name: number
  lexical: number
  coverage: number
  score: number
}

export function scoreField(role: MapRole, f: FieldInfo, records: Element[], form: Form, mode: CoordMode, cache?: SelectorCache): Candidate {
  let nonempty = 0, match = 0
  const parts = formParts(form)
  for (const r of records) {
    const o = evalSelector(r, f.selector, cache)
    if (o.status !== 'ok' || o.value === '') continue
    nonempty++
    const v = o.value
    const ok =
      role === 'worksheet' ? !!normalizeWorksheet(v, form)
      : role === 'line' ? normalizeCoord(v, mode) !== null
      : role === 'col' ? normalizeColumn(v, mode) !== null
      : role === 'part' ? PART_RE.test(v.toUpperCase()) && (parts.has(v.toUpperCase()) || /^[0-9]{1,2}$/.test(v))
      : looksValue(v)
    if (ok) match++
  }
  const name = nameEvidence(role, f)
  const lexical = nonempty ? match / nonempty : 0
  const coverage = records.length ? nonempty / records.length : 0
  return { role, selector: f.selector, label: f.label, name, lexical, coverage, score: 4 * name + 4 * lexical + 2 * coverage }
}

export interface Mapping {
  group: string
  form: Form
  coordMode: CoordMode
  projectionMode?: ProjectionMode
  worksheet: Selector | null
  line: Selector | null
  col: Selector | null
  value: Selector | null
  part: Selector | null
  /** Optional explicit source-part → workstation part mapping (e.g. "1" → "I"). */
  partMap?: Record<string, string>
}

export interface Detection {
  mapping: Mapping | null
  group: RecordGroup | null
  candidates: Record<MapRole, Candidate[]>
  ambiguous: MapRole[]
  groupScores: { group: string; path: string; count: number; score: number }[]
}

const emptyCands = (): Record<MapRole, Candidate[]> => ({ worksheet: [], line: [], col: [], value: [], part: [] })

export function candidatesFor(group: RecordGroup, form: Form, mode: CoordMode): Record<MapRole, Candidate[]> {
  const records = stratifiedSample(group.elements)
  const out = emptyCands()
  const cache: SelectorCache = new WeakMap()
  for (const role of ROLES) out[role] = group.fields.map((f) => scoreField(role, f, records, form, mode, cache)).filter((c) => c.score > 0).sort((a, b) => b.score - a.score)
  return out
}

/** Rank record groups and distinct-selector assignments. Returns a proposal only — the UI previews before import. */
export function autoDetect(d: Discovery, form: Form, mode: CoordMode = 'auto'): Detection {
  const pool = d.groups.filter((g) => g.count >= 2 && g.fields.length >= 3)
  const consider = (pool.length ? pool : d.groups).slice(0, 30)
  let best: { score: number; mapping: Mapping; group: RecordGroup; cands: Record<MapRole, Candidate[]>; ambiguous: MapRole[] } | null = null
  const groupScores: Detection['groupScores'] = []
  for (const g of consider) {
    const cands = candidatesFor(g, form, mode)
    const top = (r: MapRole) => cands[r].filter((c) => c.coverage > 0 && (r === 'value' || c.lexical > 0)).slice(0, 3)
    let bestCombo: { total: number; sel: Candidate[] } | null = null
    const records = stratifiedSample(g.elements)
    const values = top('value')
    const cache: SelectorCache = new WeakMap()
    for (const w of top('worksheet'))
      for (const l of top('line'))
        for (const c of top('col')) {
          const ids = new Set([w, l, c].map((x) => selectorId(x.selector)))
          if (ids.size < 3) continue
          const v = values.find((candidate) => !ids.has(selectorId(candidate.selector)))
          if (!v) continue
          const m: Mapping = { group: g.id, form, coordMode: mode, worksheet: w.selector, line: l.selector, col: c.selector, value: v.selector, part: null }
          const q = quickQuality(records, m, cache)
          const total = w.score + l.score + c.score + v.score + 2 * q.unique + 2 * q.catalog
          if (!bestCombo || total > bestCombo.total + 1e-9) bestCombo = { total, sel: [w, l, c, v] }
        }
    groupScores.push({ group: g.id, path: g.path, count: g.count, score: bestCombo?.total ?? 0 })
    if (!bestCombo) continue
    const [w, l, c, v] = bestCombo.sel
    const used = new Set(bestCombo.sel.map((x) => selectorId(x.selector)))
    const part = cands.part.find((p) => p.name > 0 && p.coverage > 0 && !used.has(selectorId(p.selector))) ?? null
    const ambiguous: MapRole[] = []
    for (const [role, chosen] of [['worksheet', w], ['line', l], ['col', c], ['value', v]] as [MapRole, Candidate][]) {
      const rival = cands[role].find((x) => selectorId(x.selector) !== selectorId(chosen.selector) && !used.has(selectorId(x.selector)))
      if (rival && Math.abs(rival.score - chosen.score) < 1e-9) ambiguous.push(role)
    }
    const mapping: Mapping = { group: g.id, form, coordMode: mode, worksheet: w.selector, line: l.selector, col: c.selector, value: v.selector, part: part?.selector ?? null }
    const total = bestCombo.total + Math.min(g.count, SAMPLE_LIMIT) / 1000
    if (!best || total > best.score) best = { score: total, mapping, group: g, cands, ambiguous }
  }
  groupScores.sort((a, b) => b.score - a.score)
  if (!best) return { mapping: null, group: null, candidates: emptyCands(), ambiguous: [], groupScores }
  return { mapping: best.mapping, group: best.group, candidates: best.cands, ambiguous: best.ambiguous, groupScores }
}

function quickQuality(records: Element[], m: Mapping, cache: SelectorCache): { unique: number; catalog: number } {
  const keys = new Set<string>()
  let ok = 0, cat = 0
  for (const r of records) {
    const a = resolveAddress(r, m, cache)
    if (!a.key) continue
    ok++
    keys.add(a.key)
    if (lookupCell(m.form, a.key)) cat++
  }
  return { unique: records.length ? keys.size / records.length : 0, catalog: ok ? cat / ok : 0 }
}

interface Resolved {
  key: string | null
  error?: string
  nonCell?: 'directive' | 'missing-coordinate'
  raw: Partial<Record<MapRole, string | null>>
  sheetRef?: SheetRef
  cmsSource?: { sheet: string; part: string | null; program?: string }
}

function resolveAddress(r: Element, m: Mapping, cache?: SelectorCache): Resolved {
  const raw: Resolved['raw'] = {}
  const get = (role: MapRole): string | null => {
    const s = m[role as Exclude<MapRole, never>] as Selector | null
    if (!s) return null
    const o = evalSelector(r, s, cache)
    raw[role] = o.status === 'ok' ? o.value : null
    if (o.status === 'ambiguous') throw new Error(`${role} selector ${selectorLabel(s)} matched ${o.count} nodes`)
    if (o.status === 'mixed') throw new Error(`${role} selector ${selectorLabel(s)} hits mixed content`)
    return o.status === 'ok' ? o.value : null
  }
  try {
    const ws = get('worksheet'), ln = get('line'), cl = get('col'), pt = get('part')
    if (!ws) return { key: null, raw, error: 'Missing worksheet' }
    const ref = normalizeWorksheet(ws, m.form)
    if (!ref) return { key: null, raw, error: `Unknown worksheet "${ws}" (explicit mapping required)` }
    if (isRangeOrWildcardCoord(ln ?? '') || isRangeOrWildcardCoord(cl ?? '')) {
      return { key: null, raw, sheetRef: ref, nonCell: 'directive' }
    }
    if (!ln || !cl) return { key: null, raw, sheetRef: ref, nonCell: 'missing-coordinate' }
    const line = normalizeCoord(ln, m.coordMode), col = normalizeColumn(cl, m.coordMode)
    if (!line) return { key: null, raw, sheetRef: ref, error: `Invalid line "${ln}"` }
    if (!col) return { key: null, raw, sheetRef: ref, error: `Invalid column "${cl}"` }
    let part = ref.part
    let sourcePart = ref.cms?.part ?? (ref.explicitPart ? part : null)
    if (pt) {
      const explicit = normalizePart(m.partMap?.[pt] ?? pt)
      const implied = !m.partMap?.[pt] && (explicit === '0' || explicit === 'I') &&
        (ref.source === 'cms' || ref.explicitPart || part === '0' || part === 'I' || ref.sheet === 'E')
      if (!implied && (ref.source === 'cms' || ref.explicitPart) && part !== explicit && sourcePart !== explicit) {
        return { key: null, raw, sheetRef: ref, error: `Part "${pt}" disagrees with decoded part ${part}` }
      }
      if (!implied && ref.source === 'short') part = sourcePart = explicit
    }
    if (!part || !PART_RE.test(part)) return { key: null, raw, sheetRef: ref, error: `Invalid part "${part}"` }
    const sourceSheet = ref.cms?.sheet ?? ref.sheet
    if (sourcePart === '0' && defaultCmsPart(m.form, sourceSheet) !== '0') sourcePart = null
    return {
      key: `${ref.sheet}/${part}/${line}/${col}`, raw, sheetRef: ref,
      cmsSource: { sheet: sourceSheet, part: sourcePart, program: ref.cms?.program },
    }
  } catch (e) {
    return { key: null, raw, error: (e as Error).message }
  }
}

// ------------------------------------------------------------------ lexical converters

function decimalLexeme(raw: string): string | null {
  let value = raw.trim()
  const negative = /^\(.*\)$/.test(value) || value.endsWith('-')
  if (negative) value = value.startsWith('(') ? value.slice(1, -1) : value.slice(0, -1)
  value = value.trim().replace(/^(?:\$\s*([+-]?)|([+-])\s*\$)\s*/, (_, a, b) => a || b || '')
  if (negative && /^[+-]/.test(value)) return null
  if (value.includes(',') && !/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(value)) return null
  value = (negative ? '-' : '') + value.replaceAll(',', '')
  return NUMERIC_RE.test(value) ? value : null
}

export type Converter =
  | { type: 'decimal'; fraction: number; plus: boolean }
  | { type: 'text' }
  | { type: 'date-iso' }
  | { type: 'date-mdy' }
  | { type: 'linecode'; implied: boolean }
  | { type: 'bool'; t: string; f: string }

export function detectConverter(kind: Kind, raw: string): { conv: Converter; value: string } | { error: string } {
  const v = raw.trim()
  switch (kind) {
    case 'text':
      return { conv: { type: 'text' }, value: raw.trim() }
    case 'decimal': {
      const lexical = decimalLexeme(v)
      if (lexical === null) return { error: `"${v}" is not a decimal` }
      const frac = lexical.includes('.') ? lexical.split('.')[1].length : 0
      const c = canonical(new D(lexical.replace(/^\+/, '').replace(/^(-?)\./, '$10.')))
      if (!isDecimalLexical(c)) return { error: `"${v}" exceeds 18 integer / 8 fraction digits` }
      return { conv: { type: 'decimal', fraction: frac, plus: lexical.startsWith('+') }, value: c }
    }
    case 'date':
      if (isIsoDate(v)) return { conv: { type: 'date-iso' }, value: v }
      {
        const m = /^([0-9]{2})\/([0-9]{2})\/([0-9]{4})$/.exec(v)
        if (m && isIsoDate(`${m[3]}-${m[1]}-${m[2]}`)) return { conv: { type: 'date-mdy' }, value: `${m[3]}-${m[1]}-${m[2]}` }
      }
      const iso = toIsoLoose(v)
      return iso ? { conv: { type: 'date-iso' }, value: iso } : { error: `"${v}" is not a real date` }
    case 'boolean': {
      const pairs: [string, string][] = [['true', 'false'], ['TRUE', 'FALSE'], ['True', 'False'], ['Y', 'N'], ['y', 'n'], ['YES', 'NO'], ['Yes', 'No'], ['1', '0']]
      for (const [t, f] of pairs) if (v === t || v === f) return { conv: { type: 'bool', t, f }, value: v === t ? 'true' : 'false' }
      return { error: `"${v}" is not a Boolean` }
    }
  }
}

export function toLexical(conv: Converter, value: string): string {
  switch (conv.type) {
    case 'text':
    case 'date-iso':
      return value
    case 'date-mdy': {
      const [y, m, d] = value.split('-')
      return `${m}/${d}/${y}`
    }
    case 'linecode':
      return conv.implied ? value.replace('.', '') : String(Number(value))
    case 'bool':
      return value === 'true' ? conv.t : conv.f
    case 'decimal': {
      const d = new D(value)
      const places = d.decimalPlaces()
      const s = places <= conv.fraction ? d.toFixed(conv.fraction) : canonical(d)
      return conv.plus && !s.startsWith('-') ? `+${s}` : s
    }
  }
}

// ------------------------------------------------------------------ locators

export interface Locator {
  /** Child-node indices from the Document node to the owner element. */
  path: number[]
  attr?: NameRef
}

export function locatorOf(owner: Element, attr?: Attr, indices?: WeakMap<Node, number>): Locator {
  const path: number[] = []
  let n: Node = owner
  while (n.parentNode) {
    if (indices && !indices.has(n)) {
      Array.from(n.parentNode.childNodes).forEach((child, index) => indices.set(child, index))
    }
    path.unshift(indices?.get(n) ?? Array.prototype.indexOf.call(n.parentNode.childNodes, n))
    n = n.parentNode
  }
  return attr ? { path, attr: nameOf(attr) } : { path }
}

export function resolveLocator(doc: Document, loc: Locator): Element | null {
  let n: Node = doc
  for (const i of loc.path) {
    const c = n.childNodes[i]
    if (!c) return null
    n = c
  }
  return n.nodeType === 1 ? (n as Element) : null
}

// ------------------------------------------------------------------ staging

export interface BindingEntry {
  key: string
  kind: Kind
  locator: Locator
  original: string
  value: string
  conv: Converter
}

export interface PreviewRow {
  index: number
  raw: Partial<Record<MapRole, string | null>>
  key: string | null
  value: string | null
  kind?: Kind
  sheet?: string
  status: 'mapped' | 'unknown' | 'skipped' | 'error' | 'duplicate'
  message?: string
  known: boolean
}

export interface Staged {
  rows: PreviewRow[]
  cells: Cell[]
  binding: BindingEntry[]
  counts: { total: number; mapped: number; unknown: number; skipped: number; error: number; duplicate: number }
  errors: string[]
}

export interface StageOptions {
  /** Preview bound (first N records); undefined = every record (confirmation). */
  limit?: number
  /** Omit to infer the kind per cell. Null skips non-catalog cells. */
  unknownKind?: Kind | null
}

function inferKind(value: string): Kind {
  if (/^(?:\d{4}-|\d{1,2}[/-]|[A-Za-z]{3})/.test(value) && toIsoLoose(value)) return 'date'
  if (!('error' in detectConverter('decimal', value))) return 'decimal'
  if (!('error' in detectConverter('boolean', value))) return 'boolean'
  return 'text'
}

const CONTRACTOR_CELLS = {
  'CMS-2552-10': ['S/I/007.00/002.00', 'S/I/007.00/001.00', 'S/I-CMS/007.00/002.00', 'S/I-CMS/007.00/001.00'],
  'CMS-2540-10': ['S/I/006.00/002.00', 'S/I/006.00/001.00', 'S/I-CMS/006.00/002.00', 'S/I-CMS/006.00/001.00'],
} satisfies Record<Form, string[]>

/** Stage the entire import: resolved addresses, converted values, duplicates, shared targets and missing required inputs. */
export function stageMapping(d: Discovery, m: Mapping, opts: StageOptions = {}): Staged {
  const g = d.groups.find((x) => x.id === m.group)
  const empty: Staged = { rows: [], cells: [], binding: [], counts: { total: 0, mapped: 0, unknown: 0, skipped: 0, error: 0, duplicate: 0 }, errors: [] }
  if (!g) return { ...empty, errors: [`Record group ${m.group} is not present in this document`] }
  if (!m.worksheet || !m.line || !m.col || !m.value) return { ...empty, errors: ['Select Worksheet, Line, Column and Value sources'] }
  const records = opts.limit ? g.elements.slice(0, opts.limit) : g.elements
  const rows: PreviewRow[] = []
  const cells = new Map<string, Cell>()
  const binding: BindingEntry[] = []
  const targets = new Map<Node, string>()
  const indices = new WeakMap<Node, number>()
  const errors: string[] = []
  const cache: SelectorCache = new WeakMap()
  const inputs = records.map((record) => ({
    address: resolveAddress(record, m, cache),
    value: evalSelector(record, m.value!, cache),
  }))
  const detected = new Set<string>()
  if (!m.projectionMode || m.projectionMode === 'auto') {
    const direct = new Set<string>()
    for (const { address, value } of inputs) {
      if (!address.key || !address.cmsSource) continue
      const [, , line, col] = address.key.split('/')
      const { sheet } = address.cmsSource
      const signal = cmsSignal(m.form, address.cmsSource, line, col, value.status === 'ok' ? value.value : null)
      if (address.sheetRef?.source === 'cms' || signal === 'cms') detected.add(sheet)
      if (signal === 'direct') direct.add(sheet)
    }
    if (detected.has('E-1')) detected.add('E')
    for (const sheet of direct) detected.delete(sheet)
  }
  const projections = inputs.map(({ address }): Projected | undefined => {
    if (!address.key || !address.cmsSource || m.projectionMode === 'direct') return
    if (m.projectionMode !== 'cms' && address.sheetRef?.source !== 'cms' && !detected.has(address.cmsSource.sheet)) return
    const [, , line, col] = address.key.split('/')
    return projectCms(m.form, address.cmsSource, line, col)
  })
  const primaryKeys = new Set(projections.flatMap((p, index) => {
    const value = inputs[index].value
    return p && !p.fallback && value.status === 'ok' && value.value !== '' ? [p.key] : []
  }))
  inputs.forEach(({ address: a, value: vo }, index) => {
    const projection = projections[index]
    const preserveFallback = a.key && projection?.fallback && primaryKeys.has(projection.key)
    let key = preserveFallback ? a.key!.replace(/^([^/]+)\/([^/]+)/, '$1/$2-CMS') : projection?.key ?? a.key
    const raw = { ...a.raw, value: vo.status === 'ok' ? vo.value : null }
    const sheet = key?.split('/')[0] ?? a.sheetRef?.sheet
    if (a.error || vo.status === 'ambiguous' || vo.status === 'mixed') {
      return rows.push({ index, raw, sheet, key, value: null, status: 'error', message: a.error ?? `Value ${vo.status}`, known: false })
    }
    if (a.nonCell === 'directive') {
      return rows.push({ index, raw, sheet, key: null, value: raw.value, status: 'skipped', message: 'Non-cell range/wildcard directive skipped — preserved in source XML', known: false })
    }
    if (!key) {
      const lexical = vo.status === 'ok' ? decimalLexeme(vo.value) : null
      const zero = lexical !== null && /^[+-]?(?:0+(?:\.0*)?|\.0+)$/.test(lexical)
      const skip = !raw.value || zero || raw.value === 'bash.00' || (!raw.line && !raw.col)
      return rows.push({
        index, raw, sheet, key: null, value: raw.value, known: false,
        status: skip ? 'skipped' : 'error',
        message: skip ? 'Skipped zero/empty placeholder without line or column — preserved in source XML' : 'Missing line or column',
      })
    }
    if (vo.status === 'missing' || (vo.value === '' && !vo.node)) {
      return rows.push({ index, raw, sheet, key, value: null, status: 'skipped', message: 'Blank cell skipped', known: false })
    }
    let cmsKey: string | undefined
    if (a.cmsSource && a.key && projection) {
      const source = a.cmsSource
      const [, , line, col] = a.key.split('/')
      const code = a.sheetRef?.code
      const layout = (code ? cmsWorksheetForCode(m.form, code, line) : undefined)
        ?? cmsCatalogFor(m.form).worksheets.find((s) => s.sheet === source.sheet && s.part === (source.part ?? defaultCmsPart(m.form, source.sheet)))
      if (layout) {
        const storagePart = cmsSourcePart(m.form, layout, code)
        const projectedPart = key.split('/')[1]
        const part = storagePart === layout.part + '-CMS' || code === 'D000000' || code === 'E000000'
          ? layout.part : projection.how === 'retained' && projectedPart.startsWith(layout.part + '-') ? projectedPart : storagePart
        cmsKey = [layout.sheet, part, line, col].join('/')
        const existing = cells.get(key)
        if (existing?.cmsKey && existing.cmsKey !== cmsKey) key = [layout.sheet, storagePart, line, col].join('/')
      }
    }
    const def = lookupCell(m.form, key)
    const contractor = CONTRACTOR_CELLS[m.form].includes(key) || (!!cmsKey && CONTRACTOR_CELLS[m.form].includes(cmsKey))
    const kind: Kind | null = contractor ? 'text' : def?.kind ?? (opts.unknownKind === undefined
      ? key === 'S-2/I/002.00/002.00' ? 'text' : vo.value ? inferKind(vo.value) : null
      : opts.unknownKind)
    if (vo.value === '' && kind !== 'text') return rows.push({ index, raw, sheet, key, value: null, status: 'skipped', message: 'Blank cell skipped', known: !!def })
    if (!kind) return rows.push({ index, raw, sheet, key, value: vo.value, status: 'skipped', message: 'Non-catalog cell skipped', known: false })
    const coord = projection?.conv === 'linecode' ? normalizeCoord(vo.value) : null
    const cv = coord
      ? { conv: { type: 'linecode' as const, implied: /^\d{5}$/.test(vo.value) }, value: coord }
      : detectConverter(kind, vo.raw)
    if ('error' in cv) return rows.push({ index, raw, sheet, key, value: vo.value, kind, status: 'error', message: cv.error, known: !!def })
    if (cells.has(key)) return rows.push({ index, raw, sheet, key, value: cv.value, kind, status: 'duplicate', message: `Duplicate canonical key ${key}`, known: !!def })
    const writable = def?.role !== 'derived' && vo.node
    if (writable) {
      const other = targets.get(writable)
      if (other) errors.push(`Shared writable target for ${other} and ${key}`)
      targets.set(writable, key)
    }
    const [targetSheet, part, line, col] = key.split('/')
    cells.set(key, { sheet: targetSheet, part, line, col, kind, role: def?.role ?? 'input', value: cv.value, ...(cmsKey ? { cmsKey } : {}) })
    if (writable) binding.push({ key, kind, locator: locatorOf(vo.owner, writable.nodeType === 2 ? (writable as Attr) : undefined, indices), original: vo.raw, value: cv.value, conv: cv.conv })
    rows.push({ index, raw, sheet, key, value: cv.value, kind, status: 'mapped', message: def?.role === 'derived' ? 'Source snapshot · recalculated in worksheets' : def ? projection?.note : 'Retained outside the catalog', known: !!def })
  })
  const dups = rows.filter((r) => r.status === 'duplicate').map((r) => r.key!)
  if (dups.length) errors.push(`${dups.length} duplicate canonical key(s): ${[...new Set(dups)].slice(0, 5).join(', ')}`)
  const counts = { total: rows.length, mapped: 0, unknown: 0, skipped: 0, error: 0, duplicate: 0 }
  for (const r of rows) counts[r.status]++
  return { rows, cells: [...cells.values()].sort(compareAddress), binding, counts, errors }
}

export function missingRequired(form: Form, cells: Cell[]): string[] {
  const have = new Set(cells.map(keyOf))
  return [...catalogFor(form).cells.values()].filter((c) => c.required && c.role === 'input' && !have.has(c.key)).map((c) => c.key)
}

// ------------------------------------------------------------------ header inference

export type HeaderSource = 'document' | 'filename' | 'assumption' | 'default'

export interface HeaderGuess {
  header: Header
  sources: Partial<Record<keyof Header, HeaderSource>>
  conflicts: string[]
}

const HEADER_HINTS: [keyof Header, RegExp][] = [
  ['ccn', /^(ccn|prvdrnum|provider(?:number|num|ccn|id)|provnum)$/],
  ['providerName', /^(?:provider|prvdr|facility|hospital|report|rpt|entity|org|legal)name$|^dba$/],
  ['fyb', /^(?:fyb|(?:fy|fiscalyear|period|costreport|rpt|year)?(?:begin|bgn|start|from)(?:dt|date)?)$/],
  ['fye', /^(?:fye|(?:fy|fiscalyear|period|costreport|rpt|year)?(?:end|to)(?:dt|date)?)$/],
  ['state', /^(?:provider|facility)?state(?:cd|code|name)?$/],
  ['mac', /^(?:mac|contractor|medicarecontractor|fiscalintermediary|intermediary|medicareintermediary|fi)(?:no|nbr|num|number|id|code)?$/],
]

const fieldName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')
const HEADER_NODE = /(?:header|report|provider|facility|hospital|metadata|identification)/

function* metadata(doc: Document): Generator<{ name: string; value: string; context: string }> {
  const walker = doc.createTreeWalker(doc.documentElement, 1)
  for (let node: Node | null = walker.currentNode; node; node = walker.nextNode()) {
    const el = node as Element
    const tag = fieldName(el.localName)
    const context = tag + fieldName(el.parentElement?.localName ?? '')
    const attrs = new Map(Array.from(el.attributes, (a) => [fieldName(a.localName), a.value]))
    const leaf = !hasElementChild(el)
    if (['field', 'item', 'property'].includes(tag)) {
      const children = new Map(Array.from(el.children).filter((c) => !hasElementChild(c)).map((c) => [fieldName(c.localName), c.textContent ?? '']))
      const name = attrs.get('name') ?? attrs.get('key') ?? attrs.get('id') ?? children.get('name') ?? children.get('key') ?? children.get('id')
      const value = attrs.get('value') ?? children.get('value') ?? (leaf ? el.textContent : null)
      if (name && value) {
        yield { name: fieldName(name), value, context: 'metadata' }
        continue
      }
    }
    for (const [name, value] of attrs) yield { name, value, context }
    if (leaf && el.textContent) yield { name: tag, value: el.textContent, context }
  }
}

function toIsoLoose(v: string): string | null {
  const s = v.trim()
  const iso = /^(\d{4}-\d{2}-\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(s)?.[1]
  if (iso) return isIsoDate(iso) ? iso : null
  const date = (year: string, month: string, day: string) => {
    const y = year.length === 2 ? String(Number(year) + (Number(year) >= 70 ? 1900 : 2000)) : year
    const result = `${y}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
    return isIsoDate(result) ? result : null
  }
  const mdy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})$/.exec(s)
    ?? /^(\d{2})(\d{2})(\d{4})$/.exec(s)
  const ymd = /^([12]\d{3})(\d{2})(\d{2})$/.exec(s)
  const compact = (ymd && date(ymd[1], ymd[2], ymd[3])) || (mdy && date(mdy[3], mdy[1], mdy[2]))
  if (compact) return compact
  const julian = /^([12]\d{3})(\d{3})$/.exec(s)
  if (julian && Number(julian[2]) > 0) {
    const day = new Date(Date.UTC(Number(julian[1]), 0, Number(julian[2])))
    return day.getUTCFullYear() === Number(julian[1]) ? day.toISOString().slice(0, 10) : null
  }
  const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.toLowerCase().split(' ')
  const written = /^([a-z]{3})[a-z]*\.? +([0-9]{1,2}),? +([0-9]{4})$/i.exec(s)
  return written ? date(written[3], String(months.indexOf(written[1].toLowerCase()) + 1), written[2]) : null
}

const FORM_FIELD = /^(?:cms|medicare|report|costreport)?form(?:number|num|id|code|type)?$|^reporttype$/
const formIn = (value: string): Form | null => {
  const code = /(?:^|[^0-9])(2552|2540)[ _-]*10(?:[^0-9]|$)/.exec(value)?.[1]
  return code === '2552' ? 'CMS-2552-10' : code === '2540' ? 'CMS-2540-10' : null
}

export function detectReportForm(doc: Document, fileName: string): Form | null {
  const worksheetForms = new Set<Form>()
  for (const { name, value, context } of metadata(doc)) {
    if (FORM_FIELD.test(name) || (context.startsWith('form') && /^(number|code|id)$/.test(name))) {
      const form = formIn(value)
      if (form) return form
    }
    if (/^(?:wkshtcd|worksheetcode|sheet|worksheet)$/.test(name)) {
      const code = value.trim().toUpperCase()
      if (/^(?:E00A18A|D00A185)$/.test(code)) worksheetForms.add('CMS-2552-10')
      if (code === 'E00A181') worksheetForms.add('CMS-2540-10')
    }
  }
  return formIn(doc.documentElement.localName) ?? formIn(fileName)
    ?? (worksheetForms.size === 1 ? [...worksheetForms][0] : null)
}

const STATES = new Map(Object.entries({
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii',
  ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
  ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi',
  MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
  WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', AS: 'American Samoa', GU: 'Guam',
  MP: 'Northern Mariana Islands', PR: 'Puerto Rico', VI: 'Virgin Islands',
}).map(([code, name]) => [fieldName(name), code]))

export function dayAfterPriorYearEnd(fye: string): string | null {
  if (!isIsoDate(fye)) return null
  const [y, m, d] = fye.split('-').map(Number)
  const dt = new Date(Date.UTC(y - 1, m - 1, d))
  if (dt.getUTCMonth() !== m - 1) return null // ambiguous leap date — require an explicit choice
  dt.setUTCDate(dt.getUTCDate() + 1)
  return dt.toISOString().slice(0, 10)
}

/** Editable metadata: document fields first, then the filename convention, then labelled assumptions. */
export function inferHeader(doc: Document, fileName: string, form: Form, cells: Cell[] = [], formOverride?: Form): HeaderGuess {
  const sources: HeaderGuess['sources'] = {}
  const conflicts: string[] = []
  const h: Partial<Header> = {}
  const setIf = (k: keyof Header, v: string | null | undefined, src: HeaderSource) => {
    if (v === null || v === undefined || v === '' || h[k] !== undefined) return
    ;(h as Record<string, string>)[k] = v
    sources[k] = src
  }
  let genericName: string | undefined
  let fiscalYear: string | undefined
  for (const { name, value, context } of metadata(doc)) {
    for (const [key, pattern] of HEADER_HINTS) {
      if (pattern.test(name)) setIf(key, normalizeHeaderValue(key, value), 'document')
    }
    if (HEADER_NODE.test(context) && /^(name|title|description)$/.test(name) && value.trim()) genericName ??= value.trim()
    if (/^(?:fy|fiscalyear)$/.test(name)) {
      setIf('fye', toIsoLoose(value), 'document')
      fiscalYear ??= /^(?:FY\s*)?([12]\d{3})$/i.exec(value.trim())?.[1]
    }
  }
  const keyed = new Map<string, (string | null)[]>()
  for (const cell of cells) {
    for (const address of new Set([keyOf(cell), cell.cmsKey])) {
      if (!address) continue
      const values = keyed.get(address)
      if (values) values.push(cell.value)
      else keyed.set(address, [cell.value])
    }
  }
  const fromCell = (key: keyof Header, ...addresses: string[]) => {
    for (const address of addresses) {
      for (const value of keyed.get(address) ?? []) setIf(key, normalizeHeaderValue(key, value ?? ''), 'document')
    }
  }
  const reportForm = formOverride ?? detectReportForm(doc, fileName) ?? form
  const otherForm = reportForm === 'CMS-2552-10' ? 'CMS-2540-10' : 'CMS-2552-10'
  const dateLines = reportForm === 'CMS-2552-10' ? ['020.00', '014.00'] : ['014.00', '020.00']
  fromCell('providerName', 'S-2/I/003.00/001.00', 'S-2/I/001.00/001.00', 'S-2/I/002.00/001.00')
  setIf('providerName', genericName, 'document')
  fromCell('ccn', 'S-2/I/003.00/002.00')
  fromCell('fyb', ...dateLines.map((line) => `S-2/I/${line}/001.00`))
  fromCell('fye', ...dateLines.map((line) => `S-2/I/${line}/002.00`))
  fromCell('mac', ...CONTRACTOR_CELLS[reportForm], ...CONTRACTOR_CELLS[otherForm])
  fromCell('state', 'S-2/I/002.00/002.00')

  const stem = fileName.split(/[\\/]/).pop()!.replace(/\.(?:mcrx|xml|zip)$/i, '')
  const convention = parseFileName(fileName)
  const ccnPattern = /(?<!\d)(?:\d{2}-\d{4}|\d{6})(?!\d)/g
  const datePattern = /(?<!\d)(?:\d{4}-\d{2}-\d{2}|\d{1,2}-\d{1,2}-\d{4}|\d{7,8})(?!\d)/g
  const fileDates = [...stem.matchAll(datePattern)].map(([value]) => toIsoLoose(value)).filter((v): v is string => !!v)
  const fileCcn = convention?.ccn ?? [...stem.matchAll(ccnPattern)].map(([value]) => normalizeHeaderValue('ccn', value))[0]
  const fileFye = (convention ? toIsoLoose(convention.fye) : null) ?? fileDates.at(-1)
  if (fileCcn && h.ccn && h.ccn !== fileCcn) conflicts.push(`File name CCN ${fileCcn} ≠ document ${h.ccn}`)
  if (fileFye && h.fye && h.fye !== fileFye) conflicts.push(`File name FYE ${fileFye} ≠ document ${h.fye}`)
  setIf('ccn', fileCcn, 'filename')
  setIf('fyb', fileDates.length > 1 ? fileDates[0] : null, 'filename')
  setIf('fye', fileFye, 'filename')
  setIf('status', convention?.status ?? /(?:^|[^a-z0-9])([AF]0)(?:[^a-z0-9]|$)/i.exec(stem)?.[1].toUpperCase(), 'filename')
  fiscalYear ??= /(?:^|[^a-z0-9])FY[ _-]*([12]\d{3})(?!\d)/i.exec(stem)?.[1]
  if (fiscalYear) setIf('fye', `${fiscalYear}-12-31`, 'assumption')
  if (!h.fyb && h.fye) setIf('fyb', dayAfterPriorYearEnd(h.fye), 'assumption')
  const cleanName = stem.replace(datePattern, ' ').replace(ccnPattern, ' ')
    .replace(/(?:CMS[ _-]*)?(?:2552|2540)[ _-]*10|\bFY[ _-]*[12]\d{3}|(?:^|[_. -])[AF]0(?=$|[_. -])/gi, ' ')
    .replace(/[_.-]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (/[a-z]/i.test(cleanName)) setIf('providerName', cleanName, 'filename')
  const root = doc.documentElement
  setIf('mac', '00000', 'default')
  setIf('status', 'A0', 'default')
  setIf('vendor', `Adaptive XML import (${root.localName})`, 'default')
  setIf('vendorVersion', root.getAttribute('version') ?? '1', 'default')
  setIf('rulePack', 'FY2025', 'default')
  const header: Header = {
    ccn: h.ccn ?? '', form: reportForm, fyb: h.fyb ?? '', fye: h.fye ?? '', mac: h.mac!, vendor: h.vendor!, vendorVersion: h.vendorVersion!,
    status: h.status as 'A0' | 'F0', providerName: h.providerName ?? '', state: h.state ?? '', rulePack: h.rulePack!,
  }
  return { header, sources, conflicts }
}

function normalizeHeaderValue(k: keyof Header, v: string): string | null {
  const s = v.trim()
  if (!s) return null
  if (k === 'fyb' || k === 'fye') return toIsoLoose(s)
  if (k === 'ccn') return /^\d{2}-?\d{4}$/.test(s) ? s.replace('-', '') : null
  if (k === 'mac') {
    if (/^\d{2}-\d{3}$/.test(s)) return s.replace('-', '')
    if (/^\d{4}$/.test(s)) return s.padStart(5, '0')
    return /(?<!\d)\d{5}(?!\d)/.exec(s)?.[0] ?? null
  }
  if (k === 'state') return /^[A-Za-z]{2}$/.test(s) ? s.toUpperCase() : STATES.get(fieldName(s)) ?? null
  return s
}

// ------------------------------------------------------------------ report assembly

export interface SourceSidecar {
  kind: 'xml-mapper'
  fileName: string
  bytes: Uint8Array
  text: string
  dom: Document
  fingerprint: string
  form: Form
  binding: BindingEntry[]
  /** Input values as imported, for detecting edits with no writable target. */
  imported: Record<string, string | null>
}

export function buildMappedReport(staged: Staged, header: Header): { report: CostReport | null; errors: string[] } {
  const errors = [...validateHeader(header as unknown as Record<string, string>), ...staged.errors]
  if (header.fyb && header.fye && header.fyb >= header.fye) errors.push('FYB must precede FYE')
  if (!staged.cells.length) errors.push('No mapped cells to import')
  if (errors.length) return { report: null, errors }
  const base: CostReport = { version: 1, header, cells: staged.cells.map((c) => ({ ...c })) }
  return { report: setHeader(base, header), errors: [] }
}

export function makeSidecar(fileName: string, bytes: Uint8Array, text: string, dom: Document, d: Discovery, staged: Staged, form: Form): SourceSidecar {
  return {
    kind: 'xml-mapper', fileName, bytes, text, dom, fingerprint: d.fingerprint, form, binding: staged.binding,
    imported: Object.fromEntries(staged.cells.map((c) => [keyOf(c), c.value])),
  }
}

// ------------------------------------------------------------------ source-shaped export

export interface PatchResult {
  xml: string | null
  patched: { key: string; from: string; to: string }[]
  errors: string[]
}

/** Clone the original DOM and patch ONLY changed mapped input values (Attr.value or direct text/CDATA nodeValue). */
export function patchSourceXml(sc: SourceSidecar, report: CostReport): PatchResult {
  const errors: string[] = []
  const patched: PatchResult['patched'] = []
  const clone = sc.dom.cloneNode(true) as Document
  const current = new Map(report.cells.map((c) => [keyOf(c), c]))
  const bound = new Set(sc.binding.map((b) => b.key))
  for (const c of report.cells) {
    if (c.role !== 'input' || bound.has(keyOf(c))) continue
    const before = sc.imported[keyOf(c)]
    if (before === undefined || !sameValue(c.kind, before, c.value)) errors.push(`${keyOf(c)}: edited cell has no writable target in the source XML (use workspace export)`)
  }
  const writes: (() => void)[] = []
  for (const b of sc.binding) {
    const cell = current.get(b.key)
    const now = cell ? cell.value : null
    if (now !== null && sameValue(b.kind, b.value, now)) continue
    if (now === null) {
      errors.push(`${b.key}: null/deleted values cannot be written to the source XML`)
      continue
    }
    const lexical = toLexical(b.conv, now)
    const owner = resolveLocator(clone, b.locator)
    if (!owner) {
      errors.push(`${b.key}: source node locator no longer resolves`)
      continue
    }
    if (b.locator.attr) {
      const t = b.locator.attr
      const a = t.ns ? owner.getAttributeNodeNS(t.ns, t.local) : Array.from(owner.attributes).find((x) => !x.namespaceURI && x.localName === t.local) ?? null
      if (!a) {
        errors.push(`${b.key}: attribute @${t.local} missing on clone`)
        continue
      }
      if (a.value !== b.original) {
        errors.push(`${b.key}: source attribute does not match the imported value`)
        continue
      }
      writes.push(() => (a.value = lexical))
    } else {
      const texts = directTextNodes(owner)
      const meaningful = texts.filter((t) => (t.nodeValue ?? '').trim() !== '')
      const node = meaningful.length === 1 ? meaningful[0] : texts.length === 1 ? texts[0] : null
      if (!node || hasElementChild(owner)) {
        errors.push(`${b.key}: no single writable text node`)
        continue
      }
      if (node.nodeType === 4 && lexical.includes(']]>')) {
        errors.push(`${b.key}: value cannot be written safely inside CDATA`)
        continue
      }
      const old = node.nodeValue ?? ''
      const lead = /^\s*/.exec(old)![0], trail = /\s*$/.exec(old)![0]
      writes.push(() => (node.nodeValue = old.trim() === '' ? lexical : `${lead}${lexical}${trail}`))
    }
    patched.push({ key: b.key, from: b.original.trim(), to: lexical })
  }
  if (errors.length) return { xml: null, patched, errors }
  for (const w of writes) w()
  return { xml: serializeXml(clone), patched, errors }
}

// ------------------------------------------------------------------ profiles (localStorage)

export const PROFILE_STORAGE_KEY = 'mcrw.xmlMapper.profiles.v1'
export const PROFILE_VERSION = 1

export interface MappingProfile {
  version: 1
  name: string
  fingerprint: string
  form: Form
  group: string
  coordMode: CoordMode
  projectionMode?: ProjectionMode
  selectors: Record<MapRole, Selector | null>
  partMap?: Record<string, string>
  savedAt: string
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function validateProfile(x: unknown): x is MappingProfile {
  if (!x || typeof x !== 'object') return false
  const p = x as MappingProfile
  if (p.version !== PROFILE_VERSION || typeof p.name !== 'string' || !/^xfp1:[0-9a-f]{64}$/.test(p.fingerprint)) return false
  if (p.form !== 'CMS-2552-10' && p.form !== 'CMS-2540-10') return false
  if (typeof p.group !== 'string' || !['auto', 'decimal', 'implied'].includes(p.coordMode)) return false
  if (p.projectionMode !== undefined && !PROJECTION_MODES.includes(p.projectionMode)) return false
  if (!p.selectors || typeof p.selectors !== 'object') return false
  for (const r of ROLES) {
    const s = p.selectors[r]
    if (s !== null && !isSelector(s)) return false
    if (r !== 'part' && s === null) return false
  }
  if (p.partMap !== undefined && (p.partMap === null || typeof p.partMap !== 'object' || !Object.values(p.partMap).every((v) => typeof v === 'string' && PART_RE.test(v)))) return false
  return true
}

/** All valid saved profiles; corrupt entries are dropped. Unavailable storage yields []. */
export function loadProfiles(): MappingProfile[] {
  const st = storage()
  if (!st) return []
  try {
    const raw = JSON.parse(st.getItem(PROFILE_STORAGE_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter(validateProfile) : []
  } catch {
    return []
  }
}

export function profilesFor(fingerprint: string): MappingProfile[] {
  return loadProfiles().filter((p) => p.fingerprint === fingerprint)
}

export function profileFromMapping(name: string, fingerprint: string, m: Mapping): MappingProfile {
  return {
    version: 1, name, fingerprint, form: m.form, group: m.group, coordMode: m.coordMode,
    ...(m.projectionMode ? { projectionMode: m.projectionMode } : {}),
    selectors: { worksheet: m.worksheet, line: m.line, col: m.col, value: m.value, part: m.part },
    ...(m.partMap && Object.keys(m.partMap).length ? { partMap: m.partMap } : {}),
    savedAt: new Date().toISOString(),
  }
}

/** Persist on explicit save (no extracted values, bytes, CCN or header defaults). Returns false when storage is unavailable. */
export function saveProfile(p: MappingProfile): boolean {
  const st = storage()
  if (!st || !validateProfile(p)) return false
  try {
    const all = loadProfiles().filter((x) => !(x.fingerprint === p.fingerprint && x.name === p.name))
    st.setItem(PROFILE_STORAGE_KEY, JSON.stringify([...all, p]))
    return true
  } catch {
    return false
  }
}

export function deleteProfile(fingerprint: string, name: string): boolean {
  const st = storage()
  if (!st) return false
  try {
    st.setItem(PROFILE_STORAGE_KEY, JSON.stringify(loadProfiles().filter((x) => !(x.fingerprint === fingerprint && x.name === name))))
    return true
  } catch {
    return false
  }
}

/** Apply a profile to a document: every selector must exist in the selected group. */
export function mappingFromProfile(p: MappingProfile, d: Discovery): { mapping: Mapping | null; errors: string[] } {
  const g = d.groups.find((x) => x.id === p.group)
  if (!g) return { mapping: null, errors: [`Record group ${p.group} not found in this document`] }
  const errors: string[] = []
  for (const r of ROLES) {
    const s = p.selectors[r]
    if (s && !g.fields.some((f) => selectorId(f.selector) === selectorId(s))) errors.push(`${r} selector ${selectorLabel(s)} not present in ${g.path}`)
  }
  if (errors.length) return { mapping: null, errors }
  return { mapping: { group: p.group, form: p.form, coordMode: p.coordMode, projectionMode: p.projectionMode, ...p.selectors, ...(p.partMap ? { partMap: p.partMap } : {}) }, errors }
}

// ------------------------------------------------------------------ explorer helpers

export interface ElementRow {
  attrs: [string, string][]
  text: string | null
  path: string
}

export function elementRow(el: Element): ElementRow {
  const attrs = Array.from(el.attributes).filter((a) => a.namespaceURI !== XMLNS && !a.name.startsWith('xmlns')).map((a) => [a.name, a.value] as [string, string])
  const t = directTextNodes(el).map((n) => n.nodeValue ?? '').join('').trim()
  const segs: string[] = []
  for (let n: Node | null = el; n && n.nodeType === 1; n = n.parentNode) segs.unshift((n as Element).localName)
  return { attrs, text: t || null, path: `/${segs.join('/')}` }
}
