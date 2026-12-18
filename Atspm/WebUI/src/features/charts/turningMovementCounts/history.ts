import type {
  TurningMovementCountsOptions,
  TurningMovementCountsResult,
} from '@/api/reports/report-api.schemas'

export const sourceLabels = {
  EventLogs: 'Event logs (≈ 1 day)',
  DetectorAggregates: 'Detector activation aggregates (≈ > 1 day)',
}
export const weekdays = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]
export type HistoryOptions = Required<
  Pick<
    TurningMovementCountsOptions,
    'countSource' | 'reportView' | 'includedDaysOfWeek'
  >
> &
  Pick<TurningMovementCountsOptions, 'direction' | 'laneType' | 'movementType'>
export const initialHistory: HistoryOptions = {
  countSource: 'EventLogs',
  reportView: 'Detailed',
  includedDaysOfWeek: [0, 1, 2, 3, 4, 5, 6],
}
export type HistoryResult = Pick<
  TurningMovementCountsResult,
  'executedOptions' | 'timingBasis' | 'warnings' | 'months' | 'coverage'
>
export function reportScope(report: HistoryResult) {
  const o = report.executedOptions
  if (!o?.countSource) return ''
  return [
    sourceLabels[o.countSource],
    o.locationIdentifier,
    o.start,
    o.end,
    o.direction,
    o.laneType,
    o.movementType,
    o.combineThruRight ? 'Combine thru and thru-right' : 'Separate movements',
    o.includedDaysOfWeek?.map((i) => weekdays[i].slice(0, 3)).join(' '),
    o.binSize + ' min',
    report.timingBasis,
  ]
    .filter(Boolean)
    .join(' · ')
}
