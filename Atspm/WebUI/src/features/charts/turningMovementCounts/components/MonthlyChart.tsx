import type { MovementMonth } from '@/api/reports/report-api.schemas'
import {
  Box,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material'
import { format, parseISO } from 'date-fns'
import { useState } from 'react'
import type { Drill } from './HistoryResults'
import MovementAverages from './MovementAverages'

const solid = '#096c78'
const striped =
  'repeating-linear-gradient(135deg, #a6cedb 0 4px, #d8ebf1 4px 7px)'
const label = (row: MovementMonth) =>
  [
    row.movement.direction,
    row.movement.movementType,
    row.movement.laneType,
  ].join(' · ')

export default function MonthlyChart({
  rows,
  months,
  onDrill,
}: {
  rows: MovementMonth[]
  months: MovementMonth[]
  onDrill: (drill: Drill) => void
}) {
  const [view, setView] = useState<'days' | 'weekday' | 'month'>('days')
  const [selected, setSelected] = useState('')
  const [metric, setMetric] = useState<'daily' | 'peak'>('daily')
  const row = rows.find((r) => label(r) === selected) ?? rows[0]
  const peak = metric === 'peak'
  const days = [...row.days]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day) => {
      const date = parseISO(day.date)
      const complete = day.volume != null
      const value = peak
        ? complete
          ? day.peakVolume
          : null
        : (day.volume ??
          (day.coveredQuarters || day.observedVolume
            ? day.observedVolume
            : null))
      const description =
        value == null
          ? 'Unavailable'
          : value.toLocaleString() +
            (peak ? ' peak-hour' : complete ? ' daily' : ' observed') +
            ' activations'
      const time =
        peak && complete && day.peakStarts.length
          ? ' · ' + day.peakStarts.map((t) => t.slice(11, 16)).join(', ')
          : ''
      return {
        day,
        date,
        complete,
        value,
        tip:
          format(date, 'EEE, MMM d') +
          ' · ' +
          description +
          time +
          ' · ' +
          day.coveredQuarters +
          '/96 quarters present',
      }
    })
  const max = Math.max(1, ...days.map((d) => d.value ?? 0))
  const unit = 10 ** Math.floor(Math.log10(max))
  const top = Math.max(4, Math.ceil(max / (unit / 2)) * (unit / 2))
  return (
    <Box
      component="section"
      aria-label="Monthly movement chart"
      sx={{ p: 2, border: 1, borderColor: 'divider', borderRadius: 1 }}
    >
      <Stack
        direction="row"
        alignItems="center"
        flexWrap="wrap"
        gap={2}
        mb={1.5}
      >
        <TextField
          select
          size="small"
          label="Chart movement"
          SelectProps={{ native: true }}
          value={label(row)}
          onChange={(e) => setSelected(e.target.value)}
          sx={{ minWidth: 230 }}
        >
          {rows.map((r) => (
            <option key={label(r)} value={label(r)}>
              {label(r)}
            </option>
          ))}
        </TextField>
        <ToggleButtonGroup
          size="small"
          exclusive
          aria-label="Analysis"
          value={view}
          onChange={(_, v) => {
            if (v) setView(v)
          }}
          sx={{
            '& button': { textTransform: 'none', px: 1.5 },
            '& .Mui-selected': { color: solid, fontWeight: 600 },
          }}
        >
          <ToggleButton value="days">By date</ToggleButton>
          <ToggleButton value="weekday">Day of week</ToggleButton>
          <ToggleButton value="month">Monthly averages</ToggleButton>
        </ToggleButtonGroup>
        <ToggleButtonGroup
          size="small"
          exclusive
          aria-label="Chart metric"
          value={metric}
          onChange={(_, v) => {
            if (v) setMetric(v)
          }}
          sx={{
            '& button': { textTransform: 'none', px: 1.5 },
            '& .Mui-selected': { color: solid, fontWeight: 600 },
          }}
        >
          <ToggleButton value="daily">Daily total</ToggleButton>
          <ToggleButton value="peak">Peak hour</ToggleButton>
        </ToggleButtonGroup>
        {view === 'days' && (
          <Typography
            variant="body2"
            sx={{ ml: 'auto', color: 'text.secondary' }}
          >
            {format(parseISO(row.month), 'MMMM yyyy')} · {row.completeDays} of{' '}
            {days.length} days complete
          </Typography>
        )}
      </Stack>
      {view !== 'days' ? (
        <MovementAverages
          months={months.filter((m) => label(m) === label(row))}
          peak={peak}
          byWeekday={view === 'weekday'}
        />
      ) : days.length ? (
        <>
          <Box sx={{ overflowX: 'auto' }}>
            <Box
              sx={{
                position: 'relative',
                minWidth: days.length * 28 + 54,
                ml: '52px',
                mr: 0.5,
                mt: 1.5,
                mb: 0.5,
              }}
            >
              {[0, 1, 2, 3, 4].map((i) => (
                <Box
                  key={i}
                  sx={{
                    position: 'absolute',
                    width: '100%',
                    top: i * 36,
                    borderTop: 1,
                    borderColor: 'divider',
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{
                      position: 'absolute',
                      right: '100%',
                      pr: 1,
                      top: -11,
                      color: 'text.secondary',
                    }}
                  >
                    {((top * (4 - i)) / 4).toLocaleString()}
                  </Typography>
                </Box>
              ))}
              <Box sx={{ display: 'flex', position: 'relative' }}>
                {days.map(({ day, date, complete, value, tip }) => (
                  <Tooltip key={day.date} title={tip} arrow>
                    <Box
                      component="button"
                      type="button"
                      aria-label={tip}
                      onClick={() => onDrill({ movement: row.movement, day })}
                      sx={{
                        flex: 1,
                        cursor: 'pointer',
                        border: 0,
                        p: 0,
                        bgcolor: 'transparent',
                        color: 'text.primary',
                        '&:hover': { bgcolor: 'action.hover' },
                        '&:focus-visible': {
                          outline: '2px solid ' + solid,
                          outlineOffset: -2,
                        },
                      }}
                    >
                      <Box
                        sx={{
                          height: 144,
                          display: 'flex',
                          alignItems: 'end',
                          justifyContent: 'center',
                        }}
                      >
                        {value == null ? (
                          <Box sx={{ color: 'text.secondary', mb: 0.5 }}>—</Box>
                        ) : (
                          <Box
                            sx={{
                              width: '72%',
                              maxWidth: 48,
                              height: (value / top) * 100 + '%',
                              minHeight: 2,
                              background: complete ? solid : striped,
                              borderRadius: '3px 3px 0 0',
                            }}
                          />
                        )}
                      </Box>
                      <Typography
                        component="span"
                        variant="caption"
                        sx={{
                          display: 'inline-block',
                          mt: 0.75,
                          minWidth: 23,
                          borderRadius: 1,
                          ...(date.getDay() === 6 && {
                            bgcolor: '#ffedc3',
                            color: '#824700',
                            fontWeight: 700,
                          }),
                        }}
                      >
                        {date.getDate()}
                      </Typography>
                    </Box>
                  </Tooltip>
                ))}
              </Box>
            </Box>
          </Box>

          <Stack
            direction="row"
            gap={2}
            flexWrap="wrap"
            alignItems="center"
            sx={{ fontSize: 12, color: 'text.secondary', mt: 1 }}
          >
            {[
              [solid, 'Complete'],
              ...(!peak ? [[striped, 'Observed only']] : []),
              ['#ffedc3', 'Saturday'],
            ].map(([color, text]) => (
              <Stack direction="row" key={text} alignItems="center" gap={0.75}>
                <Box
                  sx={{
                    width: 14,
                    height: 12,
                    borderRadius: 0.5,
                    background: color,
                  }}
                />
                {text}
              </Stack>
            ))}
            <span>— Unavailable</span>
            <span>
              {peak ? 'Peak counts require a complete day. ' : ''}Select a day
              for detailed counts.
            </span>
          </Stack>
        </>
      ) : null}
    </Box>
  )
}
