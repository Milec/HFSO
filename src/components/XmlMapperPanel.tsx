import { useMemo, useState } from 'react'
import { FORMS, type Form, type Header, type Kind } from '../engine/types'
import {
  autoDetect, buildMappedReport, discover, elementRow, inferHeader, loadProfiles, makeSidecar, mappingFromProfile, missingRequired,
  profileFromMapping, ROLES, SAMPLE_LIMIT, saveProfile, selectorId, stageMapping,
  type CoordMode, type Discovery, type Mapping, type MapRole, type MappingProfile,
} from '../engine/xmlMapper'
import { useWs, type Inspection } from '../state/workspace'
import { ImportHeader, inputClass, PreviewTable } from './ImportPreview'
import { Badge, Button, Tabs } from './ui'

type XmlInput = Extract<Inspection, { type: 'unsupported' }>

const labels: Record<MapRole, string> = { worksheet: 'Worksheet', part: 'Part (optional)', line: 'Line', col: 'Column', value: 'Value' }
const selectors = { worksheet: null, line: null, col: null, value: null, part: null }

function suggest(d: Discovery, form: Form, coordMode: CoordMode = 'auto') {
  const result = autoDetect(d, form, coordMode)
  return {
    mapping: result.mapping ?? { group: d.groups[0]?.id ?? '', form, coordMode, ...selectors },
    ambiguous: result.ambiguous,
  }
}

export function XmlMapperPanel({ source, raw }: { source: XmlInput; raw: React.ReactNode }) {
  const [tab, setTab] = useState<'map' | 'explore' | 'raw'>('map')
  const d = useMemo(() => discover(source.dom), [source.dom])
  return (
    <div className="space-y-2 text-xs">
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'map', label: 'Visual Field Mapper' },
        { id: 'explore', label: 'XML Table & Tree Explorer' },
        { id: 'raw', label: 'Raw XML' },
      ]} />
      <div hidden={tab !== 'map'}><Mapper source={source} d={d} /></div>
      {tab === 'explore' && <Explorer d={d} root={source.dom.documentElement} />}
      {tab === 'raw' && raw}
    </div>
  )
}

const profileKey = (p: MappingProfile) => JSON.stringify([p.fingerprint, p.name])

