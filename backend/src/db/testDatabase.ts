const defaultTestDatabaseUrl = 'postgresql://localhost:5432/event_ticket_booking_test'

export function resolveTestDatabaseUrl(
  applicationDatabaseUrl: string | undefined,
  configuredTestDatabaseUrl: string | undefined,
): string {
  const testDatabaseUrl = configuredTestDatabaseUrl ?? defaultTestDatabaseUrl

  if (
    applicationDatabaseUrl &&
    databaseIdentity(applicationDatabaseUrl) === databaseIdentity(testDatabaseUrl)
  ) {
    throw new Error('TEST_DATABASE_URL must not be the same database as DATABASE_URL.')
  }

  return testDatabaseUrl
}

function databaseIdentity(connectionString: string): string {
  const url = new URL(connectionString)
  const database = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
  const protocol = url.protocol.toLowerCase().replace(/^postgres:$/, 'postgresql:')
  return [
    protocol,
    url.hostname.toLowerCase(),
    url.port || '5432',
    database,
  ].join('|')
}
