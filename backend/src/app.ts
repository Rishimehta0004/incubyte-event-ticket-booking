import bcrypt from 'bcryptjs'
import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import { ZodError } from 'zod'
import { assertBookingCanBeCancelled, assertEventCanBeBooked, assertTicketCount, BookingRuleError } from './domain/bookingRules.js'
import { pool } from './db/pool.js'
import { requireAdmin, requireAuth, issueToken } from './http/auth.js'
import { HttpError } from './http/errors.js'
import { addSeatsSchema, credentialsSchema, eventSchema, eventUpdateSchema, ticketsSchema } from './http/schemas.js'
import { validateBody } from './http/validation.js'

const app = express()
app.disable('x-powered-by')
app.use(cors({
  origin: process.env.FRONTEND_ORIGIN?.split(',').map((origin) => origin.trim()) ?? 'http://localhost:5173',
}))
app.use(express.json({ limit: '32kb' }))

app.get('/api/health', async (_req, res, next) => {
  try {
    await pool.query('SELECT 1')
    res.json({ status: 'ok' })
  } catch (error) {
    next(error)
  }
})

app.post('/api/auth/register', validateBody(credentialsSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body as { email: string; password: string }
    const passwordHash = await bcrypt.hash(password, 12)
    const { rows } = await pool.query<{ id: string; email: string; role: 'user' | 'admin' }>(
      `INSERT INTO users (email, password_hash) VALUES ($1, $2)
       RETURNING id, email, role`,
      [email, passwordHash],
    )
    const user = rows[0]!
    res.status(201).json({ user, token: issueToken(user) })
  } catch (error) {
    if (isUniqueViolation(error)) {
      next(new HttpError(409, 'An account with this email already exists.'))
      return
    }
    next(error)
  }
})

app.post('/api/auth/login', validateBody(credentialsSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body as { email: string; password: string }
    const { rows } = await pool.query<{
      id: string
      email: string
      role: 'user' | 'admin'
      password_hash: string
    }>('SELECT id, email, role, password_hash FROM users WHERE email = $1', [email])
    const user = rows[0]
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      throw new HttpError(401, 'Email or password is incorrect.')
    }
    res.json({
      user: { id: user.id, email: user.email, role: user.role },
      token: issueToken(user),
    })
  } catch (error) {
    next(error)
  }
})

app.get('/api/events/search', requireAuth, async (req, res, next) => {
  try {
    const filters = parseEventFilters(req.query)
    const { rows } = await pool.query(
      `SELECT id, event_code AS "eventCode", name, venue, category,
              starts_at AS "startsAt", ticket_price AS "ticketPrice",
              seats_available AS "seatsAvailable"
       FROM events
       WHERE starts_at > now()
         AND ($1::text IS NULL OR name ILIKE '%' || $1 || '%')
         AND ($2::text IS NULL OR venue ILIKE '%' || $2 || '%')
         AND ($3::text IS NULL OR category ILIKE '%' || $3 || '%')
         AND ($4::timestamptz IS NULL OR starts_at >= $4)
         AND ($5::timestamptz IS NULL OR starts_at <= $5)
         AND ($6::numeric IS NULL OR ticket_price >= $6)
         AND ($7::numeric IS NULL OR ticket_price <= $7)
       ORDER BY starts_at ASC`,
      [filters.name, filters.venue, filters.category, filters.from, filters.to, filters.minPrice, filters.maxPrice],
    )
    res.json({ events: rows })
  } catch (error) {
    next(error)
  }
})

app.get('/api/admin/events', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, event_code AS "eventCode", name, venue, category,
              starts_at AS "startsAt", ticket_price AS "ticketPrice",
              seats_available AS "seatsAvailable"
       FROM events ORDER BY starts_at ASC`,
    )
    res.json({ events: rows })
  } catch (error) {
    next(error)
  }
})

app.get('/api/events', requireAuth, async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, event_code AS "eventCode", name, venue, category,
              starts_at AS "startsAt", ticket_price AS "ticketPrice",
              seats_available AS "seatsAvailable"
       FROM events WHERE starts_at > now() ORDER BY starts_at ASC`,
    )
    res.json({ events: rows })
  } catch (error) {
    next(error)
  }
})

app.post('/api/events', requireAuth, requireAdmin, validateBody(eventSchema), async (req, res, next) => {
  try {
    const event = req.body as EventInput
    const { rows } = await pool.query(
      `INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, event_code AS "eventCode", name, venue, category,
                 starts_at AS "startsAt", ticket_price AS "ticketPrice",
                 seats_available AS "seatsAvailable"`,
      [event.eventCode, event.name, event.venue, event.category, event.startsAt, event.ticketPrice, event.seatsAvailable],
    )
    res.status(201).json({ event: rows[0] })
  } catch (error) {
    next(databaseError(error))
  }
})

