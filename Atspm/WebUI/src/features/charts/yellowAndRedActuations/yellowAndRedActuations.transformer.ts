// #region license
// Copyright 2026 Utah Departement of Transportation
// for WebUI - yellowAndRedActuations.transformer.ts
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//http://www.apache.org/licenses/LICENSE-2.
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
// #endregion
import {
  createDataZoom,
  createDisplayProps,
  createGrid,
  createInfoString,
  createLegend,
  createPlans,
  createSeries,
  createTitle,
  createToolbox,
  createTooltip,
  createXAxis,
  createYAxis,
  formatExportFileName,
  transformSeriesData,
} from '@/features/charts/common/transformers'
import { ChartType, PlanOptions } from '@/features/charts/common/types'
import { TransformedChartResponse } from '@/features/charts/types'
import {
  Color,
  SolidLineSeriesSymbol,
  formatChartDateTimeRange,
} from '@/features/charts/utils'
import { EChartsOption } from 'echarts'
import {
  RawYellowAndRedActuationsData,
  RawYellowAndRedActuationsResponse,
  YellowAndRedActuationsPlan,
} from './types'

// The review API withholds violation metrics for long-zone radar. Count the
// plotted detector activations separately. A detector hit does not prove a crossing.
function radarSummary(
  data: RawYellowAndRedActuationsData,
  severeLevelSeconds?: number
) {
  if (
    !data.warnings?.some((w) =>
      w.startsWith('measureNotApplicable: long-zone stop-bar radar')
    ) ||
    data.totalViolations != null ||
    data.severeViolations != null
  )
    return

  const warning =
    'Long-zone stop-bar radar records activations. Vehicle violations cannot be determined.'
  const unavailable = {
    warning,
    info: 'Radar activation counts unavailable for this interval.',
  }
  if (!data.yellowEvents.length) return unavailable

  // Both series use seconds from the start of yellow. Match each detector
  // to its own cycle, preserving the API's strict "after" threshold.
  const cycles = new Map<number, number>()
  for (const { timestamp, value } of data.yellowEvents) {
    const start = Date.parse(timestamp)
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(value) ||
      value < 0 ||
      cycles.has(start)
    )
      return unavailable
    cycles.set(start, value)
  }
  let total = 0
  let severe = 0
  const threshold =
    severeLevelSeconds != null &&
    Number.isFinite(severeLevelSeconds) &&
    severeLevelSeconds >= 0
      ? severeLevelSeconds
      : undefined
  for (const { timestamp, value } of data.detectorEvents) {
    if (!Number.isFinite(value) || value < 0) return unavailable
    const start = Date.parse(timestamp) - Math.round(value * 1000)
    // Timestamps can have fractional milliseconds that Date.parse truncates.
    const yellow =
      cycles.get(start) ?? cycles.get(start - 1) ?? cycles.get(start + 1)
    if (yellow == null) return unavailable
    if (value > yellow) total++
    if (threshold != null && value > yellow + threshold) severe++
  }
  if (
    data.yellowLightOccurences != null &&
    data.detectorEvents.length - total !== data.yellowLightOccurences
  )
    return unavailable
  const severeText =
    threshold == null
      ? 'Severe threshold unavailable'
      : 'Severe (>' + threshold + ' s): ' + severe.toLocaleString()
  return {
    warning,
    info:
      'Radar activations after red: ' +
      total.toLocaleString() +
      '   •   ' +
      severeText +
      '   •   During yellow: ' +
      (data.detectorEvents.length - total).toLocaleString(),
  }
}

export default function transformYellowAndRedActuationsData(
  response: RawYellowAndRedActuationsResponse
): TransformedChartResponse {
  const charts = response.data.map((data) => {
    const radar = radarSummary(data, response.severeLevelSeconds)
    const chartOptions = transformData(data, radar?.info)
    return {
      chart: chartOptions,
      ...(radar
        ? {
            notice:
              data.approachDescription +
              '. ' +
              radar.warning +
              ' ' +
              radar.info,
          }
        : {}),
    }
  })

  return {
    type: ChartType.YellowAndRedActuations,
    data: {
      charts,
    },
  }
}

