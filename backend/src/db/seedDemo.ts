import { pool } from './pool.js'

const daysFromToday = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000)

const demoEvents = [
  {
    eventCode: 'GIG-001',
    name: 'Summer Sounds',
    venue: 'Harbour Hall',
    category: 'concert',
    startsAt: daysFromToday(5),
    ticketPrice: 25,
    seatsAvailable: 10,
  },
  {
    eventCode: 'CONF-014',
    name: 'Build Better Things',
    venue: 'Studio North',
    category: 'conference',
    startsAt: daysFromToday(11),
    ticketPrice: 79,
    seatsAvailable: 120,
  },
  {
    eventCode: 'COURT-007',
    name: 'City Cup Final',
    venue: 'Riverside Arena',
    category: 'sports',
    startsAt: daysFromToday(18),
    ticketPrice: 48,
    seatsAvailable: 0,
  },
  {
    eventCode: 'STAGE-003',
    name: 'The Riverside Room',
    venue: 'Riverside Theatre',
    category: 'theatre',
    startsAt: daysFromToday(24),
    ticketPrice: 32,
    seatsAvailable: 44,
  },
  {
    eventCode: 'PAST-101',
    name: 'Sunday Matinee',
    venue: 'The Little Theatre',
    category: 'theatre',
    startsAt: daysFromToday(-2),
    ticketPrice: 18,
    seatsAvailable: 14,
  },
]

try {
  for (const event of demoEvents) {
    await pool.query(
      `INSERT INTO events
         (event_code, name, venue, category, starts_at, ticket_price, seats_available)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT DO NOTHING`,
      [
        event.eventCode,
        event.name,
        event.venue,
        event.category,
        event.startsAt,
        event.ticketPrice,
        event.seatsAvailable,
      ],
    )
  }
  console.log(`Demo event seed checked ${demoEvents.length} event codes.`)
} finally {
  await pool.end()
}
