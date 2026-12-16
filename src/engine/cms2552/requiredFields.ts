// Table 6 submission checks on the actual S-2 records. Public HCRIS extracts
// may omit preparer identity and other fields required from a provider.
import type { FilingRecord, WriterIssue } from '../ecrWriter'
import type { Header } from '../types'
import { mdyToIso } from '../ecr'
import { lc } from './ctx'

export function requiredFields(records: FilingRecord[], { fyb, fye, ccn }: Header): WriterIssue[] {
  const issues: WriterIssue[] = []
  const fields = new Map<string, string>()
  const address = (p: number, l: number, c: number) => 'S-2/' + (p === 1 ? 'I' : 'II') + '-CMS/' + lc(l) + '/' + lc(c)
  for (const r of records) if (r.type === '3' && /^S20000[12]$/.test(r.wkshtCd))
    fields.set(address(+r.wkshtCd[6], +r.line, +r.colToken), r.value)
  const val = (l: number, c = 1) => fields.get(address(1, l, c))
  const yes = (l: number, c = 1) => val(l, c) === 'Y'
  const part2 = (l: number, c = 1) => fields.get(address(2, l, c))
  const fail = (code: string, p: number, l: number, c: number, why: string) =>
    issues.push({ level: 'error', address: address(p, l, c), message: code + ': S-2 Part ' + (p === 1 ? 'I' : 'II') + ' line ' + l + ' column ' + c + ' — ' + why })
  const requireAt = (p: number, code: string) => (lines: number[], cols = [1]) => {
    for (const l of lines) for (const c of cols)
      if (!fields.get(address(p, l, c))?.trim()) fail(code, p, l, c, 'Response required')
  }
  const need = requireAt(1, '10450S')
  need([21, 22, 26, 27, 56, 59, 60, 63, 70, 75, 80, 81, 85, 88, 105, 108, 110, 112, 115,
    116, 117, 121, 123, 124, 125, 140, 144, 146, 147, 148, 149, 165, 167])
  if (fyb >= '2026-01-01') need([124.01])
  if (fyb < '2022-10-01') need([68])
  need([20, 39, 40, 90, 93, 94, 96, 120], [1, 2])
  need([45, 46, 47, 92], [2])
  if (fye >= '2017-09-30') need([98, 98.01, 98.02, 98.05, 98.06], [1, 2])
  if (fye >= '2013-10-01') need([22.01, 22.02], [1, 2])
  if (fye >= '2014-10-01' && fyb < '2016-10-01') need([22.03], [1, 2, 3])
  if (fye >= '2020-10-01' && fyb < '2022-10-01') need([22.04], [1, 2, 3])
  if (val(3, 4) === '12' && fye >= '2023-10-01') need([107.01])
  if (val(17, 2)) need([161], [2])
  if (yes(22)) { need([22], [2]); need([23], [1, 2]) }
  for (const l of [22.05, 27, 112]) {
    const required = l === 27 ? val(26) !== val(27) : yes(l) && (l !== 22.05 || fye >= '2023-10-01')
    const date = mdyToIso(val(l, 2) ?? '')
    if (required && (!date || (l === 112 && date < '2019-01-29'))) fail('10450S', 1, l, 2, 'Valid effective date required')
  }
  for (const col of [1, 2]) {
    for (const l of [90, 94, 96]) if (yes(l, col)) need([l + 1], [col])
    if (yes(91, col)) need([45, 46], [col === 1 ? 1 : 3])
  }
  if (yes(47, 2)) need([48], [2])
  if (yes(105)) {
    need([106])
    need([109], [1, 2, 3, 4])
    if (fye >= '2017-09-30') need([98.03, 98.04], [1, 2])
  }
  if (yes(56)) {
    need([56], [2])
    need([58, 61, yes(105) ? 107 : 57])
  }
  if (yes(57) && fyb < '2020-12-27') need([57], [2])
  if (yes(60) && fye >= '2017-09-30') need([60.01], [2, 3])
  if (yes(61) && !val(61, 5)) need([61], [4])
  if (yes(70)) need([71])
  if (yes(75)) need([76])
  for (const l of [60, 71, 76, 115]) if (yes(l)) need([l], [2])
  if (yes(107) && (yes(70) || yes(75)) && fye >= '2019-12-31') need([107], [2])
  if (yes(117) && fye >= '2012-06-30') {
    need([118, 118.02])
    if (!val(118.01, 3)) need([118.01])
  }
  if (yes(165)) need([166], [0, 1, 2, 3, 4, 5])
  if (yes(167) && fye >= '2014-10-01' && !['Y', 'N'].includes(val(171) ?? '')) fail('10450S', 1, 171, 1, 'Enter Y or N')

  if (fye < '2012-06-30') return issues
  const ii = requireAt(2, '12910S')
  ii([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15])
  ii([16, 17, 21], [1, 3])
  for (const l of [1, 2, 4, 6]) if (part2(l) === 'Y') ii([l], l === 2 ? [2, 3] : [2])
  if (part2(12) === 'Y') ii([13, 14])
  for (const col of [1, 3]) {
    for (const line of [16, 17]) if (part2(line, col) === 'Y') ii([line], [col + 1])
    if (part2(16, col) === 'Y' || part2(17, col) === 'Y') ii([18, 19, 20], [col])
  }
  if (part2(20) === 'Y' || part2(20, 3) === 'Y') ii([20], [0])
  if (['T', 'O'].includes(val(3, 7) ?? '') && !/^..33\d\d$/.test(ccn)) {
    const special = requireAt(2, '12920S')
    special([22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 34, 36])
    for (const l of [32, 34]) if (part2(l) === 'Y') special([l + 1])
    if (part2(36) === 'Y' && ![37, 38, 39, 40].some(l => part2(l))) fail('12920S', 2, 37, 1, 'Complete a response on lines 37–40')
    if (part2(38) === 'Y') special([38], [2])
  }
  const preparer = requireAt(2, '12930S')
  preparer([41], [1, 2, 3])
  preparer([42])
  preparer([43], [1, 2])
  if (part2(43) && (part2(43) ?? '').replace(/\D/g, '').length < 10) fail('12930S', 2, 43, 1, 'Invalid phone number')
  if (part2(43, 2) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(part2(43, 2)!)) fail('12930S', 2, 43, 2, 'Invalid email address')
  return issues
}
