import { table6Index } from '../engine/cms2552/coverage'
import { useMemo, useState } from 'react'
import { parseKey, shortAddress } from '../engine/address'
import { catalogFor } from '../engine/catalog'
import type { Form } from '../engine/types'
import { ackHash, EDIT_CATALOG, isAcknowledged } from '../engine/edits'
import { readiness } from '../engine/readiness'
import { LIBRARY } from '../data/library'
import { useWs } from '../state/workspace'
import { exportEdits } from './exports'
import { Badge, Button, cx, download, LevelBadge, Panel, Tabs, Td, Th } from './ui'

export function ComplianceView() {
  const [tab, setTab] = useState<'edits' | 'library' | 'readiness'>('edits')
  const { findings } = useWs()
  return (
    <div className="scroll-thin h-full overflow-auto p-4">
      <div className="mx-auto max-w-[1400px] space-y-3">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'edits', label: `Level I / II Edit Console (${findings.length})` },
            { id: 'library', label: 'Regulatory Library' },
            { id: 'readiness', label: 'MCReF Readiness' },
          ]}
        />
        {tab === 'edits' && <EditConsole />}
        {tab === 'library' && <Library />}
        {tab === 'readiness' && <Readiness />}
      </div>
    </div>
  )
}

function EditConsole() {
  const ws = useWs()
  const { doc, findings, pack } = ws
  const [filter, setFilter] = useState<'all' | 'I' | 'II' | 'GATE'>('all')
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const list = findings.filter((f) => filter === 'all' || f.level === filter)
  const ack = (i: number) => {
    const f = list[i]
    const h = ackHash(pack.id, f)
    const reason = (reasons[h] ?? '').trim()
    if (!reason) return ws.toast('error', 'A Level II acknowledgment requires a reason.')
    ws.setDocMeta((d) => ({ ...d, acks: { ...d.acks, [h]: { hash: h, reason, at: new Date().toISOString() } } }))
  }
  const unack = (h: string) => ws.setDocMeta((d) => {
    const acks = { ...d.acks }
    delete acks[h]
    return { ...d, acks }
  })
  const counts = { I: findings.filter((f) => f.level === 'I').length, II: findings.filter((f) => f.level === 'II').length, GATE: findings.filter((f) => f.level === 'GATE').length }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'I', 'II', 'GATE'] as const).map((l) => (
          <Button key={l} variant={filter === l ? 'primary' : 'default'} onClick={() => setFilter(l)}>
            {l === 'all' ? `All (${findings.length})` : l === 'GATE' ? `Filing gate (${counts.GATE})` : `Level ${l} (${counts[l]})`}
          </Button>
        ))}
        <span className="ml-2 text-[11px] text-slate-500">
          Level I blocks the local readiness indicator. Level II requires review; acknowledgments are bound to a SHA-256 of pack, code, address and offending values, so recalculation invalidates stale ones.
        </span>
        <div className="ml-auto flex gap-1">
          <Button onClick={() => exportEdits(doc!, findings, 'csv')}>Export CSV</Button>
          <Button onClick={() => exportEdits(doc!, findings, 'json')}>Export JSON</Button>
        </div>
      </div>
      <Panel dense>
        {list.length === 0 ? (
          <div className="px-3 py-6 text-center text-sm text-emerald-700">✓ No findings at this level.</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr>
                <Th>Severity</Th>
                <Th>Code</Th>
                <Th>Address</Th>
                <Th>Finding &amp; measured values</Th>
                <Th>Authority / remediation</Th>
                <Th>Acknowledgment</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((f, i) => {
                const h = ackHash(pack.id, f)
                const acked = isAcknowledged(doc!.acks, pack.id, f)
                return (
                  <tr key={`${f.code}${f.address}${i}`} className={cx(f.level === 'I' && 'bg-red-50/40', acked && 'opacity-60')}>
                    <Td><LevelBadge level={f.level} /></Td>
                    <Td className="mono font-semibold">{f.code}</Td>
                    <Td>
                      <button className="mono text-sky-700 hover:underline" onClick={() => ws.jumpTo(f.address)} title="Jump to offending cell">
                        {shortAddress(f.address)} ↗
                      </button>
                    </Td>
                    <Td>
                      <div>{f.message}</div>
                      <div className="mono mt-0.5 text-[10px] text-slate-500">{Object.entries(f.values).map(([k, v]) => `${k}=${v ?? 'null'}`).join(' · ')}</div>
                    </Td>
                    <Td>
                      <div className="font-medium text-slate-700">{f.source}</div>
                      <div className="text-slate-500">{f.remediation}</div>
                    </Td>
                    <Td className="w-64">
                      {f.level === 'II' ? (
                        acked ? (
                          <div>
                            <Badge tone="green">Acknowledged</Badge>
                            <div className="mt-0.5 text-[11px] text-slate-600">“{doc!.acks[h].reason}”</div>
                            <button className="text-[10px] text-red-700 hover:underline" onClick={() => unack(h)}>revoke</button>
                          </div>
                        ) : (
                          <div className="flex gap-1">
                            <input className="min-w-0 flex-1 rounded border border-slate-300 px-1.5 py-0.5" placeholder="Reason (required)" value={reasons[h] ?? ''} onChange={(e) => setReasons((r) => ({ ...r, [h]: e.target.value }))} />
                            <Button onClick={() => ack(i)}>Ack</Button>
                          </div>
                        )
                      ) : f.level === 'I' ? (
                        <span className="text-[11px] text-red-700">Blocking — correct the input</span>
                      ) : (
                        <span className="text-[11px] text-violet-700">Filing package unavailable</span>
                      )}
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Panel>
      {doc?.report.header.form === 'CMS-2552-10' && (
        <Panel title="Table 6 coverage · Transmittal 26" dense>
          <p className="mb-2 text-xs">Coverage is partial. This index includes historical and reserved codes. A mapped code has at least one local check. It may have additional conditions, and it may not apply to this report. Draft checks run in the Workbench.</p>
          {['I', 'II'].map(level => {
            const entries = table6Index.filter(e => e.level === level)
            const unmapped = entries.filter(e => e.scope === 'Unmapped')
            return <details className="py-1 text-xs" key={level}>
              <summary className="cursor-pointer font-semibold">Level {level} · {entries.length} indexed · {entries.length - unmapped.length} mapped · {unmapped.length} unmapped</summary>
              <div className="mt-2 grid max-h-52 grid-cols-2 gap-1 overflow-auto md:grid-cols-4 xl:grid-cols-6">
                {entries.map(e => <a key={e.code} className="underline" target="_blank" rel="noreferrer" href={e.url}>{e.code} · {e.scope}</a>)}
              </div>
            </details>
          })}
        </Panel>
      )}
      <Panel title="CMS Regulatory Edit Catalog (PRM-2 Ch. 40 §4095 Table 6 & 42 CFR Parts 412, 413, 447)" dense>
        <table className="w-full text-xs">
          <thead>
            <tr>
              <Th>Code</Th>
              <Th>Level</Th>
              <Th>Check</Th>
              <Th>Authority</Th>
              <Th right>Open</Th>
            </tr>
          </thead>
          <tbody>
            {EDIT_CATALOG.map((e) => (
              <tr key={e.code}>
                <Td className="mono">{e.code}</Td>
                <Td><LevelBadge level={e.level} /></Td>
                <Td>{e.title}</Td>
                <Td className="text-slate-500">{e.source}</Td>
                <Td right>{findings.filter((f) => f.code === e.code).length || <span className="text-slate-500">0</span>}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  )
}

function Library() {
  const ws = useWs()
  const [q, setQ] = useState('')
  const [sheet, setSheet] = useState('')
  const sheets = [...new Set(LIBRARY.flatMap((l) => l.worksheets))].sort()
  const list = LIBRARY.filter((l) => {
    const hay = `${l.id} ${l.title} ${l.summary} ${l.tags.join(' ')} ${l.authority}`.toLowerCase()
    return (!q || q.toLowerCase().split(/\s+/).every((t) => hay.includes(t))) && (!sheet || l.worksheets.includes(sheet))
  })
  const openSheet = (s: string) => {
    const target = ws.doc ? findSheet(ws.doc.report.header.form, s) : null
    if (target) {
      ws.setSelection({ sheet: target.sheet, part: target.part })
      ws.setView('worksheets')
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input className="w-96 rounded border border-slate-300 px-2 py-1 text-xs" placeholder="Search regulations (e.g. bad debt, 412.106, UPL, REH, Table 6)" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="rounded border border-slate-300 px-2 py-1 text-xs" value={sheet} onChange={(e) => setSheet(e.target.value)}>
          <option value="">All worksheets</option>
          {sheets.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <span className="text-[11px] text-slate-500">{list.length} source(s)</span>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {list.map((l) => (
          <Panel key={l.id} title={<span><span className="mono">{l.id}</span> · {l.kind}</span>} actions={<a className="text-[11px] text-sky-700 hover:underline" href={l.url} target="_blank" rel="noreferrer">Source ↗</a>}>
            <div className="text-sm font-semibold text-ink-800">{l.title}</div>
            <div className="text-[11px] text-slate-500">{l.authority}</div>
            <p className="mt-1.5 text-xs text-slate-700">{l.summary}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500">Worksheets:</span>
              {l.worksheets.map((s) => (
                <button key={s} onClick={() => openSheet(s)} className="mono rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800 ring-1 ring-sky-200 hover:bg-sky-100">
                  {s}
                </button>
              ))}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {l.tags.map((t) => (
                <Badge key={t}>{t}</Badge>
              ))}
              {l.links.map((x) => (
                <a key={x.label} href={x.url} target="_blank" rel="noreferrer" className="text-[10px] text-sky-700 hover:underline">
                  {x.label} ↗
                </a>
              ))}
            </div>
            <div className="mt-1.5 text-[10px] text-slate-500">
              Used by edits: {EDIT_CATALOG.filter((e) => e.source.includes(l.id)).map((e) => e.code).join(', ') || '—'}
            </div>
          </Panel>
        ))}
      </div>
    </div>
  )
}

function findSheet(form: Form, id: string) {
  const s = catalogFor(form).sheets.find((x) => x.id === id)
  return s ? parseKey(`${s.id}/${s.part}/000.00/000.00`) : null
}

function Readiness() {
  const ws = useWs()
  const { doc, findings, pack } = ws
  const r = useMemo(() => readiness(doc!.report, findings, doc!.acks, pack.id, doc!.manual, { aai: !!doc!.imports.aai, psr: !!doc!.imports.psr }), [doc, findings, pack.id])
  const setManual = (patch: Partial<NonNullable<typeof doc>['manual']>) => ws.setDocMeta((d) => ({ ...d, manual: { ...d.manual, ...patch } }))
  const icon = (s: string) => (s === 'pass' ? '✓' : s === 'fail' ? '✕' : s === 'warn' ? '!' : s === 'unavailable' ? '⊘' : '○')
  const tone = (s: string) => (s === 'pass' ? 'bg-emerald-600' : s === 'fail' ? 'bg-red-600' : s === 'warn' ? 'bg-amber-500' : s === 'unavailable' ? 'bg-violet-500' : 'bg-slate-400')
  const report = () =>
    download(
      `${doc!.report.header.ccn}_validation_report.json`,
      JSON.stringify({ generated: new Date().toISOString(), header: doc!.report.header, pack: pack.id, settlement: ws.calc!.settlement, locallyReady: r.locallyReady, checklist: r.items, findings }, null, 2),
      'application/json',
    )
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
      <Panel title="Pre-filing readiness checklist" actions={<><Button onClick={report}>Export validation report</Button><Button onClick={() => window.print()}>Printable summary</Button></>}>
        <div className={cx('mb-3 rounded-md px-3 py-2 text-sm font-semibold', r.locallyReady ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800')}>
          {r.locallyReady ? 'Local worksheet checks reviewed. CMS filing readiness remains unverified.' : '✕ Not locally ready — resolve the items below.'}
          <span className="ml-2 text-xs font-normal text-slate-600">Native submission still requires approved electronic files and authenticated filing through MCReF or the vendor workflow.</span>
        </div>
        <ul className="divide-y divide-slate-100">
          {r.items.map((i) => (
            <li key={i.id} className="flex items-start gap-3 py-2 text-xs">
              <span className={cx('mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white', tone(i.state))}>{icon(i.state)}</span>
              <div className="flex-1">
                <div className="font-semibold text-slate-800">{i.label}</div>
                <div className="text-slate-600">{i.detail}</div>
                {i.id === 'exhibits' && <label className="mt-1 flex items-center gap-1"><input type="checkbox" checked={doc!.manual.exhibits} onChange={(e) => setManual({ exhibits: e.target.checked })} /> Exhibits attached</label>}
                {i.id === 'workpapers' && <label className="mt-1 flex items-center gap-1"><input type="checkbox" checked={doc!.manual.workpapers} onChange={(e) => setManual({ workpapers: e.target.checked })} /> Workpapers reviewed manually</label>}
                {i.id === 'validation' && <label className="mt-1 flex items-center gap-1"><input type="checkbox" checked={doc!.manual.independentValidation} onChange={(e) => setManual({ independentValidation: e.target.checked })} /> Independent validation passed</label>}
                {i.id === 'mac' && <input className="mt-1 w-72 rounded border border-slate-300 px-2 py-0.5" placeholder="MCReF / MAC receipt reference" value={doc!.manual.macReceipt} onChange={(e) => setManual({ macReceipt: e.target.value })} />}
              </div>
              <span className="text-[10px] uppercase tracking-wider text-slate-400">{i.state}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Summary">
        <dl className="space-y-1 text-xs">
          {[
            ['Provider', doc!.report.header.providerName],
            ['CCN / Form', `${doc!.report.header.ccn} · ${doc!.report.header.form}`],
            ['Period', `${doc!.report.header.fyb} → ${doc!.report.header.fye}`],
            ['Rule pack', pack.id],
            ['Net settlement', ws.calc!.settlement ?? '—'],
            ['Level I', String(findings.filter((f) => f.level === 'I').length)],
            ['Level II', String(findings.filter((f) => f.level === 'II').length)],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2">
              <dt className="text-slate-500">{k}</dt>
              <dd className="mono text-right">{v}</dd>
            </div>
          ))}
        </dl>
        {doc!.report.header.form === 'CMS-2552-10' && <div className="mt-4 space-y-2 border-t border-slate-200 pt-3 text-xs leading-relaxed">
          <h4 className="font-semibold">Before submitting in MCReF</h4>
          <p>For electronic signature, mark the e-signature box and verify the authorized signature and matching ECR encryption code on the signed page. A scanned signed page can qualify when the box is checked.</p>
          <p>MCReF allows one successful revision per provider and fiscal year end each day. For another correction, wait until the next day or request denial of the revision from your MAC in writing. Wait for denial before replacing it.</p>
          <div className="flex flex-wrap gap-3 text-sky-800 underline">
            <a href="https://www.cms.gov/medicare/compliance-and-audits/part-a-cost-report-audit-and-reimbursement/downloads/mcref-faq.pdf" target="_blank" rel="noreferrer">Signature FAQ ↗</a>
            <a href="https://www.cms.gov/files/document/medicare-cost-reporting-e-filing-system-user-manual.pdf-0#page=95" target="_blank" rel="noreferrer">Revision rules ↗</a>
            <a href="https://mcref.cms.gov/" target="_blank" rel="noreferrer">MCReF ↗</a>
          </div>
        </div>}
        <p className="mt-3 text-[11px] text-slate-500">
          This checklist stays local. A receipt confirms submission. Your MAC communicates acceptance separately.
        </p>
      </Panel>
    </div>
  )
}
