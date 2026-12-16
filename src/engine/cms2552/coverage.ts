// Transmittal 26, §4095 Table 6. Index by first PDF page, including
// redesignated and reserved numbers. No inference of applicability or passing.
import pages from '../../data/table6Pages.json'
import { EDIT_CATALOG } from '../edits'

const worksheets = new Set(EDIT_CATALOG.map(e => e.code))
const draft = new Set([
  '10000', '10050', '10100', '10150', '10200', '10250', '10300', '10350', '10400', '10450',
  '10500', '10550', '10600', '10650', '10655', '10700', '10750', '10800', '10850', '10900', '10950', '11000',
  '10450S', '12910S', '12920S', '12930S', '20000', '20050', '20150', '20200', '20250', '20350',
])
export const table6Index = Object.entries(pages).flatMap(([page, codes]) => codes.map(code => ({
  code, level: code.startsWith('1') ? 'I' : 'II',
  scope: worksheets.has(code) ? 'Worksheet' : draft.has(code) ? 'Draft' : 'Unmapped',
  url: 'https://www.cms.gov/files/document/r26p240i.pdf#page=' + page,
})))
