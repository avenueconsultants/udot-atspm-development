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

describe('long-zone radar activation counts', () => {
  const radar = {
    ...approach,
    warnings: [
      'measureNotApplicable: long-zone stop-bar radar. Severe activations retained at +1 s: 50.0%.',
    ],
    yellowLightOccurences: 1,
    yellowEvents: [
      { timestamp: '2026-12-15T07:00:00', value: 4 },
      { timestamp: '2026-12-15T07:01:00', value: 5 },
    ],
    detectorEvents: [
      { timestamp: '2026-12-15T07:00:04', value: 4 },
      { timestamp: '2026-12-15T07:00:09', value: 9 },
      { timestamp: '2026-12-15T07:01:10.500', value: 10.5 },
    ],
  }
  function summary(
    severeLevelSeconds: number,
    data: RawYellowAndRedActuationsData = radar
  ) {
    const result = transform({
      type: ChartType.YellowAndRedActuations,
      severeLevelSeconds,
      data: [data],
    })
    return (result.data.charts[0].chart.title as TitleComponentOption[]).find(
      (t) => t.top === 82
    )?.text
  }
  it('uses each cycle and counts only hits strictly after the selected thresholds', () => {
    const info = summary(5)
    expect(info).toContain('Radar activations after red: 2')
    expect(info).toContain('Severe (>5 s): 1')
    expect(info).toContain('During yellow: 1')
    expect(summary(6)).toContain('Severe (>6 s): 0')
    expect(summary(4)).toContain('Severe (>4 s): 2')
  })
  it('does not invent counts for unmatched events or unrelated warnings', () => {
    expect(
      summary(5, { ...radar, yellowEvents: radar.yellowEvents.slice(0, 1) })
    ).toContain('unavailable')
    expect(summary(5, { ...radar, warnings: ['Different warning'] })).toContain(
      'N/A'
    )
    expect(
      summary(5, { ...radar, totalViolations: 2, severeViolations: 1 })
    ).toContain('Total Violations')
  })
})
