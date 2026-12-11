import { it } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseEcr, ecrToReport } from './engine/ecr'
import { runEdits } from './engine/edits'
import { calc, pack } from './test/fixtures'
for (const f of ['docs/samples/HCRIS_310111_12312025_836258.ecr', '/tmp/hcris/real/cone.ecr', 'docs/samples/sample_hospital_2552_10.ecr']) it(f, () => {
  const r = ecrToReport(parseEcr(readFileSync(f, 'latin1'), 'x.ecr'), { fullGrid: true }).report!
  const c = calc(r)
  for (const x of runEdits(r, c, pack(r.header.rulePack))) console.log(x.level, x.code, x.address, '|', x.message.slice(0, 200))
  console.log('settlement', c.derived.get('E/A/015.00/001.00'), 'structural', c.structural.map((s) => s.code))
})
