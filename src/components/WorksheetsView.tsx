import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { compareAddress, k, keyOf, parseKey, shortAddress } from '../engine/address'
import { cellAliases, cellLineage, cellValue, detectDrift, type CalcResult } from '../engine/calc'
import { catalogFor, lookupCell, sheetKey, type CellDef, type SheetDef } from '../engine/catalog'
import { fmtMoney, parseUserDecimal } from '../engine/decimal'
import { findingAddresses, isAcknowledged, normalizeSheetPart, summarizeBySheet, type EditFinding } from '../engine/edits'
import { cellMap, nextRowLine, rowLines } from '../engine/report'
import { isIsoDate, RATE_LABELS } from '../engine/rulepack'
import { cmsCatalogFor, type CmsWorksheet } from '../data/cmsCatalog'
import { buildCmsGrid, cmsCellDef, cmsInstance, filterCmsGrid, hasCmsValue } from '../engine/cmsGrid'
import { describeWkshtCd } from '../engine/cmsWorksheets'
import { LIBRARY } from '../data/library'
import { useWs } from '../state/workspace'
import { Badge, Button, cx, fmtUnit, LevelBadge, Panel, Stat } from './ui'

interface WorksheetEntry {
  id: string
  part: string
  title: string
  group: string
  navigationTitle?: string
  layout?: CmsWorksheet
  instance?: string
}

function worksheetGroup(sheet: string) {
  if (sheet.startsWith('S')) return 'Statistics & Certification'
  if (sheet.startsWith('A')) return 'Trial Balance'
  if (/^[BC]/.test(sheet)) return 'Cost Allocation'
  if (/^[DE]/.test(sheet)) return 'Settlement'
  if (sheet.startsWith('G')) return 'Financial Statements'
  if (/^[H-O](-|$)/.test(sheet)) return 'Facility Components'
  return 'Medicaid'
}

