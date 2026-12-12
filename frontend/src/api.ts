export interface User {
  id: string
  email: string
  role: 'user' | 'admin'
}

export interface Event {
  id: string
  eventCode: string
  name: string
  venue: string
  category: string
  startsAt: string
  ticketPrice: string | number
  seatsAvailable: number
}

export interface Booking {
  id: string
  eventId: string
  eventCode: string
  eventName: string
  venue: string
  category: string
  startsAt: string
  tickets: number
  totalPrice: string | number
  status: 'confirmed' | 'cancelled'
  bookedAt: string
}

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000'

export async function api<T>(
  path: string,
  token?: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const response = await fetch(`${API_URL}${path}`, { ...options, headers })
  if (response.status === 204) return undefined as T

  const result: unknown = await response.json()
  if (!response.ok) {
    const message =
      typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string'
        ? result.error
        : `Request failed (${response.status}).`
    throw new Error(message)
  }
  return result as T
}