function transformData(
  data: RawYellowAndRedActuationsData,
  radarInfo?: string
) {
  const { plans, yellowEvents, redClearanceEvents, detectorEvents } = data

  const info =
    radarInfo ??
    createInfoString(
      ['Total Violations: ', data.totalViolations?.toLocaleString() ?? 'N/A'],
      [
        'Severe Violations (SV): ',
        data.severeViolations?.toLocaleString() ?? 'N/A',
      ],
      [
        'Yellow Light Occurrences (YLO): ',
        data.yellowLightOccurences?.toLocaleString() ?? 'N/A',
      ]
    )

  const titleHeader = `Yellow And Red Actuations \n${data.locationDescription} - ${data.approachDescription}`
  const dateRange = formatChartDateTimeRange(data.start, data.end)

  const title = createTitle({
    title: ['Yellow And Red Actuations', data.approachDescription],
    location: data.locationDescription,
    dateRange,
    info,
    invertColors: data.isPermissivePhase,
  })

  const yAxis = createYAxis(true, {
    name: 'Yellow/Red Time (Seconds)',
    min: 0,
    axisLabel: {
      formatter(value: string) {
        return Math.round(parseInt(value)).toFixed(0)
      },
    },
  })

  const xAxis = createXAxis(data.start, data.end)

  const grid = createGrid({
    top: 200,
    left: 60,
    right: 220,
    backgroundColor: '#FF000050',
  })

  const detectorEventsText = 'Detector Events'
  const yellowChangeText = 'Yellow Change'
  const redClearanceText = 'Red Clearance'

  const legend = createLegend({
    top: grid.top,
    data: [
      { name: detectorEventsText },
      { name: yellowChangeText, icon: SolidLineSeriesSymbol },
      { name: redClearanceText, icon: SolidLineSeriesSymbol },
    ],
  })

  if (data.isPermissivePhase) {
    legend.backgroundColor = Color.White
  }

  const dataZoom = createDataZoom([
    {
      type: 'slider',
      orient: 'vertical',
      filterMode: 'none',
      right: grid.right - 40,
      yAxisIndex: 0,
    },
  ])

  const toolbox = createToolbox(
    {
      title: formatExportFileName(titleHeader, data.start, data.end),
      dateRange,
    },
    data.locationIdentifier,
    ChartType.YellowAndRedActuations
  )

  const tooltip = createTooltip()

  const series = createSeries(
    {
      name: detectorEventsText,
      data: transformSeriesData(detectorEvents),
      type: 'scatter',
      symbolSize: 5,
      color: Color.Black,
      zlevel: 1,
      tooltip: {
        valueFormatter: (value) =>
          `${Math.round(value as number).toLocaleString()}s`,
      },
    },
    {
      name: yellowChangeText,
      data: transformSeriesData(yellowEvents),
      type: 'line',
      color: Color.Yellow,
      stack: 'locationCycle',
      tooltip: {
        show: false,
      },
      areaStyle: {},
    },
    {
      name: redClearanceText,
      data: transformSeriesData(redClearanceEvents),
      type: 'line',
      color: '#FF0000',
      stack: 'locationCycle',
      tooltip: {
        show: false,
      },
      areaStyle: {},
    }
    // {
    //   name: 'Red',
    //   data: transformSeriesData(redEvents),
    //   type: 'line',
    //   color: '#FF000050',
    //   stack: 'locationCycle',
    //   areaStyle: {},
    // },
  )

  const planOptions: PlanOptions<YellowAndRedActuationsPlan> = {
    totalViolations: (value: number) => `TV: ${value}`,
    severeViolations: (value: number) => `SV: ${value}`,
    percentSevereViolations: (value: number) => `% SV: ${Math.round(value)}%`,
    percentViolations: (value: number) => `% V: ${Math.round(value)}%`,
    averageTimeViolations: (value: number) => `Avg V: ${Math.round(value)}s`,
  }

  const planSeries = createPlans(
    plans,
    yAxis.length,
    planOptions,
    grid.top - 80,
    undefined,
    data.isPermissivePhase ? Color.White : undefined
  )

  const displayProps = createDisplayProps({
    description: data.approachDescription,
    isPermissivePhase: data.isPermissivePhase,
  })

  const chartOptions: EChartsOption = {
    title,
    xAxis,
    yAxis,
    grid,
    legend,
    dataZoom,
    toolbox,
    tooltip,
    series: [...series, planSeries],
    displayProps,
  }

  return chartOptions
}
