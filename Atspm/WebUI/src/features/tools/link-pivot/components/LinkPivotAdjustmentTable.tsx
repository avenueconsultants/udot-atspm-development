import LinkPivotEditableCell from '@/features/tools/link-pivot/components/LinkPivotEditableCell/LinkPivotEditableCell'
import {
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material'
import { useEffect, useMemo, useState } from 'react'
import { AdjustmentDto } from '../types'

const HeaderCell = ({
  label,
  width = '100px',
}: {
  label: string
  width?: string
}) => (
  <TableCell sx={{ minWidth: width, verticalAlign: 'top' }}>
    <Box sx={{ fontWeight: 700 }}>{label}</Box>
  </TableCell>
)

interface LinkPivotAdjustmentTableProps {
  data: AdjustmentDto[]
  cycleLength: number | null
}

const formatOffset = (value: number | null) => value ?? '\u2014'

const LinkPivotAdjustmentTable = ({
  data,
  cycleLength,
}: LinkPivotAdjustmentTableProps) => {
  const [manualEdits, setManualEdits] = useState<Record<number, string>>({})

  useEffect(() => {
    setManualEdits({})
  }, [data])

  const rows = useMemo(() => {
    let cumulativeChange: number | null = 0

    return (data ?? []).reduceRight<
      {
        adjustment: AdjustmentDto
        editValue: string
        cumulativeChange: number | null
        targetOffset: number | null
      }[]
    >((calculated, adjustment, index) => {
      const editValue = manualEdits[index] ?? adjustment.delta?.toString() ?? ''
      const delta = /^[+-]?\d+$/.test(editValue.trim())
        ? Number(editValue)
        : null

      cumulativeChange =
        cumulativeChange != null && delta != null && Number.isSafeInteger(delta)
          ? cumulativeChange + delta
          : null

      const existingOffset = adjustment.existingOffset
      let targetOffset =
        existingOffset != null && cumulativeChange != null
          ? existingOffset + cumulativeChange
          : null

      if (
        targetOffset != null &&
        cycleLength != null &&
        cycleLength > 0 &&
        Number.isFinite(cycleLength)
      ) {
        targetOffset =
          ((targetOffset % cycleLength) + cycleLength) % cycleLength
      }

      calculated[index] = {
        adjustment,
        editValue,
        cumulativeChange,
        targetOffset,
      }
      return calculated
    }, [])
  }, [data, manualEdits, cycleLength])

  if (data === undefined) {
    return null
  }

  return (
    <Box>
      <TableContainer>
        <Table>
          <TableHead>
            <TableRow>
              <HeaderCell label="Link" />
              <HeaderCell label="Location" width="260px" />
              <HeaderCell label="Recommended Change" />
              <HeaderCell label="Manual Adjustment" />
              <HeaderCell label="Cumulative Change" />
              <HeaderCell label="Existing Offset" />
              <HeaderCell label="Target Offset" />
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map(
              (
                { adjustment: row, editValue, cumulativeChange, targetOffset },
                index
              ) => (
                <TableRow
                  key={index}
                  sx={{
                    '& .MuiTableCell-body': {
                      fontSize: '1rem',
                      lineHeight: 'inherit',
                    },
                  }}
                >
                  <TableCell sx={{ width: '160px' }}>
                    {row.linkNumber}
                  </TableCell>
                  <TableCell sx={{ width: '460px' }}>
                    <Box component="span" sx={{ fontWeight: 700 }}>
                      {row.locationIdentifier}
                    </Box>
                    {' - '}
                    {row.location}
                  </TableCell>
                  <TableCell sx={{ width: '160px' }}>
                    {formatOffset(row.delta)}
                  </TableCell>
                  <LinkPivotEditableCell
                    value={editValue}
                    onUpdate={(value) => {
                      setManualEdits((edits) => ({
                        ...edits,
                        [index]: value?.toString() ?? '',
                      }))
                    }}
                    sx={{
                      width: '160px',
                    }}
                  />
                  <TableCell sx={{ width: '160px' }}>
                    {formatOffset(cumulativeChange)}
                  </TableCell>
                  <TableCell sx={{ width: '160px' }}>
                    {formatOffset(row.existingOffset)}
                  </TableCell>
                  <TableCell sx={{ width: '160px' }}>
                    {formatOffset(targetOffset)}
                  </TableCell>
                </TableRow>
              )
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  )
}

export default LinkPivotAdjustmentTable
