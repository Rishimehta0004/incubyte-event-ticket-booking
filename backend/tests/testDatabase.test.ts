import { describe, expect, it } from 'vitest'
import { resolveTestDatabaseUrl } from '../src/db/testDatabase.js'

describe('test database configuration', () => {
  it('uses the dedicated test database instead of the application database', () => {
    expect(
      resolveTestDatabaseUrl(
        'postgresql://localhost:5432/event_ticket_booking',
        'postgresql://localhost:5432/event_ticket_booking_test',
      ),
    ).toBe('postgresql://localhost:5432/event_ticket_booking_test')
  })

  it('refuses to run tests against the application database', () => {
    expect(() =>
      resolveTestDatabaseUrl(
        'postgresql://localhost:5432/event_ticket_booking',
        'postgresql://localhost:5432/event_ticket_booking',
      ),
    ).toThrow(/must not be the same/)
  })

  it('refuses the same database even when connection credentials differ', () => {
    expect(() =>
      resolveTestDatabaseUrl(
        'postgresql://app:app-password@localhost:5432/event_ticket_booking',
        'postgres://test:test-password@localhost:5432/event_ticket_booking',
      ),
    ).toThrow(/must not be the same/)
  })

  it('uses an isolated default when no database URLs are provided', () => {
    expect(resolveTestDatabaseUrl(undefined, undefined)).toBe(
      'postgresql://localhost:5432/event_ticket_booking_test',
    )
  })
})
