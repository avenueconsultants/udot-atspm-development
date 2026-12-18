import { useCharts } from '@/features/charts/api'
import { ChartType } from '@/features/charts/common/types'
import TurningMovementCountsTable from '@/features/charts/turningMovementCounts/components/TurningMovementCountsTable'
import '@testing-library/jest-dom'
import { fireEvent, render, screen } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import ChartsContainer from './ChartsContainer'

jest.mock('@/features/charts/api', () => ({ useCharts: jest.fn() }))
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn() }),
  usePathname: () => '/charts',
}))
jest.mock(
  '@/features/charts/approachVolume/components/ApproachVolumeChartResults',
  () => () => null
)
jest.mock('@/features/charts/components/chartsToolbox', () => () => null)
jest.mock('@/features/charts/components/defaultChartResults', () => () => null)
jest.mock(
  '@/features/charts/prioritySummary/components/PrioritySummaryChart',
  () => () => null
)
jest.mock(
  '@/features/charts/splitMonitor/components/PhaseTable',
  () => () => null
)
jest.mock(
  '@/features/charts/timingAndActuation/components/timingAndActuationChartsResults/TimingAndActuationChartsResults',
  () => () => null
)
jest.mock(
  '@/features/charts/timingAndActuation/components/timingAndActuationChartsToolbox/TimingAndActuationChartsToolbox',
  () => () => null
)
jest.mock(
  '@/features/charts/turningMovementCounts/components/TurningMovementCountsTable',
  () => jest.fn(() => null)
)
jest.mock(
  '@/features/locations/components/locationConfigContainer',
  () => () => null
)

function responseError(data: unknown) {
  return new AxiosError(
    'Request failed with status code 400',
    'ERR_BAD_REQUEST',
    undefined,
    undefined,
    {
      data,
      status: 400,
      statusText: 'Bad Request',
      headers: {},
      config: { headers: new AxiosHeaders() },
    }
  )
}

function setQuery(state: Partial<ReturnType<typeof useCharts>>) {
  jest.mocked(useCharts).mockReturnValue({
    refetch: jest.fn(),
    data: undefined,
    error: null,
    isError: false,
    isLoading: false,
    ...state,
  } as ReturnType<typeof useCharts>)
}

function renderCharts() {
  return render(
    <ChartsContainer
      location="1001"
      chartType={ChartType.TurningMovementCounts}
      startDateTime={new Date('2026-04-01T08:00:00')}
      endDateTime={new Date('2026-04-01T09:00:00')}
      options={{ binSize: 0 }}
    />
  )
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
})
afterEach(() => jest.restoreAllMocks())

it('renders all TMC validation messages and keeps the chart controls usable', () => {
  setQuery({
    isError: true,
    error: responseError({
      type: 'https://example.test/validation',
      title: 'One or more validation errors occurred.',
      status: 400,
      errors: {
        BinSize: ['The field BinSize must be between 1 and 60.'],
        End: ['End must be after start.'],
      },
    }),
  })
  renderCharts()
  expect(screen.getByRole('alert')).toHaveTextContent(
    'The field BinSize must be between 1 and 60.'
  )
  expect(screen.getByRole('alert')).toHaveTextContent(
    'End must be after start.'
  )
  expect(screen.getByRole('button', { name: 'Generate Charts' })).toBeEnabled()
})

it.each([
  [
    'plain text',
    responseError('No Controller Event Logs found for Location'),
    'No Controller Event Logs found for Location',
  ],
  [
    'problem details',
    responseError({
      title: 'Bad request',
      detail: 'Select a supported bin size.',
    }),
    'Select a supported bin size.',
  ],
  ['problem title', responseError({ title: 'Bad request' }), 'Bad request'],
  [
    'unexpected payload',
    responseError({
      errors: { BinSize: [{ message: 'nested object' }] },
      detail: {},
    }),
    'Request failed with status code 400',
  ],
  ['empty payload', responseError(null), 'Request failed with status code 400'],
  ['network failure', new AxiosError('Network Error'), 'Network Error'],
  [
    'client error',
    new Error('Unable to transform chart data'),
    'Unable to transform chart data',
  ],
])('renders %s errors as text', (_name, error, expected) => {
  setQuery({ isError: true, error })
  renderCharts()
  expect(screen.getByRole('alert')).toHaveTextContent(expected)
})

