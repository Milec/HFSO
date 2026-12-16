import { withDerived, type CalcResult } from '../engine/calc'
import { editsToCsv, type EditFinding } from '../engine/edits'
import { exportPortableCsv } from '../engine/fallback'
import { generateFilingPackage, type FilingPackage } from '../engine/filing'
import { serializeOverlay } from '../engine/mcax'
import { suggestFileName } from '../engine/mcrx'
import { exportCostReportPdfBytes, type PdfExportResult } from '../engine/pdfExport'
import type { RulePack } from '../engine/rulepack'
import type { DocState } from '../state/workspace'
import { download } from './ui'

export function exportEcr(doc: DocState, calc: CalcResult, findings: EditFinding[]): FilingPackage {
  const pkg = generateFilingPackage(doc.report, calc, findings)
  download(pkg.ecr.name, pkg.ecr.text, 'text/plain;charset=ascii')
  return pkg
}

export function exportOriginal(doc: DocState) {
  const source = doc.source
  download(source?.kind === 'xml-mapper' ? source.sidecar.fileName : doc.fileName, doc.original.bytes)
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
