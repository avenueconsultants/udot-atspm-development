export interface CalendarDayLocationAvailability {
  locationIdentifier: string
  hasData: boolean
}

export interface CalendarDayAvailability {
  unknown?: boolean
  date: Date
  availableLocationCount: number
  totalLocationCount: number
  locations: CalendarDayLocationAvailability[]
}
