import { useState } from 'react'
import { s12Charges } from '../engine/cms2552/s12'
import { useWs } from '../state/workspace'
import { Button, FilePick, Panel } from './ui'

export function S12Panel() {
  const ws = useWs()
  const [preview, setPreview] = useState<[string, string][]>([])
  const [error, setError] = useState('')
  const load = async (file: File) => {
    setPreview([])
    setError('')
    try {
      setPreview(s12Charges(await file.text()))
    } catch (e) {
      setError(String(e))
    }
  }
  return <Panel title="S-12 · Weighted median negotiated charges">
    <div className="space-y-2 text-xs">
      <p>Use one row per Medicare Advantage payer and MS-DRG. Match the latest price transparency file to the period’s discharges. Convert negotiated rates to dollar amounts first. Exclude capitated discharges from each count. Rows marked Y are skipped.</p>
      <p>CSV header <code>ms_drg,mao,charge,discharges,capitated</code></p>
      <p>Example row <code>123,MA1,7400,2,N</code></p>
      <FilePick accept=".csv" onFile={load}>Calculate from CSV</FilePick>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {preview.length > 0 && <>
        <pre className="max-h-60 overflow-auto">{preview.map(([key, value]) => key.split('/')[2].slice(0, 3) + '   $' + value).join('\n')}</pre>
        <p>Applying replaces the listed lines only. Review any remaining lines from previous imports.</p>
        <Button variant="primary" disabled={ws.doc?.report.header.status !== 'A0'} onClick={() => {
          ws.setCells(preview, 'Apply weighted median MAO charges to Worksheet S-12')
          setPreview([])
        }}>Apply {preview.length} medians to S-12</Button>
      </>}
    </div>
  </Panel>
}
