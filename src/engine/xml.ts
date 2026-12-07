// Safe byte decoding and XML parsing — docs/MCRX_FORMAT_SPEC.md "Identification and ingestion".
import { LIMITS } from './zip'

export class FormatError extends Error {
  constructor(message: string, public details: string[] = []) {
    super(message)
  }
}

/** Decode UTF-8 (optional BOM) or BOM-marked UTF-16LE/BE with fatal decoding; check declaration conflicts. */
export function decodeXmlBytes(bytes: Uint8Array): { text: string; encoding: 'UTF-8' | 'UTF-16LE' | 'UTF-16BE'; bom: boolean } {
  let encoding: 'UTF-8' | 'UTF-16LE' | 'UTF-16BE' = 'UTF-8'
  let offset = 0
  let bom = false
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    offset = 3
    bom = true
  } else if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    encoding = 'UTF-16LE'
    offset = 2
    bom = true
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    encoding = 'UTF-16BE'
    offset = 2
    bom = true
  }
  let text: string
  try {
    text = new TextDecoder(encoding.toLowerCase(), { fatal: true, ignoreBOM: true }).decode(bytes.subarray(offset))
  } catch {
    throw new FormatError(`File is not valid ${encoding}`)
  }
  const decl = /^\s*<\?xml[^?]*?encoding\s*=\s*["']([A-Za-z0-9._-]+)["']/.exec(text)
  if (decl) {
    const declared = decl[1].toUpperCase().replace(/_/g, '-')
    const ok =
      encoding === 'UTF-8' ? declared === 'UTF-8' || declared === 'UTF8' || declared === 'US-ASCII' || declared === 'ASCII' : declared.startsWith('UTF-16')
    if (!ok) throw new FormatError(`XML declaration encoding "${decl[1]}" conflicts with detected ${encoding}`)
  }
  return { text, encoding, bom }
}

export function parseXml(text: string): Document {
  if (/<!DOCTYPE/i.test(text) || /<!ENTITY/i.test(text)) throw new FormatError('DTDs and entity declarations are not accepted')
  let doc: Document
  try {
    doc = new DOMParser().parseFromString(text, 'application/xml')
  } catch (e) {
    throw new FormatError(`XML parser error: ${(e as Error).message}`)
  }
  const err = doc.getElementsByTagName('parsererror')[0]
  if (err) throw new FormatError(`XML parser error: ${(err.textContent ?? '').trim().slice(0, 300)}`)
  if (!doc.documentElement) throw new FormatError('XML has no root element')
  if (depth(doc.documentElement) > LIMITS.xmlDepth) throw new FormatError(`XML nesting exceeds depth ${LIMITS.xmlDepth}`)
  return doc
}

function depth(el: Element): number {
  let max = 0
  const stack: [Element, number][] = [[el, 1]]
  while (stack.length) {
    const [e, d] = stack.pop()!
    if (d > max) max = d
    if (d > LIMITS.xmlDepth) return d
    for (let i = 0; i < e.children.length; i++) stack.push([e.children[i], d + 1])
  }
  return max
}

export function childElements(el: Element): Element[] {
  const out: Element[] = []
  for (let i = 0; i < el.childNodes.length; i++) {
    const n = el.childNodes[i]
    if (n.nodeType === 1) out.push(n as Element)
  }
  return out
}

export function serializeXml(doc: Document): string {
  const body = new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, '')
  return `<?xml version="1.0" encoding="UTF-8"?>\n${body}${body.endsWith('\n') ? '' : '\n'}`
}

export function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s)
}
