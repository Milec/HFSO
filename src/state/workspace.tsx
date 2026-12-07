import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { looksLikeEcr, parseEcr, type EcrFile } from '../engine/ecr'
import type { SourceSidecar } from '../engine/xmlMapper'
import { isZip, LIMITS } from '../engine/zip'
import { keyOf, parseKey } from '../engine/address'
import { calculate, type CalcResult, type SnfSensitivityInput } from '../engine/calc'
import { type Ack, type EditFinding, pruneAcks, runEdits } from '../engine/edits'
import { applyOverlay, newOverlay } from '../engine/mcax'
import { type Loaded, loadBytes } from '../engine/mcrx'
import { EMPTY_MANUAL, type ManualChecks } from '../engine/readiness'
import { cloneReport, getValue, setCell, setCells, setHeader } from '../engine/report'
import { BUNDLED_PACKS, findPack, latestPack, type RulePack } from '../engine/rulepack'
import type { AuditOverlay, CostReport, Issue } from '../engine/types'
import { SAMPLES } from '../data/samples'

export type ViewId = 'worksheets' | 'workbench' | 'updates' | 'compliance' | 'auditor'

export type Inspection = { id: string } & (Extract<Loaded, { type: 'unsupported' }> | {
  type: 'ecr'; name: string; bytes: Uint8Array; text: string; file: EcrFile
})

type ReportSource =
  | { kind: 'xml-mapper'; sidecar: SourceSidecar; zipped: boolean }
  | { kind: 'ecr'; inspection: Extract<Inspection, { type: 'ecr' }> }

export interface DocState {
  source?: ReportSource
  id: string
  fileName: string
  report: CostReport
  original: { bytes: Uint8Array; text: string; dom: Document | null; report: CostReport; zipped: boolean; notices: string[]; issues: Issue[]; unknownCells: string[] }
  history: { report: CostReport; label: string }[]
  future: { report: CostReport; label: string }[]
  log: { at: string; label: string }[]
  scenarioDate: string
  rollback: { packId: string; scenarioDate: string } | null
  acks: Record<string, Ack>
  audit: { base: CostReport; overlay: AuditOverlay } | null
  imports: { aai?: string; psr?: string }
  manual: ManualChecks
  snf: SnfSensitivityInput
}

export interface Toast {
  id: number
  kind: 'ok' | 'warn' | 'error'
  text: string
}

export interface Selection {
  sheet: string
  part: string
  key?: string
  nonce?: number
}

let seq = 0
const uid = () => `d${Date.now().toString(36)}${(seq++).toString(36)}`
const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19)

function makeDoc(l: Omit<Extract<Loaded, { type: 'cost-report' }>, 'dom'> & { dom: Document | null }): DocState {
  const r = l.parsed.report
  return {
    id: uid(), fileName: l.name, report: r,
    original: { bytes: l.bytes, text: l.text, dom: l.dom, report: r, zipped: l.zipped, notices: l.notices, issues: l.parsed.issues, unknownCells: l.parsed.unknownCells },
    history: [], future: [], log: [{ at: now(), label: `Opened ${l.name}` }],
    scenarioDate: '2025-06-30', rollback: null, acks: {}, audit: null, imports: {},
    manual: { ...EMPTY_MANUAL }, snf: { base: '', laborShare: '' },
  }
}

