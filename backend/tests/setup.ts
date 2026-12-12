import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { resolveTestDatabaseUrl } from '../src/db/testDatabase.js'

dotenv.config({ path: process.env.ENV_FILE ?? '../.env' })
process.env.DATABASE_URL = resolveTestDatabaseUrl(
  process.env.DATABASE_URL,
  process.env.TEST_DATABASE_URL,
)
process.env.JWT_SECRET ??= 'assessment-test-secret-at-least-thirty-two-characters'

const { pool } = await import('../src/db/pool.js')
const schema = await readFile(fileURLToPath(new URL('../sql/schema.sql', import.meta.url)), 'utf8')
await pool.query(schema)
