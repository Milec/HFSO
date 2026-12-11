// CLI twin of the in-app HCRIS → ECR converter (same engine: src/engine/hcrisEcr.ts).
//   node --experimental-strip-types scripts/hcris-to-ecr.ts <rpt.csv> <nmrc.csv> <alpha.csv> <RPT_REC_NUM> <out.ecr>
// Used to regenerate docs/samples/HCRIS_310111_12312025_836258.ecr from CMS HOSP10FY2025.ZIP.
import { createReadStream, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { hcrisToEcr, itemCollector, parseHcrisRptLine, type HcrisItem, type HcrisRpt } from '../src/engine/hcrisEcr.ts'

const [rptPath, nmrcPath, alphaPath, recNum, outPath] = process.argv.slice(2)
if (!outPath) {
  console.error('usage: hcris-to-ecr.ts <rpt.csv> <nmrc.csv> <alpha.csv> <RPT_REC_NUM> <out.ecr>')
  process.exit(2)
}
const lines = async (path: string, onLine: (l: string) => void) => {
  for await (const l of createInterface({ input: createReadStream(path, 'latin1'), crlfDelay: Infinity })) onLine(l)
}
let rpt: HcrisRpt | undefined
await lines(rptPath, (l) => {
  const r = parseHcrisRptLine(l)
  if (r?.recNum === recNum) rpt = r
})
if (!rpt) throw new Error(`RPT_REC_NUM ${recNum} not found`)
const nmrc: HcrisItem[] = [], alpha: HcrisItem[] = []
await lines(nmrcPath, itemCollector(recNum, nmrc))
await lines(alphaPath, itemCollector(recNum, alpha))
const out = hcrisToEcr({ rpt, nmrc, alpha })
writeFileSync(outPath, out.text, 'latin1')
console.log(`${outPath}: CCN ${rpt.ccn} ${rpt.fyb}–${rpt.fye}, ${out.type2} Type 2 + ${out.type3} Type 3 records`)
for (const w of out.warnings) console.warn(`warning: ${w}`)
