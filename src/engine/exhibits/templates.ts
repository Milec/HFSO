import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import layouts from '../../data/exhibits/layouts.json'
import type { Header } from '../types'
import { isoToMdy } from '../ecrSeal'

export type Exhibit = keyof typeof layouts
export const exhibits = Object.keys(layouts) as Exhibit[]
export const titles = { '2A': 'Medicare bad debts', '3A': 'Medicaid eligible days', '3B': 'Charity care', '3C': 'Total bad debts' }
export const cmsTemplates = 'https://www.cms.gov/medicare/audits-compliance/part-a-cost-report/electronic-cost-report-exhibit-templates'
export const chapter40 = 'https://www.cms.gov/files/document/r26p240i.pdf'
export const modernCharity = (fyb: string) => fyb >= '2025-10-01'
export const templateName = (id: Exhibit, h: Header) => layouts[id].prefix + '_' + h.ccn.replace(/[^A-Za-z0-9]/g, '') + '_' + h.fye.replace(/\D/g, '') + '.xlsx'

const escape = (s: string) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// Only shipped, trusted CMS blanks enter this function. Keep validation, styles and formulas.
export function prepareTemplate(blank: Uint8Array, id: Exhibit, h: Header) {
  const parts = unzipSync(blank)
  const begin = id === '3A' ? 5 : 6
  const fields = [[3, h.providerName], [4, h.ccn], [begin, isoToMdy(h.fyb)], [begin + 1, isoToMdy(h.fye)]] as const
  for (const path of Object.keys(parts).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))) {
    let xml = strFromU8(parts[path])
    for (const [row, value] of fields) {
      const cell = new RegExp('(<c r="B' + row + '"[^>]*)/>')
      if (!cell.test(xml)) throw new Error('Unexpected template layout')
      xml = xml.replace(cell, (_, start) => start + ' t="inlineStr"><is><t>' + escape(value) + '</t></is></c>')
    }
    // T26 §4012.2 supersedes the 21-column blank for new periods. Keep this adaptation explicit.
    if (id === '3B' && modernCharity(h.fyb)) {
      xml = xml.replace(/(<row r="13"[^>]*>.*?)(<\/row>)/, '$1<c r="V13" s="35" t="inlineStr"><is><t>Payment Transaction Codes</t></is></c>$2')
        .replace(/(<row r="14"[^>]*>.*?)(<\/row>)/, '$1<c r="V14" s="37"><v>22</v></c>$2')
        .replace('min="22" max="22" width="10.5546875"', 'min="22" max="22" width="24"')
        .replace('"1,2,3"', '"1,2,3,4"')
        .replace('SUMIF(F15:F1048576,"3",T15:T1048576)', '$&+SUMIF(F15:F1048576,"4",T15:T1048576)')
    }
    parts[path] = strToU8(xml)
  }
  return zipSync(parts)
}

const files = import.meta.glob<string>('../../data/exhibits/*.xlsx', { query: '?url', import: 'default', eager: true })
export async function templateBytes(id: Exhibit, h: Header) {
  const result = await fetch(files['../../data/exhibits/' + id + '.xlsx'])
  if (!result.ok) throw new Error('Template unavailable')
  return prepareTemplate(new Uint8Array(await result.arrayBuffer()), id, h)
}
