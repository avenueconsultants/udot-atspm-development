import PerformanceMeasures from '@/pages/performance-measures'
import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

jest.mock('next/navigation', () => ({
  useSearchParams: () =>
    new URLSearchParams('chartType=TurningMovementCounts&reportView=Monthly'),
}))
jest.mock('@/features/locations/api', () => ({
  useLatestVersionOfAllLocations: () => ({}),
  usePrefetchLocationConfiguration: jest.fn(),
}))
jest.mock('@/api/data', () => ({}))
jest.mock('@/hooks/useMissingDays', () => () => [])
jest.mock('@/components/ResponsivePage', () => ({
  ResponsivePageLayout: ({ children }: { children: ReactNode }) => children,
}))
jest.mock('@/components/selectTimeSpan', () => () => null)
jest.mock('@/features/locations/components/selectLocation', () => () => null)
jest.mock(
  '@/features/locations/components/locationConfigContainer',
  () => () => null
)
jest.mock('@/features/charts/components/selectChart', () => () => null)
jest.mock('@/features/charts/components/chartsContainer', () => () => null)

it('opens monthly turning movement counts with the default source and days', () => {
  render(<PerformanceMeasures />)

  expect(screen.getByText('Monthly peak summary')).toBeInTheDocument()
  expect(screen.getByText(/Event logs/)).toBeInTheDocument()
  expect(screen.getByText('All days')).toBeInTheDocument()
})
