import { useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import type { Unit } from '../engine/catalog'
import { dec, fmtMoney, fmtNumber, fmtSigned } from '../engine/decimal'

export function cx(...xs: (string | false | null | undefined)[]): string {
  return xs.filter(Boolean).join(' ')
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'default' | 'accent'; size?: 'sm' | 'md' }
export function Button({ variant = 'default', size = 'sm', className, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      className={cx(
        'inline-flex items-center gap-1.5 rounded border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-500',
        size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm',
        variant === 'primary' && 'border-sky-700 bg-sky-700 text-white hover:bg-sky-800',
        variant === 'accent' && 'border-teal-600 bg-teal-600 text-white hover:bg-teal-700',
        variant === 'danger' && 'border-red-300 bg-white text-red-700 hover:bg-red-50',
        variant === 'ghost' && 'border-transparent bg-transparent text-slate-600 hover:bg-slate-100',
        variant === 'default' && 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
        className,
      )}
    />
  )
}

export function Panel({ title, actions, children, className, dense }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; dense?: boolean }) {
  return (
    <section className={cx('rounded-md border border-slate-200 bg-white shadow-sm', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-3 py-1.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">{title}</h3>
          <div className="flex items-center gap-1.5">{actions}</div>
        </header>
      )}
      <div className={dense ? '' : 'p-3'}>{children}</div>
    </section>
  )
}

export function Badge({ tone = 'slate', children, title }: { tone?: 'slate' | 'red' | 'amber' | 'green' | 'sky' | 'teal' | 'violet'; children: ReactNode; title?: string }) {
  const tones: Record<string, string> = {
    slate: 'bg-slate-100 text-slate-700 ring-slate-200',
    red: 'bg-red-50 text-red-700 ring-red-200',
    amber: 'bg-amber-50 text-amber-800 ring-amber-200',
    green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    sky: 'bg-sky-50 text-sky-700 ring-sky-200',
    teal: 'bg-teal-50 text-teal-700 ring-teal-200',
    violet: 'bg-violet-50 text-violet-700 ring-violet-200',
  }
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset', tones[tone])}>
      {children}
    </span>
  )
}

export function LevelBadge({ level }: { level: 'I' | 'II' | 'GATE' }) {
  if (level === 'I') return <Badge tone="red">Level I</Badge>
  if (level === 'II') return <Badge tone="amber">Level II</Badge>
  return <Badge tone="violet">Filing gate</Badge>
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="flex gap-0.5 border-b border-slate-200" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            '-mb-px border-b-2 px-3 py-1.5 text-xs font-semibold',
            value === t.id ? 'border-sky-700 text-sky-800' : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Stat({ label, value, tone, sub }: { label: string; value: ReactNode; tone?: 'pos' | 'neg' | 'muted'; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className={cx('num truncate text-lg font-semibold', tone === 'pos' && 'text-emerald-700', tone === 'neg' && 'text-red-700', tone === 'muted' && 'text-slate-400')}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
    </div>
  )
}

export function fmtUnit(unit: Unit, v: string | null | undefined): string {
  if (v === null || v === undefined) return ''
  switch (unit) {
    case 'money':
      return fmtMoney(v)
    case 'ccr':
      return dec(v) ? dec(v)!.toFixed(6) : v
    case 'count':
      return fmtNumber(v)
    case 'bool':
      return v === 'true' ? 'Yes' : v === 'false' ? 'No' : v
    default:
      return v
  }
}

export function Delta({ v, places = 2 }: { v: string | null; places?: number }) {
  const d = dec(v)
  return <span className={cx('num', d && d.gt(0) && 'text-emerald-700', d && d.lt(0) && 'text-red-700', (!d || d.isZero()) && 'text-slate-400')}>{fmtSigned(v, places)}</span>
}

export function download(name: string, data: Uint8Array | string, mime = 'application/octet-stream') {
  const blob = new Blob([typeof data === 'string' ? data : (data as BlobPart)], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function readFile(f: File): Promise<Uint8Array> {
  return new Uint8Array(await f.arrayBuffer())
}

export function FilePick({ accept, onFile, children, variant = 'default' }: { accept?: string; onFile: (f: File) => void; children: ReactNode; variant?: BtnProps['variant'] }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button variant={variant} onClick={() => ref.current?.click()}>
        {children}
      </Button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
    </>
  )
}

export function DropZone({ onFiles, children, className }: { onFiles: (files: File[]) => void; children: ReactNode; className?: string }) {
  const [over, setOver] = useState(false)
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        onFiles(Array.from(e.dataTransfer.files))
      }}
      className={cx('rounded-md border-2 border-dashed transition-colors', over ? 'border-sky-500 bg-sky-50' : 'border-slate-300 bg-slate-50/60', className)}
    >
      {children}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-3 py-6 text-center text-xs text-slate-500">{children}</div>
}

export const Th = ({ children, className, right }: { children?: ReactNode; className?: string; right?: boolean }) => (
  <th className={cx('border-b border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500', right ? 'text-right' : 'text-left', className)}>{children}</th>
)
export const Td = ({ children, className, right, title }: { children?: ReactNode; className?: string; right?: boolean; title?: string }) => (
  <td title={title} className={cx('border-b border-slate-100 px-2 py-1 align-top', right && 'num text-right', className)}>{children}</td>
)