app.put('/api/events/:id', requireAuth, requireAdmin, validateUuidParam, validateBody(eventUpdateSchema), async (req, res, next) => {
  try {
    const event = req.body as Partial<Omit<EventInput, 'seatsAvailable'>>
    const columns: Record<keyof typeof event, string> = {
      eventCode: 'event_code',
      name: 'name',
      venue: 'venue',
      category: 'category',
      startsAt: 'starts_at',
      ticketPrice: 'ticket_price',
    }
    const values = Object.entries(event)
    const setClause = values.map(([key], index) => `${columns[key as keyof typeof event]} = $${index + 2}`).join(', ')
    const { rows } = await pool.query(
      `UPDATE events SET ${setClause}, updated_at = now()
       WHERE id = $1
       RETURNING id, event_code AS "eventCode", name, venue, category,
                 starts_at AS "startsAt", ticket_price AS "ticketPrice",
                 seats_available AS "seatsAvailable"`,
      [req.params.id, ...values.map(([, value]) => value)],
    )
    if (!rows[0]) {
      throw new HttpError(404, 'Event not found.')
    }
    res.json({ event: rows[0] })
  } catch (error) {
    next(databaseError(error))
  }
})

app.delete('/api/events/:id', requireAuth, requireAdmin, validateUuidParam, async (req, res, next) => {
  try {
    const result = await pool.query('DELETE FROM events WHERE id = $1', [req.params.id])
    if (result.rowCount === 0) {
      throw new HttpError(404, 'Event not found.')
    }
    res.status(204).end()
  } catch (error) {
    next(databaseError(error))
  }
})

app.post('/api/events/:id/add-seats', requireAuth, requireAdmin, validateUuidParam, validateBody(addSeatsSchema), async (req, res, next) => {
  try {
    const { seats } = req.body as { seats: number }
    const { rows } = await pool.query(
      `UPDATE events SET seats_available = seats_available + $2, updated_at = now()
       WHERE id = $1
       RETURNING id, seats_available AS "seatsAvailable"`,
      [req.params.id, seats],
    )
    if (!rows[0]) {
      throw new HttpError(404, 'Event not found.')
    }
    res.json({ event: rows[0] })
  } catch (error) {
    next(databaseError(error))
  }
})

app.post('/api/events/:id/book', requireAuth, validateUuidParam, validateBody(ticketsSchema), async (req, res, next) => {
  const client = await pool.connect()
  try {
    const { tickets } = req.body as { tickets: number }
    await client.query('BEGIN')
    const { rows } = await client.query<{
      id: string
      starts_at: Date
      ticket_price: string
      seats_available: number
    }>('SELECT id, starts_at, ticket_price, seats_available FROM events WHERE id = $1 FOR UPDATE', [req.params.id])
    const event = rows[0]
    if (!event) {
      throw new HttpError(404, 'Event not found.')
    }
    assertEventCanBeBooked(event.starts_at)
    assertTicketCount(tickets, event.seats_available)
    const booking = await client.query(
      `INSERT INTO bookings (user_id, event_id, tickets, total_price)
       VALUES ($1, $2, $3::integer, ($4::numeric * $3::integer))
       RETURNING id, user_id AS "userId", event_id AS "eventId", tickets,
                 total_price AS "totalPrice", status, booked_at AS "bookedAt"`,
      [req.user!.id, event.id, tickets, event.ticket_price],
    )
    await client.query('UPDATE events SET seats_available = seats_available - $2, updated_at = now() WHERE id = $1', [event.id, tickets])
    await client.query('COMMIT')
    res.status(201).json({ booking: booking.rows[0] })
  } catch (error) {
    await client.query('ROLLBACK')
    next(error instanceof BookingRuleError ? new HttpError(400, error.message) : error)
  } finally {
    client.release()
  }
})

