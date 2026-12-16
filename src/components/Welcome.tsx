import { SAMPLES } from '../data/samples'
import { useWs } from '../state/workspace'
import { isHcrisFile } from './HcrisConverterPanel'
import { DropZone, readFile } from './ui'

export function Welcome() {
  const ws = useWs()
  const realSamples = SAMPLES.filter((s) => s.id === 'real-hospital')
  return (
    <div className="h-full overflow-auto p-8">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-2xl font-bold text-ink-800">MCR Workstation</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          A client-side Medicare &amp; Medicaid hospital cost report workstation built on{' '}
          <b className="text-ink-800">CMS PRM-II Chapter 40 (Form CMS-2552-10, Transmittal 26)</b>. Load a real HCRIS or fixed-width{' '}
          <span className="mono">.ECR</span> filing, recalculate 26 worksheet parts including step-down allocations and settlements, run all 400 active Table 6 edits,
          validate Exhibits 2A–3C, and export <span className="mono">.ECR</span> / <span className="mono">.PI</span> review drafts. Nothing leaves your browser.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {realSamples.map((s) => (
            <button
              key={s.id}
              onClick={() => ws.openSample(s.id)}
              className="group rounded-lg border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-sky-400 hover:shadow-md"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-700">Real filed report · public CMS HCRIS data</div>
              <div className="mt-1 text-base font-semibold text-ink-800">{s.label}</div>
              <div className="mono mt-0.5 text-xs text-slate-500">{s.name}</div>
              <div className="mt-2 text-xs text-slate-600">{s.description}</div>
              <div className="mt-3 text-xs font-semibold text-sky-700 group-hover:underline">Preview ECR &amp; import →</div>
            </button>
          ))}
          <button
            onClick={() => ws.setView('workbench')}
            className="group rounded-lg border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-sky-400 hover:shadow-md"
          >
            <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-700">Public CMS HCRIS release · client-side converter</div>
            <div className="mt-1 text-base font-semibold text-ink-800">Convert any hospital from CMS HCRIS</div>
            <div className="mono mt-0.5 text-xs text-slate-500">HOSP10FYyyyy.ZIP · RPT / NMRC / ALPHA CSV</div>
            <div className="mt-2 text-xs text-slate-600">
              Open the HCRIS → ECR converter in MCR Workbench to search and reconstruct any U.S. hospital cost report directly in your browser.
            </div>
            <div className="mt-3 text-xs font-semibold text-teal-700 group-hover:underline">Open HCRIS → ECR converter →</div>
          </button>
        </div>

        <DropZone
          className="mt-6 p-8 text-center"
          onFiles={async (files) => {
            for (const f of files) {
              if (isHcrisFile(f.name)) {
                ws.setView('workbench')
                ws.toast('warn', `${f.name} is an HCRIS release table — drop it on the HCRIS → ECR converter in the MCR Workbench.`)
              } else ws.openBytes(f.name, await readFile(f))
            }
          }}
        >
          <div className="text-sm font-semibold text-slate-700">Drop a CMS .ECR / .EC, .xml, .mcax, or ZIP-wrapped cost report here</div>
          <div className="mt-1 text-xs text-slate-500">
            Or use Import… in the command bar. HCRIS release tables (RPT, NMRC, ALPHA, or HOSP10FYyyyy.ZIP) can be dropped in MCR Workbench to convert into .ECR.
          </div>
        </DropZone>

        <div className="mt-6 grid gap-3 text-xs text-slate-600 md:grid-cols-2">
          <div className="rounded border border-slate-200 bg-white p-3">
            <b className="text-ink-800">Full CMS-2552-10 Calculations.</b> B/B-1 step-down allocations, C &amp; D apportionment, D-1 inpatient routine &amp; observation pass-through,
            GME, IME, DSH, S-12 medians, capital &amp; program settlements, and G/G-2/G-3 statements (2,773 coordinates verified against FY2025 HCRIS).
          </div>
          <div className="rounded border border-slate-200 bg-white p-3">
            <b className="text-ink-800">All 400 Active Table 6 Edits.</b> Transmittal 26 §4095 Level I (327 reject) and Level II (73 warning) checks across Schedules S through O and
            serialized Type 1–4 records, plus Chapter 49 SNF gate and click-to-jump cell lineage.
          </div>
          <div className="rounded border border-slate-200 bg-white p-3">
            <b className="text-ink-800">ECR / PI Drafts &amp; Supporting Exhibits.</b> Fixed-width 60-byte <span className="mono">.ECR</span> (Types 1–4 per edit 10000) and paired{' '}
            <span className="mono">.PI</span> review drafts, plus bundled CMS Excel templates and local checks for Exhibits 2A, 3A, 3B (21/22-col), and 3C with MCReF guidance.
          </div>
          <div className="rounded border border-slate-200 bg-white p-3">
            <b className="text-ink-800">Dynamic Updates &amp; Auditor.</b> Bundled CMS Final Rule packs (FY2025, FY2026, FY2027) with diff, settlement impact, Apply and Rollback,
            plus AAI trial-balance and PS&amp;R crosswalk imports with <span className="mono">.mcax</span> overlays.
          </div>
        </div>

        <p className="mt-6 text-[11px] text-slate-500">
          For review and analysis only — do not submit workstation output to CMS. Local .ECR and .PI drafts use SHA-256 digests and lack CMS-issued Type 4 vendor encryption and
          official CMS acceptance certification.
        </p>
      </div>
    </div>
  )
}
