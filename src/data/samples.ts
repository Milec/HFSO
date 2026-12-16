// Bundled real CMS HCRIS FY2025 hospital filings (docs/samples) for one-click loading. Imported as raw text at build time.
import realHospital from '../../docs/samples/HCRIS_310111_12312025_836258.ecr?raw'
import realCah from '../../docs/samples/HCRIS_361330_12312025_830204.ecr?raw'
import realIrf from '../../docs/samples/HCRIS_193090_12312025_835228.ecr?raw'
import psr from '../../docs/samples/sample_psr_summary.csv?raw'
import trialBalance from '../../docs/samples/sample_trial_balance.csv?raw'

export interface SampleFile {
  id: string
  name: string
  label: string
  description: string
  text: string
  kind: 'ecr' | 'csv'
}

export const SAMPLES: SampleFile[] = [
  {
    id: 'real-hospital',
    name: 'HCRIS_310111_12312025_836258.ecr',
    label: 'CentraState Medical Center (Acute IPPS)',
    kind: 'ecr',
    text: realHospital,
    description: 'Freehold, NJ · CCN 310111 · FY 2025-01-01 – 2025-12-31 · Short-term acute hospital rebuilt from CMS HCRIS FY2025 (RPT_REC_NUM 836258)',
  },
  {
    id: 'real-cah',
    name: 'HCRIS_361330_12312025_830204.ecr',
    label: 'Hocking Valley Community Hospital (CAH)',
    kind: 'ecr',
    text: realCah,
    description: 'Logan, OH · CCN 361330 · FY 2025-01-01 – 2025-12-31 · Critical Access Hospital rebuilt from CMS HCRIS FY2025 (RPT_REC_NUM 830204)',
  },
  {
    id: 'real-irf',
    name: 'HCRIS_193090_12312025_835228.ecr',
    label: 'The NeuroMedical Center Rehab (IRF)',
    kind: 'ecr',
    text: realIrf,
    description: 'Baton Rouge, LA · CCN 193090 · FY 2025-01-01 – 2025-12-31 · Inpatient Rehabilitation Hospital rebuilt from CMS HCRIS FY2025 (RPT_REC_NUM 835228)',
  },
]

const AUDITOR_SAMPLES: SampleFile[] = [
  { id: 'tb', name: 'sample_trial_balance.csv', label: 'AAI trial balance', description: 'GL trial balance CSV template', text: trialBalance, kind: 'csv' },
  { id: 'psr', name: 'sample_psr_summary.csv', label: 'PS&R summary', description: 'Normalized PS&R summary CSV template', text: psr, kind: 'csv' },
]

export const sample = (id: string) => [...SAMPLES, ...AUDITOR_SAMPLES].find((s) => s.id === id)!