it('shows the no-data message without a zero-filled results table', () => {
  setQuery({
    data: {
      type: ChartType.TurningMovementCounts,
      data: {
        charts: [],
        table: [],
        peakHour: null,
        labels: { columnGroups: [], flatColumns: [] },
      },
    },
  })
  renderCharts()
  expect(screen.getByRole('alert')).toHaveTextContent(
    'No data available for the selected time range.'
  )
  expect(TurningMovementCountsTable).not.toHaveBeenCalled()
})

it('opens a winning local day with the executed options and returns to the monthly range', () => {
  const start = new Date(2025, 1, 1)
  const end = new Date(2025, 2, 1)
  const date = '2025-02-08T00:00:00'
  const options = {
    reportView: 'Monthly' as const,
    countSource: 'DetectorAggregates' as const,
    binSize: 15,
    includedDaysOfWeek: [6],
    combineThruRight: true,
  }
  setQuery({
    data: {
      type: ChartType.TurningMovementCounts,
      data: {
        charts: [],
        table: [],
        labels: { columnGroups: [], flatColumns: [] },
        history: {
          executedOptions: options,
          months: [
            {
              month: '2025-02-01T00:00:00',
              shortened: false,
              completeDays: 1,
              busiestDay: date,
              highestHour: date,
              movement: {
                direction: 'Eastbound',
                movementType: 'Thru',
                laneType: 'Vehicle',
              },
              days: [
                {
                  date,
                  coveredQuarters: 96,
                  volume: 100,
                  observedVolume: 100,
                  peakStarts: [date],
                  peakVolume: 10,
                  peakHourFactor: 0.5,
                  reasons: [],
                },
              ],
            },
          ],
        },
      },
    },
  })
  render(
    <ChartsContainer
      location="X"
      chartType={ChartType.TurningMovementCounts}
      startDateTime={start}
      endDateTime={end}
      options={options}
    />
  )
  fireEvent.click(screen.getAllByRole('button', { name: 'Sat 2025-02-08' })[0])
  const latest = () =>
    jest.mocked(useCharts).mock.calls.at(-1)?.[0].chartOptions
  expect(latest()).toMatchObject({
    ...options,
    reportView: 'Detailed',
    start: new Date(2025, 1, 8),
    end: new Date(2025, 1, 9),
  })
  fireEvent.click(screen.getByText('Back to monthly summary'))
  expect(latest()).toMatchObject({ ...options, start, end })
})

it('requests only the displayed detailed day, skips excluded dates and clips the range', () => {
  setQuery({})
  const options = {
    reportView: 'Detailed' as const,
    countSource: 'DetectorAggregates' as const,
    includedDaysOfWeek: [6],
    binSize: 15,
  }
  const start = new Date(2026, 6, 4, 9)
  const end = new Date(2026, 6, 18, 18)
  render(
    <ChartsContainer
      location="8158"
      chartType={ChartType.TurningMovementCounts}
      startDateTime={start}
      endDateTime={end}
      options={options}
    />
  )
  const latest = () => jest.mocked(useCharts).mock.calls.at(-1)?.[0]
  expect(latest()?.chartOptions).toMatchObject({
    ...options,
    start,
    end: new Date(2026, 6, 5),
  })
  expect(screen.getByRole('button', { name: 'Previous day' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Next day' }))
  expect(latest()?.config).toMatchObject({ enabled: true, cacheTime: 0 })
  expect(latest()?.chartOptions).toMatchObject({
    ...options,
    start: new Date(2026, 6, 11),
    end: new Date(2026, 6, 12),
  })
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } })
  expect(latest()?.chartOptions).toMatchObject({
    ...options,
    start: new Date(2026, 6, 18),
    end,
  })
  expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled()
})

it('keeps a five-month selection but requests one log day, excluding the ending midnight', () => {
  setQuery({})
  render(
    <ChartsContainer
      location="8158"
      chartType={ChartType.TurningMovementCounts}
      startDateTime={new Date(2026, 4, 1)}
      endDateTime={new Date(2026, 9, 1)}
      options={{ binSize: 15, countSource: 'EventLogs' }}
    />
  )
  expect(screen.getByText('Day 1 of 153')).toBeInTheDocument()
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '152' } })
  expect(
    jest.mocked(useCharts).mock.calls.at(-1)?.[0].chartOptions
  ).toMatchObject({
    countSource: 'EventLogs',
    start: new Date(2026, 8, 30),
    end: new Date(2026, 9, 1),
  })
})
