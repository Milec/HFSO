import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import App from './App'
import { WorkspaceProvider } from './state/workspace'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

// Navigation and imports now render the published CMS worksheets in jsdom.
vi.setConfig({ testTimeout: 30_000 })

let host: HTMLDivElement
beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView = vi.fn()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => host?.remove())

async function mount() {
  host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => root.render(<WorkspaceProvider><App /></WorkspaceProvider>))
  return root
}
const button = (text: string | RegExp) => {
  const b = [...host.querySelectorAll('button')].find((x) => (typeof text === 'string' ? x.textContent?.includes(text) : text.test(x.textContent ?? '')))
  if (!b) throw new Error(`button ${text} not found`)
  return b
}
const click = async (el: Element) => act(async () => (el as HTMLElement).click())

describe('MCR Workstation UI smoke test', () => {
  it('remembers dark mode across launches and can return to light mode', async () => {
    let root = await mount()
    const toggle = () => host.querySelector<HTMLInputElement>('header input[type="checkbox"]')!
    try {
      expect(host.querySelector('[data-theme="light"]')).toBeTruthy()
      await click(toggle())
      expect(host.querySelector('[data-theme="dark"]')).toBeTruthy()
      await act(async () => root.unmount())
      host.remove()
      root = await mount()
      expect(toggle().checked).toBe(true)
      expect(host.querySelector('[data-theme="dark"]')).toBeTruthy()
      await click(toggle())
      expect(host.querySelector('[data-theme="light"]')).toBeTruthy()
    } finally {
      await act(async () => root.unmount())
      localStorage.removeItem('mcrw.theme')
    }
  })

  it('shows only real CMS HCRIS hospital reports on the landing page and in MCR Workbench', async () => {
    await mount()
    expect(host.textContent).toContain('CentraState Medical Center (Acute IPPS)')
    expect(host.textContent).toContain('Hocking Valley Community Hospital (CAH)')
    expect(host.textContent).toContain('The NeuroMedical Center Rehab (IRF)')
    expect(host.textContent).toContain('All 400 Active Table 6 Edits')
    expect(host.textContent).not.toContain('Cypress Valley Medical Center')
    expect(host.textContent).not.toContain('Cypress Valley Skilled Nursing')
    await click(button('MCR Workbench'))
    expect(host.textContent).toContain('HCRIS_310111_12312025_836258.ecr')
    expect(host.textContent).toContain('HCRIS_361330_12312025_830204.ecr')
    expect(host.textContent).toContain('HCRIS_193090_12312025_835228.ecr')
    expect(host.textContent).not.toContain('A0_100001_12312025.mcrx')
    expect(host.textContent).not.toContain('sample_hospital_2552_10.ecr')
  })

  it('opens the real hospital filing, recalculates, navigates all views and applies FY2027', async () => {
    await mount()
    expect(host.textContent).toContain('MCR Workstation')
    await click(button('CentraState Medical Center (Acute IPPS)'))
    await click(button('Import into Worksheets'))
    expect(host.textContent).toContain('CENTRASTATE MEDICAL CENTER')
    expect(host.textContent).toContain('Regulatory Update Available')
    // jump to S/I via navigator and confirm Level I badge source
    await click(button('Certification & Settlement Summary'))
    expect(host.textContent).toContain('413.24-CERT')
    for (const v of ['MCR Workbench', 'Regulations & Edits', 'AAI · PS&R · Auditor', 'Dynamic Updates']) {
      await click(button(v))
      expect(host.querySelector('main')!.textContent!.length).toBeGreaterThan(100)
    }
    await click(button(/Apply FY2027/))
    expect(host.textContent).toContain('Rollback to FY2025')
    await click(button(/Rollback to FY2025/))
    expect(host.textContent).toContain('Apply FY2027')
  })

  it('AAI sample preview shows zero deltas and PS&R variances', async () => {
    await mount()
    await click(button('MCR Workbench'))
    const raw = (await import('./test/fixtures')).sampleText('A0_100001_12312025.mcrx')
    const file = new File([raw], 'A0_100001_12312025.mcrx')
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(raw).buffer })
    const input = host.querySelector<HTMLInputElement>('input[accept*=".mcrx"]')!
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
    await click(button('AAI · PS&R · Auditor'))
    await click(button('Load sample sample_trial_balance.csv'))
    expect(host.textContent).toContain('Zero deltas')
    await click(button('PS&R Crosswalk'))
    await click(button('Load sample sample_psr_summary.csv'))
    expect(host.textContent).toContain('+10,000.00')
    expect(host.textContent).toContain('+5,000.00')
  })
})

