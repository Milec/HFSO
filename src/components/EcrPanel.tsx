import { useMemo, useState, type ReactNode } from 'react'
import { ecrToReport, srcKey } from '../engine/ecr'
import { validateHeader } from '../engine/mcrx'
import { setHeader } from '../engine/report'
import type { Header } from '../engine/types'
import { useWs, type Inspection } from '../state/workspace'
import { ImportHeader, PreviewTable } from './ImportPreview'
import { Badge, Button, Tabs } from './ui'

export function EcrPanel({ source, raw, readOnly }: { source: Extract<Inspection, { type: 'ecr' }>; raw: ReactNode; readOnly?: boolean }) {
  const ws = useWs()
  const { file } = source
  const projection = useMemo(() => ecrToReport(file, { fullGrid: true }), [file])
  const [patch, setPatch] = useState<Partial<Header>>({})
  const [tab, setTab] = useState<'mapped' | 'unmapped' | 'labels' | 'integrity' | 'raw'>('mapped')
  const header = projection.report && { ...projection.report.header, ...patch }
  const errors = header ? validateHeader(header as unknown as Record<string, string>) : projection.headerErrors
  const diagnostics = [...file.diagnostics, ...projection.diagnostics]
  const blocked = diagnostics.some((d) => d.level === 'error') || errors.length > 0
  const h = file.header
  return (
    <div className="space-y-3 text-xs">
      {h && (
        <dl className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['CCN', h.ccn], ['Form', h.form ?? h.formDigit], ['Fiscal period', `${h.fyb ?? h.fybJulian} – ${h.fye ?? h.fyeJulian}`],
            ['Specification', h.specDate], ['CMS status', projection.sourceStatus ?? 'Absent'], ['Created', [h.created, h.creationTime].filter(Boolean).join(' ')],
          ].map(([name, value]) => <div key={name}><dt className="text-slate-500">{name}</dt><dd className="mono">{value}</dd></div>)}
        </dl>
      )}
      <div className="flex flex-wrap gap-2">
        {Object.entries(file.counts).map(([type, count]) => (
          <Badge key={type}>{type === 'other' ? 'Other' : `Type ${type.slice(-1)}`}: {count}</Badge>
        ))}
      </div>
      {projection.projection && <p>{projection.projection}</p>}
      {!readOnly && header && (
        <ImportHeader header={header} fields={['providerName', 'state', 'mac', 'rulePack']} onChange={(change) => setPatch((current) => ({ ...current, ...change }))} />
      )}
      {(!readOnly && errors.length > 0 || diagnostics.length > 0) && (
        <ul className="max-h-36 overflow-auto rounded border border-slate-200 p-2">
          {!readOnly && errors.map((message) => <li key={message} className="text-red-800">{message}</li>)}
          {diagnostics.map((d, i) => (
            <li key={i} className={d.level === 'error' ? 'text-red-800' : d.level === 'warning' ? 'text-amber-800' : 'text-slate-600'}>
              {d.row && `Row ${d.row}`}{d.byte && `, byte ${d.byte}`}{d.row && ' · '}{d.message}
            </li>
          ))}
        </ul>
      )}
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'mapped', label: `Mapped (${projection.mapped.length})` },
        { id: 'unmapped', label: `Unmapped (${projection.unmapped.length})` },
        { id: 'labels', label: `Type 2 labels (${file.labels.length})` },
        { id: 'integrity', label: `Type 4 integrity (${file.trailer.length})` },
        { id: 'raw', label: 'Raw records' },
      ]} />
      {tab === 'mapped' && <PreviewTable columns={['Row', 'Source coordinate', 'Source value', 'Destination', 'Workspace value']} rows={projection.mapped}
        render={(r) => [r.record.row, srcKey(r.record), r.record.value, r.key ?? r.header, r.value]} />}
      {tab === 'unmapped' && <PreviewTable columns={['Row', 'Source coordinate', 'Source value', 'Reason']} rows={projection.unmapped}
        render={(r) => [r.record.row, srcKey(r.record), r.record.value, r.reason]} />}
      {tab === 'labels' && <PreviewTable columns={['Row', 'Source coordinate', 'Cost center', 'Label']} rows={file.labels}
        render={(r) => [r.row, srcKey(r), r.costCenterCode, r.value]} />}
      {tab === 'integrity' && <PreviewTable columns={['Row', 'Opaque record']} rows={file.trailer}
        render={(r) => [r.row, <span className="mono whitespace-pre-wrap">{r.raw}</span>]} />}
      {tab === 'raw' && raw}
      {!readOnly && (
        <Button variant="primary" disabled={blocked || !projection.report || !projection.mapped.some((r) => r.key)} onClick={() => {
          if (!projection.report || !header) return
          ws.openReport(source.name, setHeader(projection.report, header), [
            projection.projection, `CMS ECR analytical import: ${projection.mapped.length} mapped, ${projection.unmapped.length} unmapped.`,
            ...diagnostics.filter((d) => d.level !== 'error' && !d.row).map((d) => d.message),
          ], { kind: 'ecr', inspection: source })
        }}>Import into Worksheets</Button>
      )}
    </div>
  )
}
