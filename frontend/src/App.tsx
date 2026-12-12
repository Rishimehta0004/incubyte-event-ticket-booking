import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { api, type Booking, type Event, type User } from './api'
import './App.css'

type View = 'discover' | 'bookings' | 'admin'
type AuthState = { token: string; user: User }
type Filters = {
  name: string
  venue: string
  category: string
  from: string
  to: string
  minPrice: string
  maxPrice: string
}

const emptyFilters: Filters = {
  name: '',
  venue: '',
  category: '',
  from: '',
  to: '',
  minPrice: '',
  maxPrice: '',
}

const categoryColors: Record<string, string> = {
  concert: 'coral',
  conference: 'blue',
  sports: 'green',
  theatre: 'violet',
}

function readAuth(): AuthState | null {
  const token = sessionStorage.getItem('event-booking-token')
  const user = sessionStorage.getItem('event-booking-user')
  if (!token || !user) return null
  try {
    return { token, user: JSON.parse(user) as User }
  } catch {
    sessionStorage.removeItem('event-booking-token')
    sessionStorage.removeItem('event-booking-user')
    return null
  }
}

function App() {
  const [auth, setAuth] = useState<AuthState | null>(readAuth)
  const [view, setView] = useState<View>('discover')
  const [events, setEvents] = useState<Event[]>([])
  const [adminEvents, setAdminEvents] = useState<Event[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const loadEvents = useCallback(async (activeAuth: AuthState, activeFilters = emptyFilters) => {
    const params = new URLSearchParams()
    Object.entries(activeFilters).forEach(([key, value]) => {
      if (value) params.set(key, key === 'from' || key === 'to' ? new Date(value).toISOString() : value)
    })
    const suffix = params.size ? `/search?${params.toString()}` : ''
    const result = await api<{ events: Event[] }>(`/api/events${suffix}`, activeAuth.token)
    setEvents(result.events)
  }, [])

  const loadBookings = useCallback(async (activeAuth: AuthState) => {
    const result = await api<{ bookings: Booking[] }>('/api/bookings/me', activeAuth.token)
    setBookings(result.bookings)
  }, [])
  const loadAdminEvents = useCallback(async (activeAuth: AuthState) => {
    const result = await api<{ events: Event[] }>('/api/admin/events', activeAuth.token)
    setAdminEvents(result.events)
  }, [])
  const reportLoadError = useCallback((cause: Error) => setError(cause.message), [])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  // oxlint-disable react/set-state-in-effect -- async request results must be shown to the user
  useEffect(() => {
    if (!auth) return
    const load =
      view === 'bookings'
        ? loadBookings(auth)
        : view === 'admin' && auth.user.role === 'admin'
          ? loadAdminEvents(auth)
          : loadEvents(auth, filters)
    void load.catch(reportLoadError)
  }, [auth, filters, loadAdminEvents, loadBookings, loadEvents, reportLoadError, view])
  // oxlint-enable react/set-state-in-effect

  function showMessage(message: string) {
    setError('')
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3500)
  }

  function signOut() {
    sessionStorage.removeItem('event-booking-token')
    sessionStorage.removeItem('event-booking-user')
    setAuth(null)
    setEvents([])
    setAdminEvents([])
    setBookings([])
    setView('discover')
  }

  if (!auth) {
    return (
      <AuthScreen
        onAuthenticated={(next) => {
          sessionStorage.setItem('event-booking-token', next.token)
          sessionStorage.setItem('event-booking-user', JSON.stringify(next.user))
          setAuth(next)
        }}
      />
    )
  }
  const authenticated = auth

  async function searchEvents(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      await loadEvents(authenticated, filters)
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setLoading(false)
    }
  }

  async function bookTickets(tickets: number) {
    if (!selectedEvent) return
    try {
      await api(`/api/events/${selectedEvent.id}/book`, authenticated.token, {
        method: 'POST',
        body: JSON.stringify({ tickets }),
      })
      setSelectedEvent(null)
      showMessage(`You're going! ${tickets} ${tickets === 1 ? 'ticket is' : 'tickets are'} confirmed.`)
      await Promise.all([loadEvents(authenticated, filters), loadBookings(authenticated)])
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  async function cancelBooking(booking: Booking) {
    try {
      await api(`/api/bookings/${booking.id}/cancel`, authenticated.token, { method: 'POST' })
      showMessage('Booking cancelled. Your seats have been returned.')
      await Promise.all([loadBookings(authenticated), loadEvents(authenticated, filters)])
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  return (
    <div className="app-shell min-h-screen">
      <header className="topbar">
        <a className="brand" href="#" onClick={() => setView('discover')} aria-label="Gather home">
          <span className="brand-mark">g.</span>
          <span>gather<span className="brand-period">.</span></span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <button className={view === 'discover' ? 'nav-link active' : 'nav-link'} onClick={() => setView('discover')}>Discover</button>
          <button className={view === 'bookings' ? 'nav-link active' : 'nav-link'} onClick={() => setView('bookings')}>My tickets</button>
          {authenticated.user.role === 'admin' && (
            <button className={view === 'admin' ? 'nav-link active' : 'nav-link'} onClick={() => setView('admin')}>Event studio</button>
          )}
        </nav>
        <div className="account">
          <span className="account-dot">{authenticated.user.email.slice(0, 1).toUpperCase()}</span>
          <span className="account-email">{authenticated.user.email}</span>
          <button className="sign-out" onClick={signOut}>Sign out</button>
        </div>
      </header>

      <main>
        {view === 'discover' && (
          <>
            <section className="hero">
              <div className="hero-copy">
                <p className="eyebrow"><span className="eyebrow-line" /> YOUR CITY, YOUR MOMENT</p>
                <h1>Make room<br />for <br className="mobile-break" /><em>something</em><br />unforgettable.</h1>
                <p className="hero-description">Good things happen when we get together. Find your next favorite night out.</p>
                <a className="hero-scroll" href="#events"><span className="scroll-arrow">↓</span> Explore what's on</a>
              </div>
              <div className="hero-art" aria-label="Illustration of a live event crowd">
                <div className="art-sun" />
                <div className="art-circle art-circle-one" />
                <div className="art-circle art-circle-two" />
                <span className="art-star star-one">✳</span>
                <span className="art-star star-two">✦</span>
                <div className="art-caption"><span>LIVE A LITTLE</span><strong>Find your<br />kind of fun.</strong></div>
                <div className="art-ticket">✳ &nbsp; MAKE MEMORIES &nbsp; ✳</div>
              </div>
            </section>

            <section className="discover-section" id="events">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">THE GOOD STUFF</p>
                  <h2>Find your next <em>thing.</em></h2>
                </div>
                <span className="event-count">{events.length.toString().padStart(2, '0')} EVENTS TO EXPLORE</span>
              </div>
              <form className="filter-bar" onSubmit={searchEvents}>
                <label className="filter-field search-field">
                  <span>SEARCH EVENTS</span>
                  <input value={filters.name} onChange={(e) => setFilters({ ...filters, name: e.target.value })} placeholder="Artist, event, or keyword" />
                </label>
                <label className="filter-field">
                  <span>WHERE</span>
                  <input value={filters.venue} onChange={(e) => setFilters({ ...filters, venue: e.target.value })} placeholder="City or venue" />
                </label>
                <label className="filter-field category-field">
                  <span>VIBE</span>
                  <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
                    <option value="">All events</option>
                    <option value="concert">Concerts</option>
                    <option value="conference">Conferences</option>
                    <option value="sports">Sports</option>
                    <option value="theatre">Theatre</option>
                  </select>
                </label>
                <button className="search-button" type="submit" disabled={loading}><span>⌕</span> Search</button>
                <details className="more-filters">
                  <summary>More filters</summary>
                  <div className="more-filter-fields">
                    <label>From<input type="datetime-local" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} /></label>
                    <label>To<input type="datetime-local" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} /></label>
                    <label>Min price<input type="number" min="0" value={filters.minPrice} onChange={(e) => setFilters({ ...filters, minPrice: e.target.value })} placeholder="$0" /></label>
                    <label>Max price<input type="number" min="0" value={filters.maxPrice} onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })} placeholder="No limit" /></label>
                  </div>
                </details>
              </form>

              {error && <p className="alert error-alert" role="alert">{error}</p>}
              {notice && <p className="alert success-alert" role="status">{notice}</p>}
              {loading ? <div className="loading-state">Finding the good stuff<span>...</span></div> : (
                <div className="event-grid">
                  {events.map((event, index) => (
                    <EventCard key={event.id} event={event} index={index} now={now} onBook={() => setSelectedEvent(event)} />
                  ))}
                  {events.length === 0 && (
                    <div className="empty-state text-center">
                      <span className="empty-icon">✳</span>
                      <h3>No plans found. Yet.</h3>
                      <p>Try a different search. Your next great night is out there.</p>
                    </div>
                  )}
                </div>
              )}
            </section>
          </>
        )}

        {view === 'bookings' && (
          <section className="page-section">
            <div className="section-heading">
              <div><p className="eyebrow">YOUR PLANS</p><h2>Good times, <em>booked.</em></h2></div>
              <span className="event-count">{bookings.length.toString().padStart(2, '0')} BOOKINGS</span>
            </div>
            {error && <p className="alert error-alert" role="alert">{error}</p>}
            {notice && <p className="alert success-alert" role="status">{notice}</p>}
            <div className="booking-list">
              {bookings.map((booking) => (
                <BookingRow key={booking.id} booking={booking} now={now} onCancel={() => cancelBooking(booking)} />
              ))}
              {bookings.length === 0 && <div className="empty-state"><span className="empty-icon">↗</span><h3>Your next story starts here.</h3><p>You haven't booked anything yet. Go find something wonderful.</p><button className="text-button" onClick={() => setView('discover')}>Explore events →</button></div>}
            </div>
          </section>
        )}

        {view === 'admin' && authenticated.user.role === 'admin' && (
          <AdminStudio
            token={authenticated.token}
            events={adminEvents}
            now={now}
            error={error}
            notice={notice}
            onChange={async (message) => {
              showMessage(message)
              await Promise.all([loadAdminEvents(authenticated), loadEvents(authenticated, filters)])
            }}
            onError={(message) => setError(message)}
          />
        )}
      </main>
      <footer className="footer"><span>gather<span className="brand-period">.</span></span><span>Made for moments worth remembering.</span><span>© 2026 Gather</span></footer>

      {selectedEvent && <BookingModal event={selectedEvent} onClose={() => setSelectedEvent(null)} onBook={bookTickets} />}
    </div>
  )
}