function Mapper({ source, d }: { source: XmlInput; d: Discovery }) {
  const ws = useWs()
  const [profiles, setProfiles] = useState(loadProfiles)
  const [config, setConfig] = useState(() => {
    for (const profile of profiles.filter((p) => p.fingerprint === d.fingerprint)) {
      const { mapping } = mappingFromProfile(profile, d)
      if (mapping) return { mapping, ambiguous: [], profile: profileKey(profile) }
    }
    return { ...suggest(d, ws.doc?.report.header.form ?? 'CMS-2552-10'), profile: '' }
  })
  const { mapping, ambiguous } = config
  const [profileName, setProfileName] = useState(profiles.find((p) => profileKey(p) === config.profile)?.name ?? '')
  const [overrides, setOverrides] = useState<Partial<Header>>({})
  const [reviewAll, setReviewAll] = useState(false)
  const [unknownKind, setUnknownKind] = useState<Kind | ''>('')
  const group = d.groups.find((g) => g.id === mapping.group)
  const staged = useMemo(() => stageMapping(d, mapping, { limit: reviewAll ? undefined : SAMPLE_LIMIT, unknownKind: unknownKind || null }), [d, mapping, reviewAll, unknownKind])
  const guess = useMemo(() => inferHeader(source.dom, source.name, mapping.form, staged.cells), [source, mapping.form, staged])
  const header = useMemo(() => ({ ...guess.header, ...overrides }), [guess.header, overrides])
  const headerSources = { ...guess.sources }
  for (const field of Object.keys(overrides) as (keyof Header)[]) delete headerSources[field]
  const missing = useMemo(() => missingRequired(mapping.form, staged.cells), [mapping.form, staged.cells])
  const result = useMemo(() => buildMappedReport(staged, header), [staged, header])
  const complete = staged.counts.total === group?.count
  const mapped = ROLES.slice(0, 4).every((role) => mapping[role])
  const update = (patch: Partial<Mapping>, resolved: MapRole[] = []) => {
    setConfig((current) => ({ mapping: { ...current.mapping, ...patch }, ambiguous: current.ambiguous.filter((r) => !resolved.includes(r)), profile: '' }))
    setReviewAll(false)
  }
  const applyProfile = (p: MappingProfile) => {
    const next = mappingFromProfile(p, d)
    if (!next.mapping) return ws.toast('warn', next.errors.join(' · '))
    setConfig({ mapping: next.mapping, ambiguous: [], profile: profileKey(p) })
    setProfileName(p.name)
    setReviewAll(false)
  }
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="grid gap-1">Target form
          <select className={inputClass} value={mapping.form} onChange={(e) => update({ form: e.target.value as Form })}>
            {FORMS.map((form) => <option key={form}>{form}</option>)}
          </select>
        </label>
        <label className="grid gap-1">Record path
          <select className={inputClass} value={mapping.group} onChange={(e) => update({ group: e.target.value, ...selectors, partMap: undefined }, ROLES)}>
            {d.groups.map((g) => <option key={g.id} value={g.id}>{g.path} ({g.count})</option>)}
          </select>
        </label>
        <label className="grid gap-1">Coordinate format
          <select className={inputClass} value={mapping.coordMode} onChange={(e) => update({ coordMode: e.target.value as CoordMode })}>
            <option value="auto">Auto</option><option value="decimal">Decimal</option><option value="implied">Implied hundredths</option>
          </select>
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-5">
        {ROLES.map((role) => (
          <label key={role} className="grid gap-1">{labels[role]}
            <select className={inputClass} value={mapping[role] ? selectorId(mapping[role]!) : ''} onChange={(e) => update({ [role]: group?.fields.find((f) => selectorId(f.selector) === e.target.value)?.selector ?? null }, [role])}>
              <option value="">{role === 'part' ? 'Infer from worksheet' : 'Select a source'}</option>
              {group?.fields.map((f) => <option key={selectorId(f.selector)} value={selectorId(f.selector)}>{f.label}{f.samples.length ? ` · ${f.samples[0].slice(0, 36)}` : ''}</option>)}
            </select>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => {
          setConfig({ ...suggest(d, mapping.form, mapping.coordMode), profile: '' })
          setReviewAll(false)
        }}>Suggest mapping</Button>
        {profiles.length > 0 && (
          <select aria-label="Saved mapping profiles" className={inputClass} value={config.profile} onChange={(e) => {
            const p = profiles.find((item) => profileKey(item) === e.target.value)
            if (p) applyProfile(p)
          }}>
            <option value="" disabled>Select a saved profile</option>
            {profiles.map((p) => <option key={profileKey(p)} value={profileKey(p)}>{p.name}{p.fingerprint !== d.fingerprint ? ' (other XML schema)' : ''}</option>)}
          </select>
        )}
        <input aria-label="Profile name" className={inputClass} placeholder="Profile name" value={profileName} onChange={(e) => setProfileName(e.target.value)} />
        <Button disabled={!mapped || !profileName.trim() || ambiguous.length > 0} onClick={() => {
          const profile = profileFromMapping(profileName.trim(), d.fingerprint, mapping)
          if (!saveProfile(profile)) return ws.toast('warn', 'Could not save the profile to browser storage.')
          setProfiles(loadProfiles())
          setConfig((current) => ({ ...current, profile: profileKey(profile) }))
          ws.toast('ok', `Saved profile ${profile.name}.`)
        }}>Save Profile</Button>
      </div>
      {ambiguous.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-amber-800">
          Review tied suggestions for {ambiguous.map((role) => labels[role]).join(', ')}.
          <Button onClick={() => update({}, ROLES)}>Confirm these selectors</Button>
        </div>
      )}
      <ImportHeader header={header} sources={headerSources} onChange={(patch) => setOverrides((prev) => ({ ...prev, ...patch }))} />
      {guess.conflicts.map((message) => <p className="text-amber-800" key={message}>{message}</p>)}
      <div className="flex flex-wrap items-center gap-2">
        <Badge>{staged.counts.mapped} mapped</Badge>
        <Badge>{staged.counts.total - staged.counts.mapped} unmapped</Badge>
        {(staged.counts.unknown > 0 || unknownKind) && (
          <label className="flex items-center gap-1">
            Unrecognized cell addresses
            <select className={inputClass} value={unknownKind} onChange={(e) => setUnknownKind(e.target.value as Kind | '')}>
              <option value="">Skip</option>
              <option value="decimal">Keep as decimal</option>
              <option value="text">Keep as text</option>
              <option value="boolean">Keep as Boolean</option>
              <option value="date">Keep as date</option>
            </select>
          </label>
        )}
        {mapped && !complete && <Button onClick={() => setReviewAll(true)}>Validate all {group?.count} records</Button>}
        <Button variant="primary" disabled={!complete || !result.report || ambiguous.length > 0} onClick={() => {
          if (!result.report) return
          const sidecar = makeSidecar(source.name, source.bytes, source.text, source.dom, d, staged, header.form)
          ws.openReport(source.name, result.report, [...source.notices, `Adaptive XML import: ${staged.counts.mapped} mapped, ${staged.counts.total - staged.counts.mapped} unmapped.`], { kind: 'xml-mapper', sidecar, zipped: source.zipped })
        }}>Import into Worksheets</Button>
      </div>
      {result.errors.length > 0 && <ul className="text-red-800">{result.errors.map((error) => <li key={error}>{error}</li>)}</ul>}
      {mapped && complete && missing.length > 0 && (
        <details className="text-amber-800"><summary>{missing.length} required inputs absent</summary><p>{missing.join(', ')}</p></details>
      )}
      <PreviewTable key={mapping.group} columns={['Record', 'Worksheet', 'Part', 'Line', 'Column', 'Source value', 'Address', 'Workspace value', 'Result']} rows={staged.rows}
        render={(r) => [r.index + 1, r.raw.worksheet, r.raw.part, r.raw.line, r.raw.col, r.raw.value, r.key, r.value, r.message ?? r.status]} />
    </div>
  )
}

