import { reportsRequest } from '@/lib/axios'
import { getCharts } from '../api/getCharts'
import { ChartType } from '../common/types'
import { initialHistory } from './history'
jest.mock('@/lib/axios', () => ({ reportsRequest: jest.fn() }))
jest.mock('../api/transformData', () => ({
  transformChartData: (response: unknown) => response,
}))
it.each(['EventLogs', 'DetectorAggregates'] as const)(
  'sends %s unchanged over a long range via the generated client',
  async (countSource) => {
    const signal = new AbortController().signal
    jest.mocked(reportsRequest).mockResolvedValue({ charts: [], table: [] })
    const request = {
      ...initialHistory,
      countSource,
      reportView: 'Monthly' as const,
      locationIdentifier: 'X',
      start: new Date(2025, 0, 1),
      end: new Date(2025, 6, 1),
      includedDaysOfWeek: [0, 6],
      binSize: 30,
      combineThruRight: true,
    }
    await getCharts(ChartType.TurningMovementCounts, request, signal)
    expect(reportsRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        signal,
        method: 'POST',
        url: '/api/v1/TurningMovementCounts/getReportData',
        data: expect.objectContaining({
          ...request,
          start: expect.stringContaining('2025-01-01'),
          end: expect.stringContaining('2025-07-01'),
        }),
      })
    )
  }
)