export function WorksheetsView() {
  const ws = useWs()
  const { doc, calc, selection } = ws
  const report = doc!.report
  const form = report.header.form
  const cat = catalogFor(form)
  const layouts = cmsCatalogFor(form).worksheets
  const [engineView, setEngineView] = useState(false)
  const [populated, setPopulated] = useState(false)
  const stored = useMemo(() => cellMap(report), [report])
  const entries = useMemo(() => {
    const result: WorksheetEntry[] = []
    for (const layout of layouts) {
      const group = worksheetGroup(layout.sheet)
      const legacyTitle = cat.sheets.find((sheet) => sheet.id === layout.sheet && sheet.part === layout.part)?.title
      const navigationTitle = (layout.sheet === 'A' || (layout.sheet === 'S' && layout.part === 'I')) ? legacyTitle : undefined
      result.push({ id: layout.sheet, part: layout.part, title: layout.title, navigationTitle, group, layout })
      const instances = new Set(report.cells.flatMap((c) => {
        const coordinate = c.cmsKey ? parseKey(c.cmsKey) : c
        return coordinate.sheet === layout.sheet && cmsInstance(coordinate.part, layout.part) ? [coordinate.part] : []
      }))
      for (const part of instances) {
        const code = part.slice(layout.part.length + 1)
        const detail = code.startsWith('CMS-') ? describeWkshtCd(form, code.slice(4)) : code
        result.push({ id: layout.sheet, part, title: `${layout.title} · ${detail}`, group, layout, instance: part })
      }
    }
    for (const sheet of cat.sheets) {
      if (!result.some((entry) => entry.id === sheet.id && entry.part === sheet.part)) result.push(sheet)
    }
    for (const cell of report.cells) {
      if (!cell.cmsKey && !result.some((entry) => entry.id === cell.sheet && (entry.part === cell.part || `${entry.part}-CMS` === cell.part || `${entry.part}-LABEL` === cell.part || `${entry.part}-HEADING` === cell.part)))
        result.push({ id: cell.sheet, part: cell.part, title: 'Imported worksheet', group: 'Retained worksheets' })
    }
    return result
  }, [cat, form, layouts, report])
  const selectedCell = selection.key ? stored.get(selection.key) : undefined
  const jumpAddress = selection.nonce && selectedCell?.cmsKey ? parseKey(selectedCell.cmsKey) : selection
  const jumpPart = normalizeSheetPart(jumpAddress.part)
  const current = entries.find((s) => s.id === jumpAddress.sheet && (s.part === jumpAddress.part || s.part === jumpPart || `${s.part}-CMS` === jumpAddress.part)) ?? entries[0]
  const legacy = cat.sheets.find((s) => s.id === current.id && s.part === current.part)
  const grid = useMemo(() => current.layout && buildCmsGrid(form, current.layout, stored, calc!.derived, current.instance),
    [form, current, stored, calc])
  return (
    <div className="grid h-full min-h-0 grid-cols-[230px_minmax(0,1fr)_310px]">
      <Navigator entries={entries} current={current} />
      <div className="scroll-thin min-w-0 overflow-auto p-3">
        <SummaryStrip />
        {current.layout &&
          <div className="mb-3 flex flex-wrap gap-2" aria-label="Worksheet view">
            <Button aria-pressed={!engineView && !populated} onClick={() => { setEngineView(false); setPopulated(false) }}>Full CMS Grid</Button>
            <Button aria-pressed={!engineView && populated} onClick={() => { setEngineView(false); setPopulated(true) }}>Populated only</Button>
            {legacy && <Button aria-pressed={engineView} onClick={() => setEngineView(true)}>Engine fields</Button>}
          </div>}
        {grid && !(engineView && legacy)
          ? <CmsSheetGrid key={`${form}/${current.id}/${current.part}`} entry={current} populated={populated} grid={grid} />
          : legacy ? <SheetGrid key={`${form}/${legacy.id}/${legacy.part}`} sheet={legacy} />
            : <RetainedCells cells={report.cells.filter((c) => c.sheet === current.id && c.part === current.part)} title={`Worksheet ${current.id}${current.part === '0' ? '' : `/${current.part}`}`} />}
      </div>
      <Inspector />
    </div>
  )
}

