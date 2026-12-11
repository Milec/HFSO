// Bundled Phase 1 fixtures (docs/samples) for one-click loading. Imported as raw text at build time.
import hospital from '../../docs/samples/A0_100001_12312025.mcrx?raw'
import snf from '../../docs/samples/A0_105001_12312025.mcrx?raw'
import psr from '../../docs/samples/sample_psr_summary.csv?raw'
import hospitalEcr from '../../docs/samples/sample_hospital_2552_10.ecr?raw'
import realHospital from '../../docs/samples/HCRIS_310111_12312025_836258.ecr?raw'
import trialBalance from '../../docs/samples/sample_trial_balance.csv?raw'

export interface SampleFile {
  id: string
  name: string
  label: string
  description: string
  text: string
  kind: 'mcrx' | 'csv' | 'ecr'
}

export const SAMPLES: SampleFile[] = [
  { id: 'hospital', name: 'A0_100001_12312025.mcrx', label: 'Hospital (CMS-2552-10)', description: 'Cypress Valley Medical Center · CCN 100001 · FYE 2025-12-31', text: hospital, kind: 'mcrx' },
  { id: 'snf', name: 'A0_105001_12312025.mcrx', label: 'SNF (CMS-2540-10)', description: 'Cypress Valley Skilled Nursing · CCN 105001 · FYE 2025-12-31', text: snf, kind: 'mcrx' },
  { id: 'ecr', name: 'sample_hospital_2552_10.ecr', label: 'Hospital CMS ECR (fixed-width)', description: 'PRM Ch. 40 §4095 Type 1–3 records · spec 2025365', text: hospitalEcr, kind: 'ecr' },
  {
    id: 'real-hospital', name: 'HCRIS_310111_12312025_836258.ecr', label: 'Real hospital (CMS-2552-10, public HCRIS)', kind: 'ecr', text: realHospital,
    description: 'CentraState Medical Center, Freehold NJ · CCN 310111 · FY 2025-01-01 – 2025-12-31 · full filed report rebuilt from CMS HCRIS FY2025 (RPT_REC_NUM 836258)',
  },
  { id: 'tb', name: 'sample_trial_balance.csv', label: 'AAI trial balance', description: 'GL extract for both providers', text: trialBalance, kind: 'csv' },
  { id: 'psr', name: 'sample_psr_summary.csv', label: 'PS&R summary', description: 'Normalized PS&R summary for both providers', text: psr, kind: 'csv' },
]

export const sample = (id: string) => SAMPLES.find((s) => s.id === id)!
