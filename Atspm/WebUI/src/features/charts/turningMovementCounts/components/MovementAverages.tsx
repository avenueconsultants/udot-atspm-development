import type {
  MovementDay,
  MovementMonth,
} from '@/api/reports/report-api.schemas'
import { Box, Stack, Typography } from '@mui/material'
import { format, parseISO } from 'date-fns'
import { weekdays } from '../history'

function average(days: MovementDay[], peak: boolean) {
  const values = days.flatMap((day) => {
    if (day.volume == null) return []
    const count = peak ? day.peakVolume : day.volume
    return count == null ? [] : [count]
  })
  return {
    count: values.length,
    total: days.length,
    mean: values.length
      ? values.reduce((a, b) => a + b, 0) / values.length
      : null,
  }
}
const display = (value: number | null) =>
  value == null
    ? '—'
    : value.toLocaleString('en-US', { maximumFractionDigits: 1 })

export default function MovementAverages({
  months,
  peak,
  byWeekday,
}: {
  months: MovementMonth[]
  peak: boolean
  byWeekday: boolean
}) {
  const sorted = [...months].sort((a, b) => a.month.localeCompare(b.month))
  const days = sorted.flatMap((m) => m.days)
  // Pool eligible observations directly so groups are weighted by sample count before rounding.
  const overall = average(days, peak)
  const groups = byWeekday
    ? weekdays.map((label, i) => ({
        label,
        ...average(
          days.filter((d) => parseISO(d.date).getDay() === i),
          peak
        ),
      }))
    : sorted.map((m) => ({
        label: format(parseISO(m.month), 'MMM yyyy'),
        ...average(m.days, peak),
      }))
  const max = Math.max(1, ...groups.map((g) => g.mean ?? 0))
  return (
    <Stack spacing={1}>
      <Stack
        direction="row"
        flexWrap="wrap"
        justifyContent="space-between"
        gap={1}
      >
        <Typography variant="body2" fontWeight={600}>
          {peak ? 'Average daily peak-hour count' : 'Average daily total'} · All
          selected dates
        </Typography>
        <Typography variant="body2">
          Overall <strong>{display(overall.mean)}</strong> · {overall.count} of{' '}
          {overall.total} days used
        </Typography>
      </Stack>
      <Box sx={{ maxHeight: 290, overflowY: 'auto' }}>
        {groups.map((g) => (
          <Box
            key={g.label}
            sx={{
              display: 'grid',
              gridTemplateColumns: '88px minmax(40px,1fr) 68px 84px',
              alignItems: 'center',
              columnGap: 1,
              py: 0.6,
              fontVariantNumeric: 'tabular-nums',
              fontSize: 13,
            }}
          >
            <Box sx={{ fontWeight: g.label === 'Saturday' ? 700 : 500 }}>
              {g.label}
            </Box>
            <Box
              sx={{
                height: 15,
                bgcolor: 'action.hover',
                borderRadius: 0.75,
                overflow: 'hidden',
              }}
            >
              {g.mean != null && (
                <Box
                  sx={{
                    height: '100%',
                    width: (g.mean / max) * 100 + '%',
                    bgcolor: g.label === 'Saturday' ? '#b46a09' : '#096c78',
                    borderRadius: 0.75,
                  }}
                />
              )}
            </Box>
            <Box textAlign="right" fontWeight={600}>
              {display(g.mean)}
            </Box>
            <Box textAlign="right" color="text.secondary">
              {g.count}/{g.total} days
            </Box>
          </Box>
        ))}
      </Box>
      <Typography variant="caption" color="text.secondary">
        The overall average weights each {byWeekday ? 'weekday' : 'month'} by
        its number of qualifying days. Missing days are excluded. A dash means
        no qualifying {peak ? 'peak hours' : 'days'}.
      </Typography>
    </Stack>
  )
}
