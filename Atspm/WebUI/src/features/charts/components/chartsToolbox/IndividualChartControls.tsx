import { StandardChart } from '@/features/charts/types'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import ArrowDropUpIcon from '@mui/icons-material/ArrowDropUp'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import {
  Button,
  ClickAwayListener,
  IconButton,
  List,
  ListItem,
  Typography,
  useTheme,
} from '@mui/material'
import { useId, useRef, useState } from 'react'

interface ChartListProps {
  charts: StandardChart[]
  chartRefs: React.RefObject<HTMLDivElement>[]
  isDisabled: boolean
}

function IndividualChartControls({
  charts,
  chartRefs,
  isDisabled,
}: ChartListProps) {
  const theme = useTheme()
  const listId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const [dropdownOpen, setDropdownOpen] = useState(false)

  const handleDropdownToggle = () => {
    setDropdownOpen(!dropdownOpen)
  }

  const handleCloseDropdown = () => {
    setDropdownOpen(false)
  }

  const [chartsVisibility, setChartsVisibility] = useState(
    charts.map(() => true)
  )

  const getChartDescription = (chart: StandardChart) =>
    (
      chart.chart.displayProps as
        | {
            description?: string
          }
        | undefined
    )?.description ?? ''

  const scrollToChart = (index: number) => {
    const chartRef = chartRefs[index]
    if (!chartRef?.current) return
    const chartPosition =
      chartRef.current.getBoundingClientRect().top + window.scrollY
    const offset = window.innerHeight / 2 - chartRef.current.offsetHeight / 2
    const scrollPosition = chartPosition - offset
    window.scrollTo({ top: scrollPosition, behavior: 'smooth' })
  }

  const toggleChartVisibility = (index: number) => {
    const newVisibility = [...chartsVisibility]
    newVisibility[index] = !newVisibility[index]
    setChartsVisibility(newVisibility)

    const chartRef = chartRefs[index]
    if (!chartRef?.current) return
    const isCurrentlyVisible = newVisibility[index]
    const targetHeight = isCurrentlyVisible ? '1000px' : '0px'
    chartRef.current.inert = !isCurrentlyVisible
    chartRef.current.style.maxHeight = targetHeight
  }

  return (
    <>
      <Button
        ref={trigger}
        aria-expanded={dropdownOpen}
        aria-controls={dropdownOpen ? listId : undefined}
        onClick={handleDropdownToggle}
        disabled={isDisabled}
        endIcon={dropdownOpen ? <ArrowDropUpIcon /> : <ArrowDropDownIcon />}
        sx={{
          mx: '2px',
          color: theme.palette.text.primary,
          textTransform: 'none',
          '& .MuiButton-endIcon': { ml: '0px' },
        }}
      >
        <Typography
          fontWeight={400}
          fontSize={'.8rem'}
          sx={{ textTransform: 'none' }}
        >
          Charts
        </Typography>
      </Button>

      {dropdownOpen ? (
        <ClickAwayListener onClickAway={handleCloseDropdown}>
          <List
            id={listId}
            aria-label="Charts"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                handleCloseDropdown()
                trigger.current?.focus()
              }
            }}
            sx={{
              position: 'absolute',
              top: '100%',
              maxWidth: '100%',
              maxHeight: '60vh',
              overflowY: 'auto',
              right: 0,
              backgroundColor: theme.palette.background.paper,
              boxShadow: 2,
              borderRadius: '4px',
              zIndex: 2000,
            }}
          >
            {charts.map((chartWrapper, index) => (
              <ListItem
                key={index}
                sx={{ display: 'flex', justifyContent: 'space-between' }}
              >
                <IconButton
                  aria-label={
                    (chartsVisibility[index] ? 'Hide ' : 'Show ') +
                    (getChartDescription(chartWrapper) ||
                      'Chart ' + (index + 1))
                  }
                  onClick={() => toggleChartVisibility(index)}
                >
                  {chartsVisibility[index] ? (
                    <VisibilityOutlinedIcon fontSize="small" />
                  ) : (
                    <VisibilityOffOutlinedIcon fontSize="small" />
                  )}
                </IconButton>
                <Button
                  onClick={() => scrollToChart(index)}
                  sx={{
                    mx: '2px',
                    color: theme.palette.text.primary,
                    textTransform: 'none',
                    '& .MuiButton-endIcon': { ml: '0px' },
                  }}
                >
                  <Typography
                    fontWeight={400}
                    fontSize={'.8rem'}
                    sx={{ textTransform: 'none' }}
                  >
                    {getChartDescription(chartWrapper) ||
                      'Chart ' + (index + 1)}
                  </Typography>
                </Button>
              </ListItem>
            ))}
          </List>
        </ClickAwayListener>
      ) : null}
    </>
  )
}

export default IndividualChartControls
