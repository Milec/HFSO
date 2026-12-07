import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { compareAddress, k, keyOf, shortAddress } from '../engine/address'
import { cellValue, detectDrift } from '../engine/calc'
import { catalogFor, lookupCell, sheetKey, type CellDef, type SheetDef } from '../engine/catalog'
import { fmtMoney, parseUserDecimal } from '../engine/decimal'
import { isAcknowledged, summarizeBySheet } from '../engine/edits'
import { nextRowLine, rowLines } from '../engine/report'
import { isIsoDate, RATE_LABELS } from '../engine/rulepack'
import { LIBRARY } from '../data/library'
import { useWs } from '../state/workspace'
import { Badge, Button, cx, fmtUnit, LevelBadge, Panel, Stat } from './ui'

export function WorksheetsView() {
  const ws = useWs()
  const { doc, selection } = ws
  const form = doc!.report.header.form
  const cat = catalogFor(form)
  const retainedSheets = useMemo(() => {
    const knownIds = new Set(cat.sheets.map((s) => s.id))
    return [...new Set(doc!.report.cells.filter((c) => !knownIds.has(c.sheet)).map((c) => c.sheet))].sort()
  }, [cat, doc])
  const retainedSheet = retainedSheets.includes(selection.sheet) ? selection.sheet : null
  const sheet = cat.sheets.find((s) => s.id === selection.sheet && s.part === selection.part) ?? cat.sheets[0]
  return (
    <div className="grid h-full grid-cols-[230px_minmax(0,1fr)_310px]">
      <Navigator current={retainedSheet ? null : sheet} retainedSheets={retainedSheets} />
      <div className="scroll-thin min-w-0 overflow-auto p-3">
        <SummaryStrip />
        {retainedSheet
          ? <RetainedCells cells={doc!.report.cells.filter((c) => c.sheet === retainedSheet)} title={`Worksheet ${retainedSheet}`} />
          : <SheetGrid sheet={sheet} />}
      </div>
      <Inspector />
    </div>
  )
}

function Navigator({ current, retainedSheets }: { current: SheetDef | null; retainedSheets: string[] }) {
  const ws = useWs()
  const { doc, findings, pack } = ws
  const cat = catalogFor(doc!.report.header.form)
  const open = findings.filter((f) => f.level !== 'II' || !isAcknowledged(doc!.acks, pack.id, f))
  const counts = summarizeBySheet(open)
  const groups = [...new Set(cat.sheets.map((s) => s.group))]
  return (
    <aside className="scroll-thin overflow-auto border-r border-slate-300 bg-white">
      <div className="border-b border-slate-200 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Worksheet Navigator</div>
      {groups.map((g) => (
        <div key={g} className="py-1">
          <div className="px-3 pt-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{g}</div>
          {cat.sheets
            .filter((s) => s.group === g)
            .map((s) => {
              const c = counts.get(sheetKey({ sheet: s.id, part: s.part }))
              const active = s.id === current?.id && s.part === current.part
              return (
                <button
                  key={`${s.id}/${s.part}`}
                  onClick={() => ws.setSelection({ sheet: s.id, part: s.part })}
                  className={cx('flex w-full items-center gap-2 px-3 py-1 text-left text-xs', active ? 'bg-sky-100 font-semibold text-sky-900' : 'text-slate-700 hover:bg-slate-100')}
                >
                  <span className="mono w-16 shrink-0 truncate text-[11px]" title={`${s.id}/${s.part}`}>
                    {s.id}
                    {s.part !== '0' && s.part.length <= 2 && <span className="text-slate-400">/{s.part}</span>}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{s.title}</span>
                  {c?.I ? <span className="rounded bg-red-600 px-1 text-[10px] font-bold text-white">{c.I}</span> : null}
                  {c?.II ? <span className="rounded bg-amber-400 px-1 text-[10px] font-bold text-ink-900">{c.II}</span> : null}
                </button>
              )
            })}
        </div>
      ))}
      {retainedSheets.length > 0 && (
        <div className="py-1">
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Retained worksheets</div>
          {retainedSheets.map((id) => (
            <button key={id} onClick={() => ws.setSelection({ sheet: id, part: '0' })}
              className={cx('mono w-full px-3 py-1 text-left text-xs', !current && ws.selection.sheet === id ? 'bg-sky-100 font-semibold' : 'hover:bg-slate-100')}>
              {id}
            </button>
          ))}
        </div>
      )}
      <div className="m-3 rounded border border-slate-200 bg-slate-50 p-2 text-[10px] leading-relaxed text-slate-500">
        <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm border border-sky-400 bg-white align-middle" /> editable input
        <br />
        <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm border border-slate-300 bg-slate-100 align-middle" /> derived (click for formula provenance)
      </div>
    </aside>
  )
}

