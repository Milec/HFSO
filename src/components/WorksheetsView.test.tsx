import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ecrToReport, parseEcr } from '../engine/ecr'
import { WorkspaceProvider, useWs } from '../state/workspace'
import { HOSP, load, sampleText, SNF } from '../test/fixtures'
import { WorksheetsView } from './WorksheetsView'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

function Fixture({ mode = 'hosp' }: { mode?: 'hosp' | 'snf' | 'real' }) {
  const ws = useWs()
  const openReport = () => {
    if (mode === 'real') {
      const name = 'HCRIS_310111_12312025_836258.ecr'
      const { report } = ecrToReport(parseEcr(sampleText(name), name), { fullGrid: true })
      ws.openReport(name, report!, [])
    } else {
      ws.openReport('fixture.mcrx', load(mode === 'snf' ? SNF : HOSP).parsed.report, [])
    }
  }
  return ws.doc
    ? <><output aria-label="Settlement">{ws.calc?.settlement}</output><WorksheetsView /></>
    : <button onClick={openReport}>Open fixture</button>
}

describe('WorksheetsView', () => {
  let container: HTMLDivElement
  let root: Root
  beforeEach(() => {
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function click(button: HTMLElement | null | undefined) {
    expect(button).toBeTruthy()
    act(() => button!.click())
  }

  function open(mode: 'hosp' | 'snf' | 'real' = 'hosp') {
    act(() => root.render(<WorkspaceProvider><Fixture mode={mode} /></WorkspaceProvider>))
    click(container.querySelector('button'))
  }

  function worksheet(address: string) {
    click(container.querySelector<HTMLElement>(`aside[aria-label="Worksheet Navigator"] [title="${address}"]`))
    return container.querySelector<HTMLTableElement>('table[aria-label^="CMS worksheet"]')!
  }

  it('collapses categories independently and hides only empty worksheets without changing the grid', () => {
    open()
    const nav = container.querySelector('aside[aria-label="Worksheet Navigator"]')!
    const category = [...nav.querySelectorAll('button[aria-expanded]')].find((b) => b.textContent?.includes('Trial Balance')) as HTMLButtonElement
    const hideEmpty = nav.querySelector<HTMLInputElement>('input[type="checkbox"]')
    const counts = () => [...nav.querySelectorAll('[title="Populated cells"]')].map((el) => Number(el.textContent))
    const before = counts()
    expect(before).toContain(0)
    const grid = worksheet('A')
    click(category)
    expect(category.getAttribute('aria-expanded')).toBe('false')
    expect(nav.querySelector('[title="A"]')).toBeNull()
    expect(nav.querySelector('[title="S/I"]')).toBeTruthy()
    click(hideEmpty)
    expect(category.getAttribute('aria-expanded')).toBe('false')
    click(category)
    expect(category.getAttribute('aria-expanded')).toBe('true')
    expect(counts()).toEqual(before.filter((n) => n > 0))
    expect(nav.querySelector('[aria-current] [title="A"]')).toBeTruthy()
    expect(grid.isConnected).toBe(true)
    click(hideEmpty)
    expect(counts()).toEqual(before)
  }, 60000)

  it('opens the complete hospital layout and can return from Populated only', () => {
    open()
    const a = worksheet('A')
    expect([...a.querySelectorAll('th[data-column]')].map((th) => th.getAttribute('data-column'))).toEqual(
      ['000.00', '001.00', '002.00', '003.00', '004.00', '005.00', '006.00', '007.00'],
    )
    expect(a.querySelector('[data-line="200.00"]')).toBeTruthy()
    expect(a.querySelectorAll('input,select')).toHaveLength(0)
    click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Populated only'))
    expect(a.querySelector('[data-line="200.00"]')).toBeNull()
    click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Full CMS Grid'))
    expect(a.querySelector('[data-line="200.00"]')).toBeTruthy()
    const b = worksheet('B/I')
    expect(b.querySelectorAll('th[data-column]')).toHaveLength(27)
    expect(b.querySelector('[data-column="04A.00"]')?.textContent).toContain('C4A')
    expect(b.querySelector('[data-column="026.00"]')).toBeTruthy()
    expect(worksheet('S-3/I').querySelectorAll('th[data-column]')).toHaveLength(15)
    const e = worksheet('E/A')
    expect(e.querySelector('[data-line="001.00"]')).toBeTruthy()
    expect(e.querySelector('[data-line="075.00"]')).toBeTruthy()
  }, 60000)

  it('shows SNF column 3A and baseline settlement', () => {
    open('snf')
    expect(worksheet('B/I').querySelector('[data-column="03A.00"]')?.textContent).toContain('C3A')
    expect(container.querySelector('output')?.textContent).toBe('15999.96')
  })

  it('editing official Worksheet A C2 mounts one editor and recalculates settlement', () => {
    open()
    const a = worksheet('A')
    click(a.querySelector<HTMLTableCellElement>('td[aria-label^="A/0 L060.00 C002.00"]'))
    expect(a.querySelectorAll('input,select')).toHaveLength(1)
    const editor = a.querySelector('input')!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(editor, '340000')
      editor.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(container.querySelector('output')?.textContent).toBe('176226.11')
    expect(a.querySelectorAll('input,select')).toHaveLength(0)
  }, 60000)

  it('shows Fed by and Feeds into cell lineage in the inspector and allows jumping', () => {
    open()
    const a = worksheet('A')
    // Select derived cell A/0 L060.00 C007.00 (CMS C7 = engine A/0 L60 C8, fed by engine C6 & C7, feeds B/I L60 C0)
    click(a.querySelector<HTMLTableCellElement>('td[aria-label^="A/0 L060.00 C007.00"]'))
    const fedBy = container.querySelector('[aria-label="Fed by (upstream cells)"]')
    const feedsInto = container.querySelector('[aria-label="Feeds into (downstream cells)"]')
    expect(fedBy?.textContent).toContain('A/0 L60 C6')
    expect(fedBy?.textContent).toContain('A/0 L60 C7')
    expect(feedsInto?.textContent).toContain('B/I L60 C1')
    // Upstream cell on the same sheet (CMS C5 = engine C6) gets emerald highlight
    const upstreamCell = a.querySelector<HTMLTableCellElement>('td[aria-label^="A/0 L060.00 C005.00"]')
    expect(upstreamCell?.className).toContain('bg-emerald-50')
    // Clicking a downstream link jumps to Worksheet B/I
    const jumpBtn = [...feedsInto!.querySelectorAll('button')].find((b) => b.textContent?.includes('B/I L60 C1'))
    click(jumpBtn)
    expect(container.querySelector('table[aria-label="CMS worksheet B/I"]')).toBeTruthy()
  }, 60000)

  it('displays Level II edit 20300 on Worksheet C Part I row 51 column 11 for the real hospital filing', () => {
    open('real')
    const cNav = container.querySelector<HTMLElement>('aside[aria-label="Worksheet Navigator"] [title="C/I"]')?.closest('button')
    expect(cNav?.querySelector('[title="Level II findings"]')?.textContent).toBe('5')
    const c = worksheet('C/I')
    const cell = c.querySelector<HTMLTableCellElement>('td[aria-label^="C/I L051.00 C011.00"]')
    expect(cell).toBeTruthy()
    expect(cell?.dataset.editLevel).toBe('II')
    expect(cell?.title).toContain('20300')
    expect(container.textContent).toContain('Edits on this worksheet (5)')
    click(cell)
    expect(container.textContent).toContain('20300')
    expect(container.textContent).toContain('exceeds 100% (1.0)')
  }, 60000)
})
