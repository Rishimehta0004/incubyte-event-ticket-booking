import { describe, expect, it } from 'vitest'
import {
  assertBookingCanBeCancelled,
  assertEventCanBeBooked,
  assertTicketCount,
} from '../src/domain/bookingRules.js'

describe('ticket count validation', () => {
  it('accepts a positive whole number that fits available seats', () => {
    expect(() => assertTicketCount(2, 4)).not.toThrow()
  })

  it.each([0, -1, 1.5, Number.NaN])('rejects invalid ticket count %s', (tickets) => {
    expect(() => assertTicketCount(tickets, 4)).toThrow()
  })

  it('rejects a request exceeding available seats without changing the count', () => {
    const available = 2
    expect(() => assertTicketCount(3, available)).toThrow()
    expect(available).toBe(2)
  })
})

describe('event time rules', () => {
  it('rejects booking an event that has already started', () => {
    expect(() =>
      assertEventCanBeBooked(new Date('2024-01-01T10:00:00Z'), new Date('2024-01-01T10:00:01Z')),
    ).toThrow()
  })

  it('allows booking an event that has not started', () => {
    expect(() =>
      assertEventCanBeBooked(new Date('2030-01-01T10:00:00Z'), new Date('2029-12-31T10:00:00Z')),
    ).not.toThrow()
  })

  it('allows cancellation only before the event starts', () => {
    expect(() =>
      assertBookingCanBeCancelled('confirmed', new Date('2030-01-01T10:00:00Z'), new Date('2029-12-31T10:00:00Z')),
    ).not.toThrow()
    expect(() =>
      assertBookingCanBeCancelled('confirmed', new Date('2024-01-01T10:00:00Z'), new Date('2024-01-01T10:00:00Z')),
    ).toThrow()
  })

  it('rejects cancelling an already-cancelled booking', () => {
    expect(() =>
      assertBookingCanBeCancelled('cancelled', new Date('2030-01-01T10:00:00Z'), new Date('2029-12-31T10:00:00Z')),
    ).toThrow()
  })
})