function SummaryStrip() {
  const ws = useWs()
  const { doc, calc, originalCalc } = ws
  const p = catalogFor(doc!.report.header.form).profile
  const ccr = calc!.derived.get(k('C', p.cPart, p.ancillaryLine, 3))
  const pay = calc!.derived.get(k('D', 'I', p.ancillaryLine, 3))
  const s = calc!.settlement
  return (
    <div className="mb-3 grid grid-cols-5 gap-4 rounded-md border border-slate-200 bg-white px-4 py-2 shadow-sm">
      <Stat label="Net settlement (E L15)" value={s === null ? '—' : fmtMoney(s)} tone={s === null ? 'muted' : s.startsWith('-') ? 'neg' : 'pos'} sub={originalCalc?.settlement ? `original ${fmtMoney(originalCalc.settlement)}` : 'balance due provider'} />
      <Stat label="A adjusted total" value={calc!.totals.aAdjusted ? fmtMoney(calc!.totals.aAdjusted) : '—'} sub={`pre-adjustment ${calc!.totals.aPre ? fmtMoney(calc!.totals.aPre) : '—'}`} />
      <Stat label="B allocated total" value={calc!.totals.bAllocated ? fmtMoney(calc!.totals.bAllocated) : '—'} sub={calc!.totals.bAllocated === calc!.totals.aAdjusted ? 'conserved ✓' : 'not conserved'} />
      <Stat label="Ancillary CCR" value={ccr ? fmtUnit('ccr', ccr) : '—'} sub={`D payable ${pay ? fmtMoney(pay) : '—'}`} />
      <Stat label="Rule pack" value={<span className="mono text-base">{ws.pack.id}</span>} sub={ws.pack.title} />
    </div>
  )
}

function validate(def: CellDef, raw: string): { ok: true; value: string | null } | { ok: false; error: string } {
  const t = raw.trim()
  if (def.kind === 'text') return { ok: true, value: raw }
  if (t === '') return { ok: true, value: null }
  if (def.kind === 'decimal') {
    const v = parseUserDecimal(t)
    return v === null ? { ok: false, error: `"${raw}" is not a valid decimal` } : { ok: true, value: v }
  }
  if (def.kind === 'date') return isIsoDate(t) ? { ok: true, value: t } : { ok: false, error: `"${raw}" is not a YYYY-MM-DD date` }
  if (def.kind === 'boolean') {
    const l = t.toLowerCase()
    if (['true', 'yes', 'y', '1'].includes(l)) return { ok: true, value: 'true' }
    if (['false', 'no', 'n', '0'].includes(l)) return { ok: true, value: 'false' }
    return { ok: false, error: `"${raw}" is not true/false` }
  }
  return { ok: true, value: t }
}

