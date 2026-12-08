import ExpandLessIcon from '@mui/icons-material/ExpandLess'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import {
  Box,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  useTheme,
} from '@mui/material'
import { Fragment, useState } from 'react'
import { PieChart } from '../../helpers/pieChart'
import { LinkPivotPcdTimeWindow } from '../linkPivotPcdTimeWindow'
import { ApproachLinksDto, CorridorSummary } from '../types'
import { LinkPivotPcdComponent } from './LinkPivotPcdComponent'

interface props {
  data: ApproachLinksDto[]
  corridorSummary: CorridorSummary
  pcdTimeWindow: LinkPivotPcdTimeWindow
}

const LocationCell = ({
  identifier,
  location,
}: {
  identifier: string
  location: string
}) => (
  <TableCell>
    <Box component="span" sx={{ fontWeight: 700 }}>
      {identifier}
    </Box>
    {' - '}
    {location}
  </TableCell>
)

const formatArrivals = (count: number | null, percent: number | null) => {
  if (count == null) return '\u2014'
  if (percent == null) return count + ' (\u2014)'
  return `${count} (${percent}%)`
}

export const LinkPivotApproachLinkComponent = ({
  data,
  corridorSummary,
  pcdTimeWindow,
}: props) => {
  const theme = useTheme()
  const [expanded, setExpanded] = useState(data.map(() => false))
  const handleIconClick = (
    event: { stopPropagation: () => void },
    index: number
  ) => {
    setExpanded((prevArr) =>
      prevArr.map((item, i: number) => (i === index ? !item : item))
    )
    event.stopPropagation()
  }

  const createCells = (
    totalAogBefore: number | null,
    totalPaogBefore: number | null,
    totalAogPredicted: number | null,
    totalPaogPredicted: number | null,
    existing: number | null,
    positive: number | null,
    negative: number | null,
    remaining: number | null
  ) => {
    return (
      <>
        <TableCell
          style={{
            maxWidth: '3.125rem',
            wordWrap: 'break-word',
            overflowWrap: 'break-word',
          }}
        >
          {formatArrivals(totalAogBefore, totalPaogBefore)}
        </TableCell>
        <TableCell
          style={{
            maxWidth: '3.125rem',
            wordWrap: 'break-word',
            overflowWrap: 'break-word',
          }}
        >
          {formatArrivals(totalAogPredicted, totalPaogPredicted)}
        </TableCell>
        <TableCell width="fit-content">
          {existing != null &&
          positive != null &&
          negative != null &&
          remaining != null ? (
            <PieChart
              id={'upstream'}
              existing={existing}
              positive={positive}
              negative={negative}
              remaining={remaining}
            />
          ) : (
            '\u2014'
          )}
        </TableCell>
      </>
    )
  }

  return (
    <Box>
      <TableContainer>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell rowSpan={2}>PCD Options</TableCell>
              <TableCell rowSpan={2}>Link</TableCell>
              <TableCell align="center" colSpan={2}>
                Approaches
              </TableCell>
              <TableCell align="center" colSpan={3}>
                Upstream AOG
              </TableCell>
              <TableCell align="center" colSpan={3}>
                Downstream AOG
              </TableCell>
              <TableCell align="center" colSpan={3}>
                Total Link AOG
              </TableCell>
              <TableCell align="center" rowSpan={2}>
                Delta
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell width="12%">Upstream</TableCell>
              <TableCell width="12%">Downstream</TableCell>
              <TableCell width="7%">Existing</TableCell>
              <TableCell width="7%">Predicted</TableCell>
              <TableCell width="7%">Change</TableCell>
              <TableCell width="7%">Existing</TableCell>
              <TableCell width="7%">Predicted</TableCell>
              <TableCell width="7%">Change</TableCell>
              <TableCell width="7%">Existing</TableCell>
              <TableCell width="7%">Predicted</TableCell>
              <TableCell width="7%">Change</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {data.map((row, index) => (
              <Fragment key={index}>
                <TableRow
                  key={index}
                  sx={{ '&:last-child td, &:last-child th': { border: 0 } }}
                >
                  <TableCell>
                    <Box
                      display="flex"
                      alignItems="center"
                      flexDirection="column"
                    >
                      <Box>
                        <IconButton
                          aria-label={
                            expanded[index]
                              ? 'Collapse PCD Options'
                              : 'Expand PCD Options'
                          }
                          onClick={(event) => handleIconClick(event, index)}
                          disabled={row.delta == null}
                          sx={{ cursor: 'pointer' }}
                        >
                          {expanded[index] ? (
                            <ExpandLessIcon />
                          ) : (
                            <ExpandMoreIcon />
                          )}
                        </IconButton>
                      </Box>
                    </Box>
                  </TableCell>
                  <TableCell>{row.linkNumber}</TableCell>
                  <LocationCell
                    identifier={row.locationIdentifier}
                    location={row.location}
                  />
                  <LocationCell
                    identifier={row.downstreamLocationIdentifier}
                    location={row.downstreamLocation}
                  />
                  {createCells(
                    row.aogUpstreamBefore,
                    row.paogUpstreamBefore,
                    row.aogUpstreamPredicted,
                    row.paogUpstreamPredicted,
                    row.upstreamChartExisting,
                    row.upstreamChartPositiveChange,
                    row.upstreamChartNegativeChange,
                    row.upstreamChartRemaining
                  )}
                  {createCells(
                    row.aogDownstreamBefore,
                    row.paogDownstreamBefore,
                    row.aogDownstreamPredicted,
                    row.paogDownstreamPredicted,
                    row.downstreamChartExisting,
                    row.downstreamChartPositiveChange,
                    row.downstreamChartNegativeChange,
                    row.downstreamChartRemaining
                  )}
                  {createCells(
                    row.aogTotalBefore,
                    row.pAogTotalBefore,
                    row.aogTotalPredicted,
                    row.pAogTotalPredicted,
                    row.totalChartExisting,
                    row.totalChartPositiveChange,
                    row.totalChartNegativeChange,
                    row.totalChartRemaining
                  )}
                  <TableCell align="center">{row.delta ?? '\u2014'}</TableCell>
                </TableRow>

                {expanded[index] && row.delta != null && (
                  <TableRow key={`pcdChart ${index}`}>
                    <TableCell
                      align="center"
                      colSpan={15}
                      sx={{ backgroundColor: theme.palette.background.default }}
                    >
                      <LinkPivotPcdComponent
                        pcdDto={{ ...row, delta: row.delta }}
                        pcdTimeWindow={pcdTimeWindow}
                      />
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            ))}
            <TableRow>
              <TableCell></TableCell>
              <TableCell colSpan={3} align="center">
                Corridor Summary
              </TableCell>
              {createCells(
                corridorSummary.totalAogUpstreamBefore,
                corridorSummary.totalPaogUpstreamBefore,
                corridorSummary.totalAogUpstreamPredicted,
                corridorSummary.totalPaogUpstreamPredicted,
                corridorSummary.totalUpstreamChartExisting,
                corridorSummary.totalUpstreamChartPositiveChange,
                corridorSummary.totalUpstreamChartNegativeChange,
                corridorSummary.totalUpstreamChartRemaining
              )}
              {createCells(
                corridorSummary.totalAogDownstreamBefore,
                corridorSummary.totalPaogDownstreamBefore,
                corridorSummary.totalAogDownstreamPredicted,
                corridorSummary.totalPaogDownstreamPredicted,
                corridorSummary.totalDownstreamChartExisting,
                corridorSummary.totalDownstreamChartPositiveChange,
                corridorSummary.totalDownstreamChartNegativeChange,
                corridorSummary.totalDownstreamChartRemaining
              )}
              {createCells(
                corridorSummary.totalAogBefore,
                corridorSummary.totalPaogBefore,
                corridorSummary.totalAogPredicted,
                corridorSummary.totalPaogPredicted,
                corridorSummary.totalChartExisting,
                corridorSummary.totalChartPositiveChange,
                corridorSummary.totalChartNegativeChange,
                corridorSummary.totalChartRemaining
              )}
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  )
}
