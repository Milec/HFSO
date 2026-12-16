import { expect, it } from 'vitest'
import { s12Charges } from './s12'
const header = 'ms_drg,mao,charge,discharges,capitated\n'
it('matches the Transmittal 26 example for DRG 123 and excludes capitated and zero discharge rows', () => {
  expect(s12Charges(header + '123,MA1,7400,2,N\n123,MA2,7200,1,N\n123,MA3,7500,1,N\n123,MA4,7300,3,N\n123,MA6,7400,0,N\n123,MA7,3200,12,Y')).toEqual([['S-12/0-CMS/123.00/001.00', '7300']])
})
it('averages the two middle ranks to cents without expanding counts', () => {
  expect(s12Charges(header + '001,MA1,10.01,50000000,N\n1,MA2,10.02,50000000,N')[0]).toEqual(['S-12/0-CMS/001.00/001.00', '10.02'])
})
it.each(['998,A,4,1,N', '123,A,1.111,1,N', '123,A,1,1.5,N', '123,A,5,1,N\n123,A,5,1,N'])('rejects invalid rows %s', rows => {
  expect(() => s12Charges(header + rows)).toThrow()
})
