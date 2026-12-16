import { isIsoDate } from './rulepack'
// File encryption and date/time stamp for the CMS ECR (Type 4 records 1, 1.01, 1.02) and the matching Print Image.
// PRM-II Ch. 40 §4095 Table 1: "The encryption coding at the end of the ECR file, records 1, 1.01, and 1.02 are type 4
// records … created at the point in which the ECR file has been completed and saved … to ensure the integrity of the file."
//
// CMS distributes the encryption routine only to approved vendors; neither its algorithm nor the Type 4 byte layout is
// published in the PRM. The seal is therefore pluggable. The bundled provider computes a SHA-256 integrity code and is
// labelled as not CMS-issued, so files sealed with it are for testing and review until a CMS-issued provider is installed.
import { sha256Hex } from './mcax'

/** One generation instant shared by the ECR Type 1 header, Type 4 trailer, Print Image and Worksheet S. */
export interface FilingStamp {
  /** ISO date YYYY-MM-DD. */
  date: string
  /** 24-hour HH:MM:SS. */
  time: string
}

export interface SealProvider {
  id: string
  label: string
  /** True only for a CMS-issued encryption module installed under a vendor approval. */
  cmsIssued: boolean
  /** Encryption code for the given file content: exactly 40 printable ASCII characters. */
  seal(content: string): string
}

export const SEAL_CODE_WIDTH = 40

export const SHA256_SEAL: SealProvider = {
  id: 'MCRW-SHA256',
  label: 'SHA-256 integrity code (not CMS-issued)',
  cmsIssued: false,
  seal: (content) => sha256Hex(content).toUpperCase().slice(0, SEAL_CODE_WIDTH),
}

const p2 = (n: number) => String(n).padStart(2, '0')

export function stampOf(at: Date): FilingStamp {
  return {
    date: `${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}`,
    time: `${p2(at.getHours())}:${p2(at.getMinutes())}:${p2(at.getSeconds())}`,
  }
}

/** ISO → MM/DD/YYYY (the only calendar format CMS accepts in ECR alpha fields, edit 10250). */
export function isoToMdy(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${m}/${d}/${y}`
}

/** Type 4 records 1, 1.01 and 1.02 (each ≤ 60 bytes). */
export interface Type4Seal {
  ecrCode: string
  piCode: string
  stamp: FilingStamp
  providerId: string
}

const type4Id = (sub: '' | '1' | '2') => `4${' '.repeat(9)}  1${sub.padStart(2)}${' '.repeat(5)}`

/**
 * Layout used for the Type 4 records. The record identifier mirrors the Type 2/3 coordinates (line 1, sublines 00/01/02
 * in positions 11–15) so the three records are the "1, 1.01, and 1.02" that Table 1 names; the payload starts at 21.
 *   4 1    : ECR encryption code (40)
 *   4 1.01 : ECR date MM/DD/YYYY, time HH:MM:SS, seal provider id
 *   4 1.02 : PI encryption code (40)
 */
export function type4Records(s: Type4Seal): string[] {
  return [
    `${type4Id('')}${s.ecrCode}`,
    `${type4Id('1')}${isoToMdy(s.stamp.date)} ${s.stamp.time} ${s.providerId}`.slice(0, 60).replace(/ +$/, ''),
    `${type4Id('2')}${s.piCode}`,
  ]
}

export function parseType4(records: string[]): Partial<Type4Seal> & { errors: string[] } {
  const errors: string[] = []
  const out: Partial<Type4Seal> & { errors: string[] } = { errors }
  if (records.length !== 3 || !['', '1', '2'].every((sub, i) => records[i]?.startsWith(type4Id(sub as '' | '1' | '2'))))
    errors.push('Incorrect order or identifier in draft trailer')
  const byId = new Map(records.map((r) => [r.slice(10, 15).replace(/ /g, ''), r]))
  const r1 = byId.get('1'), r101 = byId.get('11'), r102 = byId.get('12')
  if (!r1 || !r101 || !r102) errors.push('Type 4 records 1, 1.01 and 1.02 must all be present')
  if (r1) out.ecrCode = r1.slice(20, 60)
  if (r102) out.piCode = r102.slice(20, 60)
  if (r1?.length !== 60 || r102?.length !== 60) errors.push('Expected two 40-character codes')
  if (r101) {
    const m = /^([0-9]{2})\/([0-9]{2})\/([0-9]{4}) ([0-9]{2}:[0-9]{2}:[0-9]{2}) (\S+)$/.exec(r101.slice(20))
    if (!m) errors.push('Type 4 record 1.01 must hold MM/DD/YYYY HH:MM:SS and the seal provider id')
    else {
      out.stamp = { date: `${m[3]}-${m[1]}-${m[2]}`, time: m[4] }
      if (!isIsoDate(out.stamp.date) || !/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(out.stamp.time))
        errors.push('Invalid date or time in trailer')
      out.providerId = m[5]
    }
  }
  return out
}
