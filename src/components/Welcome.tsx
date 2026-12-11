import { SAMPLES } from '../data/samples'
import { useWs } from '../state/workspace'
import { isHcrisFile } from './HcrisConverterPanel'
import { DropZone, readFile } from './ui'

export function Welcome() {
  const ws = useWs()
  return (
    <div className="h-full overflow-auto p-8">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-2xl font-bold text-ink-800">HFSO Cost Report Workstation</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">
          A client-side prototype mirroring HFS Medicare &amp; Medicaid cost report workflows: read and round-trip <span className="mono">.mcrx</span> files, recalculate
          Worksheets S through E with Medicaid DSH/UPL, preview regulatory rule-pack updates with dollar impact, and run Level I/II acceptance edits. Nothing leaves your browser.
        </p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {SAMPLES.filter((s) => s.kind === 'mcrx' || s.id === 'real-hospital').map((s) => (
            <button
              key={s.id}
              onClick={() => ws.openSample(s.id)}
              className="group rounded-lg border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-sky-400 hover:shadow-md"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-700">{s.kind === 'ecr' ? 'Real filed report · public data' : 'One-click sample'}</div>
              <div className="mt-1 text-base font-semibold text-ink-800">{s.label}</div>
              <div className="mono mt-0.5 text-xs text-slate-500">{s.name}</div>
              <div className="mt-2 text-xs text-slate-600">{s.description}</div>
              <div className="mt-3 text-xs font-semibold text-sky-700 group-hover:underline">{s.kind === 'ecr' ? 'Preview ECR & import →' : 'Open report →'}</div>
            </button>
          ))}
        </div>
        <DropZone
          className="mt-6 p-8 text-center"
          onFiles={async (files) => {
            for (const f of files) {
              if (isHcrisFile(f.name)) {
                ws.setView('workbench')
                ws.toast('warn', `${f.name} is an HCRIS release table — drop it on the HCRIS → ECR converter in the MCRX Workbench.`)
              } else ws.openBytes(f.name, await readFile(f))
            }
          }}
        >
          <div className="text-sm font-semibold text-slate-700">Drop a .mcrx, .mcax, .xml, ECR / EC or ZIP-wrapped report here</div>
          <div className="mt-1 text-xs text-slate-500">Or use Import… in the command bar. The MCRX Workbench also converts any hospital in the public CMS HCRIS release (HOSP10FYyyyy.ZIP) into an ECR file.</div>
        </DropZone>
        <div className="mt-6 grid gap-3 text-xs text-slate-600 md:grid-cols-3">
          <div className="rounded border border-slate-200 bg-white p-3">
            <b className="text-ink-800">Dynamic Updates.</b> Three bundled demo rule packs (FY2025 baseline, T20 REH, FY2026) with diff, projected Worksheet E &amp; Medicaid impact, Apply and Rollback.
          </div>
          <div className="rounded border border-slate-200 bg-white p-3">
            <b className="text-ink-800">Acceptance edits.</b> HFSO Level I (fatal) and Level II (warning) edits, CMS Table 6 subset, Chapter 49 SNF filing gate, click-to-jump.
          </div>
          <div className="rounded border border-slate-200 bg-white p-3">
            <b className="text-ink-800">Auditor.</b> AAI trial-balance and PS&amp;R imports with preview, original-vs-adjusted comparison and <span className="mono">.mcax</span> overlays.
          </div>
        </div>
        <p className="mt-6 text-[11px] text-slate-500">
          Demonstration software. Rule-pack figures are synthetic demo inputs and convey no federal or state entitlement. Not a substitute for an approved vendor filing package.
        </p>
      </div>
    </div>
  )
}
