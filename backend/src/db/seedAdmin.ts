import bcrypt from 'bcryptjs'
import { pool } from './pool.js'

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
const password = process.env.ADMIN_PASSWORD

if (!email || !password || password.length < 12) {
  throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters) to seed an admin.')
}

try {
  const passwordHash = await bcrypt.hash(password, 12)
  await pool.query(
    `INSERT INTO users (email, password_hash, role)
     VALUES ($1, $2, 'admin')
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin'`,
    [email, passwordHash],
  )
  console.log(`Admin account ready for ${email}.`)
} finally {
  await pool.end()
}
