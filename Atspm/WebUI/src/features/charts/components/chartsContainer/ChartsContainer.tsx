import { useCharts } from '@/features/charts/api'
import ApproachVolumeChartResults from '@/features/charts/approachVolume/components/ApproachVolumeChartResults'
import { supportsBinStepLineToggle } from '@/features/charts/common/chartFeatureFlags'
import { ChartOptions, ChartType } from '@/features/charts/common/types'
import ChartsToolbox from '@/features/charts/components/chartsToolbox'
import DefaultChartResults from '@/features/charts/components/defaultChartResults'
import PrioritySummaryDetailsChart from '@/features/charts/prioritySummary/components/PrioritySummaryChart'
import PhaseTable from '@/features/charts/splitMonitor/components/PhaseTable'
import TimingAndActuationChartsResults from '@/features/charts/timingAndActuation/components/timingAndActuationChartsResults/TimingAndActuationChartsResults'
import TimingAndActuationChartsToolbox from '@/features/charts/timingAndActuation/components/timingAndActuationChartsToolbox/TimingAndActuationChartsToolbox'
import TurningMovementCountsTable from '@/features/charts/turningMovementCounts/components/TurningMovementCountsTable'
import {
  TransformedApproachVolumeResponse,
  TransformedTurningMovementCountsResponse,
} from '@/features/charts/types'
import LocationsConfigContainer from '@/features/locations/components/locationConfigContainer'
import { dateToTimestamp } from '@/utils/dateTime'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import { LoadingButton } from '@mui/lab'
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material'
import {
  addDays,
  differenceInMinutes,
  eachDayOfInterval,
  format,
  parseISO,
} from 'date-fns'
import { usePathname, useRouter } from 'next/navigation'
import {
  RefObject,
  createRef,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useQueryClient } from 'react-query'
import HistoryResults, {
  hour,
  type Drill,
} from '../../turningMovementCounts/components/HistoryResults'

import { getChartErrorMessage } from './getChartErrorMessage'

function CancelReport({ options }: { options: ChartOptions }) {
  const client = useQueryClient()
  return (
    <Button
      onClick={() =>
        client.cancelQueries([
          'charts',
          ChartType.TurningMovementCounts,
          options,
        ])
      }
    >
      Cancel
    </Button>
  )
}

interface ChartsContainerProps {
  location: string
  chartType: ChartType
  startDateTime: Date
  endDateTime: Date
  options: Partial<ChartOptions> | undefined
}