function Navigator({ entries, current }: { entries: WorksheetEntry[]; current: WorksheetEntry }) {
  const ws = useWs()
  const { doc, calc, findings, pack } = ws
  const open = findings.filter((f) => f.level !== 'II' || !isAcknowledged(doc!.acks, pack.id, f))
  const counts = summarizeBySheet(open)
  const valueCounts = useMemo(() => {
    const report = doc!.report
    const stored = cellMap(report)
    return new Map(entries.map((entry) => {
      const grid = entry.layout && buildCmsGrid(report.header.form, entry.layout, stored, calc!.derived, entry.instance)
      const count = grid
        ? grid.countValues()
        : new Set([...report.cells.filter((cell) => cell.sheet === entry.id && cell.part === entry.part && hasCmsValue(cell.value)).map(keyOf),
          ...[...calc!.derived].filter(([key, value]) => key.startsWith(`${entry.id}/${entry.part}/`) && hasCmsValue(value)).map(([key]) => key)]).size
      return [entry, count]
    }))
  }, [doc, calc, entries])
  const [hideEmpty, setHideEmpty] = useState(false)
  const [collapsed, setCollapsed] = useState<string[]>([])
  const visible = hideEmpty ? entries.filter((entry) => valueCounts.get(entry)) : entries
  const groups = [...new Set(visible.map((entry) => entry.group))]
  return (
    <aside className="scroll-thin overflow-auto border-r border-slate-300 bg-white" aria-label="Worksheet Navigator">
      <div className="sticky top-0 border-b border-slate-200 bg-white px-3 py-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Worksheet Navigator</div>
        <label className="mt-1 flex cursor-pointer items-center gap-1.5 text-xs">
          <input type="checkbox" className="accent-sky-600" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} />
          Hide empty worksheets
        </label>
      </div>
      {!visible.length && <p className="p-3 text-xs text-slate-600">No populated worksheets.</p>}
      {groups.map((group) => {
        const expanded = !collapsed.includes(group)
        return (
          <div key={group} className="py-1">
            <button type="button" aria-expanded={expanded}
              onClick={() => setCollapsed((prev) => prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group])}
              className="flex w-full items-center gap-1 px-2 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wider text-slate-600 hover:bg-slate-100">
              <span aria-hidden="true" className="w-3 text-center">{expanded ? '▾' : '▸'}</span>
              {group}
            </button>
            {expanded && visible.filter((entry) => entry.group === group).map((entry) => {
              const c = counts.get(sheetKey({ sheet: entry.id, part: entry.part }))
              const address = `${entry.id}${entry.part === '0' ? '' : `/${entry.part}`}`
              return (
                <button key={address} type="button" aria-current={entry === current ? 'true' : undefined}
                  onClick={() => ws.setSelection({ sheet: entry.id, part: entry.part })}
                  title={entry.group === 'Retained worksheets' ? `${valueCounts.get(entry)} populated cells` : undefined}
                  className={cx('flex w-full items-center gap-1.5 px-3 py-1 text-left text-xs', entry === current ? 'bg-sky-100 font-semibold text-sky-900' : 'text-slate-700 hover:bg-slate-100')}>
                  <span className="mono w-14 shrink-0 truncate text-[11px]" title={address}>{address}</span>
                  {entry.group !== 'Retained worksheets' && <>
                    <span className="min-w-0 flex-1 truncate" title={entry.title}>{entry.navigationTitle ?? entry.title}</span>
                    <span className="mono text-slate-600" title="Populated cells">{valueCounts.get(entry)}</span>
                  </>}
                  {!!c?.I && <span title="Level I findings" className="rounded bg-red-600 px-1 text-[10px] font-bold text-white">{c.I}</span>}
                  {!!c?.II && <span title="Level II findings" className="rounded bg-amber-400 px-1 text-[10px] font-bold text-ink-900">{c.II}</span>}
                </button>
              )
            })}
          </div>
        )
      })}
    </aside>
  )
}

function expandAliases(calc: CalcResult, keys: string[]): Set<string> {
  const out = new Set<string>()
  for (const key of keys) for (const a of cellAliases(calc, key)) out.add(a)
  return out
}

