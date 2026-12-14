import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { WorkspaceProvider, useWs } from '../state/workspace'
import { HOSP, load, SNF } from '../test/fixtures'
import { WorksheetsView } from './WorksheetsView'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

function Fixture({ snf }: { snf?: boolean }) {
  const ws = useWs()
  return ws.doc
    ? <><output aria-label="Settlement">{ws.calc?.settlement}</output><WorksheetsView /></>
    : <button onClick={() => ws.openReport('fixture.mcrx', load(snf ? SNF : HOSP).parsed.report, [])}>Open fixture</button>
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

  function open(snf?: boolean) {
    act(() => root.render(<WorkspaceProvider><Fixture snf={snf} /></WorkspaceProvider>))
    click(container.querySelector('button'))
  }

  function worksheet(address: string) {
    click(container.querySelector<HTMLElement>(`aside[aria-label="Worksheet Navigator"] [title="${address}"]`))
    return container.querySelector<HTMLTableElement>('table[aria-label^="CMS worksheet"]')!
  }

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
    open(true)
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
})
