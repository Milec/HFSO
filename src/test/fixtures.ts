import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { calculate } from '../engine/calc'
import { loadBytes } from '../engine/mcrx'
import { BUNDLED_PACKS, findPack } from '../engine/rulepack'
import type { CostReport } from '../engine/types'

export const samplePath = (n: string) => resolve(__dirname, '../../docs/samples', n)
export const sampleText = (n: string) => readFileSync(samplePath(n), 'utf8')
export const sampleBytes = (n: string) => new Uint8Array(readFileSync(samplePath(n)))
export const HOSP = 'A0_100001_12312025.mcrx'
export const SNF = 'A0_105001_12312025.mcrx'

export function load(n: string) {
  const l = loadBytes(n, sampleBytes(n))
  if (l.type !== 'cost-report') throw new Error('not a cost report')
  return l
}
export const pack = (id: string) => findPack(BUNDLED_PACKS, id)!
export const calc = (r: CostReport, id = r.header.rulePack) => calculate(r, pack(id))
