import ApacheEChart from '@/features/charts/components/apacheEChart'
import { TransformedDefaultResponse } from '@/features/charts/types'
import { Box, Paper, useMediaQuery, useTheme } from '@mui/material'

export interface DefaultChartResultsProps {
  chartData: TransformedDefaultResponse
  refs: React.RefObject<HTMLDivElement>[]
  chartComponent?: React.ComponentType<any>
}

export default function DefaultChartResults({
  chartData,
  refs,
  chartComponent: ChartComponent = ApacheEChart,
}: DefaultChartResultsProps) {
  const theme = useTheme()
  const narrow = useMediaQuery('(max-width:648px)')

  return (
    <>
      {chartData.data.charts.map((chartWrapper, index) => (
        <Box
          key={index}
          ref={refs[index]}
          role="region"
          aria-label={
            'Chart ' + (index + 1) + ' of ' + chartData.data.charts.length
          }
          tabIndex={narrow ? 0 : undefined}
          sx={{
            maxHeight: '1000px',
            transition: 'max-height .5s',
            overflowX: 'auto',
            overflowY: 'hidden',
            minWidth: 0,
            maxWidth: '100%',
            '&:focus-visible': {
              outline: '2px solid currentColor',
              outlineOffset: -2,
            },
          }}
        >
          <Paper
            sx={{
              p: 2,
              my: 2,
              height: chartWrapper.chart.displayProps?.height || '200px',
              width: 'calc(100% - 2px)',
              minWidth: 600,
              marginLeft: '2px',
              backgroundColor: chartWrapper.chart.displayProps
                ?.isPermissivePhase
                ? theme.palette.background.highlight
                : 'white',
            }}
          >
            <ChartComponent
              id={`chart-${index}`}
              option={chartWrapper.chart}
              chartType={chartData.type}
              theme={theme.palette.mode}
              style={{ width: '100%', height: '100%', position: 'relative' }}
            />
          </Paper>
        </Box>
      ))}
    </>
  )
}
