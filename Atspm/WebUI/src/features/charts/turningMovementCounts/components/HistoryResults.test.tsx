import '@testing-library/jest-dom'
import { fireEvent, render, screen } from '@testing-library/react'
import { ChartType } from '../../common/types'
import { HistoryResult, initialHistory, sourceLabels } from '../history'
import transform from '../turningMovementCounts.transformer'
import HistoryControls from './HistoryControls'
import HistoryResults, { monthlyCsv } from './HistoryResults'

const day = {
  date: '2025-02-01T00:00:00',
  coveredQuarters: 96,
  volume: 100,
  observedVolume: 100,
  peakStarts: ['2025-02-01T10:15:00'],
  peakVolume: 50,
  peakHourFactor: 0.83,
  reasons: [],
}
const movement = {
  direction: 'Northbound',
  movementType: 'Left',
  laneType: 'Vehicle',
}
const report: HistoryResult = {
  executedOptions: {
    ...initialHistory,
    countSource: 'DetectorAggregates',
    reportView: 'Monthly',
    locationIdentifier: 'X',
    binSize: 15,
    includedDaysOfWeek: [6],
  },
  timingBasis: 'Stored controller time',
  months: [
    {
      month: day.date,
      shortened: false,
      movement,
      completeDays: 1,
      busiestDay: day.date,
      highestHour: day.peakStarts[0],
      days: [
        day,
        {
          ...day,
          date: '2025-02-08T00:00:00',
          coveredQuarters: 95,
          volume: null,
          peakVolume: null,
          peakStarts: [],
          reasons: ['Missing detector interval'],
        },
      ],
    },
  ],
}
it('labels incomplete rankings, exports executed filters and opens the selected movement', () => {
  const onDrill = jest.fn()
  render(<HistoryResults report={report} onDrill={onDrill} />)
  expect(screen.getByText('Highest among complete days')).toBeVisible()
  fireEvent.click(screen.getAllByRole('button', { name: 'Sat 2025-02-01' })[0])
  expect(onDrill).toHaveBeenCalledWith({ day, movement })
  const csv = monthlyCsv(report)
  for (const value of [
    sourceLabels.DetectorAggregates,
    'Sat',
    '10:15–11:15',
    'Missing detector interval',
    'Stored controller time',
  ])
    expect(csv).toContain(value)
})
it.each(['EventLogs', 'DetectorAggregates'] as const)(
  'preserves executed %s metadata for both views',
  (countSource) => {
    for (const reportView of ['Monthly', 'Detailed'] as const) {
      const executedOptions = { ...initialHistory, countSource, reportView }
      const response = transform({
        type: ChartType.TurningMovementCounts,
        data: {
          charts: [],
          table: [],
          peakHour: null,
          peakHourFactor: null,
          executedOptions,
        },
      })
      expect(response.data).toMatchObject({ history: { executedOptions } })
    }
  }
)
it('changes source independently of the view and day selection', () => {
  const onChange = jest.fn()
  const value = {
    ...initialHistory,
    includedDaysOfWeek: [6],
    reportView: 'Monthly' as const,
  }
  render(<HistoryControls value={value} onChange={onChange} />)
  fireEvent.mouseDown(screen.getByLabelText('Count source'))
  fireEvent.click(screen.getByText(sourceLabels.DetectorAggregates))
  expect(onChange).toHaveBeenCalledWith({
    ...value,
    countSource: 'DetectorAggregates',
  })
})

it('switches month tables and mounts daily details only for an expanded row', () => {
  const feb = report.months![0]
  const march = {
    ...feb,
    month: '2025-03-01T00:00:00',
    completeDays: 0,
    days: [],
    highestHour: null,
    busiestDay: null,
  }
  render(
    <HistoryResults
      report={{ ...report, months: [feb, march] }}
      onDrill={jest.fn()}
    />
  )
  expect(
    screen.getByRole('table', {
      name: 'Monthly peak summary for February 2025',
    })
  ).toBeVisible()
  expect(screen.queryByText('Missing detector interval')).not.toBeInTheDocument()
  const details = screen.getByRole('button', {
    name: /Ranked days and exclusions/,
  })
  fireEvent.click(details)
  expect(screen.getByText('Missing detector interval')).toBeVisible()
  expect(details).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(screen.getByRole('tab', { name: 'Mar 2025' }))
  expect(screen.getByText('No selected days')).toBeVisible()
  expect(screen.queryByText('Missing detector interval')).not.toBeInTheDocument()
  expect(screen.getAllByRole('table')).toHaveLength(1)
})

it('labels observed totals separately and never treats incomplete days as peak hours', () => {
  const onDrill = jest.fn()
  render(<HistoryResults report={report} onDrill={onDrill} />)
  expect(
    screen.getByRole('button', { name: /Feb 8 · 100 observed activations/ })
  ).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Peak hour' }))
  expect(
    screen.getByRole('button', { name: /Feb 8 · Unavailable/ })
  ).toBeVisible()
  fireEvent.click(
    screen.getByRole('button', { name: /Feb 1 · 50 peak-hour activations/ })
  )
  expect(onDrill).toHaveBeenCalledWith({ movement, day })
})

it('averages each eligible day once across months and excludes incomplete observations', () => {
  const feb = report.months![0]
  const march = {
    ...feb,
    month: '2025-03-01T00:00:00',
    completeDays: 2,
    days: ['01', '08'].map((n) => ({
      ...day,
      date: '2025-03-' + n + 'T00:00:00',
      volume: 400,
      peakVolume: 125,
    })),
  }
  render(
    <HistoryResults
      report={{ ...report, months: [feb, march] }}
      onDrill={jest.fn()}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: 'Day of week' }))
  expect(screen.getByText('Saturday').parentElement).toHaveTextContent(
    '3003/4 days'
  )
  expect(screen.getByText('Friday').parentElement).toHaveTextContent(
    '—0/0 days'
  )
  fireEvent.click(screen.getByRole('button', { name: 'Monthly averages' }))
  expect(screen.getByText(/^Overall /)).toHaveTextContent(
    'Overall 300 · 3 of 4 days used'
  )
  fireEvent.click(screen.getByRole('button', { name: 'Peak hour' }))
  expect(screen.getByText(/^Overall /)).toHaveTextContent(
    'Overall 100 · 3 of 4 days used'
  )
})

it('shows observed partial peaks without crediting a tie in the complete-day ranking', () => {
  const m = report.months![0]
  const incomplete = {
    ...m.days[1],
    peakVolume: 50,
    peakStarts: ['2025-02-08T14:00:00', '2025-02-08T18:00:00'],
    peakHourFactors: [0.75, 0.85],
    peakHourFactor: 0.75,
  }
  const result = { ...report, months: [{ ...m, days: [day, incomplete] }] }
  render(<HistoryResults report={result} onDrill={jest.fn()} />)
  fireEvent.click(
    screen.getByRole('button', { name: /Ranked days and exclusions/ })
  )
  const row = screen.getByText('Missing detector interval').closest('tr')
  expect(row).toHaveTextContent('14:00–15:00')
  expect(row).toHaveTextContent('Observed only')
  expect(row).toHaveTextContent('0.75')
  expect(screen.queryByText('(tie)')).not.toBeInTheDocument()
  const csv = monthlyCsv(result).split('\r\n').at(-1)
  expect(csv).toContain('Observed only')
  expect(csv).toContain('0.75, 0.85')
  expect(csv).not.toContain('"Yes"')
})