describe('Workbench clean-room imports', () => {
  it('previews the bundled real HCRIS ECR, imports it, and checks supporting exhibits', async () => {
    const root = await mount()
    try {
      await click(button('MCR Workbench'))
      await click(button(/^Preview ECR$/))
      expect(host.textContent).toContain('310111')
      await click(button(/Type 2 labels/))
      expect(host.textContent).toContain('ADULTS & PEDIATRICS')
      await click(button('Import into Worksheets'))
      expect(host.textContent).toContain('CENTRASTATE MEDICAL CENTER')
      await click(button('MCR Workbench'))
      await click(button('CMS ECR Inspector'))
      expect(host.textContent).toContain('Imported CMS ECR')
      await click(button('Supporting exhibits'))
      expect(host.textContent).toContain('MedicareBD_310111_20251231.xlsx')
      await click(button('3C · Total bad debts'))
      expect(host.textContent).toContain('TotalBD_310111_20251231.xlsx')
      const workbook = host.querySelector<HTMLInputElement>('input[accept=".xlsx,.xlsm"]')!
      const malformed = new File([], 'TotalBD.xlsx')
      Object.defineProperty(malformed, 'arrayBuffer', { value: async () => new Uint8Array([0]).buffer })
      Object.defineProperty(workbook, 'files', { value: [malformed], configurable: true })
      await act(async () => { workbook.dispatchEvent(new Event('change', { bubbles: true })); await vi.dynamicImportSettled() })
      expect(host.textContent).toContain('Cannot read this workbook')
      await click(button('Clear results'))
      expect(host.textContent).not.toContain('Cannot read this workbook')
      await click(button('S-12 charges'))
      const input = host.querySelector<HTMLInputElement>('input[accept=".csv"]')!
      const file = new File([], 'payers.csv')
      Object.defineProperty(file, 'text', { value: async () => 'ms_drg,mao,charge,discharges,capitated\n123,MA1,7400,2,N' })
      Object.defineProperty(input, 'files', { value: [file], configurable: true })
      await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
      expect(host.textContent).toContain('123   $7400')
      await click(button('Apply 1 medians to S-12'))
      await click(button('ECR + Print Image'))
      await click(button('Generate draft pair'))
      expect(host.textContent).toContain('Download DRAFT_EC310111.25A1')
      expect(host.textContent).toContain('Download DRAFT_PI310111.25A1')
      expect(host.textContent).not.toContain('✗')
    } finally {
      await act(async () => root.unmount())
    }
  })

  it('opens native XML from the file picker, explores its tree, and imports it', async () => {
    const root = await mount()
    try {
      await click(button('MCR Workbench'))
      const xml = '<mcrx><Provider state="CA" mac="01112" providerName="Test Hospital"/><!-- preserve --><Row sheet="A" line="5" col="2" value="600000"/><Row sheet="E00A18A" line="1" col="1" value="1600000"/></mcrx>'
      const file = new File([xml], 'A0_100001_12312025.mcrx')
      Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(xml).buffer })
      const input = host.querySelector<HTMLInputElement>('input[accept*=".mcrx"]')!
      Object.defineProperty(input, 'files', { value: [file], configurable: true })
      await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
      expect(host.textContent).toContain('2 mapped')
      await click(button('XML Table & Tree Explorer'))
      expect(host.querySelector('[aria-label="XML element tree"]')?.textContent).toContain('mcrx')
      await click(button('Raw XML'))
      expect(host.textContent).toContain('<!-- preserve -->')
      await click(button('Visual Field Mapper'))
      await click(button('Import into Worksheets'))
      expect(host.textContent).toContain('Test Hospital')
      await click(button('MCR Workbench'))
      expect(button('Export ECR + PI (.zip)')).toBeTruthy()
      expect([...host.querySelectorAll('button')].some((b) => /\.mcrx/i.test(b.textContent ?? ''))).toBe(false)
    } finally {
      await act(async () => root.unmount())
    }
  })
})

describe('Adaptive XML mapper preview', () => {
  it('selects the detected form, previews all rows and shows retained cells after import', async () => {
    const root = await mount()
    try {
      await click(button('MCR Workbench'))
      const cells = Array.from({ length: 205 }, (_, i) => `<Cell sheet="A" line="${i + 1}" col="9" value="${i}"/>`).join('')
      const xml = `<mcrx><Report reportName="Valley Skilled Nursing" form="2540-10" ccn="10-0001" fy="FY2025" mac="01112" state="New Mexico"/>${cells}
        <Cell sheet="A-8-1" line="1" col="1" value="Retained provider note"/></mcrx>`
      const file = new File([xml], 'filing.mcrx')
      Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(xml).buffer })
      const input = host.querySelector<HTMLInputElement>('input[accept*=".mcrx"]')!
      Object.defineProperty(input, 'files', { value: [file], configurable: true })
      await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))

      const field = (label: string) => [...host.querySelectorAll('label')].find((el) => el.textContent?.startsWith(label))!
      const form = field('Target form').querySelector('select')!
      expect(form.value).toBe('CMS-2540-10')
      expect(field('Provider name').querySelector('input')!.value).toBe('Valley Skilled Nursing')
      expect(field('Fiscal year end').querySelector('input')!.value).toBe('2025-12-31')
      expect(field('CCN').querySelector('input')!.value).toBe('100001')

      const select = async (element: HTMLSelectElement, value: string) => act(async () => {
        element.value = value
        element.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await select(form, 'CMS-2552-10')
      await click(button('Suggest mapping'))
      expect(form.value).toBe('CMS-2552-10')
      await select(form, 'CMS-2540-10')
      expect(host.textContent).toContain('206 mapped')
      expect(host.querySelector('[aria-label="Mapped cells by worksheet"]')!.textContent).toContain('A-8-1 · 1 mapped')
      await select(host.querySelector('select[aria-label="Filter by status"]')!, 'retained')
      await select(host.querySelector('select[aria-label="Filter by worksheet"]')!, 'A-8-1')
      expect(host.textContent).toContain('Retained provider note')

      await click(button('Import into Worksheets'))
      await click(button('Trial Balance of Expenses'))
      expect(host.textContent).toContain('Retained cells (205)')
      await click(button(/^A-8-1$/))
      expect(host.textContent).toContain('Worksheet A-8-1 · Retained cells (1)')
      expect(host.textContent).toContain('Retained provider note')
    } finally {
      await act(async () => root.unmount())
    }
  }, 30_000)
})