function CmsSheetGrid({ entry, grid, populated }: { entry: WorksheetEntry; grid: ReturnType<typeof buildCmsGrid>; populated: boolean }) {
  const ws = useWs()
  const readOnly = ws.doc!.report.header.status === 'F0'
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<string>()
  const [reason, setReason] = useState('Auditor adjustment')
  const table = useRef<HTMLTableElement>(null)
  const { rows, columns } = useMemo(() => filterCmsGrid(grid, populated, search), [grid, populated, search])
  const findingByKey = useMemo(() => summarizeFindings(ws.findings, ws.calc!), [ws.findings, ws.calc])
  const lineage = useMemo(() => (ws.selection.key ? cellLineage(ws.calc!, ws.selection.key) : { fedBy: [], feedsInto: [] }), [ws.calc, ws.selection.key])
  const activeSet = useMemo(() => (ws.selection.key ? cellAliases(ws.calc!, ws.selection.key) : new Set<string>()), [ws.calc, ws.selection.key])
  const fedBySet = useMemo(() => expandAliases(ws.calc!, lineage.fedBy), [ws.calc, lineage.fedBy])
  const feedsIntoSet = useMemo(() => expandAliases(ws.calc!, lineage.feedsInto), [ws.calc, lineage.feedsInto])
  const worksheetFindings = ws.findings.filter((finding) =>
    findingAddresses(finding).some((addr) => {
      const [sheet, part] = addr.split('/')
      return sheet === entry.id && normalizeSheetPart(part ?? '0') === entry.part
    }))

  useEffect(() => {
    if (!ws.selection.key || !ws.selection.nonce) return
    for (const k2 of activeSet) {
      const el = document.getElementById(`cms-cell-${k2}`)
      if (el) {
        el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
        break
      }
    }
  }, [ws.selection.key, ws.selection.nonce, activeSet])

  const select = (key: string, editable: boolean) => {
    ws.setSelection({ sheet: entry.id, part: entry.part, key })
    setEditing(editable ? key : undefined)
  }
  const move = (r: number, c: number) => {
    setEditing(undefined)
    table.current?.querySelector<HTMLTableCellElement>(`td[data-r="${r}"][data-c="${c}"]`)?.focus()
  }
  const paste = (event: ClipboardEvent<HTMLInputElement>, startRow: number, startCol: number) => {
    const text = event.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '')
    if (!/[\t\n]/.test(text)) return
    event.preventDefault()
    const changes: [string, string | null][] = []
    const matrix = text.split('\n').map((line) => line.split('\t'))
    for (const [r, values] of matrix.entries()) {
      for (const [c, raw] of values.entries()) {
        const row = rows[startRow + r], col = columns[startCol + c]
        const def = row && col && grid.cell(row, col).def
        if (!def || def.role !== 'input') {
          ws.toast('error', 'Paste extends beyond the grid or includes a calculated field.')
          return
        }
        const result = validate(def, raw)
        if (!result.ok) {
          ws.toast('error', result.error)
          return
        }
        changes.push([def.key, result.value])
      }
    }
    ws.setCells(changes, `Paste ${changes.length} cells into ${entry.id}`, reason)
    setEditing(undefined)
  }

  let section: string | undefined
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-ink-800">Worksheet {entry.id}{entry.part !== '0' && ` / ${entry.part}`} · {entry.title}</h2>
        <input aria-label="Find worksheet lines" placeholder="Find line or description" className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
          value={search} onChange={(event) => { setSearch(event.target.value); setEditing(undefined) }} />
      </div>
      {readOnly && <p className="text-xs text-violet-900">F0 filing snapshot. Clone to A0 in the MCRX Workbench to edit.</p>}
      {ws.doc!.audit && <label className="flex items-center gap-2 text-xs">Audit adjustment reason
        <input className="rounded border border-slate-300 bg-white px-2 py-1" value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>}
      <div className="scroll-thin max-h-[65vh] overflow-auto rounded-md border border-slate-200 bg-white shadow-sm">
        <table ref={table} className="grid-table cms-grid min-w-full text-xs" aria-label={`CMS worksheet ${entry.id}/${entry.part}`}>
          <thead><tr>
            <th scope="col" className="cms-line bg-slate-100 px-2 py-2 text-left">Line</th>
            <th scope="col" className="cms-description bg-slate-100 px-2 py-2 text-left">Description</th>
            {columns.map((col) => <th scope="col" key={col.col} className="min-w-28 bg-slate-100 px-2 py-2 text-right" data-column={col.col}>
              <div className="mono text-slate-600">C{col.printedCol ?? (Number.isNaN(Number(col.col)) ? col.col.replace(/^0+|\.00$/g, '') : Number(col.col))}</div>
              {col.label}
            </th>)}
          </tr></thead>
          <tbody onClick={(event) => {
            const target = event.target as HTMLElement
            if (target.closest('input, select')) return
            const cell = target.closest<HTMLTableCellElement>('td[data-key]')
            if (cell?.dataset.key) select(cell.dataset.key, cell.dataset.editable === 'true')
          }} onKeyDown={(event) => {
            const target = event.target as HTMLElement
            if (!target.matches('td[data-key]')) return
            const { key, editable, r, c } = target.dataset
            if (key && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault()
              select(key, editable === 'true')
            }
            const delta = ({ ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as Record<string, number[]>)[event.key]
            if (delta) {
              event.preventDefault()
              move(Number(r) + delta[0], Number(c) + delta[1])
            }
          }}>
            {rows.map((row, ri) => {
              const sectionStart = row.section && row.section !== section
              section = row.section
              return <WorksheetLine key={row.line} section={sectionStart ? section : undefined} line={row.line} label={row.label} code={row.costCenterCode}
                total={row.isTotal} header={row.isHeader} columnCount={columns.length}>
                {columns.map((col, ci) => {
                  const { def, value } = grid.cell(row, col)
                  const editable = !readOnly && def.role === 'input'
                  const active = activeSet.has(def.key)
                  const cf = findingByKey.get(def.key)
                  const isLiveDerived = ws.calc!.derived.has(def.key)
                  const isFedBy = !active && fedBySet.has(def.key)
                  const isFeedsInto = !active && feedsIntoSet.has(def.key)
                  const address = `${entry.id}/${entry.part} L${row.line} C${col.col}`
                  const baseTitle = ws.calc!.prov.get(def.key)?.formula ?? def.label
                  const cellTitle = cf ? `${cf.map((f) => `[Level ${f.level} ${f.code}] ${f.message}`).join('\n')}\n${baseTitle}` : baseTitle
                  const hasL1 = cf?.some((f) => f.level === 'I') ?? false
                  return <td key={col.col} id={`cms-cell-${def.key}`} data-r={ri} data-c={ci} data-key={def.key} data-editable={editable}
                    data-edit-level={cf ? (hasL1 ? 'I' : 'II') : undefined}
                    tabIndex={active || (!ws.selection.key && ri === 0 && ci === 0) ? 0 : -1}
                    aria-label={`${address} ${def.label}${value === null ? '' : `: ${value}`}`}
                    title={cellTitle}
                    className={cx('relative h-7 min-w-28 px-2 py-1 focus-visible:outline-2 focus-visible:outline-sky-600',
                      def.kind === 'decimal' ? 'num text-right' : 'text-left',
                      isFedBy ? 'bg-emerald-50 ring-1 ring-inset ring-emerald-300 text-emerald-950'
                        : isFeedsInto ? 'bg-indigo-50 ring-1 ring-inset ring-indigo-300 text-indigo-950'
                          : cf ? (hasL1 ? 'bg-red-50/60 text-red-950' : 'bg-amber-50/70 text-amber-950')
                            : editable ? 'text-sky-900 hover:bg-sky-50'
                              : isLiveDerived ? 'bg-teal-50/40 font-medium text-slate-800'
                                : 'text-slate-700',
                      active && 'outline-2 -outline-offset-2 outline-sky-600', editing === def.key && 'p-0')}>
                    {editable && editing === def.key
                      ? <InputCell def={{ ...def, label: `${def.label} · ${address}` }} value={value} r={ri} c={ci} autoFocus
                        onCommit={(raw) => {
                          const result = validate(def, raw)
                          if (!result.ok) { ws.toast('error', result.error); return false }
                          if (result.value !== value) ws.setCell(def.key, result.value, `Edit ${address}`, reason)
                          return true
                        }} onMove={move} onPaste={(event) => paste(event, ri, ci)} onFocus={() => {}} onExit={() => setEditing(undefined)} />
                      : value === null ? '' : fmtUnit(def.unit, value)}
                    {cf && <span title={cf.map((finding) => finding.message).join('\n')} className={cx('pointer-events-none absolute top-0 left-0 border-t-[7px] border-r-[7px] border-r-transparent', hasL1 ? 'border-t-red-600' : 'border-t-amber-500')} />}
                  </td>
                })}
              </WorksheetLine>
            })}
            {rows.length === 0 && <tr><td className="p-3 text-center text-slate-500" colSpan={columns.length + 2}>No matching lines.</td></tr>}
          </tbody>
        </table>
      </div>
      {grid.retainedCount > 0 && <p className="text-xs text-slate-600">Retained cells ({grid.retainedCount})</p>}
      <Panel title={`Edits on this worksheet (${worksheetFindings.length})`} dense>
        {worksheetFindings.length ? <ul className="divide-y divide-slate-100">
          {worksheetFindings.map((finding) => <li key={`${finding.code}/${finding.address}`} className="flex items-center gap-2 px-3 py-1.5 text-xs">
            <LevelBadge level={finding.level} />
            <span className="mono font-semibold">{finding.code}</span>
            <span className="flex-1">{finding.message}</span>
            <button className="mono text-sky-700 hover:underline" onClick={() => { setSearch(''); ws.jumpTo(finding.address) }}>{shortAddress(finding.address)}</button>
          </li>)}
        </ul> : <p className="px-3 py-2 text-xs text-emerald-700">No Level I/II findings on this worksheet.</p>}
      </Panel>
    </div>
  )
}

