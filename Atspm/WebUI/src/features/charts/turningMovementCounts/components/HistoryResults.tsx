import type {
  MovementDay,
  MovementKey,
  MovementMonth,
} from '@/api/reports/report-api.schemas'
import KeyboardArrowDown from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowUp from '@mui/icons-material/KeyboardArrowUp'
import {
  Alert,
  Button,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import { format, parseISO } from 'date-fns'
import { useState } from 'react'
import { HistoryResult, reportScope } from '../history'
import DirectionComparison from './DirectionComparison'
import MonthlyChart from './MonthlyChart'

export interface Drill {
  movement: MovementKey
  day: MovementDay
}
const movementName = (m: MovementKey) =>
  [m.direction, m.movementType, m.laneType].join(' · ')
export function hour(start: string) {
  const minutes = Number(start.slice(11, 13)) + 1
  return (
    start.slice(11, 16) +
    '–' +
    String(minutes % 24).padStart(2, '0') +
    start.slice(13, 16)
  )
}
const dayLabel = (date: string) => format(parseISO(date), 'EEE yyyy-MM-dd')
const factors = (day: MovementDay) =>
  day.peakStarts.map(
    (_, i) =>
      (
        day.peakHourFactors?.[i] ?? (i === 0 ? day.peakHourFactor : null)
      )?.toFixed(2) ?? '—'
  )
function winners(m: MovementMonth) {
  const busiest = m.days.find((d) => d.date === m.busiestDay)
  const highest = m.days.find((d) => d.peakStarts.includes(m.highestHour ?? ''))
  return {
    busiest,
    highest,
    dayTied:
      busiest && m.days.filter((d) => d.volume === busiest.volume).length > 1,
    hourTied:
      highest &&
      m.days
        .filter((d) => d.volume != null && d.peakVolume === highest.peakVolume)
        .reduce((n, d) => n + d.peakStarts.length, 0) > 1,
  }
}

export function monthlyCsv(report: HistoryResult) {
  const rows: unknown[][] = [
    [reportScope(report)],
    ...(report.warnings || []).map((w) => [w]),
    [
      'Month',
      'Movement',
      'Complete / selected days',
      'Shortened month',
      'Day',
      'Daily activations',
      'Observed activations',
      'Covered quarters / 96',
      'Busiest day',
      'Highest hour',
      'Peak basis',
      'Peak windows',
      'Peak activations',
      'PHF (window order)',
      'Exclusions',
    ],
  ]
  for (const m of report.months || []) {
    const { busiest, highest } = winners(m)
    for (const d of m.days.length ? m.days : [null]) {
      rows.push([
        m.month.slice(0, 7),
        movementName(m.movement),
        m.completeDays + ' / ' + m.days.length,
        m.shortened,
        d && dayLabel(d.date),
        d?.volume,
        d && (d.coveredQuarters || d.observedVolume) ? d.observedVolume : null,
        d?.coveredQuarters,
        busiest && d?.volume === busiest.volume ? 'Yes' : '',
        highest && d?.volume != null && d.peakVolume === highest.peakVolume
          ? 'Yes'
          : '',
        d?.peakVolume == null
          ? ''
          : d.volume == null
            ? 'Observed only'
            : 'Complete day',
        d?.peakStarts.map(hour).join(', '),
        d?.peakVolume,
        d && factors(d).join(', '),
        d?.reasons.join(', ') ?? 'No selected days',
      ])
    }
  }
  return rows
    .map((row) =>
      row
        .map((x) => '"' + String(x ?? '').replaceAll('"', '""') + '"')
        .join(',')
    )
    .join('\r\n')
}

function MovementRow({
  m,
  onDrill,
  showLane,
}: {
  m: MovementMonth
  onDrill: (drill: Drill) => void
  showLane: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const { busiest, highest, dayTied, hourTied } = winners(m)
  const name = movementName(m.movement)
  const open = (day: MovementDay, short = false) => (
    <Button
      size="small"
      aria-label={dayLabel(day.date)}
      sx={{ minWidth: 0, p: 0, textTransform: 'none', whiteSpace: 'nowrap' }}
      onClick={() => onDrill({ movement: m.movement, day })}
    >
      {short ? format(parseISO(day.date), 'EEE d') : dayLabel(day.date)}
    </Button>
  )
  const peak = (day: MovementDay) => (
    <>
      <TableCell>
        {day.peakStarts.length ? hour(day.peakStarts[0]) : '—'}
      </TableCell>
      <TableCell align="right">
        {day.peakVolume?.toLocaleString() ?? '—'}
      </TableCell>
      <TableCell align="right">
        {day.peakHourFactor?.toFixed(2) ?? '—'}
      </TableCell>
    </>
  )
  return (
    <>
      <TableRow hover>
        <TableCell component="th" scope="row">
          <Button
            size="small"
            color="inherit"
            aria-expanded={expanded}
            aria-label={`Ranked days and exclusions for ${name}`}
            onClick={() => setExpanded((v) => !v)}
            startIcon={expanded ? <KeyboardArrowUp /> : <KeyboardArrowDown />}
            sx={{ textTransform: 'none', py: 0, px: 0.5 }}
          >
            {m.movement.direction} {m.movement.movementType}
            {showLane && ' · ' + m.movement.laneType}
          </Button>
        </TableCell>
        <TableCell align="right">
          {m.completeDays} / {m.days.length}
        </TableCell>
        {!busiest || !highest ? (
          <TableCell colSpan={9} sx={{ color: 'text.secondary' }}>
            {!m.days.length
              ? 'No selected days'
              : !m.completeDays
                ? 'Insufficient coverage'
                : 'Zero traffic on complete days'}
          </TableCell>
        ) : (
          <>
            <TableCell>
              {open(busiest, true)}
              {dayTied ? ' (tie)' : ''}
            </TableCell>
            <TableCell align="right">
              {busiest.volume?.toLocaleString()}
            </TableCell>
            {peak(busiest)}
            <TableCell>
              {open(highest, true)}
              {hourTied ? ' (tie)' : ''}
            </TableCell>
            {peak(highest)}
          </>
        )}
      </TableRow>
      {expanded && (
        <TableRow>
          <TableCell colSpan={11} sx={{ bgcolor: 'action.hover' }}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Ranked days and exclusions · {name}
            </Typography>
            <Table
              size="small"
              aria-label={`Ranked days for ${name}`}
              sx={{ bgcolor: 'background.paper' }}
            >
              <TableHead>
                <TableRow>
                  {[
                    'Day',
                    'Daily total',
                    'Observed',
                    'Peak windows',
                    'Hour volume',
                    'PHF',
                    'Quarters',
                    'Exclusions',
                  ].map((h) => (
                    <TableCell key={h}>{h}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {m.days.map((d) => (
                  <TableRow
                    key={d.date}
                    sx={{ '& td': { verticalAlign: 'top' } }}
                  >
                    <TableCell>{open(d)}</TableCell>
                    <TableCell>{d.volume?.toLocaleString() ?? '—'}</TableCell>
                    <TableCell>
                      {d.coveredQuarters || d.observedVolume
                        ? d.observedVolume.toLocaleString()
                        : '\u2014'}
                    </TableCell>
                    <TableCell>
                      {d.peakStarts.length
                        ? d.peakStarts.map((t) => <div key={t}>{hour(t)}</div>)
                        : '—'}
                      {d.volume == null && d.peakVolume != null && (
                        <Typography
                          variant="caption"
                          display="block"
                          color="text.secondary"
                        >
                          Observed only
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>{d.peakVolume ?? '—'}</TableCell>
                    <TableCell>
                      {d.peakStarts.length
                        ? factors(d).map((f, i) => (
                            <div key={d.peakStarts[i]}>{f}</div>
                          ))
                        : '—'}
                    </TableCell>
                    <TableCell>{d.coveredQuarters}/96</TableCell>
                    <TableCell sx={{ whiteSpace: 'normal' }}>
                      {d.reasons.join(', ')}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableCell>
        </TableRow>
      )}
    </>
  )
}

function MonthlyTable({
  months,
  onDrill,
  download,
  initialMonth,
}: {
  months: MovementMonth[]
  onDrill: (drill: Drill) => void
  download: () => void
  initialMonth?: string
}) {
  const [view, setView] = useState(
    months.length > new Set(months.map((m) => m.month)).size
      ? 'compare'
      : 'single'
  )
  const [chosen, setChosen] = useState(initialMonth)
  const dates = [...new Set(months.map((m) => m.month))].sort()
  const current = dates.find((d) => d.slice(0, 7) === chosen) ?? dates[0]
  const rows = months.filter((m) => m.month === current)
  const title = format(parseISO(current), 'MMMM yyyy')
  const lanes = [...new Set(rows.map((m) => m.movement.laneType))]
  return (
    <>
      <ToggleButtonGroup
        size="small"
        exclusive
        value={view}
        aria-label="Chart view"
        onChange={(_, v) => {
          if (v) setView(v)
        }}
        sx={{ alignSelf: 'start' }}
      >
        <ToggleButton value="compare">Compare traffic</ToggleButton>
        <ToggleButton value="single">Single movement</ToggleButton>
      </ToggleButtonGroup>
      {view === 'compare' && (
        <DirectionComparison
          key={JSON.stringify(
            months.map((m) => [
              m.month,
              m.movement,
              m.days[0]?.date,
              m.days.at(-1)?.date,
              m.days.length,
            ])
          )}
          months={months}
        />
      )}
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
        gap={1}
      >
        {dates.length > 1 ? (
          <Tabs
            aria-label="Summary month"
            value={current}
            variant="scrollable"
            sx={{ minWidth: 0, maxWidth: '100%' }}
            onChange={(_, date: string) => setChosen(date.slice(0, 7))}
          >
            {dates.map((date) => (
              <Tab
                key={date}
                value={date}
                label={format(parseISO(date), 'MMM yyyy')}
              />
            ))}
          </Tabs>
        ) : (
          <Typography variant="subtitle1" fontWeight={600}>
            {title}
          </Typography>
        )}
        <Button size="small" variant="outlined" onClick={download}>
          Export monthly CSV
        </Button>
      </Stack>
      {view === 'single' && months.some((row) => row.days.length > 0) && (
        <MonthlyChart months={months} rows={rows} onDrill={onDrill} />
      )}
      <Typography variant="body2" color="text.secondary">
        {rows.some((m) => m.shortened) && 'Partial month · '}
        {lanes.length === 1 && lanes[0] + ' · '}
        <strong>Highest among complete days</strong> · Expand a movement for
        daily counts and exclusions. Select a date for charts.
      </Typography>
      <TableContainer
        sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}
      >
        <Table
          size="small"
          aria-label={`Monthly peak summary for ${title}`}
          sx={{
            fontVariantNumeric: 'tabular-nums',
            '& .MuiTableCell-root': { px: 1, py: 0.75 },
            '& > tbody > tr > td, & > tbody > tr > th': {
              whiteSpace: 'nowrap',
            },
            '& > thead th': { bgcolor: 'action.hover', whiteSpace: 'nowrap' },
            '& > tbody > tr > td:nth-of-type(2), & > tbody > tr > td:nth-of-type(7), & > thead th[scope="colgroup"]':
              { borderLeft: 1, borderLeftColor: 'divider' },
          }}
        >
          <TableHead>
            <TableRow>
              <TableCell rowSpan={2}>Movement</TableCell>
              <TableCell rowSpan={2} align="right">
                Complete days
              </TableCell>
              <TableCell scope="colgroup" align="center" colSpan={5}>
                Busiest day
              </TableCell>
              <TableCell scope="colgroup" align="center" colSpan={4}>
                Highest hour in month
              </TableCell>
            </TableRow>
            <TableRow>
              {[
                'Date',
                'Total',
                'Peak hour',
                'Count',
                'PHF',
                'Date',
                'Time',
                'Count',
                'PHF',
              ].map((h, i) => (
                <TableCell
                  key={i}
                  align={
                    ['Count', 'Total', 'PHF'].includes(h) ? 'right' : 'left'
                  }
                >
                  {h}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((m) => (
              <MovementRow
                key={m.month + movementName(m.movement)}
                m={m}
                onDrill={onDrill}
                showLane={lanes.length > 1}
              />
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </>
  )
}

export default function HistoryResults({
  initialMonth,
  report,
  onDrill,
}: {
  initialMonth?: string
  report: HistoryResult
  onDrill: (drill: Drill) => void
}) {
  const o = report.executedOptions
  if (!o) return null
  const download = () => {
    const url = URL.createObjectURL(
      new Blob([monthlyCsv(report)], { type: 'text/csv;charset=utf-8' })
    )
    const link = document.createElement('a')
    link.href = url
    link.download =
      [
        'Monthly',
        o.locationIdentifier,
        o.countSource,
        o.start?.slice(0, 10),
        o.end?.slice(0, 10),
      ].join('_') + '.csv'
    link.click()
    URL.revokeObjectURL(url)
  }
  return (
    <Stack spacing={1} my={2}>
      <Typography variant="h6">
        {o.reportView === 'Monthly'
          ? 'Monthly peak summary'
          : 'Detailed counts'}{' '}
        · Detector activations
      </Typography>
      <Typography variant="body2">{reportScope(report)}</Typography>
      {report.warnings?.map((w) => (
        <Alert key={w} severity="warning">
          {w}
        </Alert>
      ))}
      {!!report.coverage?.length && (
        <details>
          <summary>
            {report.coverage.length} incomplete movement intervals. Counts and
            peaks are observed only. Missing intervals are excluded.
          </summary>
          {report.coverage.map((c, i) => (
            <div key={i}>
              {movementName(c.movement)} · {c.start} – {c.end} · {c.reason}
            </div>
          ))}
        </details>
      )}
      {o.reportView === 'Monthly' && !!report.months?.length && (
        <MonthlyTable
          months={report.months}
          onDrill={onDrill}
          download={download}
          initialMonth={initialMonth}
        />
      )}
    </Stack>
  )
}