function SheetGrid({ sheet }: { sheet: SheetDef }) {
  const ws = useWs()
  const { doc, calc, findings, selection } = ws
  const report = doc!.report
  const form = report.header.form
  const readOnly = report.header.status === 'F0'
  const [reason, setReason] = useState('Auditor adjustment')
  const gridRef = useRef<HTMLTableElement>(null)

  const rows = useMemo(() => {
    if (!sheet.dynamic) return sheet.rows
    return rowLines(report, sheet.id, sheet.part).map((line) => ({ line, label: `Line ${Number(line)}` }))
  }, [report, sheet])

  const drift = useMemo(() => new Map(detectDrift(report, calc!).map((d) => [d.key, d])), [report, calc])
  const sheetFindings = findings.filter((f) => f.address.startsWith(`${sheet.id}/${sheet.part}/`))
  const unknown = report.cells.filter((c) => c.sheet === sheet.id && !lookupCell(form, keyOf(c)))
  const refs = LIBRARY.filter((l) => sheet.regRefs.includes(l.id))

  useEffect(() => {
    if (!selection.key || !selection.nonce) return
    const el = document.getElementById(`cell-${selection.key}`)
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el.classList.remove('flash')
      void el.offsetWidth
      el.classList.add('flash')
      const inp = el.querySelector('input,select') as HTMLElement | null
      inp?.focus()
    }
  }, [selection.key, selection.nonce])

  const commit = (def: CellDef, raw: string): boolean => {
    const v = validate(def, raw)
    if (!v.ok) {
      ws.toast('error', `${shortAddress(def.key)}: ${v.error}`)
      return false
    }
    const cur = cellValue(report, calc!, def.key)
    if (cur === v.value || (cur === null && v.value === null)) return true
    ws.setCell(def.key, v.value, `Edit ${shortAddress(def.key)} ${def.label}`, reason)
    return true
  }

  const move = (r: number, c: number) => {
    const el = gridRef.current?.querySelector(`[data-r="${r}"][data-c="${c}"]`) as HTMLInputElement | null
    el?.focus()
    el?.select?.()
  }

  const onPaste = (e: ClipboardEvent<HTMLInputElement>, r0: number, c0: number) => {
    const text = e.clipboardData.getData('text/plain')
    if (!/[\t\n]/.test(text.trim())) return
    e.preventDefault()
    const matrix = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'))
    const updates: [string, string | null][] = []
    const errors: string[] = []
    matrix.forEach((row, dr) =>
      row.forEach((raw, dc) => {
        const r = rows[r0 + dr], col = sheet.cols[c0 + dc]
        if (!r || !col) return errors.push(`paste exceeds grid at row ${dr + 1}, col ${dc + 1}`)
        const key = k(sheet.id, sheet.part, r.line, col.col)
        const def = lookupCell(form, key)
        if (!def || def.role !== 'input') return errors.push(`${shortAddress(key)} is not an input`)
        const v = validate(def, raw)
        if (!v.ok) return errors.push(`${shortAddress(key)}: ${v.error}`)
        updates.push([key, v.value])
      }),
    )
    if (errors.length) {
      ws.toast('error', `Paste rejected (all-or-nothing): ${errors.slice(0, 2).join('; ')}${errors.length > 2 ? ` (+${errors.length - 2})` : ''}`)
      return
    }
    ws.setCells(updates, `Paste ${updates.length} cell(s) into ${sheet.id}`, reason)
  }

  const addRow = () => {
    const line = nextRowLine(report, sheet.id, sheet.part)
    const p = catalogFor(form).profile
    const init: [string, string | null][] =
      sheet.id === 'A-6'
        ? [[k('A-6', '0', line, 1), p.routineLine], [k('A-6', '0', line, 2), p.ancillaryLine], [k('A-6', '0', line, 3), null], [k('A-6', '0', line, 4), '']]
        : [[k('A-8', '0', line, 1), p.agLine], [k('A-8', '0', line, 2), null], [k('A-8', '0', line, 3), '']]
    ws.setCells(init, `Add ${sheet.id} line ${Number(line)}`, reason)
  }
  const delRow = (line: string) => ws.setCells(sheet.cols.map((c) => [k(sheet.id, sheet.part, line, c.col), undefined] as [string, undefined]), `Delete ${sheet.id} line ${Number(line)}`, reason)

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-ink-800">
              Worksheet {sheet.id}
              {sheet.part !== '0' && <span className="text-slate-400"> Part {sheet.part}</span>}
            </h2>
            <span className="text-sm font-medium text-slate-600">{sheet.title}</span>
          </div>
          <p className="mt-0.5 max-w-3xl text-xs text-slate-500">{sheet.description}</p>
        </div>
        <div className="flex flex-wrap justify-end gap-1">
          {refs.map((r) => (
            <button key={r.id} title={r.title} onClick={() => ws.setView('compliance')} className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-sky-100">
              § {r.id}
            </button>
          ))}
        </div>
      </div>
      {doc!.audit && (
        <div className="flex items-center gap-2 rounded border border-fuchsia-300 bg-fuchsia-50 px-3 py-1.5 text-xs text-fuchsia-900">
          <b>Auditor Mode</b> — edits are recorded as ordered adjustments. Reason:
          <input className="w-80 rounded border border-fuchsia-300 bg-white px-2 py-0.5" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      )}
      {readOnly && <div className="rounded border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs text-violet-900">F0 filing snapshot — immutable. Clone to A0 in the MCRX Workbench to edit.</div>}
      {sheet.id === 'S-2' && <div className="text-[11px] text-slate-500">L3 C1/C2 and L20 C1/C2 alias the file header (provider name, CCN, FYB, FYE) and stay synchronized on edit.</div>}

      <div className="scroll-thin overflow-auto rounded-md border border-slate-200 bg-white shadow-sm">
        <table ref={gridRef} className="grid-table w-full text-xs">
          <thead>
            <tr>
              <th className="w-14 bg-slate-100 px-2 py-1.5 text-left text-[10px] font-semibold text-slate-500">Line</th>
              <th className="min-w-48 bg-slate-100 px-2 py-1.5 text-left text-[10px] font-semibold text-slate-500">Description</th>
              {sheet.cols.map((c) => (
                <th key={c.col} className="min-w-28 bg-slate-100 px-2 py-1.5 text-right text-[10px] font-semibold text-slate-600">
                  <div className="mono text-slate-400">C{Number(c.col)}</div>
                  {c.label}
                </th>
              ))}
              {sheet.dynamic && <th className="w-10 bg-slate-100" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={r.line}>
                <td className="mono bg-slate-50 px-2 py-1 text-slate-500">{r.line}</td>
                <td className="bg-slate-50 px-2 py-1 font-medium text-slate-700">{r.label}</td>
                {sheet.cols.map((c, ci) => {
                  const key = k(sheet.id, sheet.part, r.line, c.col)
                  const def = lookupCell(form, key)
                  if (!def) return <td key={c.col} className="bg-[repeating-linear-gradient(45deg,#f8fafc,#f8fafc_4px,#eef2f7_4px,#eef2f7_8px)]" />
                  const value = cellValue(report, calc!, key)
                  const cf = findings.filter((f) => f.address === key)
                  return (
                    <td key={c.col} id={`cell-${key}`} className={cx('relative p-0', selection.key === key && 'outline-2 -outline-offset-2 outline-sky-600')} onClick={() => ws.setSelection({ ...selection, key })}>
                      {def.role === 'input' && !readOnly ? (
                        <InputCell def={def} value={value} r={ri} c={ci} onCommit={(raw) => commit(def, raw)} onMove={move} onPaste={(e) => onPaste(e, ri, ci)} onFocus={() => ws.setSelection({ sheet: sheet.id, part: sheet.part, key })} />
                      ) : (
                        <div className={cx('cell-derived', def.kind === 'text' && 'text-left', value === null && 'text-slate-300')} title={calc!.prov.get(key)?.formula ?? def.label}>
                          {value === null ? (def.role === 'derived' ? 'null' : '') : fmtUnit(def.unit, value)}
                          {drift.has(key) && <span title="Imported snapshot differs from recalculation" className="ml-1 text-amber-600">Δ</span>}
                        </div>
                      )}
                      {cf.length > 0 && <span className={cx('absolute top-0 left-0 h-0 w-0 border-t-[7px] border-r-[7px] border-r-transparent', cf.some((f) => f.level === 'I') ? 'border-t-red-600' : cf.some((f) => f.level === 'II') ? 'border-t-amber-500' : 'border-t-violet-500')} title={cf.map((f) => `${f.code}: ${f.message}`).join('\n')} />}
                    </td>
                  )
                })}
                {sheet.dynamic && (
                  <td className="px-1 text-center">
                    {!readOnly && (
                      <button className="text-slate-400 hover:text-red-600" title="Delete line" onClick={() => delRow(r.line)}>
                        ✕
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={sheet.cols.length + 3} className="px-3 py-4 text-center text-slate-500">
                  No lines.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {sheet.dynamic && !readOnly && (
        <Button onClick={addRow}>+ Add {sheet.id} line</Button>
      )}
      {sheet.id === 'E' && <SettlementExtras />}
      {unknown.length > 0 && <RetainedCells cells={unknown} />}
      <Panel title={`Edits on this worksheet (${sheetFindings.length})`} dense>
        {sheetFindings.length === 0 ? (
          <div className="px-3 py-2 text-xs text-emerald-700">✓ No Level I/II findings on {sheet.id}/{sheet.part}.</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sheetFindings.map((f, i) => (
              <li key={i} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                <LevelBadge level={f.level} />
                <span className="mono font-semibold">{f.code}</span>
                <span className="flex-1">{f.message}</span>
                <button className="mono text-sky-700 hover:underline" onClick={() => ws.jumpTo(f.address)}>
                  {shortAddress(f.address)}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}

function RetainedCells({ cells, title }: { cells: import('../engine/types').Cell[]; title?: string }) {
  return (
    <Panel title={title ? `${title} · Retained cells (${cells.length})` : `Retained cells (${cells.length})`}>
      <div className="max-h-80 overflow-auto">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-slate-100">
            <tr>{['Part', 'Line', 'Column', 'Kind', 'Value'].map((label) => <th key={label} className="px-2 py-1">{label}</th>)}</tr>
          </thead>
          <tbody>
            {cells.slice().sort(compareAddress).map((c) => (
              <tr key={keyOf(c)} className="border-t border-slate-100">
                {[c.part, c.line, c.col, c.kind, c.value ?? '—'].map((value, i) => <td key={i} className="break-words px-2 py-1">{value}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

function InputCell({ def, value, r, c, onCommit, onMove, onPaste, onFocus }: {
  def: CellDef; value: string | null; r: number; c: number
  onCommit: (raw: string) => boolean; onMove: (r: number, c: number) => void; onPaste: (e: ClipboardEvent<HTMLInputElement>) => void; onFocus: () => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  if (def.kind === 'boolean')
    return (
      <select data-r={r} data-c={c} className="cell-input text" value={value ?? ''} onFocus={onFocus} onChange={(e) => onCommit(e.target.value)}>
        <option value="">(null)</option>
        <option value="true">true — confirmed</option>
        <option value="false">false</option>
      </select>
    )
  const shown = draft ?? (value === null ? '' : def.kind === 'decimal' ? fmtUnit(def.unit, value) : value)
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (draft !== null && !onCommit(draft)) return
      setDraft(null)
      onMove(e.key === 'ArrowUp' ? r - 1 : r + 1, c)
    } else if (e.key === 'Escape') setDraft(null)
  }
  return (
    <input
      data-r={r}
      data-c={c}
      className={cx('cell-input', def.kind !== 'decimal' && 'text')}
      value={shown}
      placeholder={def.kind === 'date' ? 'YYYY-MM-DD' : ''}
      onFocus={(e) => {
        onFocus()
        setDraft(value ?? '')
        requestAnimationFrame(() => e.target.select())
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null) onCommit(draft)
        setDraft(null)
      }}
      onKeyDown={onKey}
      onPaste={onPaste}
      aria-label={`${def.label} ${def.key}`}
      title={`${def.label} — input (${def.kind})`}
    />
  )
}

function SettlementExtras() {
  const ws = useWs()
  const { doc, calc, pack } = ws
  const p = catalogFor(doc!.report.header.form).profile
  if (p.isHospital)
    return calc!.reh ? (
      <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Provider type 12 (Rural Emergency Hospital) recognized under {pack.id}: PPS settlement projection unavailable for REH.</div>
    ) : null
  return (
    <Panel title="SNF annual PPS sensitivity (illustrative — never added to E1)">
      <div className="flex flex-wrap items-end gap-3 text-xs">
        <label className="flex flex-col gap-0.5">
          Prior unadjusted base
          <input className="num w-40 rounded border border-slate-300 px-2 py-1 text-right" value={doc!.snf.base} onChange={(e) => ws.setDocMeta((d) => ({ ...d, snf: { ...d.snf, base: e.target.value.replace(/,/g, '') } }))} placeholder="e.g. 1000000" />
        </label>
        <label className="flex flex-col gap-0.5">
          Labor share
          <input className="num w-28 rounded border border-slate-300 px-2 py-1 text-right" value={doc!.snf.laborShare} onChange={(e) => ws.setDocMeta((d) => ({ ...d, snf: { ...d.snf, laborShare: e.target.value } }))} placeholder="e.g. 0.7" />
        </label>
        <div className="mono text-[11px] text-slate-500">{calc!.snfSensitivity?.formula}</div>
        <div className="ml-auto text-right">
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Sensitivity estimate</div>
          <div className="num text-lg font-semibold">{calc!.snfSensitivity?.value ? fmtMoney(calc!.snfSensitivity.value) : '—'}</div>
        </div>
      </div>
      <div className="mt-1 text-[11px] text-slate-500">
        {RATE_LABELS.snfPpsUpdateFactor} {pack.rates.snfPpsUpdateFactor} · {RATE_LABELS.snfWageIndex} {pack.rates.snfWageIndex} (pack {pack.id}). SNF has no hospital DSH or IME.
      </div>
    </Panel>
  )
}

function Inspector() {
  const ws = useWs()
  const { doc, calc, selection, findings, pack, originalCalc } = ws
  const key = selection.key
  const form = doc!.report.header.form
  const def = key ? lookupCell(form, key) : null
  if (!key || !def)
    return (
      <aside className="scroll-thin overflow-auto border-l border-slate-300 bg-white p-3 text-xs text-slate-500">
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider">Cell inspector</div>
        Select a cell to see its address, role, formula provenance, dependencies, rule-pack rates and edits.
        <RecentActivity />
      </aside>
    )
  const value = cellValue(doc!.report, calc!, key)
  const prov = calc!.prov.get(key)
  const imported = doc!.original.report.cells.find((c) => keyOf(c) === key)?.value
  const orig = originalCalc ? cellValue(doc!.audit!.base, originalCalc, key) : undefined
  const cf = findings.filter((f) => f.address === key)
  return (
    <aside className="scroll-thin space-y-3 overflow-auto border-l border-slate-300 bg-white p-3 text-xs">
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Cell inspector</div>
        <div className="mono mt-1 text-sm font-semibold text-ink-800">{key}</div>
        <div className="text-slate-600">{def.label}</div>
        <div className="mt-1 flex gap-1">
          <Badge tone={def.role === 'input' ? 'sky' : 'slate'}>{def.role}</Badge>
          <Badge>{def.kind}</Badge>
          {def.required && <Badge tone="amber">required</Badge>}
        </div>
      </div>
      <div className="rounded border border-slate-200 bg-slate-50 p-2">
        <div className="text-[10px] uppercase tracking-wider text-slate-500">Value</div>
        <div className="num text-base font-semibold">{value === null ? <span className="text-slate-400">null (unevaluated)</span> : fmtUnit(def.unit, value)}</div>
        {value !== null && def.kind === 'decimal' && <div className="mono text-[10px] text-slate-400">canonical {value}</div>}
        {orig !== undefined && orig !== value && <div className="mt-1 text-fuchsia-700">Original: {orig === null ? 'null' : fmtUnit(def.unit, orig)}</div>}
        {def.role === 'derived' && imported !== undefined && <div className="mt-1 text-slate-500">Imported snapshot: {imported ?? 'nil'}</div>}
      </div>
      {prov && (
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Formula provenance</div>
          <div className="mono mt-1 rounded bg-ink-800 p-2 text-[11px] text-teal-200">{prov.formula}</div>
          {prov.note && <div className="mt-1 text-amber-700">{prov.note}</div>}
          {prov.rates && prov.rates.length > 0 && (
            <div className="mt-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Rates (pack {pack.id})</div>
              {prov.rates.map((r) => (
                <div key={r.name} className="flex justify-between">
                  <span>{RATE_LABELS[r.name]}</span>
                  <span className="mono">{r.value}</span>
                </div>
              ))}
            </div>
          )}
          {prov.deps.length > 0 && (
            <div className="mt-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Depends on</div>
              <ul className="mt-0.5 space-y-0.5">
                {prov.deps.map((d) => {
                  const dd = lookupCell(form, d)
                  const dv = cellValue(doc!.report, calc!, d)
                  return (
                    <li key={d} className="flex items-center justify-between gap-2">
                      <button className="mono text-sky-700 hover:underline" onClick={() => ws.jumpTo(d)}>
                        {shortAddress(d)}
                      </button>
                      <span className="truncate text-slate-500">{dd?.label}</span>
                      <span className="num shrink-0">{dv === null ? '—' : dd ? fmtUnit(dd.unit, dv) : dv}</span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
      )}
      {def.role === 'input' && <Dependents cellKey={key} />}
      {cf.length > 0 && (
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Edits</div>
          {cf.map((f, i) => (
            <div key={i} className="mt-1 rounded border border-slate-200 p-2">
              <div className="flex items-center gap-1">
                <LevelBadge level={f.level} /> <span className="mono font-semibold">{f.code}</span>
              </div>
              <div className="mt-1">{f.message}</div>
              <div className="mt-1 text-slate-500">{f.remediation}</div>
            </div>
          ))}
        </div>
      )}
      <RecentActivity />
    </aside>
  )
}

function Dependents({ cellKey }: { cellKey: string }) {
  const ws = useWs()
  const users = [...ws.calc!.prov.entries()].filter(([, p]) => p.deps.includes(cellKey)).map(([key]) => key)
  if (!users.length) return null
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Feeds into</div>
      <div className="mt-0.5 flex flex-wrap gap-1">
        {users.map((u) => (
          <button key={u} onClick={() => ws.jumpTo(u)} className="mono rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-sky-800 hover:bg-sky-100">
            {shortAddress(u)}
          </button>
        ))}
      </div>
    </div>
  )
}

function RecentActivity() {
  const { doc } = useWs()
  return (
    <div className="mt-4">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Transaction log</div>
      <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600">
        {doc!.log.slice(0, 12).map((l, i) => (
          <li key={i}>
            <span className="mono text-slate-400">{l.at.slice(11)}</span> {l.label}
          </li>
        ))}
      </ul>
    </div>
  )
}

