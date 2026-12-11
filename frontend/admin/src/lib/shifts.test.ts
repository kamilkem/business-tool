import { describe, expect, it } from "vitest"

import type { Shift } from "@business-tool/ui/lib/shifts"

import { periodOf, shiftDays, validateShiftsSearch } from "./shifts"

const ANNA = "0193a1b2-0000-7000-8000-000000000001"
const BOB = "0193a1b2-0000-7000-8000-000000000002"

describe("validateShiftsSearch", () => {
  it("test_it_keeps_a_valid_period_and_person", () => {
    expect(validateShiftsSearch({ from: "2026-11-01", to: "2026-11-30", userId: ANNA })).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      userId: ANNA,
    })
  })

  it("test_it_drops_a_period_the_api_would_refuse", () => {
    expect(validateShiftsSearch({ from: "2026-11-01" })).toEqual({})
    expect(validateShiftsSearch({ from: "2026-02-30", to: "2026-03-01" })).toEqual({})
    expect(validateShiftsSearch({ from: "2026-11-30", to: "2026-11-01" })).toEqual({})
    expect(validateShiftsSearch({ from: "2026-01-01", to: "2026-04-03" })).toEqual({})
    expect(validateShiftsSearch({ from: 20261101, to: "2026-11-30", userId: "" })).toEqual({})
  })

  it("test_it_overrides_the_raw_params_it_drops", () => {
    const search = validateShiftsSearch({ from: "2026-01-01", to: "2026-12-31", userId: "" })

    expect(Object.keys(search).sort()).toEqual(["from", "to", "userId"])
    expect({ from: "2026-01-01", to: "2026-12-31", ...search }).toEqual({ from: undefined, to: undefined, userId: undefined })
  })

  it("test_it_accepts_a_period_of_exactly_92_days", () => {
    expect(validateShiftsSearch({ from: "2026-01-01", to: "2026-04-02" })).toEqual({ from: "2026-01-01", to: "2026-04-02" })
    expect(validateShiftsSearch({ from: "2026-01-01", to: "2026-04-03" })).toEqual({})
  })

  it("test_it_falls_back_to_the_given_period_without_one_in_the_search", () => {
    const november = { from: "2026-11-01", to: "2026-11-30" }
    expect(periodOf({}, november)).toEqual(november)
    expect(periodOf({ from: "2026-10-05", to: "2026-10-11" }, november)).toEqual({ from: "2026-10-05", to: "2026-10-11" })
  })
})

let sequence = 0
/** A shift of `userId` on `date`, from `start` to `end` (UTC times, `null` while open). */
function shift(userId: string, date: string, start: string, end: string | null, durationMinutes: number | null): Shift {
  sequence += 1
  const [firstName, lastName] = userId === ANNA ? ["Anna", "Nowak"] : ["Bob", "Bartender"]
  return {
    id: `0193a1b2-1111-7000-8000-${String(sequence).padStart(12, "0")}`,
    userId,
    firstName,
    lastName,
    date,
    startedAt: `${date}T${start}:00+00:00`,
    endedAt: end,
    durationMinutes,
    note: null,
    source: "clock",
    correctedBy: null,
    correctedAt: null,
  }
}

describe("shiftDays", () => {
  it("test_it_sums_the_shifts_of_one_person_on_one_day", () => {
    const evening = shift(ANNA, "2026-12-03", "17:00", "2026-12-03T20:30:00+00:00", 210)
    const morning = shift(ANNA, "2026-12-03", "08:00", "2026-12-03T10:00:00+00:00", 120)

    const [day, ...rest] = shiftDays([evening, morning])

    expect(rest).toEqual([])
    expect(day).toMatchObject({
      key: `2026-12-03|${ANNA}`,
      date: "2026-12-03",
      userId: ANNA,
      firstName: "Anna",
      lastName: "Nowak",
      shifts: [morning, evening],
      workedMinutes: 330,
      openShift: null,
      startedAt: morning.startedAt,
      endedAt: "2026-12-03T20:30:00+00:00",
    })
  })

  it("test_it_keeps_two_people_on_the_same_day_apart", () => {
    const days = shiftDays([
      shift(ANNA, "2026-12-03", "08:00", "2026-12-03T10:00:00+00:00", 120),
      shift(BOB, "2026-12-03", "09:00", "2026-12-03T12:00:00+00:00", 180),
    ])

    expect(days.map((d) => [d.lastName, d.workedMinutes])).toEqual([
      ["Bartender", 180],
      ["Nowak", 120],
    ])
  })

  it("test_it_counts_a_night_shift_on_the_day_it_started", () => {
    const night = shift(ANNA, "2026-12-03", "20:00", "2026-12-04T04:00:00+00:00", 480)
    const nextDay = shift(ANNA, "2026-12-04", "18:00", "2026-12-04T22:00:00+00:00", 240)

    const days = shiftDays([nextDay, night])

    expect(days.map((d) => [d.date, d.workedMinutes, d.endedAt])).toEqual([
      ["2026-12-04", 240, "2026-12-04T22:00:00+00:00"],
      ["2026-12-03", 480, "2026-12-04T04:00:00+00:00"],
    ])
  })

  it("test_it_adds_no_time_for_an_open_shift_and_has_no_last_clock_out", () => {
    const closed = shift(ANNA, "2026-12-03", "08:00", "2026-12-03T10:00:00+00:00", 120)
    const open = shift(ANNA, "2026-12-03", "16:00", null, null)

    const [day] = shiftDays([open, closed])

    expect(day).toMatchObject({ workedMinutes: 120, openShift: open, endedAt: null, shifts: [closed, open] })
  })

  it("test_it_lists_the_newest_day_first_then_by_name", () => {
    const days = shiftDays([
      shift(ANNA, "2026-12-01", "08:00", "2026-12-01T10:00:00+00:00", 120),
      shift(ANNA, "2026-12-02", "08:00", "2026-12-02T10:00:00+00:00", 120),
      shift(BOB, "2026-12-01", "08:00", "2026-12-01T10:00:00+00:00", 120),
    ])

    expect(days.map((d) => d.key)).toEqual([`2026-12-02|${ANNA}`, `2026-12-01|${BOB}`, `2026-12-01|${ANNA}`])
  })

  it("test_it_returns_nothing_for_no_shifts", () => {
    expect(shiftDays([])).toEqual([])
  })
})
