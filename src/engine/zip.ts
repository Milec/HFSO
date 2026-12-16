// Bounded client-side ZIP reader — docs/MCRX_FORMAT_SPEC.md "Identification and ingestion".
import { inflateSync, zipSync } from 'fflate'

export const LIMITS = {
  uploadBytes: 20 * 1024 * 1024,
  expandedBytes: 40 * 1024 * 1024,
  entries: 64,
  xmlDepth: 64,
}

export class ZipError extends Error {}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function isZip(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false
  const sig = (bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24)) >>> 0
  return sig === 0x04034b50 || sig === 0x06054b50
}

const XML_EXT = /\.(xml|mcrx|mcax)$/i
const ARCHIVE_EXT = /\.(zip|jar|7z|gz|tgz|rar)$/i

export interface ZipExtract {
  name: string
  data: Uint8Array
  notices: string[]
}

interface Entry { name: string; method: number; crc: number; comp: number; size: number; local: number }

function directory(bytes: Uint8Array, include: (name: string) => boolean) {
  if (bytes.length > LIMITS.uploadBytes) throw new ZipError('Upload exceeds the 20 MiB limit')
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new ZipError('ZIP end-of-central-directory record not found')
  const total = dv.getUint16(eocd + 10, true)
  const cdSize = dv.getUint32(eocd + 12, true)
  const cdOffset = dv.getUint32(eocd + 16, true)
  if (total === 0xffff || cdOffset === 0xffffffff) throw new ZipError('ZIP64 archives are not supported')
  if (total > LIMITS.entries) throw new ZipError(`ZIP has ${total} entries; the limit is ${LIMITS.entries}`)
  if (cdOffset + cdSize > bytes.length) throw new ZipError('ZIP central directory is truncated')
  const notices: string[] = []
  const candidates: Entry[] = []
  let declared = 0
  let p = cdOffset
  for (let i = 0; i < total; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new ZipError('Malformed ZIP central directory')
    const flags = dv.getUint16(p + 8, true)
    const method = dv.getUint16(p + 10, true)
    const crc = dv.getUint32(p + 16, true)
    const comp = dv.getUint32(p + 20, true)
    const size = dv.getUint32(p + 24, true)
    const nLen = dv.getUint16(p + 28, true)
    const eLen = dv.getUint16(p + 30, true)
    const cLen = dv.getUint16(p + 32, true)
    const local = dv.getUint32(p + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nLen))
    p += 46 + nLen + eLen + cLen
    if (name.endsWith('/')) continue
    if (name.startsWith('/') || name.includes('\\') || /^[a-zA-Z]:/.test(name) || name.split('/').includes('..'))
      throw new ZipError(`Rejected path traversal entry "${name}"`)
    if (flags & 1) throw new ZipError(`Encrypted entry "${name}" is not supported`)
    if (ARCHIVE_EXT.test(name)) throw new ZipError(`Nested archive "${name}" is not supported`)
    declared += size
    if (declared > LIMITS.expandedBytes) throw new ZipError('Expanded ZIP contents exceed the 40 MiB limit')
    if (!include(name)) {
      notices.push(`Ignored non-XML entry "${name}"`)
      continue
    }
    candidates.push({ name, method, crc, comp, size, local })
  }
  return { candidates, notices }
}

/** Extract exactly one XML candidate from a ZIP, verifying CRC and enforcing bounds. */
export function extractSingleXml(bytes: Uint8Array): ZipExtract {
  const { candidates, notices } = directory(bytes, name => XML_EXT.test(name))
  if (candidates.length === 0) throw new ZipError('ZIP contains no XML candidate (.xml, .mcrx or .mcax)')
  if (candidates.length > 1) throw new ZipError(`Ambiguous ZIP: ${candidates.length} XML candidates (${candidates.map((c) => c.name).join(', ')})`)
  const e = candidates[0]
  return { name: e.name, data: readEntry(bytes, e), notices }
}

/** Read only the selected workbook parts. No macros or embedded media are loaded. */
export function readZipParts(bytes: Uint8Array, include: (name: string) => boolean) {
  const { candidates } = directory(bytes, include)
  const parts = new Map<string, Uint8Array>()
  for (const e of candidates) {
    if (parts.has(e.name)) throw new ZipError('Duplicate ZIP entry')
    parts.set(e.name, readEntry(bytes, e))
  }
  return parts
}

function readEntry(bytes: Uint8Array, e: Entry) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (e.method !== 0 && e.method !== 8) throw new ZipError(`Unsupported compression method ${e.method}`)
  if (dv.getUint32(e.local, true) !== 0x04034b50) throw new ZipError('Malformed ZIP local header')
  const start = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true)
  const raw = bytes.subarray(start, start + e.comp)
  if (raw.length !== e.comp) throw new ZipError('ZIP entry data is truncated')
  let data: Uint8Array
  if (e.method === 0) data = raw.slice()
  else {
    try {
      data = inflateSync(raw, { out: new Uint8Array(e.size) })
    } catch {
      throw new ZipError('Deflate stream is corrupt or exceeds its declared size')
    }
  }
  if (data.length !== e.size) throw new ZipError('ZIP entry size mismatch')
  if (crc32(data) !== e.crc) throw new ZipError(`CRC mismatch for "${e.name}"`)
  if (isZip(data)) throw new ZipError('Nested archive content is not supported')
  return data
}

export function zipSingle(name: string, data: Uint8Array): Uint8Array {
  return zipSync({ [name]: [data, { level: 6 }] })
}
