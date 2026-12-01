import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './db-schema'

const globalForPool = globalThis as typeof globalThis & { mimoPool?: Pool }

function createPool() {
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL
  if (!connectionString) throw new Error('DATABASE_URL is not configured')

  return new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  })
}

const pool = globalForPool.mimoPool ?? createPool()
if (process.env.NODE_ENV !== 'production') globalForPool.mimoPool = pool

export const db = drizzle(pool, { schema })
