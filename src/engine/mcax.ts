import { cmsCellDef } from './cmsGrid'
// Audit overlays (urn:hfso:audit:1, .mcax) — docs/MCRX_FORMAT_SPEC.md "Audit adjustment workflow".
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { compareAddress, isValidAddress, keyOf } from './address'
import { lookupCell } from './catalog'
import { normalizeDecimal } from './decimal'
import { NS_AUDIT, validateLexical } from './mcrx'
import { cloneReport, getValue, inputCells, sameValue, setCell } from './report'
import type { Address, AuditBase, AuditChange, AuditOverlay, CostReport, Header } from './types'
import { childElements, FormatError, serializeXml } from './xml'

function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`
  }
  return JSON.stringify(v)
}

/** SHA-256 over sorted-key UTF-8 JSON of full header + input cells (sorted, normalized decimals). */
export function baseDigest(report: CostReport): string {
  const cells = inputCells(report)
    .slice()
    .sort(compareAddress)
    .map((c) => ({
      sheet: c.sheet, part: c.part, line: c.line, col: c.col, kind: c.kind, role: 'input',
      value: c.value !== null && c.kind === 'decimal' ? normalizeDecimal(c.value) : c.value,
    }))
  const obj = { version: 1, header: { ...report.header }, cells }
  return bytesToHex(sha256(new TextEncoder().encode(canonicalJson(obj))))
}

export function sha256Hex(s: string): string {
  return bytesToHex(sha256(new TextEncoder().encode(s)))
}

export function auditBaseOf(h: Header): AuditBase {
  return { ccn: h.ccn, form: h.form, fyb: h.fyb, fye: h.fye, rulePack: h.rulePack }
}

export function newOverlay(base: CostReport): AuditOverlay {
  return { version: 1, base: auditBaseOf(base.header), baseSha256: baseDigest(base), changes: [] }
}

export interface OverlayApplication {
  adjusted: CostReport | null
  conflicts: { index: number; address: string; message: string }[]
  steps: { index: number; address: string; before: string | null; after: string | null; reason: string }[]
}

/** Stage all changes atomically on a clone. Any conflict → adjusted is null and base is untouched. */
export function applyOverlay(base: CostReport, overlay: AuditOverlay): OverlayApplication {
  const conflicts: OverlayApplication['conflicts'] = []
  const steps: OverlayApplication['steps'] = []
  const ob = overlay.base, hb = auditBaseOf(base.header)
  for (const f of ['ccn', 'form', 'fyb', 'fye', 'rulePack'] as const)
    if (ob[f] !== hb[f]) conflicts.push({ index: -1, address: 'Header', message: `Base ${f} "${ob[f]}" ≠ report "${hb[f]}"` })
  const digest = baseDigest(base)
  if (overlay.baseSha256.toLowerCase() !== digest)
    conflicts.push({ index: -1, address: 'Header', message: `Base digest mismatch (overlay ${overlay.baseSha256.slice(0, 12)}…, report ${digest.slice(0, 12)}…)` })
  let r = cloneReport(base)
  overlay.changes.forEach((ch, i) => {
    const key = keyOf(ch.address)
    const def = lookupCell(base.header.form, key)
    const existing = base.cells.find((c) => keyOf(c) === key)
    const cmsDef = !existing ? cmsCellDef(base.header.form, key) : null
    const isInput = (def ?? existing ?? cmsDef)?.role === 'input'
    if (!isInput) {
      conflicts.push({ index: i, address: key, message: 'Target is not a declared input cell' })
      return
    }
    if (!ch.reason.trim()) conflicts.push({ index: i, address: key, message: 'Reason is required' })
    const kind = def?.kind ?? existing?.kind ?? cmsDef!.kind
    if (ch.replacement !== null) {
      const lex = validateLexical(kind, ch.replacement)
      if (lex) conflicts.push({ index: i, address: key, message: `Replacement ${lex}` })
    }
    const cur = getValue(r, key)
    if (!sameValue(kind, cur, ch.expected))
      conflicts.push({ index: i, address: key, message: `Expected "${ch.expected ?? 'nil'}" but baseline is "${cur ?? 'nil'}" (diverged or missing)` })
    steps.push({ index: i, address: key, before: cur, after: ch.replacement, reason: ch.reason })
    r = setCell(r, key, ch.replacement)
  })
  return { adjusted: conflicts.length ? null : r, conflicts, steps }
}

function writeVal(el: Element, v: string | null) {
  if (v === null) el.setAttribute('nil', 'true')
  else el.appendChild(el.ownerDocument.createTextNode(v))
}

export function serializeOverlay(o: AuditOverlay): string {
  const doc = document.implementation.createDocument(NS_AUDIT, 'AuditOverlay', null)
  const root = doc.documentElement
  root.setAttribute('version', '1')
  const b = doc.createElementNS(NS_AUDIT, 'Base')
  for (const f of ['ccn', 'form', 'fyb', 'fye', 'rulePack'] as const) b.setAttribute(f, o.base[f])
  b.setAttribute('baseSha256', o.baseSha256)
  root.appendChild(doc.createTextNode('\n  '))
  root.appendChild(b)
  for (const ch of o.changes) {
    const c = doc.createElementNS(NS_AUDIT, 'Change')
    for (const f of ['sheet', 'part', 'line', 'col'] as const) c.setAttribute(f, ch.address[f])
    c.setAttribute('reason', ch.reason)
    const e = doc.createElementNS(NS_AUDIT, 'Expected')
    writeVal(e, ch.expected)
    const rp = doc.createElementNS(NS_AUDIT, 'Replacement')
    writeVal(rp, ch.replacement)
    c.appendChild(doc.createTextNode('\n    '))
    c.appendChild(e)
    c.appendChild(doc.createTextNode('\n    '))
    c.appendChild(rp)
    c.appendChild(doc.createTextNode('\n  '))
    root.appendChild(doc.createTextNode('\n  '))
    root.appendChild(c)
  }
  root.appendChild(doc.createTextNode('\n'))
  return serializeXml(doc)
}

export function parseOverlayDom(doc: Document): AuditOverlay {
  const root = doc.documentElement
  if (root.namespaceURI !== NS_AUDIT || root.localName !== 'AuditOverlay' || root.getAttribute('version') !== '1')
    throw new FormatError('Root is not {urn:hfso:audit:1}AuditOverlay version 1')
  const errors: string[] = []
  const kids = childElements(root).filter((e) => e.namespaceURI === NS_AUDIT)
  const bases = kids.filter((e) => e.localName === 'Base')
  if (bases.length !== 1) throw new FormatError('Overlay requires exactly one Base')
  const b = bases[0]
  const base: Record<string, string> = {}
  for (const f of ['ccn', 'form', 'fyb', 'fye', 'rulePack', 'baseSha256']) {
    const v = b.getAttribute(f)
    if (!v) errors.push(`Base missing "${f}"`)
    else base[f] = v
  }
  if (base.baseSha256 && !/^[0-9a-fA-F]{64}$/.test(base.baseSha256)) errors.push('baseSha256 must be 64 hex characters')
  const changes: AuditChange[] = []
  kids.filter((e) => e.localName === 'Change').forEach((c, i) => {
    const address: Address = { sheet: c.getAttribute('sheet') ?? '', part: c.getAttribute('part') ?? '', line: c.getAttribute('line') ?? '', col: c.getAttribute('col') ?? '' }
    if (!isValidAddress(address)) errors.push(`Change ${i + 1}: invalid address ${keyOf(address)}`)
    const reason = c.getAttribute('reason') ?? ''
    if (!reason.trim()) errors.push(`Change ${i + 1}: reason must be nonempty`)
    const get = (n: string): string | null | undefined => {
      const el = childElements(c).find((e) => e.namespaceURI === NS_AUDIT && e.localName === n)
      if (!el) {
        errors.push(`Change ${i + 1}: missing ${n}`)
        return undefined
      }
      if (el.getAttribute('nil') === 'true') {
        if ((el.textContent ?? '').trim()) errors.push(`Change ${i + 1}: nil ${n} has text`)
        return null
      }
      return el.textContent ?? ''
    }
    const expected = get('Expected'), replacement = get('Replacement')
    if (expected !== undefined && replacement !== undefined) changes.push({ address, expected, replacement, reason })
  })
  if (errors.length) throw new FormatError(`${errors.length} overlay schema error(s)`, errors)
  return {
    version: 1,
    base: { ccn: base.ccn, form: base.form as AuditBase['form'], fyb: base.fyb, fye: base.fye, rulePack: base.rulePack },
    baseSha256: base.baseSha256.toLowerCase(),
    changes,
  }
}

/** Original vs adjusted comparison across inputs. */
export function diffInputs(a: CostReport, b: CostReport): { key: string; before: string | null; after: string | null }[] {
  const keys = new Set([...a.cells, ...b.cells].map(keyOf))
  const out: { key: string; before: string | null; after: string | null }[] = []
  for (const key of [...keys].sort()) {
    const ca = a.cells.find((c) => keyOf(c) === key), cb = b.cells.find((c) => keyOf(c) === key)
    const kind = (ca ?? cb)!.kind
    if (!sameValue(kind, ca?.value ?? null, cb?.value ?? null)) out.push({ key, before: ca?.value ?? null, after: cb?.value ?? null })
  }
  return out
}
