import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { pack, sampleText } from '../../test/fixtures'
import { ecrToReport, parseEcr } from '../ecr'
import { regress } from './regression'
const REAL = 'HCRIS_310111_12312025_836258.ecr'
it('regress', () => {
  const r = ecrToReport(parseEcr(sampleText(REAL), REAL), { fullGrid: true }).report!
  const res = regress(r, pack(r.header.rulePack))
  const out = [`rate ${res.matched}/${res.compared} = ${(res.rate*100).toFixed(2)}%`]
  for (const [s, v] of [...res.bySheet].sort()) out.push(`${s}: ${v.matched}/${v.compared}`)
  for (const d of res.diffs.filter((d) => !d.match)) out.push(`MISS ${d.coord} filed=${d.filed} computed=${d.computed}`)
  writeFileSync('/tmp/7c_reg.txt', out.join('\n'))
})
