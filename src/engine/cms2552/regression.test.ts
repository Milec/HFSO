import { expect, it } from 'vitest'
import { pack, sampleText } from '../../test/fixtures'
import { ecrToReport, parseEcr } from '../ecr'
import { regress } from './regression'
const REAL = 'HCRIS_310111_12312025_836258.ecr'
it('regress', () => {
  const r = ecrToReport(parseEcr(sampleText(REAL), REAL), { fullGrid: true }).report!
  const res = regress(r, pack(r.header.rulePack))
  expect(res.compared).toBeGreaterThan(2000)
  expect(res.diffs.filter(d => !d.match)).toEqual([])
})