function AuthScreen({ onAuthenticated }: { onAuthenticated: (auth: AuthState) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await api<AuthState>(`/api/auth/${mode === 'login' ? 'login' : 'register'}`, undefined, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      onAuthenticated(result)
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-promo">
        <a className="brand brand-light" href="#"><span className="brand-mark">g.</span><span>gather<span className="brand-period">.</span></span></a>
        <div className="auth-promo-copy"><p className="eyebrow">LIFE IS BETTER OUT THERE</p><h1>Go where<br />the <em>feeling</em> is.</h1><p>From front-row singalongs to little-known local gems, your next story is just around the corner.</p></div>
        <div className="promo-note"><span>01 — 04</span><span>Make a night of it.</span></div>
        <div className="promo-orbit orbit-a" /><div className="promo-orbit orbit-b" /><div className="promo-orbit orbit-c" />
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <p className="eyebrow">{mode === 'login' ? 'WELCOME BACK' : 'YOUR NEXT CHAPTER'}</p>
          <h2>{mode === 'login' ? 'Come on in.' : 'Let’s get you out.'}</h2>
          <p className="auth-subtitle">{mode === 'login' ? 'Pick up right where the fun starts.' : 'Create an account and find your people.'}</p>
          {error && <p className="alert error-alert" role="alert">{error}</p>}
          <form onSubmit={submit} className="auth-form">
            <label>Email address<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
            <label>Password<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={10} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 10 characters" /></label>
            <button className="search-button auth-submit" type="submit" disabled={busy}>{busy ? 'One moment…' : mode === 'login' ? 'Sign in' : 'Create account'} <span>↗</span></button>
          </form>
          <p className="auth-switch">{mode === 'login' ? 'New around here?' : 'Already part of the gang?'} <button onClick={() => { setError(''); setMode(mode === 'login' ? 'register' : 'login') }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</button></p>
          <p className="auth-footnote">By continuing, you agree to spend less time scrolling and more time living.</p>
        </div>
      </section>
    </main>
  )
}

function EventCard({ event, index, now, onBook }: { event: Event; index: number; now: number; onBook: () => void }) {
  const startsAt = new Date(event.startsAt)
  const color = categoryColors[event.category.toLowerCase()] ?? ['coral', 'blue', 'green', 'violet'][index % 4]
  const status = eventStatus(event, now)
  const unavailable = status !== 'On sale'
  return (
    <article className="event-card">
      <div className={`event-art ${color}`}>
        <span className="event-art-label">{event.category.toUpperCase()}</span>
        <span className="event-art-number">{String(index + 1).padStart(2, '0')}</span>
        {status !== 'On sale' && <span className={`event-status ${status === 'Sold out' ? 'status-sold-out' : 'status-ended'}`}>{status}</span>}
        <span className="event-art-shape">✳</span>
        <span className="event-art-name">{event.name.split(' ').slice(0, 2).join(' ')}</span>
        <span className="event-art-date">{startsAt.toLocaleDateString('en-US', { month: 'short', day: '2-digit' })}</span>
      </div>
      <div className="event-details">
        <div className="event-meta"><span>{startsAt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span><span className="meta-dot">·</span><span>{startsAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span></div>
        <h3>{event.name}</h3>
        <p className="event-venue"><span>⌖</span> {event.venue}</p>
        <div className="event-bottom"><span className="event-price">{formatPrice(event.ticketPrice)} <small>/ ticket</small></span><button className="book-button" disabled={unavailable} onClick={onBook}>{unavailable ? status : 'Get tickets'} <span>↗</span></button></div>
        <p className="seats-note">{event.seatsAvailable} {event.seatsAvailable === 1 ? 'seat' : 'seats'} left · {event.eventCode}</p>
      </div>
    </article>
  )
}

function BookingRow({ booking, now, onCancel }: { booking: Booking; now: number; onCancel: () => void }) {
  const startsAt = new Date(booking.startsAt)
  const canCancel = booking.status === 'confirmed' && startsAt.getTime() > now
  return (
    <article className={`booking-row ${booking.status === 'cancelled' ? 'booking-cancelled' : ''}`}>
      <div className="booking-date"><strong>{startsAt.toLocaleDateString('en-US', { day: '2-digit' })}</strong><span>{startsAt.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}</span></div>
      <div className="booking-main"><p className="eyebrow">{booking.eventCode} · {booking.status.toUpperCase()}</p><h3>{booking.eventName}</h3><p>{booking.venue} · {startsAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</p><p className="booked-at">Booked {new Date(booking.bookedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</p></div>
      <div className="booking-info"><strong>{booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}</strong><span>{formatPrice(booking.totalPrice)} total</span></div>
      {canCancel && <button className="cancel-button" onClick={onCancel}>Cancel booking</button>}
    </article>
  )
}

function BookingModal({ event, onClose, onBook }: { event: Event; onClose: () => void; onBook: (tickets: number) => void }) {
  const [tickets, setTickets] = useState(1)
  const [busy, setBusy] = useState(false)
  const total = Number(event.ticketPrice) * tickets
  const validationMessage =
    tickets < 1
      ? 'Select at least 1 ticket.'
      : tickets > event.seatsAvailable
        ? `Only ${event.seatsAvailable} ${event.seatsAvailable === 1 ? 'seat is' : 'seats are'} available.`
        : !Number.isInteger(tickets)
          ? 'Ticket quantity must be a whole number.'
          : ''
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <section className="booking-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button className="modal-close" onClick={onClose} aria-label="Close">×</button>
        <p className="eyebrow">MAKE IT A NIGHT</p><h2 id="modal-title">{event.name}</h2><p className="modal-venue">{event.venue} · {new Date(event.startsAt).toLocaleString()}</p>
        <label className="ticket-quantity">Tickets <input type="number" min={1} max={event.seatsAvailable} value={tickets} onChange={(e) => setTickets(Number(e.target.value))} /></label>
        {validationMessage && <p className="ticket-validation" role="status">{validationMessage}</p>}
        <div className="modal-total"><span>Total</span><strong>{formatPrice(total)}</strong></div>
        <button className="search-button modal-confirm" disabled={busy || tickets < 1 || tickets > event.seatsAvailable || !Number.isInteger(tickets)} onClick={async () => { setBusy(true); await onBook(tickets); setBusy(false) }}>{busy ? 'Confirming…' : 'Confirm tickets'} <span>↗</span></button>
        <p className="modal-safe">Secure checkout · Cancel before the event starts</p>
      </section>
    </div>
  )
}

function AdminStudio({ token, events, now, error, notice, onChange, onError }: { token: string; events: Event[]; now: number; error: string; notice: string; onChange: (message: string) => Promise<void>; onError: (message: string) => void }) {
  const [editing, setEditing] = useState<Event | null>(null)
  const [seatsEvent, setSeatsEvent] = useState('')
  const [seatCount, setSeatCount] = useState('10')
  const initialForm = useMemo(() => emptyEventForm(), [])
  const [form, setForm] = useState(initialForm)

  function editEvent(event: Event) {
    setEditing(event)
    setForm({
      eventCode: event.eventCode,
      name: event.name,
      venue: event.venue,
      category: event.category,
      startsAt: new Date(event.startsAt).toISOString().slice(0, 16),
      ticketPrice: String(event.ticketPrice),
      seatsAvailable: String(event.seatsAvailable),
    })
  }

  async function submitEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const body = {
      eventCode: form.eventCode,
      name: form.name,
      venue: form.venue,
      category: form.category,
      startsAt: new Date(form.startsAt).toISOString(),
      ticketPrice: Number(form.ticketPrice),
      ...(!editing && { seatsAvailable: Number(form.seatsAvailable) }),
    }
    try {
      await api(`/api/events${editing ? `/${editing.id}` : ''}`, token, { method: editing ? 'PUT' : 'POST', body: JSON.stringify(body) })
      setEditing(null)
      setForm(emptyEventForm())
      await onChange(editing ? 'Event updated.' : 'New event is live.')
    } catch (cause) {
      onError((cause as Error).message)
    }
  }

  async function addSeats(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      await api(`/api/events/${seatsEvent}/add-seats`, token, { method: 'POST', body: JSON.stringify({ seats: Number(seatCount) }) })
      await onChange('Seats added successfully.')
    } catch (cause) {
      onError((cause as Error).message)
    }
  }

  async function deleteEvent(event: Event) {
    if (!window.confirm(`Delete "${event.name}"? Events with booking history cannot be deleted.`)) return
    try {
      await api(`/api/events/${event.id}`, token, { method: 'DELETE' })
      await onChange('Event deleted.')
    } catch (cause) {
      onError((cause as Error).message)
    }
  }

  return (
    <section className="page-section admin-page">
      <div className="section-heading"><div><p className="eyebrow">THE CONTROL ROOM</p><h2>Make something <em>happen.</em></h2></div><span className="event-count">EVENT STUDIO</span></div>
      {error && <p className="alert error-alert" role="alert">{error}</p>}
      {notice && <p className="alert success-alert" role="status">{notice}</p>}
      <div className="admin-grid">
        <form className="admin-card admin-form" onSubmit={submitEvent}>
          <p className="eyebrow">{editing ? 'EDITING EVENT' : 'CREATE SOMETHING NEW'}</p><h3>{editing ? 'Update the details.' : 'Put it on the calendar.'}</h3>
          <label>Event code<input required maxLength={32} value={form.eventCode} onChange={(e) => setForm({ ...form, eventCode: e.target.value })} /></label>
          <label>Event name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <div className="admin-form-row"><label>Venue<input required value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} /></label><label>Category<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}><option>concert</option><option>conference</option><option>sports</option><option>theatre</option></select></label></div>
          <div className="admin-form-row"><label>Date & time<input type="datetime-local" required value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></label><label>Price<input type="number" min="0" step="0.01" required value={form.ticketPrice} onChange={(e) => setForm({ ...form, ticketPrice: e.target.value })} /></label></div>
          {!editing && <label>Starting seats<input type="number" min="0" required value={form.seatsAvailable} onChange={(e) => setForm({ ...form, seatsAvailable: e.target.value })} /></label>}
          <div className="admin-actions"><button className="search-button" type="submit">{editing ? 'Save changes' : 'Publish event'} <span>↗</span></button>{editing && <button className="cancel-button" type="button" onClick={() => { setEditing(null); setForm(emptyEventForm()) }}>Stop editing</button>}</div>
        </form>
        <div className="admin-side">
          <form className="admin-card seats-form" onSubmit={addSeats}>
            <p className="eyebrow">A LITTLE MORE ROOM</p><h3>Add seats to an event.</h3>
            <label>Choose event<select required value={seatsEvent} onChange={(e) => setSeatsEvent(e.target.value)}><option value="">Select an event</option>{events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}</select></label>
            <label>Seats to add<input type="number" min="1" required value={seatCount} onChange={(e) => setSeatCount(e.target.value)} /></label>
            <button className="search-button" type="submit" disabled={!seatsEvent}>Add seats <span>↗</span></button>
          </form>
          <div className="admin-card inventory-card"><p className="eyebrow">EVENT INVENTORY</p><h3>{events.length} {events.length === 1 ? 'event' : 'events'}</h3>{events.map((event) => <div className="inventory-row" key={event.id}><div><strong>{event.name}</strong><span>{event.seatsAvailable} seats · {formatPrice(event.ticketPrice)}</span><span className={`inventory-status ${eventStatus(event, now) === 'On sale' ? '' : 'inventory-status-muted'}`}>{eventStatus(event, now)} · {new Date(event.startsAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span></div><div className="inventory-actions"><button onClick={() => editEvent(event)}>Edit</button><button onClick={() => deleteEvent(event)} aria-label={`Delete ${event.name}`}>×</button></div></div>)}</div>
        </div>
      </div>
    </section>
  )
}

function emptyEventForm() {
  return { eventCode: '', name: '', venue: '', category: 'concert', startsAt: '', ticketPrice: '25', seatsAvailable: '50' }
}

function formatPrice(value: string | number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(Number(value))
}

function eventStatus(event: Event, now: number): 'On sale' | 'Sold out' | 'Event ended' {
  if (new Date(event.startsAt).getTime() <= now) return 'Event ended'
  if (event.seatsAvailable < 1) return 'Sold out'
  return 'On sale'
}

export default App
