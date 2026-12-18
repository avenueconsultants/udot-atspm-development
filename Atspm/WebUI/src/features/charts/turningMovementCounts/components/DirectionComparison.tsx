import type { MovementMonth } from '@/api/reports/report-api.schemas'
import { getDirectionAccentColor } from '@/features/locations/utils/directionAccent'
import {
  Box,
  Button,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  Tooltip,
  Typography,
} from '@mui/material'
import { useMemo, useState } from 'react'
import { compareTraffic, defaultFilters } from '../comparison'
import { weekdays } from '../history'

const palette = [
  '#00796b',
  '#7652ae',
  '#b45b20',
  '#3576b6',
  '#974463',
  '#637802',
]
const fmt = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 1 })
const dot = (color: string) => (
  <Box
    component="span"
    sx={{
      display: 'inline-block',
      width: 11,
      height: 11,
      borderRadius: 0.5,
      bgcolor: color,
      mr: 0.75,
    }}
  />
)

export default function DirectionComparison({
  months,
}: {
  months: MovementMonth[]
}) {
  const defaults = useMemo(() => defaultFilters(months), [months])
  const [filters, set] = useState(defaults)
  const { series, rows, overall } = useMemo(
    () => compareTraffic(months, filters),
    [months, filters]
  )
  const color = (name: string) =>
    filters.byMovement
      ? palette[defaults.movements.indexOf(name) % palette.length]
      : getDirectionAccentColor(name)
  const max = rows.reduce(
    (n, r) => Math.max(n, ...r.values.map((v) => v.mean ?? 0)),
    0
  )
  const unit = 10 ** Math.floor(Math.log10(max / 4 || 1))
  const step = Math.ceil(max / 4 / unit || 1) * unit
  const empty =
    !filters.directions.length ||
    !filters.movements.length ||
    !filters.weekdays.length
  const noData = overall.values.every((v) => !v.count)
  function choices(
    key: 'directions' | 'movements' | 'weekdays',
    label: string
  ) {
    const items = defaults[key]
    const active = filters[key] as (number | string)[]
    return (
      <Stack
        direction="row"
        alignItems="center"
        gap={0.75}
        flexWrap="wrap"
        role="group"
        aria-label={label}
      >
        <Typography variant="body2" sx={{ minWidth: 85 }}>
          {label}
        </Typography>
        {items.map((item) => {
          const isOn = active.includes(item)
          const text =
            typeof item === 'number' ? weekdays[item].slice(0, 3) : item
          return (
            <ToggleButton
              size="small"
              key={item}
              value={item}
              selected={isOn}
              onChange={() =>
                set({
                  ...filters,
                  [key]: items.filter((x) =>
                    x === item ? !isOn : active.includes(x)
                  ),
                })
              }
              sx={{
                textTransform: 'none',
                lineHeight: 1.4,
                px: 1,
                py: 0.6,
                textDecoration: isOn ? 'none' : 'line-through',
                '&.Mui-selected': {
                  borderColor: 'primary.main',
                  bgcolor: 'action.selected',
                },
              }}
            >
              {key === 'directions'
                ? dot(getDirectionAccentColor(text))
                : key === 'movements' && filters.byMovement
                  ? dot(color(text))
                  : null}
              {text}
            </ToggleButton>
          )
        })}
      </Stack>
    )
  }
  function select(
    key: 'byWeekday' | 'byMovement',
    label: string,
    a: string,
    b: string
  ) {
    return (
      <TextField
        size="small"
        select
        label={label}
        SelectProps={{ native: true }}
        value={filters[key] ? '1' : '0'}
        onChange={(e) => set({ ...filters, [key]: e.target.value === '1' })}
      >
        <option value="0">{a}</option>
        <option value="1">{b}</option>
      </TextField>
    )
  }
  return (
    <Stack
      component="section"
      aria-label="Traffic comparison"
      spacing={1.25}
      sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 2 }}
    >
      <Typography variant="subtitle1" fontWeight={600}>
        Average daily traffic by {filters.byMovement ? 'movement' : 'direction'}
      </Typography>
      {choices('directions', 'Direction')}
      {choices('movements', 'Movement')}
      {choices('weekdays', 'Days')}
      <Stack
        direction="row"
        gap={1.5}
        flexWrap="wrap"
        alignItems="center"
        pt={1}
      >
        {select('byWeekday', 'Compare by', 'Month', 'Day of week')}
        {select('byMovement', 'Group bars by', 'Direction', 'Movement')}
        <Button size="small" onClick={() => set(defaults)}>
          Reset
        </Button>
      </Stack>
      <Typography aria-live="polite" variant="body2">
        {empty
          ? 'Select at least one direction, movement and day.'
          : noData
            ? 'No qualifying daily totals for this selection.'
            : 'Daily averages · ' + overall.total + ' selected days'}
      </Typography>
      {!empty && (
        <>
          {!noData && (
            <Box sx={{ overflowX: 'auto' }}>
              <Box
                sx={{
                  minWidth: rows.length * Math.max(75, series.length * 21),
                  ml: 7,
                  mr: 1,
                  mt: 2,
                  mb: 4,
                  display: 'flex',
                  position: 'relative',
                  height: 220,
                }}
              >
                {[0, 1, 2, 3, 4].map((i) => (
                  <Box
                    key={i}
                    sx={{
                      position: 'absolute',
                      width: '100%',
                      bottom: i * 25 + '%',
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
                        top: -10,
                      }}
                    >
                      {fmt(step * i)}
                    </Typography>
                  </Box>
                ))}
                {rows.map((r) => (
                  <Box
                    key={r.label}
                    sx={{
                      position: 'relative',
                      display: 'flex',
                      flex: 1,
                      gap: '3%',
                      alignItems: 'end',
                      justifyContent: 'center',
                    }}
                  >
                    {r.values.map((v, i) => (
                      <Tooltip
                        key={series[i]}
                        title={
                          r.label +
                          ' · ' +
                          series[i] +
                          ' · ' +
                          (v.mean == null ? 'Unavailable' : fmt(v.mean)) +
                          ' · ' +
                          v.count +
                          '/' +
                          r.total +
                          ' days'
                        }
                        arrow
                      >
                        <Box
                          sx={{
                            width: Math.min(46, 74 / series.length) + '%',
                            maxWidth: 48,
                            borderRadius: '2px 2px 0 0',
                            textAlign: 'center',
                            height:
                              v.mean == null
                                ? 'auto'
                                : (v.mean / step) * 25 + '%',
                            minHeight: 2,
                            bgcolor:
                              v.mean == null ? 'transparent' : color(series[i]),
                          }}
                        >
                          {v.mean == null ? '—' : null}
                        </Box>
                      </Tooltip>
                    ))}
                    <Typography
                      variant="caption"
                      sx={{
                        position: 'absolute',
                        top: '103%',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {r.label}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          )}
          <TableContainer>
            <Table
              size="small"
              aria-label="Average daily activations"
              sx={{
                fontVariantNumeric: 'tabular-nums',
                '& th,& td': { py: 0.5, px: 1 },
              }}
            >
              <TableHead>
                <TableRow>
                  <TableCell>Period</TableCell>
                  {series.map((name) => (
                    <TableCell align="right" key={name}>
                      {dot(color(name))}
                      {name}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {[...rows, overall].map((r) => (
                  <TableRow
                    key={r.label}
                    sx={{ bgcolor: r === overall ? 'action.hover' : undefined }}
                  >
                    <TableCell component="th" scope="row">
                      {r.label}
                    </TableCell>
                    {r.values.map((v, i) => (
                      <TableCell key={series[i]} align="right">
                        {v.mean == null ? '—' : fmt(v.mean)}{' '}
                        <Typography
                          component="span"
                          variant="caption"
                          color="text.secondary"
                          sx={{ whiteSpace: 'nowrap' }}
                        >
                          ({v.count}/{r.total})
                        </Typography>
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
      <Typography variant="caption" color="text.secondary">
        Days used / selected · Overall weighted by days used · — unavailable.{' '}
        Zeros count. All 96 quarters are required for each selected movement.{' '}
        Filters apply only to this comparison.
      </Typography>
    </Stack>
  )
}
