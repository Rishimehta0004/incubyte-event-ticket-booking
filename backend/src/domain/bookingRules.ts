export class BookingRuleError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BookingRuleError'
  }
}

export function assertTicketCount(tickets: number, seatsAvailable: number): void {
  if (!Number.isInteger(tickets) || tickets < 1) {
    throw new BookingRuleError('Tickets must be a whole number of at least 1.')
  }
  if (tickets > seatsAvailable) {
    throw new BookingRuleError('Requested tickets exceed the seats available.')
  }
}

export function assertEventCanBeBooked(startsAt: Date, now = new Date()): void {
  if (startsAt.getTime() <= now.getTime()) {
    throw new BookingRuleError('This event has already started and cannot be booked.')
  }
}

export function assertBookingCanBeCancelled(
  status: string,
  startsAt: Date,
  now = new Date(),
): void {
  if (status !== 'confirmed') {
    throw new BookingRuleError('This booking has already been cancelled.')
  }
  if (startsAt.getTime() <= now.getTime()) {
    throw new BookingRuleError('A booking can only be cancelled before the event starts.')
  }
}
