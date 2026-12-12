import type { NextFunction, Request, Response } from 'express'
import jwt, { type JwtPayload } from 'jsonwebtoken'
import { HttpError } from './errors.js'

export interface AuthUser {
  id: string
  role: 'user' | 'admin'
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser
    }
  }
}

export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters.')
  }
  return secret
}

export function issueToken(user: AuthUser): string {
  return jwt.sign({ role: user.role }, jwtSecret(), {
    subject: user.id,
    expiresIn: '2h',
    issuer: 'event-ticket-booking',
    audience: 'event-ticket-booking-client',
  })
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  try {
    const header = req.header('authorization')
    if (!header?.startsWith('Bearer ')) {
      throw new HttpError(401, 'Authentication is required.')
    }
    const decoded = jwt.verify(header.slice(7), jwtSecret(), {
      issuer: 'event-ticket-booking',
      audience: 'event-ticket-booking-client',
    })
    if (typeof decoded === 'string' || !decoded.sub || !isRole(decoded.role)) {
      throw new HttpError(401, 'Invalid authentication token.')
    }
    req.user = { id: decoded.sub, role: decoded.role }
    next()
  } catch (error) {
    if (error instanceof HttpError) {
      next(error)
      return
    }
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      next(new HttpError(401, 'Invalid or expired authentication token.'))
      return
    }
    next(error)
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.role !== 'admin') {
    next(new HttpError(403, 'Administrator access is required.'))
    return
  }
  next()
}

function isRole(value: JwtPayload['role']): value is AuthUser['role'] {
  return value === 'user' || value === 'admin'
}
