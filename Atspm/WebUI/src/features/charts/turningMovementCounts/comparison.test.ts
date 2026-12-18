import type { MovementMonth } from '@/api/reports/report-api.schemas'
import { compareTraffic, defaultFilters } from './comparison'

function month(
  direction: string,
  movementType: string,
  values: (number | null)[]
): MovementMonth {
  return {
    month: '2026-07-01T00:00:00',
    movement: { direction, movementType, laneType: 'Vehicle' },
    shortened: true,
    completeDays: 0,
    busiestDay: null,
    highestHour: null,
    days: values.map((value, i) => ({
      date: '2026-07-0' + (4 + i) + 'T00:00:00',
      volume: value,
      coveredQuarters: value == null ? 95 : 96,
      observedVolume: value ?? 12,
      peakStarts: [],
      peakVolume: null,
      peakHourFactor: null,
      reasons: value == null ? ['Missing detector interval'] : [],
    })),
  }
}
const data = [
  month('Northbound', 'Left', [10, 50]),
  month('Northbound', 'Thru', [20, null]),
  month('Southbound', 'Left', [5, 15]),
]
const options = defaultFilters(data)
it('sums matching dates before weighting and never inserts a zero for a missing movement', () => {
  expect(compareTraffic(data, options).overall.values).toEqual([
    { count: 1, mean: 30 },
    { count: 2, mean: 10 },
  ])
  expect(
    compareTraffic(data, { ...options, byMovement: true }).overall.values
  ).toEqual([
    { count: 2, mean: 40 },
    { count: 1, mean: 20 },
  ])
})
it('filters dates, directions and movements locally and distinguishes zero from missing', () => {
  const filters = {
    ...options,
    directions: ['Northbound'],
    movements: ['Left'],
    weekdays: [6],
    byWeekday: true,
  }
  expect(compareTraffic(data, filters).rows[0]).toEqual({
    label: 'Sat',
    total: 1,
    values: [{ count: 1, mean: 10 }],
  })
  expect(
    compareTraffic([month('Northbound', 'Left', [null])], filters).overall
      .values[0].mean
  ).toBeNull()
  const zero = month('Northbound', 'Left', [0])
  expect(compareTraffic([zero], filters).overall.values[0]).toEqual({
    count: 1,
    mean: 0,
  })
})
