import { strToU8, zipSync } from 'fflate'
import { requiredFields } from './cms2552/requiredFields'
import { checkFields, checkRecords } from './cms2552/fileEdits'
// CMS filing package: the ECR (.ECR, ECNNNNNN.YYLC) and Print Image (.PI, PINNNNNN.YYLC) generated together from one
// record set and one creation instant, so the Type 1 creation date/time, the Type 4 encryption records, and the
// Worksheet S date/time and encryption block of the Print Image always agree.
//
// Sequence: Types 1–3 → ECR encryption code → Print Image (prints the ECR code) → PI encryption code (computed with
// its own slot blank) → Type 4 records 1 / 1.01 / 1.02 appended to the ECR.
// Level 1 (reject) edits block a fileable package (§4095 Table 6: vendors must prevent generating an ECR file where
// level 1 edit conditions exist); a blocked package can still be produced as a clearly named draft for review.
import type { CalcResult } from './calc'
import { parseEcr } from './ecr'
import { buildEcrBody, filingNames, type EcrWriterOptions, type FilingRecord, type WriterIssue } from './ecrWriter'
import { isoToMdy, parseType4, SHA256_SEAL, stampOf, type FilingStamp, type SealProvider, type Type4Seal, type4Records } from './ecrSeal'
import { isoToJulian } from './hcrisEcr'
import { buildPrintImage, PI_CODE_PLACEHOLDER } from './printImage'
import type { CostReport } from './types'

export interface BlockingFinding {
  code: string
  level: string
  message: string
}

export interface FilingOptions extends EcrWriterOptions {
  /** Creation instant (defaults to now). */
  at?: Date
  seal?: SealProvider
  /** Table 1 file-name letter (A–Z) and filing sequence. */
  letter?: string
  sequence?: number
  softwareLabel?: string
}

export interface FilingPackage {
  filingNames: ReturnType<typeof filingNames>
  ecr: { name: string; text: string }
  pi: { name: string; text: string }
  stamp: FilingStamp
  seal: Type4Seal & { providerLabel: string; cmsIssued: boolean }
  records: FilingRecord[]
  issues: WriterIssue[]
  /** Level 1 edit findings and writer errors that make the package unfileable. */
  blockers: string[]
  fileable: false
}

export function generateFilingPackage(report: CostReport, calc: CalcResult | null, findings: BlockingFinding[], opts: FilingOptions = {}): FilingPackage {
  const provider = opts.seal ?? SHA256_SEAL
  const stamp = stampOf(opts.at ?? new Date())
  const body = buildEcrBody(report, calc, stamp, opts)
  const ecrCode = provider.seal(body.body)
  const piDraft = buildPrintImage({
    header: report.header, records: body.records, stamp, ecrCode,
    sealId: provider.id, sealLabel: provider.label, softwareLabel: opts.softwareLabel ?? 'MCR WORKSTATION',
  })
  const piCode = provider.seal(piDraft)
  const piText = piDraft.replace(PI_CODE_PLACEHOLDER, piCode)
  const seal: Type4Seal = { ecrCode, piCode, stamp, providerId: provider.id }
  const ecrText = body.body + type4Records(seal).join('\r\n') + '\r\n'

  const issues = [...body.issues, ...checkRecords(ecrText, stamp.date), ...checkFields(body.records)]
  issues.push(...requiredFields(body.records, report.header))
  const parsed = parseEcr(ecrText, body.name)
  for (const d of parsed.diagnostics) if (d.level === 'error') issues.push({ level: 'error', message: `Self-check row ${d.row ?? '?'}: ${d.message}` })
  if (!provider.cmsIssued) issues.push({ level: 'info', message: 'Local integrity check only. No CMS-issued encryption module is configured.' })

  const blockers = [
    ...findings.filter((f) => f.level === 'I').map((f) => `${f.code}: ${f.message}`),
    ...issues.filter((i) => i.level === 'error').map((i) => i.message),
  ]
  if (!provider.cmsIssued) blockers.push('No CMS-issued encryption module is configured.')
  blockers.push('Draft only. Worksheet calculations, Table 6 checks and print layout are incomplete.')
  const names = filingNames(report.header.ccn, report.header.fye, opts.letter, opts.sequence)
  const draft = (n: string) => `DRAFT_${n}.txt`
  return {
    filingNames: names,
    ecr: { name: draft(names.ecr), text: ecrText },
    pi: { name: draft(names.pi), text: piText },
    stamp,
    seal: { ...seal, providerLabel: provider.label, cmsIssued: provider.cmsIssued },
    records: body.records,
    issues,
    blockers,
    fileable: false,
  }
}

export interface PairCheck {
  id: string
  label: string
  ok: boolean
  detail: string
}

