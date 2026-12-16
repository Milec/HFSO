import { useMemo, useState } from 'react'
import { DEFAULT_ECR_SPEC_DATE, ECR_SPEC_DATES_2552_10 } from '../engine/ecrWriter'
import { isoToMdy } from '../engine/ecrSeal'
import { generateFilingPackage, verifyFilingPair, type FilingPackage, type PairCheck } from '../engine/filing'
import { setCells } from '../engine/report'
import { useWs } from '../state/workspace'
import { Badge, Button, cx, download, FilePick, Panel, readFile } from './ui'

const decode = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes)

function Checks({ checks }: { checks: PairCheck[] }) {
  return (
    <ul className="space-y-0.5">
      {checks.map((c) => (
        <li key={c.id} className={cx('flex gap-2', c.ok ? 'text-emerald-800' : 'text-red-800')}>
          <span className="mono w-4">{c.ok ? '✓' : '✗'}</span>
          <span>{c.label}</span>
          <span className="mono truncate text-slate-500">{c.detail}</span>
        </li>
      ))}
    </ul>
  )
}

/** CMS ECR (.ECR) + Print Image (.PI) generation with synchronized Worksheet S encryption block. */
export function FilingPanel() {
  const ws = useWs()
  const doc = ws.doc!
  const [vendorCode, setVendorCode] = useState('000')
  const [softwareVersion, setSoftwareVersion] = useState('001')
  const [specDate, setSpecDate] = useState<string>(DEFAULT_ECR_SPEC_DATE)
  const [letter, setLetter] = useState('A')
  const [sequence, setSequence] = useState(1)
  const [pkg, setPkg] = useState<FilingPackage | null>(null)
  const [pair, setPair] = useState<{ ecr?: { name: string; text: string }; pi?: { name: string; text: string } }>({})
  const level1 = ws.findings.filter((f) => f.level === 'I')
  const level2 = ws.findings.filter((f) => f.level === 'II')
  const checks = useMemo(() => (pkg ? verifyFilingPair(pkg.ecr.text, pkg.pi.text) : []), [pkg])
  const pairChecks = useMemo(() => (pair.ecr && pair.pi ? verifyFilingPair(pair.ecr.text, pair.pi.text) : []), [pair])

  const generate = () => {
    const p = generateFilingPackage(doc.report, ws.calc, ws.findings, { vendorCode, softwareVersion, specDate, letter, sequence, vendorInfo: 'MCR WORKSTATION' })
    setPkg(p)
    // Worksheet S Part I line 1 shows the file's creation date and time (§4003.1).
    if (doc.report.header.status === 'A0' && doc.report.cells.some((c) => c.part.includes('-CMS'))) {
      ws.commit('Stamp Worksheet S Part I line 1 with the ECR creation date/time', (r) => setCells(r, [
        ['S/I-CMS/001.00/001.00', 'X'],
        ['S/I-CMS/001.00/002.00', isoToMdy(p.stamp.date)],
        ['S/I-CMS/001.00/003.00', p.stamp.time.slice(0, 5)],
      ]))
    }
    ws.toast(p.fileable ? 'ok' : 'warn', p.fileable ? `Generated ${p.ecr.name} and ${p.pi.name}.` : `Draft generated: ${p.blockers.length} blocking condition(s).`)
  }

  const counts = pkg ? pkg.ecr.text.split('\r\n').filter(Boolean).reduce<Record<string, number>>((m, r) => ({ ...m, [r[0]]: (m[r[0]] ?? 0) + 1 }), {}) : {}
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr]">
      <Panel title="CMS electronic filing: ECR + Print Image">
        <div className="space-y-3 text-xs">
          <p className="text-slate-600">
            Builds the fixed-width ECR file (PRM-II Ch. 40 §4095 Table 1: Type 1 header, Type 2 labels, Type 3 data, Type 4 encryption, ≤ 60 characters per record)
            and the matching Print Image from one record set and one creation instant. Worksheet S carries the same dates, times and encryption codes.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5"><span className="text-slate-500">Vendor code (38–40)</span>
              <input className="mono w-full rounded border border-slate-300 px-1.5 py-1" maxLength={3} value={vendorCode} onChange={(e) => setVendorCode(e.target.value.toUpperCase())} /></label>
            <label className="space-y-0.5"><span className="text-slate-500">Software version (42–44)</span>
              <input className="mono w-full rounded border border-slate-300 px-1.5 py-1" maxLength={3} value={softwareVersion} onChange={(e) => setSoftwareVersion(e.target.value.replace(/\D/g, ''))} /></label>
            <label className="space-y-0.5"><span className="text-slate-500">ECR specification date (52–58)</span>
              <select className="mono w-full rounded border border-slate-300 px-1.5 py-1" value={specDate} onChange={(e) => setSpecDate(e.target.value)}>
                {ECR_SPEC_DATES_2552_10.map((d) => <option key={d}>{d}</option>)}
              </select></label>
            <label className="space-y-0.5"><span className="text-slate-500">File letter · filing number</span>
              <span className="flex gap-1">
                <input className="mono w-10 rounded border border-slate-300 px-1.5 py-1" maxLength={1} value={letter} onChange={(e) => setLetter(e.target.value.replace(/[^A-Za-z]/g, '').toUpperCase() || 'A')} />
                <input className="mono w-12 rounded border border-slate-300 px-1.5 py-1" type="number" min={1} max={9} value={sequence} onChange={(e) => setSequence(Math.min(9, Math.max(1, Number(e.target.value) || 1)))} />
              </span></label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={level1.length ? 'red' : 'green'}>Level 1 edits: {level1.length}</Badge>
            <Badge tone={level2.length ? 'amber' : 'green'}>Level 2 edits: {level2.length}</Badge>
            <Button variant="ghost" onClick={() => ws.setView('compliance')}>Review edits</Button>
          </div>
          {level1.length > 0 && (
            <p className="rounded border border-red-200 bg-red-50 p-2 text-red-900">
              Table 6: a file with Level 1 edit conditions is rejected. Resolve them to produce fileable output; until then the files are generated as drafts (DRAFT_ prefix).
            </p>
          )}
          <Button variant="primary" onClick={generate}>Generate ECR + Print Image</Button>
          {pkg && (
            <div className="space-y-2 border-t border-slate-200 pt-2">
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => download(pkg.ecr.name, pkg.ecr.text, 'text/plain')}>Download {pkg.ecr.name}</Button>
                <Button onClick={() => download(pkg.pi.name, pkg.pi.text, 'text/plain')}>Download {pkg.pi.name}</Button>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                <dt className="text-slate-500">Created</dt><dd className="mono">{isoToMdy(pkg.stamp.date)} {pkg.stamp.time}</dd>
                <dt className="text-slate-500">ECR code</dt><dd className="mono break-all">{pkg.seal.ecrCode}</dd>
                <dt className="text-slate-500">PI code</dt><dd className="mono break-all">{pkg.seal.piCode}</dd>
                <dt className="text-slate-500">Seal</dt><dd>{pkg.seal.providerId} · {pkg.seal.providerLabel}</dd>
                <dt className="text-slate-500">Records</dt><dd className="mono">{Object.entries(counts).map(([t, n]) => `Type ${t}: ${n}`).join(' · ')}</dd>
              </dl>
              {!pkg.seal.cmsIssued && (
                <p className="rounded border border-amber-200 bg-amber-50 p-2 text-amber-900">
                  CMS distributes the ECR encryption module only to approved vendors. This seal is a SHA-256 integrity code that keeps the ECR, the PI and Worksheet S synchronized and tamper-evident, but a MAC accepts only files sealed with the CMS-issued module.
                </p>
              )}
              <Checks checks={checks} />
              {(pkg.blockers.length > 0 || pkg.issues.length > 0) && (
                <ul className="max-h-40 overflow-auto rounded border border-slate-200 p-2">
                  {pkg.blockers.map((b, i) => <li key={`b${i}`} className="text-red-800">Blocking · {b}</li>)}
                  {pkg.issues.filter((i) => i.level !== 'error').map((i, n) => (
                    <li key={`i${n}`} className={i.level === 'warning' ? 'text-amber-800' : 'text-slate-600'}>
                      {i.address ? <button className="underline" onClick={() => ws.jumpTo(i.address!)}>{i.message}</button> : i.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="space-y-1 border-t border-slate-200 pt-2">
            <div className="font-semibold text-ink-800">Verify an ECR + PI pair</div>
            <div className="flex flex-wrap gap-2">
              <FilePick accept=".ecr,.txt,*" onFile={async (f) => { const text = decode(await readFile(f)); setPair((p) => ({ ...p, ecr: { name: f.name, text } })) }}>{pair.ecr?.name ?? 'ECR file…'}</FilePick>
              <FilePick accept=".pi,.txt,*" onFile={async (f) => { const text = decode(await readFile(f)); setPair((p) => ({ ...p, pi: { name: f.name, text } })) }}>{pair.pi?.name ?? 'PI file…'}</FilePick>
            </div>
            {pairChecks.length > 0 && <Checks checks={pairChecks} />}
          </div>
        </div>
      </Panel>
      <Panel title={pkg ? `Preview · ${pkg.ecr.name} / ${pkg.pi.name}` : 'Preview'}>
        {pkg ? (
          <div className="grid gap-2 xl:grid-cols-[minmax(0,62ch)_1fr]">
            <pre className="mono scroll-thin max-h-[70vh] overflow-auto rounded border border-slate-200 bg-slate-50 p-2 text-[10px] leading-tight">{pkg.ecr.text.split('\r\n').slice(0, 400).join('\n')}</pre>
            <pre className="mono scroll-thin max-h-[70vh] overflow-auto rounded border border-slate-200 bg-slate-50 p-2 text-[10px] leading-tight">{pkg.pi.text.split('\f').slice(0, 3).join('\n\n').replace(/\r\n/g, '\n')}</pre>
          </div>
        ) : (
          <p className="text-xs text-slate-500">Generate to preview the first records of the ECR and the first pages of the Print Image (Worksheet S with its encryption block).</p>
        )}
      </Panel>
    </div>
  )
}
