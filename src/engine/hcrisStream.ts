// Streaming readers for the public HCRIS hospital release in the browser. The NMRC table is several
// hundred MB, so files are never decoded whole: chunks are inflated (ZIP), prefiltered at the byte level
// and split into lines, and only the rows for the requested report are kept.
//
// ZIP: the central directory is read from the end of the Blob, and only the wanted entries are sliced out
// and inflated with the native DecompressionStream('deflate-raw'). Archives that this fast path cannot
// handle (ZIP64, unusual methods, no DecompressionStream) fall back to a full fflate streaming pass.
import { Unzip, UnzipInflate } from 'fflate'
import { byteLineSplitter, itemCollector, nameCollector, parseHcrisRptLine, type HcrisItem, type HcrisReportData, type HcrisRpt, type LineHandler } from './hcrisEcr'

export type HcrisTable = 'rpt' | 'nmrc' | 'alpha'

/** Either the release ZIP exactly as downloaded from CMS, or its three CSV tables. */
export type HcrisSource = { kind: 'zip'; zip: Blob; name: string } | { kind: 'csv'; files: Partial<Record<HcrisTable, Blob>> }

export const hcrisTableOf = (name: string): HcrisTable | null => {
  const n = name.toUpperCase()
  return n.endsWith('.ZIP') ? null : n.includes('NMRC') ? 'nmrc' : n.includes('ALPHA') ? 'alpha' : n.includes('RPT') ? 'rpt' : null
}

export function missingTables(src: HcrisSource): HcrisTable[] {
  return src.kind === 'zip' ? [] : (['rpt', 'nmrc', 'alpha'] as const).filter((t) => !src.files[t])
}

export type Progress = (table: HcrisTable, bytes: number, total: number) => void
type Handlers = Partial<Record<HcrisTable, LineHandler>>

async function pump(stream: ReadableStream<Uint8Array>, onChunk: (b: Uint8Array) => void) {
  const reader = stream.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    onChunk(value)
  }
}

/** Stream one table through its handler. */
async function scanStream(stream: ReadableStream<Uint8Array>, onLine: LineHandler) {
  const push = byteLineSplitter(onLine)
  await pump(stream, push)
  push(new Uint8Array(0), true)
}

function counted(blob: Blob, onBytes: (n: number) => void): ReadableStream<Uint8Array> {
  return blob.stream().pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctl) {
      onBytes(chunk.length)
      ctl.enqueue(chunk)
    },
  }))
}

// ------------------------------------------------------------------ ZIP central directory

export interface ZipEntry {
  name: string
  method: number
  compressedSize: number
  localOffset: number
}

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8)
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())

