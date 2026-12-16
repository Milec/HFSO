// Normalized data contract — docs/MCRX_FORMAT_SPEC.md "Normalized data contract".

export type Form = 'CMS-2552-10' | 'CMS-2540-10'
export const FORMS: Form[] = ['CMS-2552-10', 'CMS-2540-10']
export type Kind = 'decimal' | 'text' | 'date' | 'boolean'
export type Role = 'input' | 'derived'

export interface Address {
  sheet: string
  part: string
  line: string
  col: string
}

export interface Cell extends Address {
  /** Original CMS grid address when this value is stored under a calculation key. */
  cmsKey?: string
  /** Table 5 cost center code filed with a Worksheet A label (Type 2 positions 21–25). */
  costCenterCode?: string
  kind: Kind
  role: Role
  value: string | null
}

export interface Header {
  ccn: string
  form: Form
  fyb: string
  fye: string
  mac: string
  vendor: string
  vendorVersion: string
  status: 'A0' | 'F0'
  providerName: string
  state: string
  rulePack: string
}

export const HEADER_KEYS: (keyof Header)[] = [
  'ccn',
  'form',
  'fyb',
  'fye',
  'mac',
  'vendor',
  'vendorVersion',
  'status',
  'providerName',
  'state',
  'rulePack',
]

export interface CostReport {
  version: 1
  header: Header
  cells: Cell[]
}

export interface AuditChange {
  address: Address
  expected: string | null
  replacement: string | null
  reason: string
}

export type AuditBase = Pick<Header, 'ccn' | 'form' | 'fyb' | 'fye' | 'rulePack'>

export interface AuditOverlay {
  version: 1
  base: AuditBase
  baseSha256: string
  changes: AuditChange[]
}

export interface Issue {
  level: 'error' | 'warning' | 'info'
  message: string
  address?: string
}
