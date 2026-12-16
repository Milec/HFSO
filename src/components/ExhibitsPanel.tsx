import { useMemo, useState } from 'react'
import type { ExhibitResult } from '../engine/exhibits/check'
import { chapter40, cmsTemplates, exhibits, modernCharity, templateBytes, templateName, titles, type Exhibit } from '../engine/exhibits/templates'
import { exhibitReview, guidance } from '../engine/exhibits/reconcile'
import { LIMITS } from '../engine/zip'
import { useWs } from '../state/workspace'
import { Button, cx, download, Panel, readFile } from './ui'

const pages = { '2A': 71, '3A': 55, '3B': 133, '3C': 138 }
export function ExhibitsPanel() {
  const { doc, calc } = useWs()
  const report = doc!.report, h = report.header
  const [id, setId] = useState<Exhibit>('2A')
  const [checks, setChecks] = useState<Partial<Record<Exhibit, ExhibitResult[]>>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const results = checks[id] ?? []
  const { comparisons, exception } = useMemo(() => exhibitReview(report, calc!, id, checks[id] ?? []), [report, calc, checks, id])
  async function save() {
    setError('')
    try {
      download(templateName(id, h), await templateBytes(id, h), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    } catch { setError('Could not prepare the local template. Use the CMS originals link.') }
  }
  async function review(files: File[]) {
    if (!files.length) return
    setBusy(true)
    setError('')
    setChecks(old => ({ ...old, [id]: [] }))
    try {
      if (files.some(f => f.size > LIMITS.uploadBytes)) throw new Error()
      const { checkExhibit } = await import('../engine/exhibits/check')
      const next: ExhibitResult[] = []
      for (const file of files) next.push(checkExhibit(await readFile(file), file.name, id, h))
      setChecks(old => ({ ...old, [id]: next }))
    } catch { setError('Unable to read the selection. Choose Excel files up to 20 MiB each.') }
    finally { setBusy(false) }
  }
  return <Panel title="Hospital supporting exhibits" actions={<a href={cmsTemplates} target="_blank" rel="noreferrer" className="text-xs text-sky-800 underline">CMS originals and specifications ↗</a>}>
    <div className="space-y-3 text-xs leading-relaxed">
      <p>For periods beginning October 1, 2022 or later, review each applicable listing. CMS provides optional Excel layouts for MCReF processing. Confirm eligibility and required supporting files with your MAC.</p>
      {h.fyb < '2022-10-01' && <p role="alert" className="text-amber-900">This period predates these exhibits. Consult the instructions for the reporting period.</p>}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {exhibits.map(key => <Button key={key} disabled={busy} aria-pressed={id === key} variant={id === key ? 'primary' : 'default'} onClick={() => { setId(key); setError('') }}>
          {key} · {titles[key]}{checks[key]?.length ? ' · ' + checks[key]!.length + ' checked' : ''}
        </Button>)}
      </div>
      <div className="space-y-2 rounded border border-slate-200 bg-slate-50 p-3">
        <p>{guidance[id]} <a href={chapter40 + '#page=' + pages[id]} target="_blank" rel="noreferrer" className="text-sky-800 underline">Chapter 40 ↗</a></p>
        {id !== '2A' && <p>For a DSH-eligible sole community hospital, check the exception when E Part A line 48 exceeds line 47.</p>}
        {exception && <p className="font-medium text-amber-900">{exception}</p>}
        {id === '3B' && modernCharity(h.fyb) && <p className="font-medium text-amber-900">Adapted for Transmittal 26. This version adds insurance status 4 and payment transaction codes in column 22. The published Excel template ends at column 21. Confirm the accepted layout with your MAC.</p>}
        {id === '3A' && <p>The electronic layout expects eligibility and population codes. Chapter 40 allows more flexibility. Review any missing codes with your MAC.</p>}
        <Button onClick={save}>Download {templateName(id, h)}</Button>
        <p>Includes the hospital name, CCN and reporting dates. Verify each tab and enter component and preparer details as applicable.</p>
      </div>
      <h4 className="font-semibold">Check completed {id} workbooks</h4>
      <p>Select all relevant files for this exhibit together. A new selection replaces earlier results. Workbooks stay in your browser. The checker reads saved values and never runs formulas or macros. Recalculate and save in Excel first.</p>
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" aria-label={'Check ' + id + ' workbooks'} multiple accept=".xlsx,.xlsm" disabled={busy}
          className="file:mr-2 file:rounded file:border file:border-slate-300 file:bg-white file:px-2 file:py-1"
          onChange={e => { const files = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; void review(files) }}/>
        {busy && <span role="status">Checking files…</span>}
        {results.length > 0 && <Button onClick={() => setChecks(old => ({ ...old, [id]: [] }))}>Clear results</Button>}
      </div>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {results.map((r, index) => <div key={index} className="rounded border border-slate-200 p-2">
        <p className={cx('font-medium', r.errors ? 'text-red-800' : r.warnings ? 'text-amber-900' : 'text-emerald-800')}>
          File {index + 1} · {r.tabs} populated tabs · {r.rows} rows · {r.errors} errors · {r.warnings} warnings
        </p>
        <ul className="max-h-48 overflow-auto">{r.issues.map((issue, i) => <li key={i} className={issue.warning ? 'text-amber-900' : 'text-red-800'}>{issue.where} · {issue.message}</li>)}</ul>
        {r.issues.length < r.errors + r.warnings && <p>Showing the first {r.issues.length} findings. Correct these and check again.</p>}
      </div>)}
      {comparisons.length > 0 && <>
        <h4 className="font-semibold">Selected listings compared with live worksheets</h4>
        <table className="w-full text-left tabular-nums">
          <thead><tr><th>Worksheet</th><th>Listing total</th><th>Report</th><th>Review</th></tr></thead>
          <tbody>{comparisons.map(r => <tr key={r.label} className="border-t border-slate-200"><td>{r.label}</td><td>{r.listing}</td><td>{r.report}</td><td className={r.match ? 'text-emerald-800' : 'text-amber-900'}>{r.match ? 'Match' : 'Check difference'}</td></tr>)}</tbody>
        </table>
        <p>Dollar comparisons use whole-dollar rounding. Verify all CCNs and any omitted files. Medicare bad debt comparisons cover hospital E Parts A and B only.</p>
      </>}
      {results.length > 0 && !comparisons.length && <p>{results.some(r => r.errors) ? 'Correct workbook errors before comparing totals.' : 'No comparable worksheet amounts found. Verify totals manually.'}</p>}
      <p className="text-slate-600">Local review only. No upload, attachment or signature is made. Results clear when you leave this tab. MCReF runs its own checks.</p>
    </div>
  </Panel>
}
