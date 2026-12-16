import { useEffect, useMemo, useState } from 'react'
import { keyOf, shortAddress } from '../engine/address'
import { lookupCell } from '../engine/catalog'
import { cmsCellDef } from '../engine/cmsGrid'
import { canonical, D, dec, fmtMoney } from '../engine/decimal'
import { aaiMappingStorageKey, applyAai, applyPsr, defaultAaiMapping, previewAai, previewPsr, type AaiMapping } from '../engine/imports'
import { diffInputs, parseOverlayDom, type OverlayApplication } from '../engine/mcax'
import { loadBytes } from '../engine/mcrx'
import { sample } from '../data/samples'
import { useWs } from '../state/workspace'
import { exportMcax } from './exports'
import { Badge, Button, cx, Delta, FilePick, Panel, Stat, Tabs, Td, Th, fmtUnit, readFile } from './ui'

export function AuditorView() {
  const ws = useWs()
  const [tab, setTab] = useState<'aai' | 'psr' | 'audit'>(ws.pendingOverlay || ws.doc?.audit ? 'audit' : 'aai')
  return (
    <div className="scroll-thin h-full overflow-auto p-4">
      <div className="mx-auto max-w-[1400px] space-y-3">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'aai', label: 'AAI · Trial Balance Import' },
            { id: 'psr', label: 'PS&R Crosswalk' },
            { id: 'audit', label: `Medicare Auditor${ws.doc?.audit ? ` (${ws.doc.audit.overlay.changes.length})` : ''}` },
          ]}
        />
        {tab === 'aai' && <AaiPanel />}
        {tab === 'psr' && <PsrPanel />}
        {tab === 'audit' && <AuditPanel />}
      </div>
    </div>
  )
}

function SourcePicker({ sampleId, onText, label }: { sampleId: string; onText: (name: string, t: string) => void; label: string }) {
  const s = sample(sampleId)
  return (
    <div className="flex items-center gap-2">
      <Button variant="primary" onClick={() => onText(s.name, s.text)}>
        Load sample {s.name}
      </Button>
      <FilePick accept=".csv,text/csv" onFile={async (f) => onText(f.name, new TextDecoder().decode(await readFile(f)))}>
        {label}
      </FilePick>
    </div>
  )
}

