import { unzlibSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { calc, HOSP, load, pack, sampleText, SNF } from '../test/fixtures'
import { cmsView } from './cmsView'
import { ecrToReport, parseEcr } from './ecr'
import { runEdits } from './edits'
import { newOverlay } from './mcax'
import { exportCostReportPdfBytes } from './pdfExport'
import { cloneReport, setCell } from './report'

const REAL = 'HCRIS_310111_12312025_836258.ecr'

/** Decompress every FlateDecode content stream in a generated PDF and concatenate its ASCII operators. */
function extractPdfStreamsText(bytes: Uint8Array): string {
  const latin1 = new TextDecoder('latin1').decode(bytes)
  const parts: string[] = []
  let pos = 0
  while (true) {
    const startIdx = latin1.indexOf('stream\n', pos)
    if (startIdx < 0) break
    const dataStart = startIdx + 'stream\n'.length
    const endIdx = latin1.indexOf('\nendstream', dataStart)
    if (endIdx < 0) break
    const slice = bytes.subarray(dataStart, endIdx)
    const raw = unzlibSync(slice)
    parts.push(new TextDecoder('latin1').decode(raw))
    pos = endIdx + '\nendstream'.length
  }
  return parts.join('\n')
}

/** Verify PDF 1.4 structural invariants: header, valid xref byte offsets, /Catalog, /Outlines, and %%EOF. */
function assertValidPdfStructure(bytes: Uint8Array) {
  const latin1 = new TextDecoder('latin1').decode(bytes)
  expect(latin1.startsWith('%PDF-1.4\n')).toBe(true)
  expect(latin1.trimEnd().endsWith('%%EOF')).toBe(true)
  expect(latin1).toContain('/Type /Catalog')
  expect(latin1).toContain('/Type /Pages')
  expect(latin1).toContain('/Type /Outlines')

  const xrefMatch = latin1.match(/startxref\n(\d+)\n%%EOF/)
  expect(xrefMatch).toBeTruthy()
  const xrefPos = Number(xrefMatch![1])
  expect(latin1.slice(xrefPos, xrefPos + 4)).toBe('xref')

  // Verify every object entry in the xref points to an actual "<id> 0 obj" in the byte stream
  const xrefBlock = latin1.slice(xrefPos, latin1.indexOf('trailer', xrefPos))
  const lines = xrefBlock.trim().split('\n').slice(2)
  expect(lines[0]).toBe('0000000000 65535 f ')
  for (let id = 1; id < lines.length; id++) {
    const offset = Number(lines[id].slice(0, 10))
    expect(latin1.slice(offset, offset + `${id} 0 obj`.length)).toBe(`${id} 0 obj`)
  }
}

describe('Full filled cost report PDF export', () => {
  it('generates a complete multi-page filled PDF for CentraState Medical Center (FY2025 HCRIS)', () => {
    const report = ecrToReport(parseEcr(sampleText(REAL), REAL), { fullGrid: true }).report!
    const p = pack('FY2025')
    const c = calc(report, 'FY2025')
    const findings = runEdits(report, c, p)

    const res = exportCostReportPdfBytes(report, c, p, findings, { generatedAt: '2026-04-01T12:00:00Z' })
    assertValidPdfStructure(res.bytes)
    expect(res.scheduleCount).toBeGreaterThanOrEqual(25)
    expect(res.pageCount).toBeGreaterThan(30)

    const text = extractPdfStreamsText(res.bytes)
    // Cover header, provider identity, and live recalculated totals
    expect(text).toContain('FORM CMS-2552-10 - MEDICARE COST REPORT')
    expect(text).toContain('CENTRASTATE MEDICAL CENTER')
    expect(text).toContain('310111')
    expect(text).toContain('2025-01-01 to 2025-12-31')
    expect(text).toContain('387,448,257.00')
    expect(text).toContain('387,448,257')
    expect(text).toContain('\\(2,079,345.00\\)')
    // Populated CMS worksheets across S, A, B, C, D, E, G + Appendix A
    expect(text).toContain('Wkst S/I')
    expect(text).toContain('Wkst A')
    expect(text).toContain('Wkst B/I')
    expect(text).toContain('Wkst C/I')
    expect(text).toContain('Wkst E/A')
    expect(text).toContain('Wkst G')
    expect(text).toContain('Appendix A')
    // Wide schedule horizontal banding on Worksheet B Part I
    expect(text).toContain('Part 2 of')
    // Running page footer with exact total page count
    expect(text).toContain(`Page 1 of ${res.pageCount}`)
    expect(text).toContain(`Page ${res.pageCount} of ${res.pageCount}`)
  }, 30000)

  it('reflects live worksheet edits in the exported PDF immediately', () => {
    const report = ecrToReport(parseEcr(sampleText(REAL), REAL), { fullGrid: true }).report!
    const v = cmsView(report)
    const orSalKey = v.where('A', '0', '050.00', '001.00')
    const beforeSal = Number(v.get('A', '0', '050.00', '001.00')!)
    const edited = setCell(report, orSalKey, String(beforeSal + 1_000_000))
    const p = pack('FY2025')
    const c = calc(edited, 'FY2025')
    const findings = runEdits(edited, c, p)

    const res = exportCostReportPdfBytes(edited, c, p, findings)
    assertValidPdfStructure(res.bytes)
    const text = extractPdfStreamsText(res.bytes)
    expect(text).toContain('388,448,257.00')
    expect(text).toContain('425,586,912.00')
  }, 30000)

  it('exports compact Hospital .mcrx with Auditor Mode adjustments appendix', () => {
    const base = load(HOSP).parsed.report
    const p = pack('FY2025')
    const origCalc = calc(base, 'FY2025')
    const adjusted = setCell(cloneReport(base), 'A/0/060.00/002.00', '340000')
    const adjCalc = calc(adjusted, 'FY2025')
    const findings = runEdits(adjusted, adjCalc, p)
    const overlay = newOverlay(base)
    overlay.changes.push({
      address: { sheet: 'A', part: '0', line: '060.00', col: '002.00' },
      expected: '280000',
      replacement: '340000',
      reason: 'Reclassify lab supply invoice per audit workpaper WP-42',
    })

    const res = exportCostReportPdfBytes(adjusted, adjCalc, p, findings, {
      audit: { base, overlay, originalCalc: origCalc },
    })
    assertValidPdfStructure(res.bytes)
    const text = extractPdfStreamsText(res.bytes)
    expect(text).toContain('Appendix B')
    expect(text).toContain('Audit Adjustments Schedule')
    expect(text).toContain('WP-42')
    expect(text).toContain('Wkst MEDICAID/STATE')
  })

  it('exports SNF CMS-2540-10 cost report PDF cleanly', () => {
    const snf = load(SNF).parsed.report
    const withRetained = {
      ...snf,
      cells: [...snf.cells, { sheet: 'Z-9', part: '0', line: '001.00', col: '001.00', kind: 'text' as const, role: 'input' as const, value: 'Custom retained note' }],
    }
    const p = pack('FY2025')
    const c = calc(withRetained, 'FY2025')
    const findings = runEdits(withRetained, c, p)

    const res = exportCostReportPdfBytes(withRetained, c, p, findings)
    assertValidPdfStructure(res.bytes)
    const text = extractPdfStreamsText(res.bytes)
    expect(text).toContain('FORM CMS-2540-10 - MEDICARE COST REPORT')
    expect(text).toContain(snf.header.ccn)
    expect(text).toContain('15,999.96')
    expect(text).toContain('Wkst Z-9')
    expect(text).toContain('Custom retained note')
  })
})