/** Independently verify that an ECR and PI pair is internally consistent and correctly sealed. */
export function verifyFilingPair(ecrText: string, piText: string, provider: SealProvider = SHA256_SEAL): PairCheck[] {
  const checks: PairCheck[] = []
  const push = (id: string, label: string, ok: boolean, detail: string) => checks.push({ id, label, ok, detail })
  const rows = ecrText.split(/\r\n/)
  if (rows[rows.length - 1] === '') rows.pop()
  const t4 = rows.filter((r) => r.startsWith('4'))
  const firstT4 = rows.findIndex((r) => r.startsWith('4'))
  const body = firstT4 < 0 ? ecrText : rows.slice(0, firstT4).join('\r\n') + '\r\n'
  const seal = parseType4(t4)
  const errors = checkRecords(ecrText, seal.stamp?.date ?? stampOf(new Date()).date)
  push('records', 'Record format and identifier checks', !errors.length, errors[0]?.message ?? 'Passed')
  push('provider', 'Trailer identifies the selected integrity algorithm', seal.providerId === provider.id, seal.providerId ?? '')
  push('type4', 'Type 4 records 1, 1.01, 1.02 present at end of file', seal.errors.length === 0 && t4.length === 3 && firstT4 === rows.length - 3,
    seal.errors.join('; ') || `${t4.length} Type 4 record(s)`)
  push('lines', 'Every ECR record ≤ 60 characters, CRLF terminated', ecrText.endsWith('\r\n') && rows.every((r) => /^[ -~]{1,60}$/.test(r)),
    `${rows.filter((r) => r.length > 60).length} over-length record(s)`)
  push('types', 'Every record type is 1, 2, 3 or 4', rows.every((r) => /^[1-4]/.test(r)), 'Table 6 edit 10000')
  const ecrCode = provider.seal(body)
  push('ecrCode', 'ECR encryption code matches file content', seal.ecrCode === ecrCode, `Type 4 #1 ${seal.ecrCode ?? '—'} · recomputed ${ecrCode}`)
  const r1 = rows[0] ?? ''
  const r4 = rows.find((r) => r.startsWith('1') && r.slice(11, 13) === ' 4') ?? ''
  if (seal.stamp) {
    push('t1date', 'Type 1 #1 creation date = encryption date', r1.slice(44, 51) === isoToJulian(seal.stamp.date), `${r1.slice(44, 51)} vs ${isoToJulian(seal.stamp.date)}`)
    push('t1time', 'Type 1 #4 creation time = encryption time', r4.slice(20, 25) === seal.stamp.time.slice(0, 5), `${r4.slice(20, 25)} vs ${seal.stamp.time.slice(0, 5)}`)
    const mdy = isoToMdy(seal.stamp.date)
    const s1 = new RegExp(`1\\. \\[X\\] ELECTRONICALLY PREPARED COST REPORT +DATE: ${mdy}  TIME: ${seal.stamp.time.slice(0, 5)}`)
    push('wsS1', 'Worksheet S Part I line 1 date/time = ECR creation date/time', s1.test(piText), `${mdy} ${seal.stamp.time.slice(0, 5)}`)
    const codeMatches = (label: string, code?: string) => piText.split('\r\n').some(line =>
      line.trim().split(/ +/).join(' ') === [label, mdy, seal.stamp!.time, code].join(' '))
    push('wsSecr', 'Worksheet S ECR code and timestamp match Type 4', codeMatches('ECR:', seal.ecrCode), seal.ecrCode ?? '')
    push('wsSpi', 'Worksheet S PI code and timestamp match Type 4', codeMatches('PI:', seal.piCode), seal.piCode ?? '')
  }
  if (seal.piCode) {
    const recomputed = provider.seal(piText.replace(seal.piCode, PI_CODE_PLACEHOLDER))
    push('piCode', 'PI encryption code matches Print Image content', recomputed === seal.piCode, `recomputed ${recomputed}`)
  }
  const ccn = r1.slice(16, 22)
  push('ccn', 'Print Image CCN = Type 1 CCN', piText.includes(`CCN: ${ccn}`), ccn)
  return checks
}

export function filingZip(pkg: FilingPackage) {
  const { ecr, pi } = pkg.filingNames
  if (!/^EC[0-9]{6}\.[0-9]{2}[A-Z][0-9]$/.test(ecr) || pi !== 'PI' + ecr.slice(2)) {
    throw new Error('Check the six-digit CCN, period end, filing letter and sequence before exporting.')
  }
  return {
    name: `DRAFT_${ecr}.zip`,
    bytes: zipSync({ [ecr]: strToU8(pkg.ecr.text), [pi]: strToU8(pkg.pi.text) }),
  }
}