function Explorer({ d, root }: { d: Discovery; root: Element }) {
  const [group, setGroup] = useState(d.groups[0]?.id ?? '')
  const [query, setQuery] = useState('')
  const selected = d.groups.find((g) => g.id === group)
  const rows = useMemo(() => {
    const term = query.trim().toLowerCase()
    return (selected?.elements ?? []).map(elementRow).filter((row) => !term || [row.path, row.text, ...row.attrs.flat()].some((value) => value?.toLowerCase().includes(term)))
  }, [selected, query])
  return (
    <div className="grid gap-3 md:grid-cols-[1fr_2fr]">
      <div className="max-h-80 overflow-auto rounded border border-slate-200 p-2" aria-label="XML element tree">
        <ElementBranch el={root} />
      </div>
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Element group" className={inputClass} value={group} onChange={(e) => setGroup(e.target.value)}>
            {d.groups.map((g) => <option key={g.id} value={g.id}>{g.path} ({g.count})</option>)}
          </select>
          <input aria-label="Search XML elements" className={inputClass} placeholder="Search attributes and values" value={query} onChange={(e) => setQuery(e.target.value)} />
          <span>{rows.length} of {selected?.count ?? 0} elements</span>
        </div>
        <PreviewTable key={`${group}:${query}`} columns={['Path', 'Attributes', 'Text']} rows={rows}
          render={(row) => [row.path, row.attrs.map(([name, value]) => <div key={name}>{name}="{value}"</div>), row.text]} />
      </div>
    </div>
  )
}

function ElementBranch({ el }: { el: Element }) {
  const [expanded, setExpanded] = useState(false)
  const [limit, setLimit] = useState(50)
  const { attrs, text } = elementRow(el)
  const label = <span className="mono">{el.tagName}{attrs.map(([key, value]) => ` ${key}="${value}"`).join('')}{text ? ` · ${text}` : ''}</span>
  if (!el.childElementCount) return <div className="pl-3">{label}</div>
  return (
    <details onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <summary className="cursor-pointer">{label}</summary>
      {expanded && (
        <div className="pl-3">
          {Array.from({ length: Math.min(limit, el.childElementCount) }, (_, i) => <ElementBranch key={i} el={el.children[i]} />)}
          {limit < el.childElementCount && <Button onClick={() => setLimit((n) => n + 50)}>Show more children</Button>}
        </div>
      )}
    </details>
  )
}
