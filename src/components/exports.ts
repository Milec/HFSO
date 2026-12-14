import { withDerived, type CalcResult } from '../engine/calc'
import { editsToCsv, type EditFinding } from '../engine/edits'
import { exportPortableCsv } from '../engine/fallback'
import { serializeOverlay } from '../engine/mcax'
import { exportReportBytes, suggestFileName } from '../engine/mcrx'
import { exportCostReportPdfBytes, type PdfExportResult } from '../engine/pdfExport'
import type { RulePack } from '../engine/rulepack'
import { patchSourceXml } from '../engine/xmlMapper'
import type { DocState } from '../state/workspace'
import { download } from './ui'

export function exportMcrx(doc: DocState, calc: CalcResult, zip = false) {
  const report = withDerived(doc.report, calc)
  const name = suggestFileName(report.header)
  const bytes = exportReportBytes(report, doc.original.dom, zip, name)
  download(zip ? name.replace(/\.mcrx$/i, '.zip') : name, bytes, zip ? 'application/zip' : 'application/xml')
}

export function exportOriginal(doc: DocState) {
  const source = doc.source
  download(source?.kind === 'xml-mapper' ? source.sidecar.fileName : doc.fileName, doc.original.bytes)
}

export function exportPatchedXml(doc: DocState): string[] {
  if (doc.source?.kind !== 'xml-mapper') return []
  const { sidecar } = doc.source
  const result = patchSourceXml(sidecar, doc.report)
  if (result.xml !== null) {
    const base = sidecar.fileName.replace(/\.(?:mcrx|xml|zip)$/i, '')
    download(`${base}_patched.mcrx`, result.xml, 'application/xml;charset=utf-8')
  }
  return result.errors
}

export function exportMcax(doc: DocState) {
  if (!doc.audit) return
  const name = suggestFileName(doc.audit.base.header).replace(/\.mcrx$/i, '.mcax')
  download(name, serializeOverlay(doc.audit.overlay), 'application/xml')
}

export function exportEdits(doc: DocState, findings: EditFinding[], format: 'csv' | 'json') {
  const base = suggestFileName(doc.report.header).replace(/\.mcrx$/i, '')
  if (format === 'csv') download(`${base}_edits.csv`, editsToCsv(findings), 'text/csv')
  else download(`${base}_edits.json`, JSON.stringify({ header: doc.report.header, generated: new Date().toISOString(), findings }, null, 2), 'application/json')
}

export function exportPortable(doc: DocState, calc: CalcResult) {
  const base = suggestFileName(doc.report.header).replace(/\.mcrx$/i, '')
  download(`${base}_portable.csv`, exportPortableCsv(withDerived(doc.report, calc)), 'text/csv')
}

export function exportCostReportPdf(
  doc: DocState,
  calc: CalcResult,
  pack: RulePack,
  findings: EditFinding[],
  originalCalc?: CalcResult | null,
): PdfExportResult {
  const base = suggestFileName(doc.report.header).replace(/\.mcrx$/i, '')
  const result = exportCostReportPdfBytes(doc.report, calc, pack, findings, {
    acks: doc.acks,
    audit: doc.audit ? { ...doc.audit, originalCalc } : null,
  })
  download(`${base}_cost_report.pdf`, result.bytes, 'application/pdf')
  return result
}
