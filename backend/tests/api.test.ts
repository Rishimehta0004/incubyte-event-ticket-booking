import bcrypt from 'bcryptjs'
import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../src/app.js'
import { pool } from '../src/db/pool.js'

const adminEmail = 'admin@example.test'
const adminPassword = 'test-password-123'
const userEmail = 'user@example.test'
const userPassword = 'test-password-456'

beforeEach(async () => {
  await pool.query('TRUNCATE bookings, events, users RESTART IDENTITY CASCADE')
  const hash = await bcrypt.hash(adminPassword, 4)
  await pool.query(
    "INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'admin')",
    [adminEmail, hash],
  )
})

async function login(email: string, password: string): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ email, password })
  expect(response.status).toBe(200)
  return response.body.token as string
}

async function register(): Promise<string> {
  const response = await request(app)
    .post('/api/auth/register')
    .send({ email: userEmail, password: userPassword })
  expect(response.status).toBe(201)
  return response.body.token as string
}

async function createEvent(token: string, seatsAvailable = 10, extra = {}) {
  return request(app)
    .post('/api/events')
    .set('Authorization', `Bearer ${token}`)
    .send({
      eventCode: 'GIG-001',
      name: 'Summer Sounds',
      venue: 'Harbour Hall',
      category: 'concert',
      startsAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      ticketPrice: 25,
      seatsAvailable,
      ...extra,
    })
}

describe('authentication and event access', () => {
  it('serves a database health check and lists only upcoming events', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const userToken = await register()
    await createEvent(adminToken)
    await createEvent(adminToken, 2, {
      eventCode: 'PAST-002',
      startsAt: new Date(Date.now() - 60_000).toISOString(),
    })

    const health = await request(app).get('/api/health')
    const response = await request(app).get('/api/events').set('Authorization', `Bearer ${userToken}`)

    expect(health.body.status).toBe('ok')
    expect(response.body.events).toHaveLength(1)
    expect(response.body.events[0].eventCode).toBe('GIG-001')
  })

  it('rejects protected endpoints without a token', async () => {
    const response = await request(app).get('/api/events')
    expect(response.status).toBe(401)
  })

  it('rejects invalid credentials and malformed search filters with clear client errors', async () => {
    const userToken = await register()
    const invalidEmail = await request(app)
      .post('/api/auth/register')
      .send({ email: 'not-an-email', password: 'valid-password-123' })
    const reversedDates = await request(app)
      .get('/api/events/search')
      .query({ from: '2030-01-02T00:00:00Z', to: '2030-01-01T00:00:00Z' })
      .set('Authorization', `Bearer ${userToken}`)
    const malformedPrice = await request(app)
      .get('/api/events/search?minPrice=-1')
      .set('Authorization', `Bearer ${userToken}`)

    expect(invalidEmail.status).toBe(400)
    expect(reversedDates.status).toBe(400)
    expect(malformedPrice.status).toBe(400)
  })

  it('registers normal users without granting admin privileges', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ email: userEmail, password: userPassword })
    expect(response.status).toBe(201)
    expect(response.body.user.role).toBe('user')
  })

  it('rejects duplicate registrations and invalid credentials', async () => {
    await register()
    const duplicate = await request(app)
      .post('/api/auth/register')
      .send({ email: userEmail, password: userPassword })
    const invalidLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: userEmail, password: 'wrong-password-123' })
    expect(duplicate.status).toBe(409)
    expect(invalidLogin.status).toBe(401)
  })

  it('allows only administrators to create events and rejects duplicate codes ignoring case', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const userToken = await register()
    expect((await createEvent(userToken)).status).toBe(403)
    expect((await createEvent(adminToken)).status).toBe(201)
    expect((await createEvent(adminToken, 10, { eventCode: 'gig-001' })).status).toBe(409)
  })

  it('lets administrators add seats and update events while enforcing code uniqueness', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const userToken = await register()
    const first = await createEvent(adminToken, 2)
    await createEvent(adminToken, 3, { eventCode: 'GIG-002' })

    const addSeats = await request(app)
      .post(`/api/events/${first.body.event.id}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 4 })
    const duplicateUpdate = await request(app)
      .put(`/api/events/${first.body.event.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ eventCode: 'gig-002' })
    const update = await request(app)
      .put(`/api/events/${first.body.event.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Updated summer sounds' })
    const forbiddenAdd = await request(app)
      .post(`/api/events/${first.body.event.id}/add-seats`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ seats: 1 })

    expect(addSeats.body.event.seatsAvailable).toBe(6)
    expect(duplicateUpdate.status).toBe(409)
    expect(update.body.event.name).toBe('Updated summer sounds')
    expect(forbiddenAdd.status).toBe(403)
  })

  it('applies concurrent administrator seat additions without losing updates', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const event = await createEvent(adminToken, 2)

    const results = await Promise.all([
      request(app)
        .post(`/api/events/${event.body.event.id}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 4 }),
      request(app)
        .post(`/api/events/${event.body.event.id}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 7 }),
    ])

    expect(results.map((result) => result.status)).toEqual([200, 200])
    expect(
      (await pool.query('SELECT seats_available FROM events WHERE id = $1', [event.body.event.id])).rows[0]
        .seats_available,
    ).toBe(13)
  })

  it('lets administrators inspect all events, including sold-out and past events', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const userToken = await register()
    await createEvent(adminToken, 0, { eventCode: 'SOLD-001' })
    await createEvent(adminToken, 3, {
      eventCode: 'PAST-003',
      startsAt: new Date(Date.now() - 60_000).toISOString(),
    })

    const adminResult = await request(app)
      .get('/api/admin/events')
      .set('Authorization', `Bearer ${adminToken}`)
    const forbiddenResult = await request(app)
      .get('/api/admin/events')
      .set('Authorization', `Bearer ${userToken}`)

    expect(adminResult.status).toBe(200)
    expect(adminResult.body.events).toHaveLength(2)
    expect(adminResult.body.events.some((event: { eventCode: string }) => event.eventCode === 'SOLD-001')).toBe(true)
    expect(adminResult.body.events.some((event: { eventCode: string }) => event.eventCode === 'PAST-003')).toBe(true)
    expect(forbiddenResult.status).toBe(403)
  })

  it('rejects malformed resource IDs with a client error', async () => {
    const userToken = await register()
    const response = await request(app)
      .post('/api/events/not-a-uuid/book')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 })
    expect(response.status).toBe(400)
  })

  it('returns not found for valid IDs that do not identify an event', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const unknownId = '00000000-0000-4000-8000-000000000000'
    const response = await request(app)
      .post(`/api/events/${unknownId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 1 })
    expect(response.status).toBe(404)
  })
})

