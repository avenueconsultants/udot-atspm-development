import '@testing-library/jest-dom'
import { fireEvent, render, screen, within } from '@testing-library/react'
import LinkPivotAdjustmentTable from './LinkPivotAdjustmentTable'

const getRow = (location: string) => {
  const cell = screen.getByText(location).closest('tr')!
  return {
    input: within(cell).getByRole('textbox'),
    values: () =>
      within(cell)
        .getAllByRole('cell')
        .slice(-3)
        .map((cell) => cell.textContent),
  }
}

describe('LinkPivotAdjustmentTable', () => {
  it('keeps a missing existing offset unavailable and uses a recorded zero', () => {
    render(
      <LinkPivotAdjustmentTable
        cycleLength={90}
        data={[
          {
            linkNumber: 1,
            locationIdentifier: 'A',
            location: 'First',
            delta: 12,
            existingOffset: null,
            adjustment: 12,
          },
          {
            linkNumber: 2,
            locationIdentifier: 'B',
            location: 'Second',
            delta: 12,
            existingOffset: 0,
            adjustment: 12,
          },
          {
            linkNumber: 3,
            locationIdentifier: 'C',
            location: 'Anchor',
            delta: 0,
            existingOffset: 0,
            adjustment: 0,
          },
        ]}
      />
    )

    expect(getRow('A').values()).toEqual(['24', '—', '—'])
    expect(getRow('B').values()).toEqual(['12', '0', '12'])
    expect(getRow('C').input).toHaveValue('0')
  })

  it('propagates an unknown delta and recalculates when a manual zero is entered', () => {
    render(
      <LinkPivotAdjustmentTable
        cycleLength={90}
        data={[
          {
            linkNumber: 1,
            locationIdentifier: 'A',
            location: 'First',
            delta: 12,
            existingOffset: 85,
            adjustment: null,
          },
          {
            linkNumber: 2,
            locationIdentifier: 'B',
            location: 'Second',
            delta: null,
            existingOffset: 0,
            adjustment: null,
          },
          {
            linkNumber: 3,
            locationIdentifier: 'C',
            location: 'Anchor',
            delta: 0,
            existingOffset: 0,
            adjustment: 0,
          },
        ]}
      />
    )

    const first = getRow('A')
    const second = getRow('B')
    expect(first.values()).toEqual(['—', '85', '—'])
    expect(second.values()).toEqual(['—', '0', '—'])

    fireEvent.change(second.input, { target: { value: '0' } })
    expect(first.values()).toEqual(['12', '85', '7'])
    expect(second.input).toHaveValue('0')
    expect(second.values()).toEqual(['0', '0', '0'])

    fireEvent.change(second.input, { target: { value: '' } })
    expect(first.values()).toEqual(['—', '85', '—'])
    expect(second.values()).toEqual(['—', '0', '—'])
  })
})
