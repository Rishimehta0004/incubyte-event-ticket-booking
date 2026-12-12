import { z } from 'zod'

const nonEmpty = z.string().trim().min(1)
const isoDate = z.string().datetime({ offset: true }).transform((value) => new Date(value))

export const credentialsSchema = z.object({
  email: z.email().transform((value) => value.trim().toLowerCase()),
  password: z.string().min(10, 'Password must be at least 10 characters.').max(128),
})

export const eventSchema = z.object({
  eventCode: nonEmpty.max(32),
  name: nonEmpty.max(120),
  venue: nonEmpty.max(120),
  category: nonEmpty.max(40),
  startsAt: isoDate,
  ticketPrice: z.number().finite().min(0).max(10000000),
  seatsAvailable: z.number().int().min(0).max(1000000),
})

export const eventUpdateSchema = eventSchema
  .omit({ seatsAvailable: true })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one event field is required.')

export const ticketsSchema = z.object({
  tickets: z.number().int().min(1).max(100000),
})

export const addSeatsSchema = z.object({
  seats: z.number().int().min(1).max(1000000),
})