/** Central directory entries, or null when the fast path does not apply (ZIP64, malformed). */
export async function zipEntries(zip: Blob): Promise<ZipEntry[] | null> {
  const tailStart = Math.max(0, zip.size - 65557)
  const tail = await bytesOf(zip.slice(tailStart))
  let eocd = -1
  for (let i = tail.length - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) {
    eocd = i
    break
  }
  if (eocd < 0) return null
  const count = u16(tail, eocd + 10), cdSize = u32(tail, eocd + 12), cdOffset = u32(tail, eocd + 16)
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff || cdOffset + cdSize > zip.size) return null
  const cd = await bytesOf(zip.slice(cdOffset, cdOffset + cdSize))
  const out: ZipEntry[] = []
  for (let p = 0, n = 0; n < count; n++) {
    if (p + 46 > cd.length || u32(cd, p) !== 0x02014b50) return null
    const nameLen = u16(cd, p + 28), extraLen = u16(cd, p + 30), commentLen = u16(cd, p + 32)
    const compressedSize = u32(cd, p + 20), localOffset = u32(cd, p + 42)
    if (compressedSize === 0xffffffff || localOffset === 0xffffffff) return null
    out.push({ name: new TextDecoder().decode(cd.subarray(p + 46, p + 46 + nameLen)), method: u16(cd, p + 10), compressedSize, localOffset })
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

async function entryStream(zip: Blob, e: ZipEntry, onBytes: (n: number) => void): Promise<ReadableStream<Uint8Array>> {
  const local = await bytesOf(zip.slice(e.localOffset, e.localOffset + 30))
  if (u32(local, 0) !== 0x04034b50) throw new Error(`${e.name}: bad local header`)
  const start = e.localOffset + 30 + u16(local, 26) + u16(local, 28)
  const raw = counted(zip.slice(start, start + e.compressedSize), onBytes)
  return e.method === 0 ? raw : raw.pipeThrough(new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>)
}

const hasNativeInflate = () => {
  try {
    return typeof DecompressionStream === 'function' && !!new DecompressionStream('deflate-raw')
  } catch {
    return false
  }
}

const missingError = (name: string, tables: HcrisTable[]) =>
  new Error(`${name} has no ${tables.map((t) => t.toUpperCase()).join('/')} table — is this an HCRIS HOSP10 release?`)

async function scanZipFast(src: Extract<HcrisSource, { kind: 'zip' }>, handlers: Handlers, entries: ZipEntry[], progress?: Progress) {
  const wanted = (Object.keys(handlers) as HcrisTable[]).map((t) => [t, entries.find((e) => hcrisTableOf(e.name) === t)] as const)
  const missing = wanted.filter(([, e]) => !e).map(([t]) => t)
  if (missing.length) throw missingError(src.name, missing)
  const total = wanted.reduce((s, [, e]) => s + e!.compressedSize, 0)
  let seen = 0
  for (const [t, e] of wanted) {
    const onBytes = (n: number) => progress?.(t, (seen += n), total)
    await scanStream(await entryStream(src.zip, e!, onBytes), handlers[t]!)
  }
}

async function scanZipFflate(src: Extract<HcrisSource, { kind: 'zip' }>, handlers: Handlers, progress?: Progress) {
  const found = new Set<HcrisTable>()
  let failure: Error | null = null
  let seen = 0
  const uz = new Unzip((file) => {
    const t = hcrisTableOf(file.name)
    if (!t || !handlers[t]) return
    found.add(t)
    const push = byteLineSplitter(handlers[t]!)
    file.ondata = (err, data, final) => {
      if (err) failure = err
      else {
        push(data, final)
        progress?.(t, seen, src.zip.size)
      }
    }
    file.start()
  })
  uz.register(UnzipInflate)
  await pump(src.zip.stream(), (b) => {
    seen += b.length
    uz.push(b)
    if (failure) throw failure
  })
  uz.push(new Uint8Array(0), true)
  if (failure) throw failure
  const missing = (Object.keys(handlers) as HcrisTable[]).filter((t) => !found.has(t))
  if (missing.length) throw missingError(src.name, missing)
}

/** Stream each wanted table through its line handler. */
async function scan(src: HcrisSource, handlers: Handlers, progress?: Progress, opts: { native?: boolean } = {}) {
  if (src.kind === 'csv') {
    for (const t of Object.keys(handlers) as HcrisTable[]) {
      const blob = src.files[t]
      if (!blob) throw new Error(`Missing HCRIS ${t.toUpperCase()} table`)
      let seen = 0
      const onBytes = (n: number) => progress?.(t, (seen += n), blob.size)
      await scanStream(counted(blob, onBytes), handlers[t]!)
    }
    return
  }
  const entries = (opts.native ?? hasNativeInflate()) ? await zipEntries(src.zip) : null
  const fast = entries?.every((e) => e.method === 0 || e.method === 8)
  return fast ? scanZipFast(src, handlers, entries!, progress) : scanZipFflate(src, handlers, progress)
}

export interface HcrisCatalog {
  reports: HcrisRpt[]
  /** RPT_REC_NUM → provider name (S-2 Part I line 3), when ALPHA was scanned. */
  names: Map<string, string>
}

export interface ScanOptions {
  progress?: Progress
  /** Force (true) or forbid (false) the native DecompressionStream ZIP path; default: when available. */
  native?: boolean
}

/** Pass 1: list the release's reports, with provider names from ALPHA. */
export async function readHcrisCatalog(src: HcrisSource, opts: ScanOptions = {}): Promise<HcrisCatalog> {
  const reports: HcrisRpt[] = []
  const names = new Map<string, string>()
  const handlers: Handlers = {
    rpt: (l) => {
      const r = parseHcrisRptLine(l)
      if (r) reports.push(r)
    },
  }
  if (src.kind === 'zip' || src.files.alpha) handlers.alpha = nameCollector(names)
  await scan(src, handlers, opts.progress, opts)
  return { reports, names }
}

/** Pass 2: pull every NMRC and ALPHA row of one report. */
export async function readHcrisReport(src: HcrisSource, rpt: HcrisRpt, opts: ScanOptions = {}): Promise<HcrisReportData> {
  const nmrc: HcrisItem[] = [], alpha: HcrisItem[] = []
  await scan(src, { nmrc: itemCollector(rpt.recNum, nmrc), alpha: itemCollector(rpt.recNum, alpha) }, opts.progress, opts)
  if (!nmrc.length && !alpha.length) throw new Error(`No NMRC/ALPHA rows for report ${rpt.recNum}`)
  return { rpt, nmrc, alpha }
}
