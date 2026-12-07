import { useMemo, useState, type ReactNode } from 'react'
import { detectDrift, withDerived } from '../engine/calc'
import { importHcris, inspectEcr, parsePortableCsv, hcrisReports } from '../engine/fallback'
import { baseDigest } from '../engine/mcax'
import { serializeReport, suggestFileName } from '../engine/mcrx'
import { cloneReport, setHeader } from '../engine/report'
import { FORMS, type Form, type Header } from '../engine/types'
import { SAMPLES } from '../data/samples'
import { useWs } from '../state/workspace'
import { exportEdits, exportMcrx, exportOriginal, exportPortable } from './exports'
import { Badge, Button, cx, download, DropZone, Empty, FilePick, Panel, Tabs, Td, Th, readFile } from './ui'

export function WorkbenchView() {
  const ws = useWs()
  const { doc, calc, inspection } = ws
  const [tab, setTab] = useState<'meta' | 'xml' | 'drift' | 'fallback'>('meta')

  const onFiles = async (files: File[]) => {
    for (const f of files) ws.openBytes(f.name, await readFile(f))
  }

  return (
    <div className="scroll-thin h-full overflow-auto p-4">
      <div className="mx-auto max-w-[1400px] space-y-3">
        <div className="grid gap-3 lg:grid-cols-[1fr_1fr]">
          <DropZone onFiles={onFiles} className="flex flex-col items-center justify-center gap-2 p-5 text-center">
            <div className="text-sm font-semibold text-slate-700">Drag &amp; drop .mcrx · .mcax · .xml · .zip</div>
            <div className="text-[11px] text-slate-500">ZIP detected by signature (one XML entry, CRC-verified, 20 MiB / 40 MiB / 64 entries / depth 64 limits). UTF-8 or BOM-marked UTF-16. DTDs rejected.</div>
            <FilePick accept=".mcrx,.mcax,.xml,.zip" onFile={(f) => onFiles([f])} variant="primary">
              Choose file…
            </FilePick>
          </DropZone>
          <Panel title="Bundled samples (docs/samples)">
            <div className="grid grid-cols-2 gap-2">
              {SAMPLES.map((s) => (
                <div key={s.id} className="rounded border border-slate-200 p-2">
                  <div className="text-xs font-semibold text-ink-800">{s.label}</div>
                  <div className="mono truncate text-[10px] text-slate-500">{s.name}</div>
                  <div className="mt-1.5 flex gap-1">
                    {s.kind === 'mcrx' ? (
                      <Button variant="primary" onClick={() => ws.openSample(s.id)}>
                        Open
                      </Button>
                    ) : (
                      <Button onClick={() => ws.setView('auditor')} disabled={!doc}>
                        Use in AAI/PS&amp;R
                      </Button>
                    )}
                    <Button variant="ghost" onClick={() => download(s.name, s.text, 'text/plain')}>
                      Download
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        {inspection && (
          <Panel title={`Unsupported format inspection — ${inspection.name}`} actions={<><Button onClick={() => download(inspection.name, inspection.bytes)}>Download original bytes</Button><Button variant="ghost" onClick={() => ws.setInspection(null)}>Close</Button></>}>
            <div className="mb-2 rounded border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs text-amber-900">{inspection.reason}</div>
            <XmlViewer text={inspection.text} />
          </Panel>
        )}

        {!doc ? (
          <Empty>Open a sample or drop a file to inspect metadata, raw XML and drift.</Empty>
        ) : (
          <>
            <Tabs
              value={tab}
              onChange={setTab}
              tabs={[
                { id: 'meta', label: 'Metadata & Export' },
                { id: 'xml', label: 'Raw XML Inspector' },
                { id: 'drift', label: `Drift detection (${detectDrift(doc.report, calc!).length})` },
                { id: 'fallback', label: 'CSV · HCRIS · ECR fallback' },
              ]}
            />
            {tab === 'meta' && <MetaPanel />}
            {tab === 'xml' && <XmlPanel />}
            {tab === 'drift' && <DriftPanel />}
            {tab === 'fallback' && <FallbackPanel />}
          </>
        )}
        {!doc && <FallbackPanel />}
      </div>
    </div>
  )
}

function MetaPanel() {
  const ws = useWs()
  const doc = ws.doc!
  const h = doc.report.header
  const digest = useMemo(() => baseDigest(doc.report), [doc.report])
  const fields: [keyof Header, string][] = [
    ['providerName', 'Provider name'], ['ccn', 'CCN'], ['form', 'Form'], ['fyb', 'FYB'], ['fye', 'FYE'], ['mac', 'MAC'], ['state', 'State'],
    ['status', 'Status'], ['vendor', 'Vendor'], ['vendorVersion', 'Vendor version'], ['rulePack', 'Rule pack'],
  ]
  const snapshot = () => {
    if (!confirm('Create an immutable F0 filing snapshot from the current workspace? The A0 working copy remains open.')) return
    const r = setHeader(withDerived(cloneReport(doc.report), ws.calc!), { status: 'F0' })
    ws.openReport(suggestFileName(r.header, '000001'), r, ['F0 filing snapshot'])
    ws.toast('ok', 'F0 filing snapshot created (read-only).')
  }
  const cloneA0 = () => {
    const r = setHeader(cloneReport(doc.report), { status: 'A0' })
    ws.openReport(suggestFileName(r.header), r, ['Cloned from F0 snapshot'])
  }
  return (
    <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr]">
      <Panel title="Header (authoritative)">
        <table className="w-full text-xs">
          <tbody>
            {fields.map(([f, label]) => (
              <tr key={f}>
                <td className="w-40 py-0.5 text-slate-500">{label}</td>
                <td className="mono py-0.5">{String(h[f])}</td>
              </tr>
            ))}
            <tr>
              <td className="py-0.5 text-slate-500">File name</td>
              <td className="mono py-0.5">
                {doc.fileName} {doc.fileName.toLowerCase() !== suggestFileName(h).toLowerCase() && <span className="text-slate-400">(suggested {suggestFileName(h)})</span>}
              </td>
            </tr>
            <tr>
              <td className="py-0.5 text-slate-500">Base SHA-256 (inputs)</td>
              <td className="mono py-0.5 text-[10px] break-all">{digest}</td>
            </tr>
            <tr>
              <td className="py-0.5 text-slate-500">Container</td>
              <td className="py-0.5">{doc.original.zipped ? 'ZIP-wrapped XML' : doc.original.dom ? 'Plain XML' : 'Generated in workspace'} · {doc.report.cells.length} cells · {doc.original.unknownCells.length} uninterpreted</td>
            </tr>
          </tbody>
        </table>
        {(doc.original.notices.length > 0 || doc.original.issues.length > 0) && (
          <ul className="mt-2 space-y-0.5 text-[11px]">
            {doc.original.notices.map((n, i) => (
              <li key={`n${i}`} className="text-slate-600">ℹ {n}</li>
            ))}
            {doc.original.issues.map((n, i) => (
              <li key={`i${i}`} className={n.level === 'warning' ? 'text-amber-700' : 'text-slate-600'}>
                {n.level === 'warning' ? '⚠' : 'ℹ'} {n.message}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Export">
        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap gap-1.5">
            <Button variant="primary" onClick={() => exportMcrx(doc, ws.calc!)}>Export workspace .mcrx</Button>
            <Button onClick={() => exportMcrx(doc, ws.calc!, true)}>Export as ZIP</Button>
            <Button onClick={() => exportOriginal(doc)} disabled={!doc.original.bytes.length}>Original bytes</Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button onClick={() => exportPortable(doc, ws.calc!)}>Portable CSV</Button>
            <Button onClick={() => exportEdits(doc, ws.findings, 'csv')}>Edit report CSV</Button>
            <Button onClick={() => exportEdits(doc, ws.findings, 'json')}>Edit report JSON</Button>
          </div>
          <p className="text-[11px] text-slate-500">
            Workspace export clones the imported DOM, patches header and cells by address, refreshes known derived cells from recalculation and retains unknown nodes, comments and extensions. Status is retained.
          </p>
          <div className="border-t border-slate-200 pt-2">
            {h.status === 'A0' ? (
              <Button variant="accent" onClick={snapshot}>Create F0 filing snapshot…</Button>
            ) : (
              <Button variant="accent" onClick={cloneA0}>Clone to A0 for editing</Button>
            )}
          </div>
        </div>
      </Panel>
    </div>
  )
}

function XmlPanel() {
  const ws = useWs()
  const doc = ws.doc!
  const [which, setWhich] = useState<'original' | 'export'>('original')
  const exportText = useMemo(() => serializeReport(withDerived(doc.report, ws.calc!), doc.original.dom), [doc, ws.calc])
  const text = which === 'original' && doc.original.text ? doc.original.text : exportText
  return (
    <Panel
      title="Raw XML"
      actions={
        <div className="flex gap-1">
          <Button variant={which === 'original' ? 'primary' : 'default'} onClick={() => setWhich('original')} disabled={!doc.original.text}>Original</Button>
          <Button variant={which === 'export' ? 'primary' : 'default'} onClick={() => setWhich('export')}>Workspace export preview</Button>
        </div>
      }
    >
      <XmlViewer text={text} />
    </Panel>
  )
}

export function XmlViewer({ text }: { text: string }) {
  const [q, setQ] = useState('')
  const lines = useMemo(() => text.split('\n'), [text])
  const hits = q ? lines.reduce((n, l) => n + (l.toLowerCase().includes(q.toLowerCase()) ? 1 : 0), 0) : 0
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <input className="w-80 rounded border border-slate-300 px-2 py-1 text-xs" placeholder="Search XML (e.g. line=&quot;015.00&quot;, Worksheet, CA-DEMO)" value={q} onChange={(e) => setQ(e.target.value)} />
        {q && <span className="text-[11px] text-slate-500">{hits} matching line(s)</span>}
      </div>
      {/* Imported markup is rendered as escaped text only — never injected as HTML. */}
      <pre className="scroll-thin mono max-h-[60vh] overflow-auto rounded border border-slate-200 bg-slate-950 p-2 text-[11px] leading-5 text-slate-200">
        {lines.map((l, i) => {
          const match = q && l.toLowerCase().includes(q.toLowerCase())
          if (q && !match) return null
          return (
            <div key={i} className={cx('flex', match && 'bg-slate-800')}>
              <span className="mr-3 w-10 shrink-0 text-right text-slate-600 select-none">{i + 1}</span>
              <span className="whitespace-pre">{match ? highlight(l, q) : l}</span>
            </div>
          )
        })}
      </pre>
    </div>
  )
}

function highlight(line: string, q: string) {
  const out: ReactNode[] = []
  const lower = line.toLowerCase(), ql = q.toLowerCase()
  let i = 0
  let n = 0
  while (i < line.length) {
    const j = lower.indexOf(ql, i)
    if (j < 0) {
      out.push(line.slice(i))
      break
    }
    out.push(line.slice(i, j))
    out.push(<mark key={n++} className="hit">{line.slice(j, j + q.length)}</mark>)
    i = j + q.length
  }
  return out
}

function DriftPanel() {
  const ws = useWs()
  const doc = ws.doc!
  const importedDrift = useMemo(() => detectDrift(doc.original.report, ws.calc!), [doc, ws.calc])
  const current = useMemo(() => detectDrift(doc.report, ws.calc!), [doc, ws.calc])
  return (
    <Panel title="Imported derived snapshots vs recalculation" dense>
      <div className="px-3 py-2 text-[11px] text-slate-500">
        Imported derived values are snapshots. The engine recalculates the full chain; any difference is flagged here and known derived cells are updated on workspace export.
        {importedDrift.length === 0 && current.length === 0 && <span className="ml-1 font-semibold text-emerald-700">✓ All {doc.report.cells.filter((c) => c.role === 'derived').length} derived snapshots agree with recalculation.</span>}
      </div>
      {current.length > 0 && (
        <table className="w-full text-xs">
          <thead>
            <tr>
              <Th>Cell</Th>
              <Th right>Snapshot in file</Th>
              <Th right>Recalculated</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {current.map((d) => (
              <tr key={d.key}>
                <Td>{d.label}</Td>
                <Td right>{d.imported ?? 'nil'}</Td>
                <Td right>{d.computed ?? 'null'}</Td>
                <Td>
                  <button className="text-sky-700 hover:underline" onClick={() => ws.jumpTo(d.key)}>
                    jump
                  </button>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  )
}

function FallbackPanel() {
  const ws = useWs()
  const doc = ws.doc
  const [form, setForm] = useState<Form>(doc?.report.header.form ?? 'CMS-2552-10')
  const [errors, setErrors] = useState<string[]>([])
  const [ecr, setEcr] = useState<ReturnType<typeof inspectEcr> | null>(null)
  const [hcris, setHcris] = useState<{ rpt: string; nmrc: string; alpha: string }>({ rpt: '', nmrc: '', alpha: '' })
  const [rec, setRec] = useState('')
  const meta: Header = doc
    ? { ...doc.report.header, form }
    : { ccn: '100001', form, fyb: '2025-01-01', fye: '2025-12-31', mac: '01112', vendor: 'HFSO portable CSV', vendorVersion: '1.0', status: 'A0', providerName: 'Imported provider', state: 'CA', rulePack: 'v2025.1' }
  const reports = hcris.rpt ? hcrisReports(hcris.rpt) : []
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <Panel title="Portable CSV (sheet,part,line,col,kind,role,value)">
        <div className="space-y-2 text-xs">
          <p className="text-slate-500">Metadata comes from the active report header{doc ? ` (${doc.report.header.ccn})` : ' defaults'} with the selected form. Batch validation precedes any change.</p>
          <select className="rounded border border-slate-300 px-2 py-1" value={form} onChange={(e) => setForm(e.target.value as Form)}>
            {FORMS.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          <div>
            <FilePick accept=".csv" onFile={async (f) => {
              const res = parsePortableCsv(new TextDecoder().decode(await readFile(f)), meta)
              setErrors(res.errors)
              if (res.report) ws.openReport(f.name.replace(/\.csv$/i, '.mcrx'), res.report, ['Imported from portable CSV'])
            }}>
              Import portable CSV…
            </FilePick>
          </div>
          {errors.length > 0 && <ul className="max-h-40 overflow-auto text-[11px] text-red-700">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
        </div>
      </Panel>
      <Panel title="HCRIS public extract (RPT / NMRC / ALPHA)">
        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap gap-1">
            {(['rpt', 'nmrc', 'alpha'] as const).map((p) => (
              <FilePick key={p} accept=".csv,.CSV" onFile={async (f) => {
                const t = new TextDecoder().decode(await readFile(f))
                setHcris((h) => ({ ...h, [p]: t }))
              }}>
                {hcris[p] ? '✓ ' : ''}
                {p.toUpperCase()}
              </FilePick>
            ))}
          </div>
          <HcrisLoaders onLoad={setHcris} />
          {reports.length > 0 && (
            <select className="w-full rounded border border-slate-300 px-2 py-1" value={rec} onChange={(e) => setRec(e.target.value)}>
              <option value="">Select RPT_REC_NUM…</option>
              {reports.map((r) => (
                <option key={r.recNum} value={r.recNum}>
                  {r.recNum} · {r.provider} · {r.fyb}–{r.fye} · status {r.status}
                </option>
              ))}
            </select>
          )}
          <Button
            disabled={!rec}
            onClick={() => {
              const imp = importHcris(hcris.rpt, hcris.nmrc, hcris.alpha, rec)
              if (imp.ambiguous) return ws.toast('error', 'Ambiguous: multiple RPT rows share this record number.')
              const r = imp.report!
              const header: Header = { ...meta, form: 'CMS-2552-10', ccn: r.provider.padStart(6, '0'), fyb: r.fyb, fye: r.fye, vendor: 'HCRIS public extract', vendorVersion: rec }
              ws.openReport(suggestFileName(header), { version: 1, header, cells: imp.cells }, [`HCRIS analytical import, report ${rec}`, ...imp.unknownCodes.map((c) => `Unknown WKSHT_CD ${c}`), ...imp.duplicates.map((d) => `Duplicate ${d}`)])
              ws.toast(imp.unknownCodes.length ? 'warn' : 'ok', `HCRIS ${rec}: ${imp.cells.length} cells, ${imp.unknownCodes.length} unknown worksheet code(s).`)
            }}
          >
            Import selected report
          </Button>
          <p className="text-[11px] text-slate-500">Implied two decimals on line/column codes; versioned CMS-2552-10 demo dictionary. Public releases are analytical imports.</p>
        </div>
      </Panel>
      <Panel title="CMS ECR (fixed-width) — raw inspection">
        <div className="space-y-2 text-xs">
          <FilePick accept=".ecr,.txt,.ECR" onFile={async (f) => setEcr(inspectEcr(new TextDecoder().decode(await readFile(f))))}>
            Inspect ECR file…
          </FilePick>
          {ecr && (
            <>
              <div className="rounded border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900">{ecr.message}</div>
              <div className="flex flex-wrap gap-1">
                {Object.entries(ecr.recordTypes).map(([t, n]) => (
                  <Badge key={t}>
                    {t || '∅'}: {n}
                  </Badge>
                ))}
              </div>
              <pre className="mono max-h-40 overflow-auto rounded bg-slate-950 p-2 text-[10px] text-slate-200">{ecr.lines.slice(0, 200).map((l) => `${String(l.no).padStart(4)}  ${l.text}`).join('\n')}</pre>
            </>
          )}
        </div>
      </Panel>
    </div>
  )
}

function HcrisLoaders({ onLoad }: { onLoad: (f: (h: { rpt: string; nmrc: string; alpha: string }) => { rpt: string; nmrc: string; alpha: string }) => void }) {
  return (
    <label className="block cursor-pointer rounded border border-dashed border-slate-300 px-2 py-1.5 text-center text-[11px] text-slate-600 hover:bg-slate-50">
      Select the three HCRIS CSVs at once (names containing RPT, NMRC, ALPHA)
      <input
        type="file"
        multiple
        accept=".csv,.CSV"
        className="hidden"
        onChange={async (e) => {
          for (const f of Array.from(e.target.files ?? [])) {
            const t = new TextDecoder().decode(await readFile(f))
            const n = f.name.toUpperCase()
            const part = n.includes('NMRC') ? 'nmrc' : n.includes('ALPHA') ? 'alpha' : n.includes('RPT') ? 'rpt' : null
            if (part) onLoad((h) => ({ ...h, [part]: t }))
          }
          e.target.value = ''
        }}
      />
    </label>
  )
}
