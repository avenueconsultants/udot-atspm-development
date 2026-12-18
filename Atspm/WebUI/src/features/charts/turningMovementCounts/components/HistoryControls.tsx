import { MenuItem, Stack, TextField } from '@mui/material'
import { sourceLabels, weekdays, type HistoryOptions } from '../history'

const daySets = [
  ['All days', '0123456'],
  ['Weekdays', '12345'],
  ['Weekends', '06'],
  ...weekdays.map((label, i) => [label, String(i)]),
]
const filters = {
  direction: [
    'Northbound',
    'Southbound',
    'Eastbound',
    'Westbound',
    'Northeast',
    'Northwest',
    'Southeast',
    'Southwest',
    'Unknown',
  ],
  laneType: [
    'Vehicle',
    'Bike',
    'Pedestrian',
    'Exit',
    'Light Rail Transit',
    'Bus',
    'High Occupancy Vehicle',
    'Unknown',
  ],
  movementType: [
    'Left',
    'Thru',
    'Right',
    'Thru-Left',
    'Thru-Right',
    'Thru + Thru-Right',
    'Left-Thru-Right',
    'Crosswalk',
    'Northwest',
    'Unknown',
  ],
}
export default function HistoryControls({
  value,
  onChange,
}: {
  value: HistoryOptions
  onChange: (value: HistoryOptions) => void
}) {
  return (
    <Stack spacing={1.5} mb={2}>
      <TextField
        select
        size="small"
        label="Count source"
        value={value.countSource}
        onChange={(e) =>
          onChange({
            ...value,
            countSource: e.target.value as HistoryOptions['countSource'],
          })
        }
      >
        {Object.entries(sourceLabels).map(([id, label]) => (
          <MenuItem key={id} value={id}>
            {label}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        select
        size="small"
        label="Report view"
        value={value.reportView}
        onChange={(e) =>
          onChange({
            ...value,
            reportView: e.target.value as HistoryOptions['reportView'],
          })
        }
      >
        <MenuItem value="Detailed">Detailed counts</MenuItem>
        <MenuItem value="Monthly">Monthly peak summary</MenuItem>
      </TextField>
      <TextField
        select
        size="small"
        label="Days"
        value={value.includedDaysOfWeek.join('')}
        onChange={(e) =>
          onChange({
            ...value,
            includedDaysOfWeek: e.target.value.split('').map(Number),
          })
        }
      >
        {daySets.map(([label, id]) => (
          <MenuItem key={id} value={id}>
            {label}
          </MenuItem>
        ))}
      </TextField>
      {Object.entries(filters).map(([key, choices], i) => (
        <TextField
          key={key}
          select
          size="small"
          label={['Direction', 'Lane type', 'Movement'][i]}
          value={value[key as keyof typeof filters] || ''}
          onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        >
          <MenuItem value="">All</MenuItem>
          {choices.map((label) => (
            <MenuItem key={label} value={label}>
              {label}
            </MenuItem>
          ))}
        </TextField>
      ))}
    </Stack>
  )
}
