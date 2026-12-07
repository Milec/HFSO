import { useState, type ReactNode } from 'react'
import { type Header } from '../engine/types'
import { useWs } from '../state/workspace'
import { Button, Td, Th } from './ui'

export const inputClass = 'min-w-0 rounded border border-slate-300 bg-white px-2 py-1 text-xs'

export function ImportHeader({
  header, onChange, sources, fields = ['ccn', 'providerName', 'fyb', 'fye', 'mac', 'state', 'status', 'vendor', 'vendorVersion', 'rulePack'],
}: {
  header: Header
  onChange: (patch: Partial<Header>) => void
  sources?: Partial<Record<keyof Header, string>>
  fields?: (keyof Header)[]
}) {
  const { packs } = useWs()
  const labels: Record<keyof Header, string> = {
    ccn: 'CCN', providerName: 'Provider name', fyb: 'Fiscal year start', fye: 'Fiscal year end',
    mac: 'MAC', state: 'State', status: 'Workspace status', vendor: 'Vendor', vendorVersion: 'Vendor version', rulePack: 'Rule pack', form: 'Form',
  }
  return (
    <fieldset className="grid gap-2 rounded border border-slate-200 p-2 sm:grid-cols-3 lg:grid-cols-5">
      <legend className="px-1 font-semibold">Report header</legend>
      {fields.map((field) => {
        const choices = field === 'status' ? ['A0', 'F0'] : field === 'rulePack' ? packs.map((p) => p.id) : null
        const update = (value: string) => onChange({ [field]: value })
        return (
          <label key={field} className="grid content-start gap-1">
            <span>{labels[field]}</span>
            {choices ? (
              <select className={inputClass} value={header[field]} onChange={(e) => update(e.target.value)}>
                {choices.map((choice) => <option key={choice}>{choice}</option>)}
              </select>
            ) : (
              <input className={inputClass} type={field === 'fyb' || field === 'fye' ? 'date' : 'text'} value={header[field]} onChange={(e) => update(e.target.value)} />
            )}
            {sources?.[field] && (
              <span className="text-[10px] text-slate-500">
                {field === 'mac' && sources[field] === 'default'
                  ? 'No MAC found in the source. Replace 00000 if you know the contractor number.'
                  : sources[field] === 'assumption' ? 'Full-year assumption' : sources[field]}
              </span>
            )}
          </label>
        )
      })}
    </fieldset>
  )
}

export function PreviewTable<T>({ columns, rows, render }: { columns: string[]; rows: readonly T[]; render: (row: T) => ReactNode[] }) {
  const [page, setPage] = useState(0)
  const size = 50
  const last = Math.max(0, Math.ceil(rows.length / size) - 1)
  const current = Math.min(page, last)
  if (!rows.length) return <p className="text-slate-500">No records to display.</p>
  return (
    <div className="space-y-1">
      <div className="max-h-80 overflow-auto rounded border border-slate-200">
        <table className="w-full break-words text-left text-xs">
          <thead><tr>{columns.map((name) => <Th key={name}>{name}</Th>)}</tr></thead>
          <tbody>
            {rows.slice(current * size, (current + 1) * size).map((row, i) => (
              <tr key={i}>{render(row).map((value, j) => <Td key={j}>{value}</Td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      {last > 0 && (
        <div className="flex items-center gap-2">
          <Button disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
          <span>{current * size + 1}–{Math.min(rows.length, (current + 1) * size)} of {rows.length}</span>
          <Button disabled={current === last} onClick={() => setPage(current + 1)}>Next</Button>
        </div>
      )}
    </div>
  )
}