function useWorkspaceState() {
  const [docs, setDocs] = useState<DocState[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [view, setView] = useState<ViewId>('worksheets')
  const [selection, setSelection] = useState<Selection>({ sheet: 'S', part: 'I' })
  const [customPacks, setCustomPacks] = useState<RulePack[]>([])
  const [inspection, setInspection] = useState<Inspection | null>(null)
  const [pendingOverlay, setPendingOverlay] = useState<{ name: string; text: string; dom: Document } | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [dismissedUpdate, setDismissedUpdate] = useState<string | null>(null)

  const toast = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++seq
    setToasts((t) => [...t, { id, kind, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200)
  }, [])

  const packs = useMemo(() => [...BUNDLED_PACKS, ...customPacks], [customPacks])
  const doc = docs.find((d) => d.id === activeId) ?? null

  const updateDoc = useCallback((id: string, f: (d: DocState) => DocState) => setDocs((ds) => ds.map((d) => (d.id === id ? f(d) : d))), [])

  /** One undoable transaction: edits, imports and rule changes all run through here. */
  const commit = useCallback(
    (label: string, f: (r: CostReport) => CostReport, opts: { auditReason?: string } = {}) => {
      if (!doc) return
      if (doc.report.header.status === 'F0') {
        toast('warn', 'F0 filing snapshots are immutable — clone to A0 to edit.')
        return
      }
      updateDoc(doc.id, (d) => {
        const next = f(d.report)
        if (next === d.report) return d
        let audit = d.audit
        if (audit) {
          // Auditor mode: record each changed input as an ordered overlay change.
          const changes = [...audit.overlay.changes]
          const keys = new Set([...d.report.cells, ...next.cells].map(keyOf))
          for (const key of keys) {
            const before = getValue(d.report, key), after = getValue(next, key)
            if (before !== after) changes.push({ address: parseKey(key), expected: before, replacement: after, reason: opts.auditReason || 'Auditor adjustment' })
          }
          audit = { ...audit, overlay: { ...audit.overlay, changes } }
        }
        return { ...d, report: next, audit, history: [...d.history, { report: d.report, label }].slice(-100), future: [], log: [{ at: now(), label }, ...d.log].slice(0, 200) }
      })
    },
    [doc, toast, updateDoc],
  )

  const undo = useCallback(() => {
    if (!doc || !doc.history.length) return
    updateDoc(doc.id, (d) => {
      const prev = d.history[d.history.length - 1]
      const audit = d.audit ? { ...d.audit, overlay: { ...d.audit.overlay, changes: d.audit.overlay.changes.filter((_, i, a) => i < a.length - countChanges(prev.report, d.report)) } } : null
      return { ...d, report: prev.report, audit, history: d.history.slice(0, -1), future: [{ report: d.report, label: prev.label }, ...d.future], log: [{ at: now(), label: `Undo: ${prev.label}` }, ...d.log] }
    })
  }, [doc, updateDoc])

  const redo = useCallback(() => {
    if (!doc || !doc.future.length) return
    const nxt = doc.future[0]
    updateDoc(doc.id, (d) => {
      let audit = d.audit
      if (audit) {
        const changes = [...audit.overlay.changes]
        for (const key of new Set([...d.report.cells, ...nxt.report.cells].map(keyOf))) {
          const before = getValue(d.report, key), after = getValue(nxt.report, key)
          if (before !== after) changes.push({ address: parseKey(key), expected: before, replacement: after, reason: `Redo: ${nxt.label}` })
        }
        audit = { ...audit, overlay: { ...audit.overlay, changes } }
      }
      return { ...d, report: nxt.report, audit, history: [...d.history, { report: d.report, label: nxt.label }], future: d.future.slice(1), log: [{ at: now(), label: `Redo: ${nxt.label}` }, ...d.log] }
    })
  }, [doc, updateDoc])

  const openBytes = useCallback(
    (name: string, bytes: Uint8Array): boolean => {
      let l: Loaded
      try {
        if (bytes.length > LIMITS.uploadBytes) throw new Error('Upload exceeds the 20 MiB limit')
        if (!isZip(bytes)) {
          const decoder = new TextDecoder('windows-1252')
          const prefix = decoder.decode(bytes.subarray(0, 60))
          const ecrName = /(?:\.ecr?|^EC[0-9]{6}\.[0-9]{2}[A-Z][0-9A-Z])$/i.test(name)
          if (looksLikeEcr(prefix) || (ecrName || /\.txt$/i.test(name)) && !/^\s*</.test(prefix)) {
            const text = decoder.decode(bytes)
            setInspection({ id: uid(), type: 'ecr', name, bytes, text, file: parseEcr(text, name) })
            setView('workbench')
            return true
          }
        }
        l = loadBytes(name, bytes)
      } catch (e) {
        const err = e as Error & { details?: string[] }
        toast('error', `${name}: ${err.message}${err.details?.length ? ` — ${err.details.slice(0, 3).join('; ')}` : ''}`)
        return false
      }
      if (l.type === 'cost-report') {
        const d = makeDoc(l)
        setDocs((ds) => [...ds, d])
        setActiveId(d.id)
        setInspection(null)
        toast('ok', `Opened ${name} — ${l.parsed.report.header.providerName}`)
        return true
      }
      if (l.type === 'audit') {
        setPendingOverlay({ name, text: l.text, dom: l.dom })
        setView('auditor')
        toast('ok', `Loaded audit overlay ${name}; review it in the Auditor tab.`)
        return true
      }
      setInspection({ ...l, id: uid() })
      setView('workbench')
      toast('ok', `Opened ${name} in the XML mapper.`)
      return true
    },
    [toast],
  )

  const openReport = useCallback((name: string, report: CostReport, notices: string[], source?: ReportSource) => {
    const d = makeDoc({ type: 'cost-report', name, bytes: new Uint8Array(), text: '', dom: null, parsed: { report, issues: [], unknownCells: [] }, zipped: false, notices, nameInfo: null })
    if (source) {
      const input = source.kind === 'xml-mapper' ? source.sidecar : source.inspection
      d.source = source
      d.original = { ...d.original, bytes: input.bytes, text: input.text, zipped: source.kind === 'xml-mapper' && source.zipped }
      setInspection(null)
      setSelection({ sheet: 'S', part: 'I' })
      setView('worksheets')
    }
    setDocs((ds) => [...ds, d])
    setActiveId(d.id)
  }, [])

  const openSample = useCallback((id: string) => {
    const s = SAMPLES.find((x) => x.id === id)!
    const existing = s.kind === 'mcrx' ? docs.find((d) => d.fileName === s.name) : undefined
    if (existing) {
      setActiveId(existing.id)
      return true
    }
    return openBytes(s.name, new TextEncoder().encode(s.text))
  }, [docs, openBytes])

  const closeDoc = useCallback((id: string) => {
    const d = docs.find((x) => x.id === id)
    if (d && d.history.length && !confirm(`Close ${d.fileName}? ${d.history.length} unsaved change(s) will be lost.`)) return
    setDocs((ds) => ds.filter((x) => x.id !== id))
    setActiveId((cur) => (cur === id ? docs.find((x) => x.id !== id)?.id ?? null : cur))
  }, [docs])

  // ---- derived for the active document
  const pack = useMemo<RulePack>(() => (doc ? findPack(packs, doc.report.header.rulePack) : undefined) ?? findPack(packs, 'v2025.1')!, [doc, packs])
  const calc = useMemo<CalcResult | null>(() => (doc ? calculate(doc.report, pack, { snfSensitivity: doc.snf }) : null), [doc, pack])
  const findings = useMemo<EditFinding[]>(() => (doc && calc ? runEdits(doc.report, calc, pack) : []), [doc, calc, pack])
  const originalCalc = useMemo(() => (doc?.audit ? calculate(doc.audit.base, pack, { snfSensitivity: doc.snf }) : null), [doc, pack])

  // Stale Level II acknowledgments are dropped after recalculation.
  const lastPrune = useRef('')
  useEffect(() => {
    if (!doc) return
    const pruned = pruneAcks(doc.acks, pack.id, findings)
    const dropped = Object.keys(doc.acks).length - Object.keys(pruned).length
    const sig = `${doc.id}|${Object.keys(pruned).join()}`
    if (dropped > 0 && lastPrune.current !== sig) {
      lastPrune.current = sig
      updateDoc(doc.id, (d) => ({ ...d, acks: pruned }))
      toast('warn', `${dropped} Level II acknowledgment(s) invalidated by recalculation.`)
    }
  }, [doc, findings, pack.id, toast, updateDoc])

  const newest = useMemo(() => latestPack(packs), [packs])
  const updateAvailable = !!doc && newest.id !== doc.report.header.rulePack && newest.published > (pack?.published ?? '')

  const applyPack = useCallback((target: RulePack, scenarioDate: string) => {
    if (!doc) return
    const prev = { packId: doc.report.header.rulePack, scenarioDate: doc.scenarioDate }
    commit(`Apply rule pack ${target.id}`, (r) => setHeader(r, { rulePack: target.id }))
    updateDoc(doc.id, (d) => ({ ...d, rollback: prev, scenarioDate }))
    toast('ok', `Applied ${target.id} — recalculated and re-ran edits.`)
  }, [commit, doc, toast, updateDoc])

  const rollbackPack = useCallback(() => {
    if (!doc?.rollback) return
    const rb = doc.rollback
    commit(`Rollback to rule pack ${rb.packId}`, (r) => setHeader(r, { rulePack: rb.packId }))
    updateDoc(doc.id, (d) => ({ ...d, rollback: null, scenarioDate: rb.scenarioDate }))
    toast('ok', `Rolled back to ${rb.packId}.`)
  }, [commit, doc, toast, updateDoc])

  const setAuditor = useCallback((on: boolean) => {
    if (!doc) return
    if (on && !doc.audit) {
      updateDoc(doc.id, (d) => ({ ...d, audit: { base: cloneReport(d.report), overlay: newOverlay(d.report) } }))
      toast('ok', 'Auditor Mode on: edits are recorded as ordered adjustments against a cloned original.')
    } else if (!on && doc.audit) {
      if (doc.audit.overlay.changes.length && !confirm('Discard all audit adjustments and return to the original?')) return
      updateDoc(doc.id, (d) => ({ ...d, report: d.audit!.base, audit: null, log: [{ at: now(), label: 'Auditor Mode off (adjustments discarded)' }, ...d.log] }))
    }
  }, [doc, toast, updateDoc])

  const acceptAudit = useCallback(() => {
    if (!doc?.audit) return
    updateDoc(doc.id, (d) => ({ ...d, audit: null, log: [{ at: now(), label: `Accepted ${d.audit!.overlay.changes.length} audit adjustment(s)` }, ...d.log] }))
  }, [doc, updateDoc])

  const stageOverlay = useCallback((overlay: AuditOverlay) => {
    if (!doc) return null
    const base = doc.audit?.base ?? doc.report
    const res = applyOverlay(base, overlay)
    if (res.adjusted) {
      updateDoc(doc.id, (d) => ({ ...d, report: res.adjusted!, audit: { base, overlay }, history: [...d.history, { report: d.report, label: 'Apply .mcax overlay' }], log: [{ at: now(), label: `Applied overlay with ${overlay.changes.length} change(s)` }, ...d.log] }))
    }
    return res
  }, [doc, updateDoc])

  const jumpTo = useCallback((key: string) => {
    const a = parseKey(key)
    setSelection({ sheet: a.sheet, part: a.part, key, nonce: Date.now() })
    setView('worksheets')
  }, [])

  const setDocMeta = useCallback((f: (d: DocState) => DocState) => {
    if (doc) updateDoc(doc.id, f)
  }, [doc, updateDoc])

  return {
    docs, doc, activeId, setActiveId, view, setView, selection, setSelection, packs, customPacks, setCustomPacks, pack, calc, findings, originalCalc,
    commit, undo, redo, openBytes, openReport, openSample, closeDoc, applyPack, rollbackPack, setAuditor, acceptAudit, stageOverlay, jumpTo,
    setDocMeta, updateAvailable, newest, inspection, setInspection, pendingOverlay, setPendingOverlay, toasts, toast, dismissedUpdate, setDismissedUpdate,
    setCell: (key: string, value: string | null | undefined, label: string, auditReason?: string) => commit(label, (r) => setCell(r, key, value), { auditReason }),
    setCells: (updates: [string, string | null | undefined][], label: string, auditReason?: string) => commit(label, (r) => setCells(r, updates), { auditReason }),
  }
}

function countChanges(a: CostReport, b: CostReport): number {
  const keys = new Set([...a.cells, ...b.cells].map(keyOf))
  let n = 0
  for (const key of keys) if (getValue(a, key) !== getValue(b, key)) n++
  return n
}

export type Workspace = ReturnType<typeof useWorkspaceState>
const Ctx = createContext<Workspace | null>(null)

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const ws = useWorkspaceState()
  return <Ctx.Provider value={ws}>{children}</Ctx.Provider>
}

export function useWs(): Workspace {
  const v = useContext(Ctx)
  if (!v) throw new Error('WorkspaceProvider missing')
  return v
}
