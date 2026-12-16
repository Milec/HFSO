// MCReF pre-filing readiness checklist — FEATURES_SPEC.md "Auditor and readiness".
import { profileOf } from './catalog'
import { CH49_EFFECTIVE_FYE, type Ack, type EditFinding, isAcknowledged } from './edits'
import type { CostReport } from './types'

export type CheckState = 'pass' | 'fail' | 'warn' | 'manual' | 'unavailable'

export interface ReadinessItem {
  id: string
  label: string
  state: CheckState
  detail: string
  manual?: boolean
}

export interface ManualChecks {
  exhibits: boolean
  workpapers: boolean
  independentValidation: boolean
  macReceipt: string
}

export const EMPTY_MANUAL: ManualChecks = { exhibits: false, workpapers: false, independentValidation: false, macReceipt: '' }

export function readiness(report: CostReport, findings: EditFinding[], acks: Record<string, Ack>, packId: string, manual: ManualChecks, imports: { aai: boolean; psr: boolean }): { items: ReadinessItem[]; locallyReady: boolean } {
  const p = profileOf(report.header.form)
  const l1 = findings.filter((f) => f.level === 'I')
  const l2 = findings.filter((f) => f.level === 'II')
  const unacked = l2.filter((f) => !isAcknowledged(acks, packId, f))
  const gate = findings.find((f) => f.level === 'GATE')
  const items: ReadinessItem[] = [
    {
      id: 'form', label: 'Period and applicable form / version',
      state: gate ? 'fail' : 'pass',
      detail: gate
        ? `${report.header.form} is obsolete for FYE ${report.header.fye} (CMS-2540-24, Chapter 49, applies to SNF FYE ≥ ${CH49_EFFECTIVE_FYE}).`
        : `${p.label}, FYB ${report.header.fyb} – FYE ${report.header.fye}.`,
    },
    { id: 'cert', label: 'Certification confirmed (S/I L1)', state: findings.some((f) => f.code === '413.24-CERT') ? 'fail' : 'pass', detail: 'The Worksheet S certification field is a local record. Verify the signed signature page and the matching ECR encryption code separately.' },
    { id: 'l1', label: 'Level I edits clear', state: l1.length ? 'fail' : 'pass', detail: l1.length ? `${l1.length} Level I edit(s) block local readiness.` : 'No findings from the local Level I worksheet checks.' },
    { id: 'l2', label: 'Level II edits reviewed / acknowledged', state: unacked.length ? 'warn' : 'pass', detail: unacked.length ? `${unacked.length} of ${l2.length} Level II finding(s) need acknowledgment with reason.` : `${l2.length} Level II finding(s), all acknowledged.` },
    { id: 'exhibits', label: 'Current required exhibits attached', state: manual.exhibits ? 'pass' : 'manual', detail: report.header.form === 'CMS-2552-10' && report.header.fyb >= '2022-10-01'
      ? 'Check applicable exhibits 2A, 3A, 3B and 3C in Workbench → Supporting exhibits. Confirm attachments separately in the filing package.'
      : 'Confirm the required supporting listings for this form and period in the filing package.', manual: true },
    {
      id: 'workpapers', label: 'Supporting PS&R / GL workpapers', state: manual.workpapers || (imports.aai && imports.psr) ? 'pass' : 'manual',
      detail: `AAI import ${imports.aai ? 'reconciled' : 'not yet applied'}; PS&R ${imports.psr ? 'reconciled' : 'not yet applied'}.`, manual: true,
    },
    { id: 'validation', label: 'Independent file validation', state: manual.independentValidation ? 'pass' : 'manual', detail: 'Validate the exported file with an approved independent validator before submission.', manual: true },
    { id: 'mac', label: 'MAC receipt recorded', state: manual.macReceipt.trim() ? 'pass' : 'manual', detail: manual.macReceipt.trim() ? `Receipt: ${manual.macReceipt}` : 'Record the MCReF / MAC acknowledgment once filed.', manual: true },
    {
      id: 'adapter', label: 'Native filing package (vendor / CMS adapter)', state: 'unavailable',
      detail: 'Only hospital review drafts are available. Calculations and edit coverage are incomplete. The drafts lack CMS-approved encryption and must not be submitted.',
    },
  ]
  if (report.header.form === 'CMS-2552-10') {
    items.push({
      id: 'signature', label: 'Signed Worksheet S and encryption code', state: 'unavailable',
      detail: 'Verify the authorized signature, e-signature checkbox where applicable, and the exact ECR encryption code on the signed page. A local draft digest cannot satisfy this check.',
    })
  }
  return { items, locallyReady: !gate && l1.length === 0 && unacked.length === 0 }
}