app.get('/api/bookings/me', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT b.id, b.event_id AS "eventId", b.tickets, b.total_price AS "totalPrice",
              b.status, b.booked_at AS "bookedAt", b.cancelled_at AS "cancelledAt",
              e.event_code AS "eventCode", e.name AS "eventName", e.venue,
              e.category, e.starts_at AS "startsAt"
       FROM bookings b JOIN events e ON e.id = b.event_id
       WHERE b.user_id = $1 ORDER BY b.booked_at DESC`,
      [req.user!.id],
    )
    res.json({ bookings: rows })
  } catch (error) {
    next(error)
  }
})

app.post('/api/bookings/:id/cancel', requireAuth, validateUuidParam, async (req, res, next) => {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { rows } = await client.query<{
      id: string
      user_id: string
      event_id: string
      tickets: number
      status: string
      starts_at: Date
    }>(
      `SELECT b.id, b.user_id, b.event_id, b.tickets, b.status, e.starts_at
       FROM bookings b JOIN events e ON e.id = b.event_id
       WHERE b.id = $1 FOR UPDATE OF b, e`,
      [req.params.id],
    )
    const booking = rows[0]
    if (!booking) {
      throw new HttpError(404, 'Booking not found.')
    }
    if (booking.user_id !== req.user!.id) {
      throw new HttpError(403, 'You can only cancel your own bookings.')
    }
    assertBookingCanBeCancelled(booking.status, booking.starts_at)
    await client.query(
      "UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE id = $1",
      [booking.id],
    )
    await client.query(
      'UPDATE events SET seats_available = seats_available + $2, updated_at = now() WHERE id = $1',
      [booking.event_id, booking.tickets],
    )
    await client.query('COMMIT')
    res.json({ message: 'Booking cancelled and seats returned.' })
  } catch (error) {
    await client.query('ROLLBACK')
    next(error instanceof BookingRuleError ? new HttpError(400, error.message) : error)
  } finally {
    client.release()
  }
})

app.use((_req, _res, next) => next(new HttpError(404, 'Route not found.')))

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message })
    return
  }
  if (error instanceof ZodError) {
    res.status(400).json({ error: error.issues.map((issue) => issue.message).join(' ') })
    return
  }
  if (error instanceof SyntaxError && 'body' in error) {
    res.status(400).json({ error: 'Request body must contain valid JSON.' })
    return
  }
  if (typeof error === 'object' && error !== null && 'status' in error && error.status === 413) {
    res.status(413).json({ error: 'Request body is too large.' })
    return
  }
  console.error(error)
  res.status(500).json({ error: 'An unexpected server error occurred.' })
})

interface EventInput {
  eventCode: string
  name: string
  venue: string
  category: string
  startsAt: Date
  ticketPrice: number
  seatsAvailable: number
}

interface EventFilters {
  name: string | null
  venue: string | null
  category: string | null
  from: Date | null
  to: Date | null
  minPrice: number | null
  maxPrice: number | null
}

function parseEventFilters(query: Request['query']): EventFilters {
  const textFilter = (key: string) => {
    const value = query[key]
    if (value === undefined) return null
    if (typeof value !== 'string' || value.trim().length === 0 || value.length > 120) {
      throw new HttpError(400, `Invalid ${key} filter.`)
    }
    return value.trim()
  }
  const dateFilter = (key: string) => {
    const value = query[key]
    if (value === undefined) return null
    if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
      throw new HttpError(400, `Invalid ${key} date filter.`)
    }
    return new Date(value)
  }
  const numberFilter = (key: string) => {
    const value = query[key]
    if (value === undefined) return null
    if (typeof value !== 'string' || value.length > 10 || !/^\d+(\.\d{1,2})?$/.test(value)) {
      throw new HttpError(400, `Invalid ${key} price filter.`)
    }
    return Number(value)
  }
  const filters = {
    name: textFilter('name'),
    venue: textFilter('venue'),
    category: textFilter('category'),
    from: dateFilter('from'),
    to: dateFilter('to'),
    minPrice: numberFilter('minPrice'),
    maxPrice: numberFilter('maxPrice'),
  }
  if (filters.from && filters.to && filters.from > filters.to) {
    throw new HttpError(400, 'The from date must be before the to date.')
  }
  if (filters.minPrice !== null && filters.maxPrice !== null && filters.minPrice > filters.maxPrice) {
    throw new HttpError(400, 'The minimum price must not exceed the maximum price.')
  }
  return filters
}

function validateUuidParam(req: Request, _res: Response, next: NextFunction): void {
  const id = req.params.id
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    next(new HttpError(400, 'A valid resource ID is required.'))
    return
  }
  next()
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505'
}

function databaseError(error: unknown): unknown {
  if (isUniqueViolation(error)) {
    return new HttpError(409, 'An event with this event code already exists.')
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === '23503' || error.code === '23001')
  ) {
    return new HttpError(409, 'This event cannot be deleted because it has booking history.')
  }
  return error
}

export { app }
