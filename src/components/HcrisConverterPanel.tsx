import { useMemo, useRef, useState } from 'react'
import { HCRIS_ECR_SPEC_DATE, HCRIS_STATUS, HCRIS_UTILIZATION, hcrisToEcr, type HcrisRpt } from '../engine/hcrisEcr'
import { hcrisTableOf, missingTables, readHcrisCatalog, readHcrisReport, type HcrisCatalog, type HcrisSource, type HcrisTable } from '../engine/hcrisStream'
import { useWs } from '../state/workspace'
import { Badge, Button, cx, download, DropZone, Panel } from './ui'

const HCRIS_URL = 'https://www.cms.gov/data-research/statistics-trends-and-reports/cost-reports/cost-reports-fiscal-year'
const MB = (n: number) => `${(n / 1048576).toFixed(0)} MB`

/** True for files that belong to a public HCRIS hospital release (ZIP or one of its three CSV tables). */
export const isHcrisFile = (name: string) => /^HOSP10.*\.zip$/i.test(name) || (/\.csv$/i.test(name) && /(_|\b)(RPT|NMRC|ALPHA)(_|\b|\.)/i.test(name))

export function sourceFromFiles(files: File[], prev: HcrisSource | null): HcrisSource | null {
  const zip = files.find((f) => /\.zip$/i.test(f.name))
  if (zip) return { kind: 'zip', zip, name: zip.name }
  const next: Partial<Record<HcrisTable, Blob>> = prev?.kind === 'csv' ? { ...prev.files } : {}
  let any = false
  for (const f of files) {
    const t = hcrisTableOf(f.name)
    if (t) (next[t] = f), (any = true)
  }
  return any ? { kind: 'csv', files: next } : prev
}

/**
 * Upload the public CMS HCRIS hospital release (HOSP10FYyyyy.ZIP, or its RPT / NMRC / ALPHA CSVs),
 * pick any filed report, and rebuild it as a CMS ECR file that opens through the full ECR import.
 */
