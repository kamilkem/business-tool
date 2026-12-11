import { isBusinessDate, periodError, type BusinessPeriod } from "@business-tool/ui/lib/date-time"
import { SHIFTS_MAX_DAYS, type Shift, isOpen } from "@business-tool/ui/lib/shifts"

export interface ShiftsSearch {
  from?: string
  to?: string
  userId?: string
}

/**
 * The time page's search params (`?from=&to=&userId=`). A period the API would refuse (a bad date,
 * `to` before `from`, longer than 92 days) is dropped as a whole, so the page falls back to this month.
 * Dropped keys are set to `undefined` rather than left out: the router merges the raw search params
 * under the validated ones, so a missing key would let the raw value through.
 */
export function validateShiftsSearch(search: Record<string, unknown>): ShiftsSearch {
  const result: ShiftsSearch = { from: undefined, to: undefined, userId: undefined }
  const { from, to, userId } = search
  if (typeof from === "string" && typeof to === "string" && isBusinessDate(from) && isBusinessDate(to)) {
    if (periodError({ from, to }, SHIFTS_MAX_DAYS) === null) {
      result.from = from
      result.to = to
    }
  }
  if (typeof userId === "string" && userId !== "") result.userId = userId
  return result
}

/** The period in the search params, or `fallback` (this month in the organization's time zone). */
export function periodOf(search: ShiftsSearch, fallback: BusinessPeriod): BusinessPeriod {
  return search.from && search.to ? { from: search.from, to: search.to } : fallback
}

/** One person's shifts on one business date: a row of the time page's Shifts card (#283). */
export interface ShiftDay {
  /** `date` and `userId` together: unique in a list. */
  key: string
  /** The business date the shifts started on (YYYY-MM-DD). */
  date: string
  userId: string
  firstName: string
  lastName: string
  /** By clock-in, earliest first. */
  shifts: Shift[]
  /** Whole minutes of the closed shifts; an open shift's time so far is the page's to add. */
  workedMinutes: number
  /** The open shift of the day, if the person is still clocked in. */
  openShift: Shift | null
  /** The first clock-in of the day. */
  startedAt: string
  /** The last clock-out of the day; null while a shift is open. */
  endedAt: string | null
}

/**
 * The shifts of a period grouped by day and person: newest day first, as the list is, then by last
 * name and first name, as the totals are. A night shift belongs to the day it started on (`date`).
 */
export function shiftDays(shifts: readonly Shift[]): ShiftDay[] {
  const days = new Map<string, ShiftDay>()
  for (const shift of shifts) {
    const key = `${shift.date}|${shift.userId}`
    let day = days.get(key)
    if (!day) {
      day = {
        key,
        date: shift.date,
        userId: shift.userId,
        firstName: shift.firstName,
        lastName: shift.lastName,
        shifts: [],
        workedMinutes: 0,
        openShift: null,
        startedAt: shift.startedAt,
        endedAt: null,
      }
      days.set(key, day)
    }
    day.shifts.push(shift)
    if (Date.parse(shift.startedAt) < Date.parse(day.startedAt)) day.startedAt = shift.startedAt
    if (isOpen(shift)) day.openShift = shift
    else day.workedMinutes += shift.durationMinutes ?? 0
  }

  for (const day of days.values()) {
    day.shifts.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.id.localeCompare(b.id))
    day.endedAt = day.openShift === null ? latestEnd(day.shifts) : null
  }

  return [...days.values()].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      a.lastName.localeCompare(b.lastName) ||
      a.firstName.localeCompare(b.firstName) ||
      a.userId.localeCompare(b.userId),
  )
}

function latestEnd(shifts: readonly Shift[]): string | null {
  let latest: string | null = null
  for (const shift of shifts) {
    if (shift.endedAt !== null && (latest === null || Date.parse(shift.endedAt) > Date.parse(latest))) latest = shift.endedAt
  }
  return latest
}