function summarizeFindings(findings: EditFinding[], calc: CalcResult) {
  const byKey = new Map<string, EditFinding[]>()
  for (const finding of findings) {
    const seen = new Set<string>()
    for (const addr of findingAddresses(finding)) {
      for (const alias of cellAliases(calc, addr)) {
        if (seen.has(alias)) continue
        seen.add(alias)
        const group = byKey.get(alias)
        if (group) group.push(finding)
        else byKey.set(alias, [finding])
      }
    }
  }
  return byKey
}

function WorksheetLine({ section, line, label, code, total, header, columnCount, children }: {
  section?: string; line: string; label: string; code?: string; total?: boolean; header?: boolean; columnCount: number; children: React.ReactNode
}) {
  const background = total ? 'bg-sky-100 font-semibold' : header ? 'bg-slate-100 font-semibold' : 'bg-slate-50'
  return <>
    {section && <tr><th className="bg-slate-200 px-2 py-1 text-left text-slate-700" colSpan={columnCount + 2}>{section}</th></tr>}
    <tr data-line={line} className={total ? background : undefined}>
      <th scope="row" className={cx('cms-line mono px-2 py-1 text-left text-slate-600', background)}>{line}</th>
      <td className={cx('cms-description px-2 py-1 text-slate-800', background)}>
        {label}{code && <span className="mono ml-2 text-[10px] text-slate-500">{code}</span>}
      </td>
      {children}
    </tr>
  </>
}