export function HcrisConverterPanel({ source, onSource }: { source: HcrisSource | null; onSource: (s: HcrisSource | null) => void }) {
  const ws = useWs()
  const input = useRef<HTMLInputElement>(null)
  const [catalog, setCatalog] = useState<HcrisCatalog | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string>('')
  const [loadedFor, setLoadedFor] = useState<HcrisSource | null>(null)

  const missing = source ? missingTables(source) : []
  const ready = !!source && missing.length === 0

  const tick = (_t: HcrisTable, bytes: number, total: number) => setProgress(total ? Math.min(1, bytes / total) : 0)

  const scanCatalog = async () => {
    if (!source) return
    setBusy('Reading report list…'), setError(null), setProgress(0)
    try {
      const c = await readHcrisCatalog(source, { progress: tick })
      setCatalog(c), setLoadedFor(source), setSelected('')
      if (!c.reports.length) setError('No reports found in the RPT table.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const matches = useMemo(() => {
    if (!catalog) return []
    const q = query.trim().toUpperCase()
    const rows = catalog.reports.filter((r) => !q || r.ccn.includes(q) || r.recNum.includes(q) || (catalog.names.get(r.recNum) ?? '').toUpperCase().includes(q))
    return rows.sort((a, b) => (catalog.names.get(a.recNum) ?? a.ccn).localeCompare(catalog.names.get(b.recNum) ?? b.ccn) || b.fye.localeCompare(a.fye))
  }, [catalog, query])

  const convert = async (rpt: HcrisRpt, mode: 'open' | 'download') => {
    if (!source) return
    setBusy(`Extracting report ${rpt.recNum}…`), setError(null), setProgress(0)
    try {
      const data = await readHcrisReport(source, rpt, { progress: tick })
      const ecr = hcrisToEcr(data)
      const bytes = new TextEncoder().encode(ecr.text)
      if (mode === 'download') download(ecr.name, ecr.text, 'text/plain')
      else ws.openBytes(ecr.name, bytes)
      ws.toast(ecr.warnings.length ? 'warn' : 'ok', `${ecr.name}: ${ecr.type2} Type 2 + ${ecr.type3} Type 3 records${ecr.warnings.length ? `, ${ecr.warnings.length} warning(s)` : ''}`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const stale = catalog && loadedFor !== source
  const pick = matches.find((r) => r.recNum === selected)
  return (
    <Panel title="HCRIS → ECR converter (public CMS cost report data)">
      <div className="grid gap-3 text-xs lg:grid-cols-[minmax(260px,1fr)_2fr]">
        <DropZone onFiles={(files) => onSource(sourceFromFiles(files, source))} className="flex flex-col items-center justify-center gap-2 p-4 text-center">
          <div className="font-semibold text-slate-700">Drop the HCRIS hospital release here</div>
          <div className="text-[11px] text-slate-500">
            <span className="mono">HOSP10FYyyyy.ZIP</span> exactly as downloaded from{' '}
            <a className="text-sky-700 hover:underline" href={HCRIS_URL} target="_blank" rel="noreferrer">CMS Cost Reports by Fiscal Year</a>{' '}
            (<span className="mono">HOSPITAL-2010</span>), or its three CSVs
            (<span className="mono">*_rpt</span>, <span className="mono">*_nmrc</span>, <span className="mono">*_alpha</span>). Files are streamed locally — nothing is uploaded.
          </div>
          <Button onClick={() => input.current?.click()}>Choose ZIP or CSVs…</Button>
          <input ref={input} type="file" multiple accept=".zip,.ZIP,.csv,.CSV" className="hidden" onChange={(e) => {
            onSource(sourceFromFiles(Array.from(e.target.files ?? []), source))
            e.target.value = ''
          }} />
          {source && (
            <div className="flex flex-wrap justify-center gap-1">
              {source.kind === 'zip'
                ? <Badge tone="sky">{source.name} · {MB(source.zip.size)}</Badge>
                : (['rpt', 'nmrc', 'alpha'] as const).map((t) => <Badge key={t} tone={source.files[t] ? 'green' : 'amber'}>{source.files[t] ? '✓' : '…'} {t.toUpperCase()}</Badge>)}
            </div>
          )}
          {source && missing.length > 0 && <div className="text-[11px] text-amber-800">Still needed: {missing.map((t) => t.toUpperCase()).join(', ')}</div>}
          <Button variant="primary" disabled={!ready || !!busy} onClick={scanCatalog}>{catalog && !stale ? 'Re-read report list' : 'Read report list'}</Button>
        </DropZone>

        <div className="space-y-2">
          {busy && (
            <div>
              <div className="mb-1 text-slate-600">{busy}</div>
              <div className="h-1.5 overflow-hidden rounded bg-slate-100"><div className="h-full bg-sky-600 transition-all" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
            </div>
          )}
          {error && <div className="rounded border border-red-200 bg-red-50 p-2 text-red-800">{error}</div>}
          {!catalog && !busy && (
            <p className="text-slate-500">
              CMS publishes every filed hospital cost report (CMS-2552-10) as HCRIS tables keyed by <span className="mono">RPT_REC_NUM</span>. The converter reverses that: it
              rebuilds a report's Type 2 labels and Type 3 data records as a fixed-width ECR file and opens it in the ECR preview for import into Worksheets.
              HCRIS omits the vendor/software header fields and the Type 4 integrity trailer, so the file is an analytical reconstruction, not a filing.
            </p>
          )}
          {catalog && (
            <>
              <div className="flex items-center gap-2">
                <input className="w-full rounded border border-slate-300 px-2 py-1" placeholder={`Search ${catalog.reports.length.toLocaleString()} reports by hospital name, CCN or RPT_REC_NUM…`}
                  value={query} onChange={(e) => setQuery(e.target.value)} />
                {stale && <Badge tone="amber">files changed — re-read</Badge>}
              </div>
              <div className="scroll-thin max-h-64 overflow-auto rounded border border-slate-200">
                <table className="w-full">
                  <thead className="sticky top-0 bg-slate-50 text-left text-[10px] uppercase tracking-wider text-slate-500">
                    <tr><th className="px-2 py-1">Hospital</th><th className="px-2 py-1">CCN</th><th className="px-2 py-1">Fiscal period</th><th className="px-2 py-1">Status</th><th className="px-2 py-1">Util.</th><th className="px-2 py-1">RPT_REC_NUM</th></tr>
                  </thead>
                  <tbody>
                    {matches.slice(0, 200).map((r) => (
                      <tr key={r.recNum} onClick={() => setSelected(r.recNum)} onDoubleClick={() => convert(r, 'open')}
                        className={cx('cursor-pointer border-t border-slate-100', selected === r.recNum ? 'bg-sky-50' : 'hover:bg-slate-50')}>
                        <td className="px-2 py-0.5">{catalog.names.get(r.recNum) ?? <span className="text-slate-400">—</span>}</td>
                        <td className="mono px-2 py-0.5">{r.ccn}</td>
                        <td className="mono px-2 py-0.5">{r.fyb} – {r.fye}</td>
                        <td className="px-2 py-0.5">{HCRIS_STATUS[r.status] ?? r.status}</td>
                        <td className="px-2 py-0.5">{HCRIS_UTILIZATION[r.utilization] ?? r.utilization}</td>
                        <td className="mono px-2 py-0.5">{r.recNum}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {matches.length > 200 && <div className="px-2 py-1 text-[11px] text-slate-500">Showing 200 of {matches.length.toLocaleString()} — refine the search.</div>}
                {matches.length === 0 && <div className="px-2 py-1 text-[11px] text-slate-500">No matching reports.</div>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" disabled={!pick || !!busy || !!stale} onClick={() => pick && convert(pick, 'open')}>Convert &amp; preview ECR</Button>
                <Button disabled={!pick || !!busy || !!stale} onClick={() => pick && convert(pick, 'download')}>Download .ecr</Button>
                <span className="text-[11px] text-slate-500">Double-click a row to convert. Rebuilt Type 1 header uses specification {HCRIS_ECR_SPEC_DATE}; non-CMS-2552-10 releases are not supported.</span>
              </div>
            </>
          )}
        </div>
      </div>
    </Panel>
  )
}
