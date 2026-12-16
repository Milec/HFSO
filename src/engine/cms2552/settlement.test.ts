import { expect, it } from 'vitest'
import { D } from '../decimal'
import { sequester } from './settlement'
it.each([
  ['2013-01-01', '2013-03-31', 0],
  ['2020-05-01', '2022-03-31', 0],
  ['2022-04-01', '2022-06-30', 100],
  ['2022-06-30', '2022-07-01', 150],
  ['2025-01-01', '2025-12-31', 200],
] as const)('prorates sequestration from %s through %s', (fyb, fye, expected) => {
  const period = { fyb, fye }
  expect(sequester(period, new D(10000), new D('0.02')).toNumber()).toBe(expected)
  expect(sequester(period, new D(-10000), new D('0.02')).toNumber()).toBe(0)
})