export default function ChartsContainer({
  location,
  chartType,
  startDateTime,
  endDateTime,
  options,
}: ChartsContainerProps) {
  const router = useRouter()
  const pathname = usePathname()

  const [showConfig, setShowConfig] = useState(false)
  const [scrollPositionForCharts, setScrollPositionForCharts] = useState(0)
  const [scrollPositionForConfig, setScrollPositionForConfig] = useState(0)
  const [areRefsReady, setAreRefsReady] = useState(false)
  const [alert, setAlert] = useState('')
  const chartRefs = useRef<RefObject<HTMLDivElement>[]>([])

  let useChartsController = false

  const [selection, setSelection] = useState<{
    scope: string
    drill: Drill
  } | null>(null)
  const scope = JSON.stringify([
    location,
    chartType,
    startDateTime,
    endDateTime,
    options,
  ])
  const [returnMonth, setReturnMonth] = useState<{
    scope: string
    month: string
  } | null>(null)
  const drill = selection?.scope === scope ? selection.drill : null
  const [page, setPage] = useState<{ scope: string; index: number } | null>(
    null
  )
  const detailed =
    chartType === ChartType.TurningMovementCounts &&
    !(options && 'reportView' in options && options.reportView === 'Monthly')
  const days =
    options && 'includedDaysOfWeek' in options
      ? options.includedDaysOfWeek
      : undefined
  const dates = useMemo(() => {
    if (!detailed || !(endDateTime > addDays(startDateTime, 1))) return null
    // End is exclusive. Keep local calendar boundaries even across clock changes.
    return eachDayOfInterval({
      start: startDateTime,
      end: new Date(endDateTime.getTime() - 1),
    }).filter((date) => !days || days.includes(date.getDay()))
  }, [detailed, startDateTime, endDateTime, days])
  const index = page?.scope === scope ? page.index : 0
  const day = dates?.[index]
  const chartOptions = {
    ...options,
    locationIdentifier: location,
    start: startDateTime,
    end: endDateTime,
    ...(day && {
      start: day < startDateTime ? startDateTime : day,
      end: addDays(day, 1) > endDateTime ? endDateTime : addDays(day, 1),
    }),
    ...(drill
      ? {
          start: parseISO(drill.day.date),
          end: addDays(parseISO(drill.day.date), 1),
          reportView: 'Detailed' as const,
        }
      : {}),
  }

  const {
    refetch,
    data: chartData,
    isError,
    isLoading,
    isFetching,
    error,
  } = useCharts({
    chartType,
    chartOptions,
    config:
      chartType === ChartType.TurningMovementCounts
        ? {
            enabled: !!drill || (!!day && page?.scope === scope),
            ...(dates && { cacheTime: 0 }),
            staleTime: Infinity,
            retry: false,
            useErrorBoundary: false,
          }
        : undefined,
  })
  const history =
    chartData && 'history' in chartData.data
      ? chartData.data.history
      : undefined

  useEffect(() => {
    if (
      alert &&
      location &&
      chartType &&
      !(
        options &&
        'binSize' in options &&
        options.binSize &&
        options.binSize > differenceInMinutes(endDateTime, startDateTime)
      )
    ) {
      setAlert('')
    }
  }, [location, chartType, alert, startDateTime, endDateTime, options])

  useEffect(() => {
    showConfig
      ? setScrollPositionForCharts(window.scrollY)
      : setScrollPositionForConfig(window.scrollY)
  }, [showConfig])

  useEffect(() => {
    showConfig
      ? window.scrollTo({ top: scrollPositionForConfig })
      : window.scrollTo({ top: scrollPositionForCharts })
  }, [showConfig, scrollPositionForCharts, scrollPositionForConfig])

  useEffect(() => {
    setAreRefsReady(false)
    if (!chartData) return
    const dataLength = chartData.data.charts.length
    chartRefs.current = new Array(dataLength).fill(null).map(() => createRef())
    setAreRefsReady(chartRefs.current.length === dataLength)
  }, [chartData])

  const pushToUrl = () => {
    const params = new URLSearchParams()

    params.set('location', location)
    params.set('chartType', String(chartType))
    params.set('start', dateToTimestamp(startDateTime))
    params.set('end', dateToTimestamp(endDateTime))

    if (options) {
      Object.entries(options).forEach(([k, v]) => {
        if (v == null || v === '') return

        if (Array.isArray(v)) {
          v.forEach((item) => {
            if (item == null || String(item) === '') return
            params.append(k, String(item))
          })
        } else {
          params.set(k, String(v))
        }
      })
    }

    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  const handleGenerateCharts = () => {
    if (!location) {
      setAlert('Please select a location.')
      return
    }
    if (!chartType) {
      setAlert('Please select a measure.')
      return
    }
    if (
      options &&
      'binSize' in options &&
      options.binSize &&
      options.binSize > differenceInMinutes(endDateTime, startDateTime)
    ) {
      setAlert('Bin size cannot be greater than the selected time span.')
      return
    }

    if (dates && !day) {
      setAlert('No selected weekdays fall in this date range.')
      return
    }
    pushToUrl()
    setAlert('')
    refetch()
  }

  useChartsController = Boolean(
    chartData?.data?.charts &&
      chartData.data.charts.length > 0 &&
      (chartData.data.charts.length > 1 || supportsBinStepLineToggle(chartType))
  )

  const displayStyle = (shouldShow: boolean) => ({
    display: shouldShow ? 'block' : 'none',
  })

  const displayCharts = () => {
    if (!chartData || chartData.data.charts.length === 0) return null

    if (showConfig) {
      return <LocationsConfigContainer locationIdentifier={location} />
    }

    switch (chartType) {
      case ChartType.ApproachVolume:
        return (
          <ApproachVolumeChartResults
            chartData={chartData as TransformedApproachVolumeResponse}
            refs={chartRefs.current}
          />
        )
      case ChartType.TimingAndActuation:
        return (
          <TimingAndActuationChartsResults
            chartData={chartData}
            refs={chartRefs.current}
          />
        )
      case ChartType.TurningMovementCounts: {
        const counts = chartData as TransformedTurningMovementCountsResponse
        return (
          <>
            <TurningMovementCountsTable chartData={counts} drill={drill} />
            <DefaultChartResults refs={chartRefs.current} chartData={counts} />
          </>
        )
      }
      case ChartType.SplitMonitor:
        return (
          <>
            <DefaultChartResults
              refs={chartRefs.current}
              chartData={chartData}
            />
            <PhaseTable phases={chartData.data.charts} />
          </>
        )
      case ChartType.PrioritySummary:
        return (
          <DefaultChartResults
            refs={chartRefs.current}
            chartData={chartData}
            chartComponent={PrioritySummaryDetailsChart}
          />
        )
      default:
        return (
          <DefaultChartResults refs={chartRefs.current} chartData={chartData} />
        )
    }
  }

  return (
    <>
      {dates && day && (
        <Stack spacing={1} my={2}>
          <Typography variant="body2">
            Detailed charts and exports cover one day at a time. Choose Monthly
            peak summary to compare the full range.
          </Typography>
          <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
            <Button
              disabled={!index || isFetching || !location}
              onClick={() => setPage({ scope, index: index - 1 })}
            >
              Previous day
            </Button>
            <TextField
              label="Chart day"
              size="small"
              select
              SelectProps={{ native: true }}
              value={index}
              disabled={isFetching || !location}
              onChange={(event) =>
                setPage({ scope, index: Number(event.target.value) })
              }
            >
              {dates.map((date, i) => (
                <option key={date.getTime()} value={i}>
                  {format(date, 'EEE, MMM d, yyyy')}
                </option>
              ))}
            </TextField>
            <Button
              disabled={index === dates.length - 1 || isFetching || !location}
              onClick={() => setPage({ scope, index: index + 1 })}
            >
              Next day
            </Button>
            <Typography variant="body2" aria-live="polite">
              Day {index + 1} of {dates.length}
            </Typography>
          </Stack>
        </Stack>
      )}
      <Box display={'flex'} alignItems={'center'} height={'50px'}>
        {drill ? (
          <Button onClick={() => setSelection(null)}>
            Back to monthly summary
          </Button>
        ) : (
          <LoadingButton
            loading={isLoading}
            loadingPosition="start"
            startIcon={<PlayArrowIcon />}
            variant="contained"
            sx={{ padding: '10px' }}
            onClick={handleGenerateCharts}
          >
            Generate Charts
          </LoadingButton>
        )}
        {isFetching && chartType === ChartType.TurningMovementCounts && (
          <CancelReport options={chartOptions} />
        )}

        {isError && (
          <Alert severity="error" sx={{ marginLeft: 1 }}>
            {getChartErrorMessage(error)}
          </Alert>
        )}

        {alert && (
          <Alert severity="error" sx={{ marginLeft: 1 }}>
            {alert}
          </Alert>
        )}

        {chartData &&
          !history?.months?.length &&
          chartData.data.charts.length == 0 && (
            <Alert severity="warning" sx={{ marginLeft: 1 }}>
              No data available for the selected time range.
            </Alert>
          )}
      </Box>
      {history && (
        <HistoryResults
          report={history}
          initialMonth={
            returnMonth?.scope === scope ? returnMonth.month : undefined
          }
          onDrill={(d) => {
            setReturnMonth({ scope, month: d.day.date.slice(0, 7) })
            setSelection({ scope, drill: d })
          }}
        />
      )}
      {drill && (
        <Alert severity="info">
          <mark>
            {drill.movement.direction} {drill.movement.movementType} ·{' '}
            {drill.movement.laneType} · {drill.day.date.slice(0, 10)} ·{' '}
            {drill.day.peakStarts.map(hour).join(', ') || 'No eligible peak'}
          </mark>{' '}
          · Movement peak, {drill.day.peakVolume ?? '—'} activations
        </Alert>
      )}

      {useChartsController &&
        areRefsReady &&
        (chartType === ChartType.TimingAndActuation ? (
          <TimingAndActuationChartsToolbox
            chartRefs={chartRefs.current}
            chartData={chartData}
            toggleConfig={() => setShowConfig(!showConfig)}
            toggleConfigLabel={showConfig ? 'Charts' : 'Config'}
          />
        ) : (
          <ChartsToolbox
            chartRefs={chartRefs.current}
            chartData={chartData}
            chartType={chartType}
            toggleConfig={() => setShowConfig(!showConfig)}
            toggleConfigLabel={showConfig ? 'Charts' : 'Config'}
          />
        ))}

      <Box display={displayStyle(!showConfig)}>
        {chartData && displayCharts()}
      </Box>

      {location && showConfig && (
        <Box display={displayStyle(showConfig)}>
          <LocationsConfigContainer locationIdentifier={location} />
        </Box>
      )}
    </>
  )
}
