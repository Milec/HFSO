import { useEffect, useState } from 'react'
import { AuditorView } from './components/AuditorView'
import { CommandBar } from './components/CommandBar'
import { ComplianceView } from './components/ComplianceView'
import { UpdatesView } from './components/UpdatesView'
import { WorkbenchView } from './components/WorkbenchView'
import { WorksheetsView } from './components/WorksheetsView'
import { Welcome } from './components/Welcome'
import { Button, cx } from './components/ui'
import { fmtMoney } from './engine/decimal'
import { isAcknowledged } from './engine/edits'
import { useWs } from './state/workspace'

export default function App() {
  const ws = useWs()
  const { doc, view } = ws
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('mcrw.theme') === 'dark'
    } catch {
      return false
    }
  })

  function changeTheme(enabled: boolean) {
    setDark(enabled)
    try {
      localStorage.setItem('mcrw.theme', enabled ? 'dark' : 'light')
    } catch {
      // Keep the toggle usable when browser storage is disabled.
    }
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (!mod) return
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && !t.classList.contains('cell-input')) return
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault()
        ws.undo()
      } else if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) {
        e.preventDefault()
        ws.redo()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [ws])

  const body = (() => {
    if (view === 'workbench') return <WorkbenchView />
    if (!doc) return <Welcome />
    switch (view) {
      case 'worksheets':
        return <WorksheetsView />
      case 'updates':
        return <UpdatesView />
      case 'compliance':
        return <ComplianceView />
      case 'auditor':
        return <AuditorView />
    }
  })()

  return (
    <div data-theme={dark ? 'dark' : 'light'} className="flex h-full flex-col bg-slate-100 text-slate-800 print:bg-white">
      <CommandBar dark={dark} onDarkChange={changeTheme} />
      {doc && ws.updateAvailable && ws.dismissedUpdate !== ws.newest.id && view !== 'updates' && (
        <div className="no-print flex items-center gap-3 border-b border-amber-300 bg-amber-50 px-4 py-1.5 text-xs text-amber-900">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-white">!</span>
          <span>
            <b>Regulatory Update Available:</b> {ws.newest.title} ({ws.newest.id}, published {ws.newest.published}). Active pack: {doc.report.header.rulePack}.
          </span>
          <Button variant="primary" onClick={() => ws.setView('updates')}>
            Preview impact
          </Button>
          <Button variant="ghost" onClick={() => ws.setDismissedUpdate(ws.newest.id)}>
            Dismiss
          </Button>
        </div>
      )}
      <main className="min-h-0 flex-1 overflow-hidden">{body}</main>
      <StatusBar />
      <div className="no-print pointer-events-none fixed right-4 bottom-10 z-50 flex w-96 flex-col gap-2">
        {ws.toasts.map((t) => (
          <div
            key={t.id}
            className={cx(
              'pointer-events-auto rounded-md border px-3 py-2 text-xs shadow-lg',
              t.kind === 'ok' && 'border-emerald-300 bg-emerald-50 text-emerald-900',
              t.kind === 'warn' && 'border-amber-300 bg-amber-50 text-amber-900',
              t.kind === 'error' && 'border-red-300 bg-red-50 text-red-900',
            )}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}

function StatusBar() {
  const ws = useWs()
  const { doc, calc, findings, pack } = ws
  if (!doc || !calc)
    return <footer className="no-print border-t border-slate-300 bg-slate-200 px-3 py-1 text-[11px] text-slate-600">MCR Workstation · 100% client-side — files never leave this browser.</footer>
  const l1 = findings.filter((f) => f.level === 'I').length
  const l2 = findings.filter((f) => f.level === 'II' && !isAcknowledged(doc.acks, pack.id, f)).length
  const gate = findings.some((f) => f.level === 'GATE')
  return (
    <footer className="no-print flex items-center gap-4 border-t border-slate-300 bg-slate-200 px-3 py-1 text-[11px] text-slate-700">
      <span className="mono">{doc.report.header.form}</span>
      <span>
        Pack <b className="mono">{pack.id}</b> · scenario {doc.scenarioDate}
      </span>
      <span>
        Net settlement <b className="num">{calc.settlement === null ? '—' : fmtMoney(calc.settlement)}</b>
      </span>
      <span className={l1 ? 'text-red-700' : ''}>Level I: {l1}</span>
      <span className={l2 ? 'text-amber-700' : ''}>Level II open: {l2}</span>
      {gate && <span className="text-violet-700">Ch. 49 filing gate</span>}
      {doc.audit && <span className="font-semibold text-fuchsia-700">AUDITOR MODE · {doc.audit.overlay.changes.length} adjustment(s)</span>}
      <span className="ml-auto text-slate-500">{doc.log[0]?.label}</span>
    </footer>
  )
}
