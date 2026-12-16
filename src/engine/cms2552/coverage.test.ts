import { expect, it } from 'vitest'
import { table6Index } from './coverage'
import { EDIT_CATALOG } from '../edits'

it('indexes T26 Table 6 identifiers once, without counting unmapped rules as checks', () => {
  const codes = new Set(table6Index.map(e => e.code))
  expect(codes.size).toBe(411)
  expect(codes.size).toBe(table6Index.length)
  for (const e of EDIT_CATALOG.filter(e => /^[12]\d{4}[A-Z]?$/.test(e.code))) expect(codes.has(e.code), e.code).toBe(true)
  expect(table6Index.find(e => e.code === '10450S')?.scope).toBe('Draft')
  expect(table6Index.find(e => e.code === '14007S')?.scope).toBe('Worksheet')
  expect(table6Index.some(e => e.scope === 'Unmapped')).toBe(true)
})