describe('booking and cancellation', () => {
  it('rejects invalid ticket counts without reducing available seats', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const userToken = await register()
    const created = await createEvent(adminToken, 4)
    const eventId = created.body.event.id as string

    for (const tickets of [0, -1, 1.5, 5]) {
      const response = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets })
      expect(response.status).toBe(400)
    }

    const event = await pool.query('SELECT seats_available FROM events WHERE id = $1', [eventId])
    expect(event.rows[0].seats_available).toBe(4)
  })

  it('records price at purchase and restores seats once on cancellation', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const userToken = await register()
    const created = await createEvent(adminToken, 3)
    const eventId = created.body.event.id as string
    const bookingResponse = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 2 })
    const bookingId = bookingResponse.body.booking.id as string

    expect(bookingResponse.status).toBe(201)
    expect(bookingResponse.body.booking.totalPrice).toBe('50.00')
    expect(bookingResponse.body.booking.bookedAt).toBeTruthy()
    expect((await pool.query('SELECT seats_available FROM events WHERE id = $1', [eventId])).rows[0].seats_available).toBe(1)

    expect((await request(app).post(`/api/bookings/${bookingId}/cancel`).set('Authorization', `Bearer ${userToken}`)).status).toBe(200)
    expect((await pool.query('SELECT seats_available FROM events WHERE id = $1', [eventId])).rows[0].seats_available).toBe(3)
    expect((await request(app).post(`/api/bookings/${bookingId}/cancel`).set('Authorization', `Bearer ${userToken}`)).status).toBe(400)
    expect((await pool.query("SELECT status FROM bookings WHERE id = $1", [bookingId])).rows[0].status).toBe('cancelled')
  })

  it('returns only the current user’s booking history and prevents deletion with booking history', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const firstUserToken = await register()
    const otherUser = await request(app)
      .post('/api/auth/register')
      .send({ email: 'history@example.test', password: 'history-password-123' })
    const event = await createEvent(adminToken, 2)
    await request(app)
      .post(`/api/events/${event.body.event.id}/book`)
      .set('Authorization', `Bearer ${firstUserToken}`)
      .send({ tickets: 1 })

    const mine = await request(app).get('/api/bookings/me').set('Authorization', `Bearer ${firstUserToken}`)
    const theirs = await request(app).get('/api/bookings/me').set('Authorization', `Bearer ${otherUser.body.token}`)
    const deletion = await request(app)
      .delete(`/api/events/${event.body.event.id}`)
      .set('Authorization', `Bearer ${adminToken}`)

    expect(mine.body.bookings).toHaveLength(1)
    expect(theirs.body.bookings).toHaveLength(0)
    expect(deletion.status).toBe(409)
  })

  it('deletes an event with no bookings and reports missing bookings clearly', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const userToken = await register()
    const event = await createEvent(adminToken, 2)
    const deleted = await request(app)
      .delete(`/api/events/${event.body.event.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
    const cancelMissing = await request(app)
      .post('/api/bookings/00000000-0000-4000-8000-000000000000/cancel')
      .set('Authorization', `Bearer ${userToken}`)

    expect(deleted.status).toBe(204)
    expect(cancelMissing.status).toBe(404)
  })

  it('prevents another user from cancelling someone else’s booking', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const firstUserToken = await register()
    const event = await createEvent(adminToken, 2)
    const booked = await request(app)
      .post(`/api/events/${event.body.event.id}/book`)
      .set('Authorization', `Bearer ${firstUserToken}`)
      .send({ tickets: 1 })

    const other = await request(app)
      .post('/api/auth/register')
      .send({ email: 'other@example.test', password: 'another-password-123' })
    const response = await request(app)
      .post(`/api/bookings/${booked.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${other.body.token}`)

    expect(response.status).toBe(403)
  })

  it('prevents cancellation after an event starts and preserves the booking and seat count', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const userToken = await register()
    const event = await createEvent(adminToken, 2)
    const booking = await request(app)
      .post(`/api/events/${event.body.event.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 })
    await request(app)
      .put(`/api/events/${event.body.event.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ startsAt: new Date(Date.now() - 60_000).toISOString() })

    const response = await request(app)
      .post(`/api/bookings/${booking.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${userToken}`)

    expect(response.status).toBe(400)
    expect((await pool.query('SELECT seats_available FROM events WHERE id = $1', [event.body.event.id])).rows[0].seats_available).toBe(1)
    expect((await pool.query('SELECT status FROM bookings WHERE id = $1', [booking.body.booking.id])).rows[0].status).toBe('confirmed')
  })

  it('serializes competing purchases so available seats cannot be oversold', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const userOne = await register()
    const userTwoResponse = await request(app)
      .post('/api/auth/register')
      .send({ email: 'second@example.test', password: 'another-password-456' })
    const event = await createEvent(adminToken, 1)
    const eventId = event.body.event.id as string

    const results = await Promise.all([
      request(app).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${userOne}`).send({ tickets: 1 }),
      request(app).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${userTwoResponse.body.token}`).send({ tickets: 1 }),
    ])

    expect(results.map((result) => result.status).sort()).toEqual([201, 400])
    expect((await pool.query('SELECT seats_available FROM events WHERE id = $1', [eventId])).rows[0].seats_available).toBe(0)
    expect((await pool.query("SELECT count(*)::int AS count FROM bookings WHERE status = 'confirmed'")).rows[0].count).toBe(1)
  })

  it('does not allow bookings for events that have started', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const userToken = await register()
    const event = await createEvent(adminToken, 2, {
      eventCode: 'PAST-001',
      startsAt: new Date(Date.now() - 60_000).toISOString(),
    })
    const response = await request(app)
      .post(`/api/events/${event.body.event.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 })

    expect(response.status).toBe(400)
    expect((await pool.query('SELECT seats_available FROM events WHERE id = $1', [event.body.event.id])).rows[0].seats_available).toBe(2)
  })

  it('filters upcoming events by name, venue, category, dates, and price', async () => {
    const adminToken = await login(adminEmail, adminPassword)
    const userToken = await register()
    await createEvent(adminToken, 10)

    const response = await request(app)
      .get('/api/events/search?name=Summer&venue=Harbour&category=concert&minPrice=20&maxPrice=30')
      .set('Authorization', `Bearer ${userToken}`)

    expect(response.status).toBe(200)
    expect(response.body.events).toHaveLength(1)
    expect(response.body.events[0].eventCode).toBe('GIG-001')
  })
})
