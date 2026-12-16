import { useMemo, useState } from 'react'
import { fmtMoney } from '../engine/decimal'
import { BUNDLED_PACKS, diffPacks, packsForScenario, TARGET_SHEETS, validatePackSet, type RulePack } from '../engine/rulepack'
import { simulateImpact, isNonZero } from '../engine/updates'
import { LIBRARY } from '../data/library'
import { useWs } from '../state/workspace'
import { Badge, Button, cx, Delta, download, FilePick, LevelBadge, Panel, Stat, Td, Th, readFile } from './ui'

export function UpdatesView() {
  const ws = useWs()
  const { doc, packs, pack } = ws
  const [scenario, setScenario] = useState(doc!.scenarioDate)
  const [targetId, setTargetId] = useState<string>(ws.updateAvailable ? ws.newest.id : packs.find((p) => p.id !== pack.id)?.id ?? pack.id)
  const [uploadErrors, setUploadErrors] = useState<string[]>([])
  const [showAll, setShowAll] = useState(false)
  const target = packs.find((p) => p.id === targetId) ?? pack
  const timeline = [...packs].sort((a, b) => (a.published < b.published ? -1 : 1))
  const matching = new Set(packsForScenario(packs, scenario).map((p) => p.id))
  const impact = useMemo(() => simulateImpact(doc!.report, pack, target, { snfSensitivity: doc!.snf }, scenario), [doc, pack, target, scenario])
  const diff = useMemo(() => diffPacks(pack, target), [pack, target])
  const same = target.id === pack.id

  const upload = async (bytes: Uint8Array) => {
    let raw: unknown
    try {
      raw = JSON.parse(new TextDecoder().decode(bytes))
    } catch (e) {
      setUploadErrors([`Invalid JSON: ${(e as Error).message}`])
      return
    }
    const items = Array.isArray(raw) ? raw : [raw]
    const v = validatePackSet([...packs, ...items])
    if (!v.ok) {
      setUploadErrors(v.errors)
      ws.toast('error', 'Custom rule pack rejected by schema validation.')
      return
    }
    const added = v.packs.filter((p) => !packs.some((x) => x.id === p.id))
    setUploadErrors([])
    ws.setCustomPacks((c) => [...c, ...added])
    if (added[0]) setTargetId(added[0].id)
    ws.toast('ok', added.length ? `Validated and staged ${added.map((p) => p.id).join(', ')}.` : 'Pack(s) already present (identical digest).')
  }

  const apply = () => {
    if (!confirm(`Apply ${target.id} (${target.title}) to ${doc!.fileName}? Settlement change ${impact.settlementDelta ?? 'n/a'}. You can roll back.`)) return
    ws.applyPack(target, scenario)
  }

  return (
    <div className="scroll-thin h-full overflow-auto p-4">
      <div className="mx-auto max-w-[1400px] space-y-3">
        <div className="flex flex-wrap items-end gap-4 rounded-md border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Pinned rule pack</div>
            <div className="text-base font-bold text-ink-800">
              <span className="mono">{pack.id}</span> <span className="font-medium text-slate-600">{pack.title}</span>
            </div>
          </div>
          <label className="text-xs">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Payment-date scenario</div>
            <input type="date" className="mono rounded border border-slate-300 px-2 py-1" value={scenario} onChange={(e) => setScenario(e.target.value)} />
          </label>
          <div className="flex gap-1">
            <Button onClick={() => setScenario('2025-06-30')}>FY2025 (2025-06-30)</Button>
            <Button onClick={() => setScenario('2025-10-01')}>FY2026 (2025-10-01)</Button>
            <Button onClick={() => setScenario('2026-10-01')}>FY2027 (2026-10-01)</Button>
          </div>
          <div className="text-[11px] text-slate-500">Workspace scenario: {doc!.scenarioDate}. Applicability is not inferred from FYE alone.</div>
          <div className="ml-auto flex items-center gap-2">
            {doc!.rollback && (
              <Button variant="danger" onClick={ws.rollbackPack}>
                ↶ Rollback to {doc!.rollback.packId}
              </Button>
            )}
            <FilePick accept=".json,application/json" onFile={async (f) => upload(await readFile(f))}>
              Upload custom JSON pack…
            </FilePick>
            <Button variant="ghost" onClick={() => download('mcrw-rule-pack-template.json', JSON.stringify({ ...BUNDLED_PACKS[BUNDLED_PACKS.length - 1], id: 'custom.FY2027', title: 'Custom CMS regulation override', published: '2026-10-01', supersedes: 'FY2027' }, null, 2), 'application/json')}>
              Template
            </Button>
          </div>
        </div>
        {uploadErrors.length > 0 && (
          <Panel title="Custom pack validation errors">
            <ul className="space-y-0.5 text-xs text-red-700">{uploadErrors.map((e, i) => <li key={i}>✕ {e}</li>)}</ul>
          </Panel>
        )}

        <div className="grid gap-3 lg:grid-cols-[360px_minmax(0,1fr)]">
          <Panel title="Release timeline" dense>
            <ol className="relative">
              {timeline.map((p) => (
                <li key={p.id}>
                  <button onClick={() => setTargetId(p.id)} className={cx('block w-full border-b border-slate-100 px-3 py-2 text-left', p.id === targetId ? 'bg-sky-50' : 'hover:bg-slate-50')}>
                    <div className="flex items-center gap-1.5">
                      <span className={cx('h-2.5 w-2.5 rounded-full', p.id === pack.id ? 'bg-teal-500' : matching.has(p.id) ? 'bg-sky-500' : 'bg-slate-300')} />
                      <span className="mono text-xs font-bold">{p.id}</span>
                      <span className="text-[11px] text-slate-500">{p.published}</span>
                      <span className="ml-auto flex gap-1">
                        {p.id === pack.id && <Badge tone="teal">Active</Badge>}
                        {p.id === ws.newest.id && <Badge tone="amber">Latest</Badge>}
                        {!BUNDLED_PACKS.some((b) => b.id === p.id) && <Badge tone="violet">Custom</Badge>}
                        {!matching.has(p.id) && <Badge>Comparison</Badge>}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-ink-800">{p.title}</div>
                    <div className="text-[11px] text-slate-500">
                      Payment window {p.contexts.paymentDate.from} → {p.contexts.paymentDate.to}
                      {p.supersedes && <> · supersedes <span className="mono">{p.supersedes}</span></>}
                    </div>
                    <ul className="mt-1 list-disc pl-4 text-[11px] text-slate-600">
                      {p.changelog.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                    <div className="mt-1 flex flex-wrap gap-0.5">
                      {p.sources.map((s) => (
                        <span key={s} className="mono rounded bg-slate-100 px-1 text-[9px] text-slate-600">
                          {s}
                        </span>
                      ))}
                      <span className="rounded bg-teal-50 px-1 text-[9px] text-teal-800">CMS regulation</span>
                    </div>
                  </button>
                </li>
              ))}
            </ol>
          </Panel>

          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-4 rounded-md border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <Stat label={`Projected net settlement (${target.id})`} value={impact.after.settlement === null ? '—' : fmtMoney(impact.after.settlement)} sub={`current ${impact.before.settlement === null ? '—' : fmtMoney(impact.before.settlement)}`} />
              <Stat label="Worksheet E L15 Δ" value={<Delta v={impact.settlementDelta} />} sub="balance due provider" />
              <Stat label="Medicaid federal share Δ (L11)" value={<Delta v={impact.medicaidDelta} />} sub="illustrative UPL proposal" />
              <Stat label="Edits added / removed" value={`${impact.editsAdded.length} / ${impact.editsRemoved.length}`} sub="Level I/II after re-run" />
            </div>
            <div className="flex items-center gap-2">
              <Button variant="primary" size="md" disabled={same || doc!.report.header.status === 'F0'} onClick={apply}>
                Apply {target.id} &amp; recalculate
              </Button>
              {same && <span className="text-xs text-slate-500">{target.id} is the active pack — choose another release in the timeline to preview.</span>}
              {!matching.has(target.id) && !same && <Badge tone="amber">Outside scenario {scenario}: staged as comparison</Badge>}
            </div>

            <div className="grid gap-3 xl:grid-cols-2">
              <Panel title={`Rate & flag diff · ${pack.id} → ${target.id}`} dense>
                <table className="w-full text-xs">
                  <thead>
                    <tr>
                      <Th>Parameter</Th>
                      <Th right>{pack.id}</Th>
                      <Th right>{target.id}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {diff.rates.map((r) => (
                      <tr key={r.key} className={r.changed ? 'bg-amber-50' : ''}>
                        <Td>
                          {r.label} <span className="mono text-[10px] text-slate-400">{r.key}</span>
                        </Td>
                        <Td right>{r.from}</Td>
                        <Td right className={r.changed ? 'font-bold text-amber-800' : ''}>{r.to}</Td>
                      </tr>
                    ))}
                    {diff.flags.map((f) => (
                      <tr key={f.key} className={f.changed ? 'bg-amber-50' : ''}>
                        <Td>
                          flag <span className="mono">{f.key}</span>
                        </Td>
                        <Td right>{String(f.from)}</Td>
                        <Td right className={f.changed ? 'font-bold text-amber-800' : ''}>{String(f.to)}</Td>
                      </tr>
                    ))}
                    {diff.contexts.map((c) => (
                      <tr key={c.field} className={c.changed ? 'bg-amber-50' : ''}>
                        <Td>{c.field}</Td>
                        <Td right>{c.from}</Td>
                        <Td right>{c.to}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
              <Panel title="Clause / formula changes">
                {target.formulaChanges.length === 0 ? (
                  <div className="text-xs text-slate-500">No formula targets in {target.id}.</div>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {target.formulaChanges.map((c, i) => (
                      <li key={i} className="rounded border border-slate-200 p-2">
                        <div className="flex items-center gap-1.5">
                          <Badge tone="sky">{c.target}</Badge>
                          <span className="text-[11px] text-slate-500">worksheets {TARGET_SHEETS[c.target].join(', ')}</span>
                        </div>
                        <div className="mt-1">{c.summary}</div>
                        <div className="mt-1 flex gap-1">
                          {c.sources.map((s) => (
                            <a key={s} href={LIBRARY.find((l) => l.id === s)?.url} target="_blank" rel="noreferrer" className="mono text-[10px] text-sky-700 hover:underline">
                              {s} ↗
                            </a>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-2 text-[11px] text-slate-500">Targets are UI trace labels; calculation logic is implementation-owned and consumes only validated rates and flags. Imported expressions are never evaluated.</div>
                {(diff.addedSources.length > 0 || diff.removedSources.length > 0) && (
                  <div className="mt-2 text-[11px]">
                    Sources {diff.addedSources.map((s) => <span key={s} className="mono text-emerald-700"> +{s}</span>)}
                    {diff.removedSources.map((s) => <span key={s} className="mono text-red-700"> −{s}</span>)}
                  </div>
                )}
              </Panel>
            </div>

            <Panel title="Projected dollar impact — Worksheet E, S and Medicaid (computed on a cloned input state)" actions={<label className="flex items-center gap-1 text-[11px]"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> show unchanged</label>} dense>
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <Th>Line</Th>
                    <Th>Group</Th>
                    <Th right>Current ({pack.id})</Th>
                    <Th right>Projected ({target.id})</Th>
                    <Th right>Δ</Th>
                  </tr>
                </thead>
                <tbody>
                  {impact.lines.filter((l) => showAll || isNonZero(l.delta) || (l.before === null) !== (l.after === null)).map((l) => (
                    <tr key={l.key} className={isNonZero(l.delta) ? 'bg-emerald-50/50' : ''}>
                      <Td>
                        <button className="text-left hover:underline" onClick={() => ws.jumpTo(l.key)}>
                          {l.label}
                        </button>
                      </Td>
                      <Td>{l.group}</Td>
                      <Td right>{l.before === null ? '—' : fmtMoney(l.before, l.key.includes('/006.00/') ? 6 : 2)}</Td>
                      <Td right>{l.after === null ? '—' : fmtMoney(l.after, l.key.includes('/006.00/') ? 6 : 2)}</Td>
                      <Td right>
                        <Delta v={l.delta} />
                      </Td>
                    </tr>
                  ))}
                  {impact.snfSensitivity && (
                    <tr>
                      <Td>SNF illustrative PPS sensitivity (not in E1)</Td>
                      <Td>Medicare</Td>
                      <Td right>{impact.snfSensitivity.before ? fmtMoney(impact.snfSensitivity.before) : 'enter base on E'}</Td>
                      <Td right>{impact.snfSensitivity.after ? fmtMoney(impact.snfSensitivity.after) : '—'}</Td>
                      <Td right><Delta v={impact.snfSensitivity.delta} /></Td>
                    </tr>
                  )}
                  {!showAll && impact.lines.every((l) => !isNonZero(l.delta)) && (
                    <tr>
                      <Td className="text-slate-500">No dollar change on modeled lines for this report.</Td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Panel>

            <div className="grid gap-3 xl:grid-cols-2">
              <Panel title="Edit outcome changes">
                {impact.editsAdded.length + impact.editsRemoved.length === 0 ? (
                  <div className="text-xs text-slate-500">No change in Level I/II outcomes.</div>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {impact.editsAdded.map((f, i) => (
                      <li key={`a${i}`} className="flex items-center gap-1.5">
                        <span className="font-bold text-red-700">+</span> <LevelBadge level={f.level} /> <span className="mono">{f.code}</span> {f.message}
                      </li>
                    ))}
                    {impact.editsRemoved.map((f, i) => (
                      <li key={`r${i}`} className="flex items-center gap-1.5">
                        <span className="font-bold text-emerald-700">−</span> <LevelBadge level={f.level} /> <span className="mono">{f.code}</span> {f.message}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel title="Applicability & unsupported inputs">
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-slate-700">
                  {impact.applicability.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                  <li>Rates and rules are sourced directly from published CMS Federal Register Final Rules (FY 2025–FY 2027), PRM Part 2, and 42 CFR Parts 412, 413, and 447.</li>
                </ul>
              </Panel>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export type { RulePack }
