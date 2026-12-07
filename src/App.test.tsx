import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import App from './App'
import { WorkspaceProvider } from './state/workspace'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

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

describe('HFSO workstation UI smoke test', () => {
  it('opens the hospital sample, recalculates, navigates all views and applies FY2026', async () => {
    await mount()
    expect(host.textContent).toContain('HFSO Cost Report Workstation')
    await click(button('Hospital (CMS-2552-10)'))
    expect(host.textContent).toContain('175,168.48')
    expect(host.textContent).toContain('Regulatory Update Available')
    // jump to S/I via navigator and confirm Level I badge source
    await click(button('Certification & Settlement Summary'))
    expect(host.textContent).toContain('HFSO-1000S')
    for (const v of ['MCRX Workbench', 'Regulations & Edits', 'AAI · PS&R · Auditor', 'Dynamic Updates']) {
      await click(button(v))
      expect(host.querySelector('main')!.textContent!.length).toBeGreaterThan(100)
    }
    // Dynamic Updates: preview latest pack (v2026.1) impact before apply
    expect(host.textContent).toContain('+11,500.00')
    await click(button(/Apply v2026\.1/))
    expect(host.textContent).toContain('186,668.48')
    await click(button(/Rollback to v2025\.1/))
    expect(host.textContent).toContain('175,168.48')
  })

  it('AAI sample preview shows zero deltas and PS&R variances', async () => {
    await mount()
    await click(button('Hospital (CMS-2552-10)'))
    await click(button('AAI · PS&R · Auditor'))
    await click(button('Load sample sample_trial_balance.csv'))
    expect(host.textContent).toContain('Zero deltas')
    await click(button('PS&R Crosswalk'))
    await click(button('Load sample sample_psr_summary.csv'))
    expect(host.textContent).toContain('+10,000.00')
    expect(host.textContent).toContain('+5,000.00')
  })
})
