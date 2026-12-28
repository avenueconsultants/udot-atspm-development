import { ChartType } from '@/features/charts/common/types'
import type { TitleComponentOption } from 'echarts'
import type { RawYellowAndRedActuationsData } from './types'
import transform from './yellowAndRedActuations.transformer'

const approach: RawYellowAndRedActuationsData = {
  locationIdentifier: '7611',
  locationDescription: '10600 South & Baxter Dr',
  start: '2026-12-15T07:00:00',
  end: '2026-12-15T09:00:00',
  approachId: 39440,
  approachDescription: 'Eastbound Phase 6',
  phaseNumber: 6,
  isPermissivePhase: false,
  totalViolations: null,
  severeViolations: null,
  yellowLightOccurences: 16,
  plans: [],
  redEvents: [],
  yellowEvents: [],
  redClearanceEvents: [],
  detectorEvents: [{ timestamp: '2026-12-15T07:15:00', value: 3.5 }],
}

it('keeps approaches with missing counts and distinguishes them from measured zeros', () => {
  const {
    data: { charts },
  } = transform({
    type: ChartType.YellowAndRedActuations,
    data: [
      approach,
      {
        ...approach,
        approachId: 39442,
        totalViolations: 1234,
        severeViolations: 0,
        yellowLightOccurences: null,
      },
    ],
  })
  expect(charts).toHaveLength(2)
  const summaries = charts.map(
    ({ chart }) =>
      (chart.title as TitleComponentOption[]).find((t) =>
        t.text?.includes('Total Violations')
      )?.text
  )
  expect(summaries[0]).toContain('Total Violations:  {values|N/A}')
  expect(summaries[0]).toContain('Severe Violations (SV):  {values|N/A}')
  expect(summaries[0]).toContain('Yellow Light Occurrences (YLO):  {values|16}')
  expect(summaries[1]).toContain(
    'Total Violations:  {values|' + (1234).toLocaleString() + '}'
  )
  expect(summaries[1]).toContain('Severe Violations (SV):  {values|0}')
  expect(summaries[1]).toContain(
    'Yellow Light Occurrences (YLO):  {values|N/A}'
  )
  expect(charts[0].chart.series).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: 'Detector Events',
        data: [['2026-12-15T07:15:00', '3.50']],
      }),
    ])
  )
})
