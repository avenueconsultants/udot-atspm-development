import {
  Box,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  SelectChangeEvent,
  Typography,
} from '@mui/material'

interface BinSizeProps {
  value: string
  handleChange: (event: SelectChangeEvent<string>) => void
  id?: string
  aggregate?: boolean
}

export const BinSizeDropdown = ({
  value,
  handleChange,
  id = 'bin-size',
  aggregate,
}: BinSizeProps) => {
  const labelId = `${id}-label`
  return (
    <Box
      sx={{
        display: 'flex',
        justifyContent: 'space-between',
      }}
    >
      <InputLabel sx={{ color: 'black' }} htmlFor={labelId} id={id}>
        Bin Size
      </InputLabel>
      <Box sx={{ display: 'flex', alignItems: 'center' }}>
        <FormControl fullWidth>
          <Select
            labelId={labelId}
            id={id}
            label="Bin Size"
            value={value}
            onChange={handleChange}
            variant="standard"
            size="small"
            sx={{ width: '60px' }}
            inputProps={{ id: labelId }}
          >
            {!aggregate && <MenuItem value={5}>5</MenuItem>}
            <MenuItem value={15}>15</MenuItem>
            {aggregate && <MenuItem value={30}>30</MenuItem>}
            <MenuItem value={60}>60</MenuItem>
          </Select>
        </FormControl>
        <Typography variant="caption" sx={{ marginLeft: '0.5rem' }}>
          min
        </Typography>
      </Box>
    </Box>
  )
}