function AaiPanel() {
  const ws = useWs()
  const doc = ws.doc!
  const h = doc.report.header
  const storeKey = aaiMappingStorageKey(h.form, h.ccn)
  const [src, setSrc] = useState<{ name: string; text: string } | null>(null)
  const [mapping, setMapping] = useState<AaiMapping>(() => {
    try {
      const s = localStorage.getItem(storeKey)
      if (s) return JSON.parse(s) as AaiMapping
    } catch {
      /* ignore */
    }
    return defaultAaiMapping(h.form)
  })
  useEffect(() => {
    try {
      localStorage.setItem(storeKey, JSON.stringify(mapping))
    } catch {
      /* storage unavailable */
    }
  }, [mapping, storeKey])
  const preview = useMemo(() => (src ? previewAai(src.text, doc.report, mapping) : null), [src, doc.report, mapping])
  const centers = lookupCenters(h.form)
  const apply = () => {
    if (!preview?.canApply) return
    if (!confirm(`Replace the full mapped A C2/C3 bucket (${preview.deltas.length} cells) from ${src!.name}? This is one undoable transaction.`)) return
    ws.commit(`AAI import ${src!.name}`, (r) => applyAai(r, preview))
    ws.setDocMeta((d) => ({ ...d, imports: { ...d.imports, aai: `${src!.name} @ ${new Date().toISOString().slice(0, 16)}` } }))
    ws.toast('ok', preview.identical ? 'AAI reimport identical — no value changes (idempotent).' : 'AAI applied and recalculated.')
  }
  const depts = preview ? [...new Set(preview.rows.filter((r) => r.status !== 'ignored').map((r) => r.department))] : Object.keys(mapping.departments)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <SourcePicker sampleId="tb" label="Choose trial balance CSV…" onText={(name, text) => setSrc({ name, text })} />
        <span className="text-[11px] text-slate-500">Header: ccn,account,department,description,expense_type,debit,credit · filtered to CCN {h.ccn} · last applied: {doc.imports.aai ?? 'never'}</span>
      </div>
      <div className="grid gap-3 lg:grid-cols-[320px_1fr]">
        <Panel title={`Mapping (saved locally for ${h.form} / ${h.ccn})`}>
          <div className="space-y-1 text-xs">
            {depts.map((d) => (
              <label key={d} className="flex items-center justify-between gap-2">
                <span className="mono">{d}</span>
                <select className="rounded border border-slate-300 px-1 py-0.5" value={mapping.departments[d] ?? ''} onChange={(e) => setMapping((m) => ({ ...m, departments: { ...m.departments, [d]: e.target.value } }))}>
                  <option value="">— unmapped —</option>
                  {centers.map((c) => (
                    <option key={c.line} value={c.line}>
                      A L{Number(c.line)} {c.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {Object.keys(mapping.expenseTypes).map((t) => (
              <div key={t} className="flex items-center justify-between">
                <span className="mono">{t}</span>
                <span className="text-slate-500">→ A C{Number(mapping.expenseTypes[t])} {t === 'salary' ? 'Salaries' : 'Other'}</span>
              </div>
            ))}
            <Button variant="ghost" onClick={() => setMapping(defaultAaiMapping(h.form))}>
              Reset to form default
            </Button>
          </div>
        </Panel>
        {!preview ? (
          <Panel title="Preview">
            <div className="text-xs text-slate-500">Load the sample or choose a CSV to preview row mappings, ignored providers, errors, per-center deltas and control totals before an atomic apply.</div>
          </Panel>
        ) : preview.headerError ? (
          <Panel title="Preview">
            <div className="text-xs text-red-700">{preview.headerError}</div>
          </Panel>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-5 gap-3 rounded-md border border-slate-200 bg-white px-4 py-2 shadow-sm">
              <Stat label="Rows" value={preview.rows.length} />
              <Stat label="Mapped" value={preview.rows.filter((r) => r.status === 'mapped').length} />
              <Stat label="Ignored providers" value={preview.ignoredProviders.reduce((a, b) => a + b.count, 0)} sub={preview.ignoredProviders.map((p) => p.ccn).join(', ')} />
              <Stat label="Errors / unmapped" value={`${preview.errors.length} / ${preview.unmapped.length}`} tone={preview.errors.length || preview.unmapped.length ? 'neg' : undefined} />
              <Stat label="Control total" value={fmtMoney(preview.control.fileNet)} sub={preview.control.balanced ? `mapped ${fmtMoney(preview.control.mappedTotal)} ✓` : `mapped ${fmtMoney(preview.control.mappedTotal)} ✕`} tone={preview.control.balanced ? 'pos' : 'neg'} />
            </div>
            <Panel title="Per-center deltas (import − current)" actions={<Button variant="primary" disabled={!preview.canApply || doc.report.header.status === 'F0'} onClick={apply}>Apply import (atomic)</Button>} dense>
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <Th>Destination</Th>
                    <Th right>Current</Th>
                    <Th right>Import</Th>
                    <Th right>Δ</Th>
                  </tr>
                </thead>
                <tbody>
                  {preview.deltas.map((d) => (
                    <tr key={d.key}>
                      <Td>{d.label}</Td>
                      <Td right>{d.current === null ? '—' : fmtMoney(d.current)}</Td>
                      <Td right>{fmtMoney(d.imported)}</Td>
                      <Td right><Delta v={d.delta} /></Td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {preview.identical && <div className="px-3 py-1.5 text-xs text-emerald-700">✓ Zero deltas — the GL agrees with Worksheet A. Reapplying is idempotent.</div>}
              {[...preview.errors, ...preview.unmapped.map((u) => `Unmapped ${u}`)].map((e, i) => (
                <div key={i} className="px-3 py-0.5 text-xs text-red-700">✕ {e}</div>
              ))}
            </Panel>
            <Panel title="Row-level mapping" dense>
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <Th>Row</Th>
                    <Th>CCN</Th>
                    <Th>Account</Th>
                    <Th>Dept</Th>
                    <Th>Description</Th>
                    <Th>Type</Th>
                    <Th right>Debit − Credit</Th>
                    <Th>Destination / status</Th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.rowNo} className={cx(r.status === 'ignored' && 'text-slate-400', r.status === 'error' && 'bg-red-50', r.status === 'unmapped' && 'bg-amber-50')}>
                      <Td className="mono">{r.rowNo}</Td>
                      <Td className="mono">{r.ccn}</Td>
                      <Td className="mono">{r.account}</Td>
                      <Td className="mono">{r.department}</Td>
                      <Td>{r.description}</Td>
                      <Td>{r.expenseType}</Td>
                      <Td right>{r.net === null ? '' : fmtMoney(r.net)}</Td>
                      <Td>{r.target ? <span className="mono">{shortAddress(r.target)}</span> : <span>{r.status}: {r.message}</span>}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>
        )}
      </div>
    </div>
  )
}

function lookupCenters(form: Parameters<typeof defaultAaiMapping>[0]) {
  const m = defaultAaiMapping(form)
  return [
    { line: m.departments.ADM, label: 'Administrative and general' },
    { line: m.departments.ROUT, label: 'Routine inpatient' },
    { line: m.departments.ANC, label: 'Ancillary services' },
  ]
}

function PsrPanel() {
  const ws = useWs()
  const doc = ws.doc!
  const [src, setSrc] = useState<{ name: string; text: string } | null>(null)
  const [reportId, setReportId] = useState<string | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const preview = useMemo(() => (src ? previewPsr(src.text, doc.report, reportId) : null), [src, doc.report, reportId])
  useEffect(() => {
    if (preview) setChosen(new Set(preview.lines.filter((l) => !new D(l.variance).isZero()).map((l) => l.metric)))
  }, [preview?.selectedReportId, src]) // eslint-disable-line react-hooks/exhaustive-deps
  const apply = () => {
    if (!preview) return
    try {
      ws.commit(`PS&R import ${preview.selectedReportId} (${[...chosen].join(', ')})`, (r) => applyPsr(r, preview, [...chosen]))
      ws.setDocMeta((d) => ({ ...d, imports: { ...d.imports, psr: preview.selectedReportId! } }))
      ws.toast('ok', `Applied ${chosen.size} PS&R value(s) atomically.`)
    } catch (e) {
      ws.toast('error', (e as Error).message)
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <SourcePicker sampleId="psr" label="Choose PS&R summary CSV…" onText={(name, text) => { setSrc({ name, text }); setReportId(null) }} />
        <span className="text-[11px] text-slate-500">Matches CCN {doc.report.header.ccn}, period {doc.report.header.fyb}–{doc.report.header.fye}; report ID retained as provenance.</span>
      </div>
      {!preview ? (
        <Panel title="PS&R crosswalk"><div className="text-xs text-slate-500">Load the sample PS&amp;R summary or choose a file.</div></Panel>
      ) : preview.headerError ? (
        <Panel title="PS&R crosswalk"><div className="text-xs text-red-700">{preview.headerError}</div></Panel>
      ) : (
        <>
          <div className="flex items-center gap-2 text-xs">
            <span>Expected component <Badge tone="sky">{preview.component}</Badge></span>
            <span className="ml-3">Report ID</span>
            <select className="rounded border border-slate-300 px-2 py-0.5" value={preview.selectedReportId ?? ''} onChange={(e) => setReportId(e.target.value || null)}>
              <option value="">Select…</option>
              {preview.reportIds.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            {preview.errors.map((e, i) => <span key={i} className="text-red-700">✕ {e}</span>)}
          </div>
          <Panel title="Crosswalk: current report vs PS&R import" actions={<Button variant="primary" disabled={!preview.canApply || !chosen.size || doc.report.header.status === 'F0'} onClick={apply}>Apply selected ({chosen.size})</Button>} dense>
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <Th />
                  <Th>PS&amp;R metric</Th>
                  <Th>Destination</Th>
                  <Th right>Current report</Th>
                  <Th right>PS&amp;R import</Th>
                  <Th right>Variance (import − current)</Th>
                </tr>
              </thead>
              <tbody>
                {preview.lines.map((l) => {
                  const def = lookupCell(doc.report.header.form, l.key)!
                  return (
                    <tr key={l.metric}>
                      <Td>
                        <input type="checkbox" checked={chosen.has(l.metric)} onChange={(e) => setChosen((s) => { const n = new Set(s); if (e.target.checked) n.add(l.metric); else n.delete(l.metric); return n })} />
                      </Td>
                      <Td className="mono">{l.metric}</Td>
                      <Td>
                        <button className="text-sky-700 hover:underline" onClick={() => ws.jumpTo(l.key)}>{l.label}</button>
                      </Td>
                      <Td right>{fmtUnit(def.unit, l.current)}</Td>
                      <Td right>{fmtUnit(def.unit, l.imported)}</Td>
                      <Td right><Delta v={l.variance} places={def.unit === 'count' ? 0 : 2} /></Td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div className="px-3 py-1.5 text-[11px] text-slate-500">Payment entitlement (E L1), paid amounts (E L13) and billed charges (D C1) stay distinct. Medicare days map to S-3/I L1 C3.</div>
          </Panel>
          <Panel title={`Unmatched rows (${preview.unmatched.length})`} dense>
            <table className="w-full text-xs">
              <tbody>
                {preview.unmatched.map((u) => (
                  <tr key={u.rowNo}>
                    <Td className="mono w-12">{u.rowNo}</Td>
                    <Td className="mono text-slate-500">{u.text}</Td>
                    <Td>{u.reason}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </>
      )}
    </div>
  )
}

function AuditPanel() {
  const ws = useWs()
  const { doc, calc, originalCalc } = ws
  const [result, setResult] = useState<OverlayApplication | null>(null)
  const [error, setError] = useState<string | null>(null)
  const audit = doc!.audit

  const stage = (text: string, dom: Document) => {
    try {
      const o = parseOverlayDom(dom)
      const res = ws.stageOverlay(o)
      setResult(res)
      setError(null)
      ws.setPendingOverlay(null)
      if (res?.adjusted) ws.toast('ok', `Overlay staged: ${o.changes.length} change(s), recalculated once.`)
      else ws.toast('error', 'Overlay has conflicts — nothing applied.')
    } catch (e) {
      const err = e as Error & { details?: string[] }
      setError(`${err.message}${err.details ? `: ${err.details.join('; ')}` : ''}`)
    }
    void text
  }

  const inputDiff = useMemo(() => (audit ? diffInputs(audit.base, doc!.report) : []), [audit, doc])
  const derivedDiff = useMemo(() => {
    if (!audit || !originalCalc) return []
    const out: { key: string; before: string | null; after: string | null; delta: string | null }[] = []
    for (const [key, after] of calc!.derived) {
      const before = originalCalc.derived.get(key) ?? null
      if (before === after) continue
      const db = dec(before), da = dec(after)
      out.push({ key, before, after, delta: db && da ? canonical(da.minus(db)) : null })
    }
    return out.sort((a, b) => (a.key < b.key ? -1 : 1))
  }, [audit, calc, originalCalc])

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 shadow-sm">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="accent-fuchsia-600" checked={!!audit} onChange={(e) => ws.setAuditor(e.target.checked)} /> Auditor Mode
        </label>
        <span className="text-xs text-slate-500">Clones the current report as the original; each worksheet edit becomes an ordered adjustment with reason.</span>
        <div className="ml-auto flex gap-1.5">
          <FilePick accept=".mcax,.xml,.zip" onFile={async (f) => {
            try {
              const l = loadBytes(f.name, await readFile(f))
              if (l.type !== 'audit') return setError(`${f.name} is not a workstation audit overlay (${l.type}).`)
              stage(l.text, l.dom)
            } catch (e) {
              setError((e as Error).message)
            }
          }}>
            Import .mcax overlay…
          </FilePick>
          <Button disabled={!audit?.overlay.changes.length} onClick={() => exportMcax(doc!)} variant="accent">
            Export .mcax
          </Button>
          <Button disabled={!doc!.history.length} onClick={ws.undo}>Undo last</Button>
          <Button disabled={!audit} variant="danger" onClick={() => ws.setAuditor(false)}>Discard adjustments</Button>
          <Button disabled={!audit} onClick={ws.acceptAudit}>Accept as working copy</Button>
        </div>
      </div>
      {ws.pendingOverlay && (
        <div className="flex items-center gap-2 rounded border border-sky-300 bg-sky-50 px-3 py-2 text-xs">
          Overlay <b className="mono">{ws.pendingOverlay.name}</b> loaded from import.
          <Button variant="primary" onClick={() => stage(ws.pendingOverlay!.text, ws.pendingOverlay!.dom)}>Validate &amp; stage on active report</Button>
          <Button variant="ghost" onClick={() => ws.setPendingOverlay(null)}>Dismiss</Button>
        </div>
      )}
      {error && <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>}
      {result && result.conflicts.length > 0 && (
        <Panel title={`Overlay conflicts (${result.conflicts.length}) — base untouched`}>
          <ul className="space-y-0.5 text-xs text-red-800">
            {result.conflicts.map((c, i) => (
              <li key={i}>
                ✕ {c.index >= 0 ? `Change ${c.index + 1} ` : ''}<span className="mono">{c.address}</span>: {c.message}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {!audit ? (
        <Panel title="Original vs adjusted">
          <div className="text-xs text-slate-600">
            Turn on Auditor Mode and edit worksheet inputs, or import a <span className="mono">.mcax</span> overlay. Try the documented exercise: add 20,000 to hospital Worksheet A ancillary “Other” (A L60 C3) — B ancillary becomes 1,500,000, CCR 0.5 and D/E payable rise by 4,000.20.
          </div>
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-4 rounded-md border border-fuchsia-200 bg-white px-4 py-3 shadow-sm">
            <Stat label="Original net settlement" value={originalCalc?.settlement ? fmtMoney(originalCalc.settlement) : '—'} />
            <Stat label="Adjusted net settlement" value={calc!.settlement ? fmtMoney(calc!.settlement) : '—'} />
            <Stat label="Settlement impact" value={<Delta v={originalCalc?.settlement && calc!.settlement ? canonical(new D(calc!.settlement).minus(originalCalc.settlement)) : null} />} />
            <Stat label="Base digest" value={<span className="mono text-xs">{audit.overlay.baseSha256.slice(0, 16)}…</span>} sub={`${audit.overlay.base.ccn} · ${audit.overlay.base.rulePack}`} />
          </div>
          <Panel title={`Ordered adjustments (${audit.overlay.changes.length})`} dense>
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <Th>#</Th>
                  <Th>Address</Th>
                  <Th right>Expected</Th>
                  <Th right>Replacement</Th>
                  <Th>Reason</Th>
                </tr>
              </thead>
              <tbody>
                {audit.overlay.changes.map((c, i) => (
                  <tr key={i}>
                    <Td className="mono">{i + 1}</Td>
                    <Td>
                      <button className="mono text-sky-700 hover:underline" onClick={() => ws.jumpTo(keyOf(c.address))}>{shortAddress(keyOf(c.address))}</button>{' '}
                      <span className="text-slate-500">{(lookupCell(doc!.report.header.form, keyOf(c.address)) ?? cmsCellDef(doc!.report.header.form, keyOf(c.address)))?.label}</span>
                    </Td>
                    <Td right>{c.expected ?? 'nil'}</Td>
                    <Td right>{c.replacement ?? 'nil'}</Td>
                    <Td>{c.reason}</Td>
                  </tr>
                ))}
                {!audit.overlay.changes.length && (
                  <tr><Td className="text-slate-500">No adjustments yet — edit inputs on the Worksheets view.</Td></tr>
                )}
              </tbody>
            </table>
          </Panel>
          <div className="grid gap-3 xl:grid-cols-2">
            <Panel title={`Input differences (${inputDiff.length})`} dense>
              <DiffTable rows={inputDiff.map((d) => ({ ...d, delta: dec(d.before) && dec(d.after) ? canonical(dec(d.after)!.minus(dec(d.before)!)) : null }))} />
            </Panel>
            <Panel title={`Recalculated differences (${derivedDiff.length})`} dense>
              <DiffTable rows={derivedDiff} />
            </Panel>
          </div>
        </>
      )}
    </div>
  )
}

function DiffTable({ rows }: { rows: { key: string; before: string | null; after: string | null; delta: string | null }[] }) {
  const ws = useWs()
  const form = ws.doc!.report.header.form
  return (
    <table className="w-full text-xs">
      <thead>
        <tr>
          <Th>Cell</Th>
          <Th right>Original</Th>
          <Th right>Adjusted</Th>
          <Th right>Δ</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const def = lookupCell(form, r.key) ?? cmsCellDef(form, r.key)
          const f = (v: string | null) => (v === null ? '—' : def ? fmtUnit(def.unit, v) : v)
          return (
            <tr key={r.key}>
              <Td>
                <button className="mono text-sky-700 hover:underline" onClick={() => ws.jumpTo(r.key)}>{shortAddress(r.key)}</button> <span className="text-slate-500">{def?.label}</span>
              </Td>
              <Td right>{f(r.before)}</Td>
              <Td right>{f(r.after)}</Td>
              <Td right><Delta v={r.delta} places={def?.unit === 'ccr' ? 6 : 2} /></Td>
            </tr>
          )
        })}
        {!rows.length && <tr><Td className="text-slate-500">No differences.</Td></tr>}
      </tbody>
    </table>
  )
}
