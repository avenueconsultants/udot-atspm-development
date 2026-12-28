import {
  Box,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  SelectChangeEvent,
  Typography,
} from '@mui/material'
import { useId } from 'react'

interface BinSizeProps {
  value: string
  handleChange: (event: SelectChangeEvent<string>) => void
  id?: string
}

export const BinSizeDropdown = ({
  value,
  handleChange,
  id = 'bin-size',
}: BinSizeProps) => {
  const selectId = id + useId()
  const labelId = selectId + '-label'
  return (
    <Box
      sx={{
        display: 'flex',
        justifyContent: 'space-between',
      }}
    >
      <InputLabel sx={{ color: 'black' }} id={labelId}>
        Bin Size
      </InputLabel>
      <Box sx={{ display: 'flex', alignItems: 'center' }}>
        <FormControl fullWidth>
          <Select
            labelId={labelId}
            id={selectId}
            label="Bin Size"
            value={value}
            onChange={handleChange}
            variant="standard"
            size="small"
            sx={{ width: '60px' }}
          >
            <MenuItem value={5}>5</MenuItem>
            <MenuItem value={15}>15</MenuItem>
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
