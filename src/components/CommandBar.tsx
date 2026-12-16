import { useState } from 'react'
import { isAcknowledged } from '../engine/edits'
import { useWs, type ViewId } from '../state/workspace'
import { exportCostReportPdf, exportEcr, exportEdits, exportMcax } from './exports'
import { Button, cx, readFile } from './ui'

const VIEWS: { id: ViewId; label: string; hint: string }[] = [
  { id: 'worksheets', label: 'Worksheets', hint: 'Cost report worksheets S through Medicaid' },
  { id: 'workbench', label: 'MCR Workbench', hint: 'File workbench & ECR inspector' },
  { id: 'updates', label: 'Dynamic Updates', hint: 'Rule pack releases, diff & impact' },
  { id: 'compliance', label: 'Regulations & Edits', hint: 'Library, Level I/II edits, readiness' },
  { id: 'auditor', label: 'AAI · PS&R · Auditor', hint: 'Imports, reconciliation and audit adjustments' },
]

export function CommandBar({ dark, onDarkChange }: { dark: boolean; onDarkChange: (enabled: boolean) => void }) {
  const ws = useWs()
  const { doc, findings, pack } = ws
  const [menu, setMenu] = useState(false)
  const l1 = findings.filter((f) => f.level === 'I').length
  const l2 = doc ? findings.filter((f) => f.level === 'II' && !isAcknowledged(doc.acks, pack.id, f)).length : 0

  const onImport = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) ws.openBytes(f.name, await readFile(f))
  }

  return (
    <header className="no-print bg-ink-800 text-slate-100 shadow">
      <div className="flex flex-wrap items-center gap-3 px-3 py-1.5">
        <div className="flex items-center gap-2 pr-2">
          <div className="flex h-7 w-7 items-center justify-center rounded bg-teal-400 text-sm font-black text-ink-900">H</div>
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-wide">MCR Workstation</div>
            <div className="text-[9px] uppercase tracking-widest text-slate-400">Cost Report Workstation</div>
          </div>
        </div>
        <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
          File
          <select
            className="max-w-72 rounded border border-ink-700 bg-ink-900 px-2 py-1 text-xs text-white"
            value={ws.activeId ?? ''}
            onChange={(e) => ws.setActiveId(e.target.value || null)}
            aria-label="Active cost report"
          >
            {!ws.docs.length && <option value="">No report open</option>}
            {ws.docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fileName} — {d.report.header.providerName}
                {d.history.length ? ' •' : ''}
              </option>
            ))}
          </select>
        </label>
        {doc && (
          <Button variant="ghost" className="text-slate-300 hover:bg-ink-700 hover:text-white" onClick={() => ws.closeDoc(doc.id)} title="Close file">
            ✕
          </Button>
        )}
        <div className="ml-2 flex items-center gap-1">
          <Button variant="ghost" className="text-slate-200 hover:bg-ink-700 hover:text-white" disabled={!doc?.history.length} onClick={ws.undo} title="Undo (Ctrl+Z)">
            ↶ Undo
          </Button>
          <Button variant="ghost" className="text-slate-200 hover:bg-ink-700 hover:text-white" disabled={!doc?.future.length} onClick={ws.redo} title="Redo (Ctrl+Y)">
            ↷ Redo
          </Button>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs hover:bg-ink-700">
            <input type="checkbox" className="accent-teal-400" checked={dark} onChange={(e) => onDarkChange(e.target.checked)} />
            Dark mode
          </label>
          <button
            onClick={() => ws.setView('updates')}
            className={cx('relative rounded px-2 py-1 text-xs', ws.updateAvailable ? 'bg-amber-400 font-semibold text-ink-900' : 'text-slate-300 hover:bg-ink-700')}
            title={ws.updateAvailable ? `Update available: ${ws.newest.id}` : 'Rule packs up to date'}
          >
            ⟳ Updates {ws.updateAvailable && <span className="ml-1 rounded-full bg-ink-900 px-1.5 text-[10px] text-amber-300">1</span>}
          </button>
          <label className={cx('flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs', doc?.audit ? 'bg-fuchsia-600 text-white' : 'text-slate-300 hover:bg-ink-700')}>
            <input type="checkbox" className="accent-fuchsia-400" disabled={!doc} checked={!!doc?.audit} onChange={(e) => ws.setAuditor(e.target.checked)} />
            Auditor Mode
          </label>
          <label className="cursor-pointer rounded border border-ink-700 bg-ink-900 px-2.5 py-1 text-xs hover:bg-ink-700">
            Import…
            <input type="file" multiple className="hidden" accept=".mcrx,.mcax,.xml,.zip,.ecr,.ec" onChange={(e) => { onImport(e.target.files); e.target.value = '' }} />
          </label>
          <div className="relative">
            <button disabled={!doc} onClick={() => setMenu((m) => !m)} className="rounded bg-teal-500 px-2.5 py-1 text-xs font-semibold text-ink-900 hover:bg-teal-400 disabled:opacity-40">
              Export ▾
            </button>
            {menu && doc && ws.calc && (
              <div className="absolute right-0 z-40 mt-1 w-64 rounded-md border border-slate-200 bg-white py-1 text-xs text-slate-700 shadow-xl" onMouseLeave={() => setMenu(false)}>
                {[
                  ['Full Cost Report PDF (.pdf)', () => {
                    const res = exportCostReportPdf(doc, ws.calc!, pack, findings, ws.originalCalc)
                    ws.toast('ok', `Exported filled cost report PDF (${res.pageCount} pages, ${res.scheduleCount} schedules).`)
                  }],
                  ['Export ECR (.ecr)', () => {
                    const pkg = exportEcr(doc, ws.calc!, findings)
                    ws.toast('ok', `Exported ECR review draft ${pkg.ecr.name} (${pkg.records.length} records).`)
                  }],
                  ...(doc.audit ? [['Audit overlay .mcax', () => exportMcax(doc)] as const] : []),
                  ['Edit report (CSV)', () => exportEdits(doc, findings, 'csv')],
                  ['Edit report (JSON)', () => exportEdits(doc, findings, 'json')],
                ].map(([label, fn]) => (
                  <button key={label as string} className="block w-full px-3 py-1.5 text-left hover:bg-slate-100" onClick={() => { (fn as () => void)(); setMenu(false) }}>
                    {label as string}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <nav className="flex items-end gap-0.5 px-3">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            title={v.hint}
            onClick={() => ws.setView(v.id)}
            className={cx(
              'rounded-t px-3.5 py-1.5 text-xs font-semibold',
              ws.view === v.id ? 'bg-slate-100 text-ink-800' : 'text-slate-300 hover:bg-ink-700 hover:text-white',
            )}
          >
            {v.label}
            {v.id === 'compliance' && doc && (l1 > 0 || l2 > 0) && (
              <span className="ml-1.5 inline-flex gap-0.5">
                {l1 > 0 && <span className="rounded bg-red-600 px-1 text-[10px] text-white">{l1}</span>}
                {l2 > 0 && <span className="rounded bg-amber-500 px-1 text-[10px] text-ink-900">{l2}</span>}
              </span>
            )}
          </button>
        ))}
        {doc && (
          <div className="mb-1 ml-auto flex items-center gap-2 text-[11px] text-slate-300">
            <span className="mono">{doc.report.header.ccn}</span>·<span>{doc.report.header.providerName}</span>·
            <span className="mono">
              {doc.report.header.fyb} → {doc.report.header.fye}
            </span>
            <span className={cx('rounded px-1.5 py-0.5 font-bold', doc.report.header.status === 'F0' ? 'bg-violet-500 text-white' : 'bg-ink-700')}>{doc.report.header.status}</span>
          </div>
        )}
      </nav>
    </header>
  )
}
