import type { MovementMonth } from '@/api/reports/report-api.schemas'
import { format, parseISO } from 'date-fns'
import { weekdays } from './history'

export type ComparisonFilters = {
  directions: string[]
  movements: string[]
  weekdays: number[]
  byMovement: boolean
  byWeekday: boolean
}
export function defaultFilters(months: MovementMonth[]): ComparisonFilters {
  return {
    directions: [...new Set(months.map((m) => m.movement.direction))].sort(),
    movements: [...new Set(months.map((m) => m.movement.movementType))].sort(),
    weekdays: [
      ...new Set(
        months.flatMap((m) => m.days.map((d) => parseISO(d.date).getDay()))
      ),
    ].sort(),
    byMovement: false,
    byWeekday: false,
  }
}

export function compareTraffic(months: MovementMonth[], f: ComparisonFilters) {
  const field = f.byMovement ? 'movementType' : 'direction'
  const series = f.byMovement ? f.movements : f.directions
  const selected = months.filter(
    ({ movement: m }) =>
      f.directions.includes(m.direction) && f.movements.includes(m.movementType)
  )
  const dates = [...new Set(months.flatMap((m) => m.days.map((d) => d.date)))]
    .sort()
    .map((date) => ({ date, weekday: parseISO(date).getDay() }))
    .filter((d) => f.weekdays.includes(d.weekday))
  const periods = f.byWeekday
    ? f.weekdays.map((i) => weekdays[i].slice(0, 3))
    : [...new Set(months.map((m) => m.month))]
        .sort()
        .map((m) => format(parseISO(m), 'MMM yyyy'))
  const buckets = new Map(periods.map((p) => [p, [] as string[]]))
  for (const { date, weekday } of dates)
    buckets
      .get(
        f.byWeekday
          ? weekdays[weekday].slice(0, 3)
          : format(parseISO(date), 'MMM yyyy')
      )
      ?.push(date)

  // Require each selected component on the same date before summing.
  // A missing direction/turn combination is not a measured zero.
  const daily = series.map((name) => {
    const components = new Set<string>()
    const totals = new Map<string, Map<string, number>>()
    for (const { movement, days } of selected) {
      if (movement[field] !== name) continue
      const id = JSON.stringify([
        movement.direction,
        movement.movementType,
        movement.laneType,
      ])
      components.add(id)
      for (const day of days) {
        const value = day.volume
        if (value == null) continue
        const parts = totals.get(day.date) ?? new Map<string, number>()
        parts.set(id, value)
        totals.set(day.date, parts)
      }
    }
    const result = new Map<string, number>()
    for (const [date, parts] of totals)
      if (parts.size === components.size)
        result.set(
          date,
          [...parts.values()].reduce((a, b) => a + b, 0)
        )
    return result
  })
  function summarize(label: string, keys: string[]) {
    return {
      label,
      total: keys.length,
      values: daily.map((map) => {
        let sum = 0,
          count = 0
        for (const key of keys) {
          const value = map.get(key)
          if (value != null) {
            sum += value
            count++
          }
        }
        return { count, mean: count ? sum / count : null }
      }),
    }
  }
  return {
    series,
    rows: [...buckets].map(([label, keys]) => summarize(label, keys)),
    overall: summarize(
      'Overall',
      dates.map((d) => d.date)
    ),
  }
}