function SummaryStrip() {
  const ws = useWs()
  const { doc, calc, originalCalc } = ws
  const p = catalogFor(doc!.report.header.form).profile
  const ccr = calc!.derived.get(k('C', p.cPart, p.ancillaryLine, 3))
  const pay = calc!.derived.get(k('D', 'I', p.ancillaryLine, 3))
  const s = calc!.settlement
  const isFullCms = calc!.derived.has('E/A-CMS/074.00/001.00') || calc!.derived.has('A/0-CMS/200.00/007.00')
  return (
    <div className="mb-3 grid grid-cols-5 gap-4 rounded-md border border-slate-200 bg-white px-4 py-2 shadow-sm">
      <Stat label={isFullCms ? 'Net settlement (E/A L74)' : 'Net settlement (E L15)'} value={s === null ? '—' : fmtMoney(s)} tone={s === null ? 'muted' : s.startsWith('-') ? 'neg' : 'pos'} sub={originalCalc?.settlement ? `original ${fmtMoney(originalCalc.settlement)}` : 'balance due provider'} />
      <Stat label="A adjusted total" value={calc!.totals.aAdjusted ? fmtMoney(calc!.totals.aAdjusted) : '—'} sub={`pre-adjustment ${calc!.totals.aPre ? fmtMoney(calc!.totals.aPre) : '—'}`} />
      <Stat label="B allocated total" value={calc!.totals.bAllocated ? fmtMoney(calc!.totals.bAllocated) : '—'} sub={calc!.totals.bAllocated === calc!.totals.aAdjusted ? 'conserved ✓' : 'not conserved'} />
      <Stat label="Ancillary CCR" value={ccr ? fmtUnit('ccr', ccr) : '—'} sub={pay ? `D payable ${fmtMoney(pay)}` : 'C/I L60 cost-to-charge'} />
      <Stat label="CMS Rule pack" value={<span className="mono text-base">{ws.pack.id}</span>} sub={ws.pack.title} />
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
  const lineage = useMemo(() => (selection.key ? cellLineage(calc!, selection.key) : { fedBy: [], feedsInto: [] }), [calc, selection.key])
  const activeSet = useMemo(() => (selection.key ? cellAliases(calc!, selection.key) : new Set<string>()), [calc, selection.key])
  const fedBySet = useMemo(() => expandAliases(calc!, lineage.fedBy), [calc, lineage.fedBy])
  const feedsIntoSet = useMemo(() => expandAliases(calc!, lineage.feedsInto), [calc, lineage.feedsInto])
  const sheetFindings = findings.filter((f) =>
    findingAddresses(f).some((addr) => {
      const [s, part] = addr.split('/')
      return s === sheet.id && normalizeSheetPart(part ?? '0') === sheet.part
    }))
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
                  if (!def) return <td key={c.col} className="cell-unavailable" />
                  const value = cellValue(report, calc!, key)
                  const aliases = cellAliases(calc!, key)
                  const cf = findings.filter((f) => findingAddresses(f).some((addr) => aliases.has(addr)))
                  const hasL1 = cf.some((f) => f.level === 'I')
                  const active = activeSet.has(key)
                  const isFedBy = !active && fedBySet.has(key)
                  const isFeedsInto = !active && feedsIntoSet.has(key)
                  return (
                    <td
                      key={c.col}
                      id={`cell-${key}`}
                      data-edit-level={cf.length ? (hasL1 ? 'I' : 'II') : undefined}
                      className={cx(
                        'relative p-0',
                        active && 'outline-2 -outline-offset-2 outline-sky-600',
                        isFedBy && 'bg-emerald-50 ring-1 ring-inset ring-emerald-300',
                        isFeedsInto && 'bg-indigo-50 ring-1 ring-inset ring-indigo-300',
                        !isFedBy && !isFeedsInto && cf.length > 0 && (hasL1 ? 'bg-red-50/60' : 'bg-amber-50/70'),
                      )}
                      onClick={() => ws.setSelection({ ...selection, key })}
                    >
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

function InputCell({ def, value, r, c, onCommit, onMove, onPaste, onFocus, autoFocus, onExit }: {
  def: CellDef; value: string | null; r: number; c: number; autoFocus?: boolean; onExit?: () => void
  onCommit: (raw: string) => boolean; onMove: (r: number, c: number) => void; onPaste: (e: ClipboardEvent<HTMLInputElement>) => void; onFocus: () => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const pendingEdit = useRef<string | null>(null)
  if (def.kind === 'boolean')
    return (
      <select autoFocus={autoFocus} onBlur={onExit} onKeyDown={(event) => { if (event.key === 'Escape') onExit?.() }} data-r={r} data-c={c} className="cell-input text" value={value ?? ''} onFocus={onFocus} onChange={(e) => onCommit(e.target.value)}>
        <option value="">(null)</option>
        <option value="true">true — confirmed</option>
        <option value="false">false</option>
      </select>
    )
  const shown = draft ?? (value === null ? '' : def.kind === 'decimal' ? fmtUnit(def.unit, value) : value)
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (pendingEdit.current !== null && !onCommit(pendingEdit.current)) return
      pendingEdit.current = null
      setDraft(null)
      onMove(e.key === 'ArrowUp' ? r - 1 : r + 1, c)
    } else if (e.key === 'Escape') {
      pendingEdit.current = null
      setDraft(null)
      onExit?.()
    }
  }
  return (
    <input
      autoFocus={autoFocus}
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
      onChange={(e) => {
        pendingEdit.current = e.target.value
        setDraft(e.target.value)
      }}
      onBlur={() => {
        if (pendingEdit.current !== null) onCommit(pendingEdit.current)
        pendingEdit.current = null
        setDraft(null)
        onExit?.()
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
  const rawDef = key ? lookupCell(form, key) ?? cmsCellDef(form, key) : null
  const isLiveDerived = !!key && calc!.derived.has(key)
  const def = rawDef ? (isLiveDerived ? { ...rawDef, role: 'derived' as const, kind: 'decimal' as const } : rawDef) : null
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
  const lineage = cellLineage(calc!, key)
  const hasDependents = lineage.feedsInto.length > 0
  const imported = doc!.original.report.cells.find((c) => keyOf(c) === key)?.value
  const orig = originalCalc ? cellValue(doc!.audit!.base, originalCalc, key) : undefined
  const aliases = cellAliases(calc!, key)
  const cf = findings.filter((f) => findingAddresses(f).some((addr) => aliases.has(addr)))
  return (
    <aside className="scroll-thin space-y-3 overflow-auto border-l border-slate-300 bg-white p-3 text-xs">
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Cell inspector</div>
        <div className="mono mt-1 text-sm font-semibold text-ink-800">{key}</div>
        <div className="text-slate-600">{def.label}</div>
        <div className="mt-1 flex flex-wrap gap-1">
          {isLiveDerived
            ? <Badge tone="teal">live formula</Badge>
            : def.role === 'input'
              ? <Badge tone={hasDependents ? 'sky' : 'slate'}>{hasDependents ? 'input · live' : 'input · filing data'}</Badge>
              : <Badge tone="slate">{def.role}</Badge>}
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
        </div>
      )}
      <LineageList
        title="Fed by (upstream cells)"
        tone="emerald"
        keys={lineage.fedBy}
        emptyText={def.role === 'input' ? 'Direct input — no upstream cells.' : 'No upstream cell dependencies.'}
      />
      <LineageList
        title="Feeds into (downstream cells)"
        tone="indigo"
        keys={lineage.feedsInto}
        emptyText="Does not feed any calculated cells."
      />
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

function LineageList({ title, tone, keys, emptyText }: { title: string; tone: 'emerald' | 'indigo'; keys: string[]; emptyText: string }) {
  const ws = useWs()
  const { doc, calc } = ws
  const form = doc!.report.header.form
  const [expanded, setExpanded] = useState(false)
  const limit = expanded ? keys.length : 10
  const shown = keys.slice(0, limit)
  const dot = tone === 'emerald' ? 'bg-emerald-500' : 'bg-indigo-500'
  const linkTone = tone === 'emerald' ? 'text-emerald-800 hover:underline' : 'text-indigo-800 hover:underline'
  return (
    <div aria-label={title}>
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        <span className={cx('inline-block h-2 w-2 rounded-full', dot)} />
        <span>{title}</span>
        <span className="mono text-slate-400">({keys.length})</span>
      </div>
      {keys.length === 0 ? (
        <div className="mt-0.5 text-[11px] text-slate-400">{emptyText}</div>
      ) : (
        <>
          <ul className="mt-1 space-y-0.5">
            {shown.map((d) => {
              const dd = lookupCell(form, d) ?? cmsCellDef(form, d)
              const dv = cellValue(doc!.report, calc!, d)
              return (
                <li key={d} className="flex items-center justify-between gap-1.5">
                  <button className={cx('mono shrink-0 text-[11px]', linkTone)} onClick={() => ws.jumpTo(d)}>
                    {shortAddress(d)}
                  </button>
                  <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500" title={dd?.label}>{dd?.label}</span>
                  <span className="num shrink-0 text-[11px] text-slate-700">{dv === null ? '—' : dd ? fmtUnit(dd.unit, dv) : dv}</span>
                </li>
              )
            })}
          </ul>
          {keys.length > 10 && (
            <button type="button" className="mt-1 text-[11px] text-sky-700 hover:underline" onClick={() => setExpanded((e) => !e)}>
              {expanded ? 'Show fewer' : `Show all ${keys.length} cells`}
            </button>
          )}
        </>
      )}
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

