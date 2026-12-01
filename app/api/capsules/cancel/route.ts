import { createHash } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { mimoCapsules } from '@/lib/db-schema'
import { isSameOrigin, isUuid } from '@/lib/capsule-email'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  let body: { id?: unknown; manageToken?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }

  if (!isUuid(body.id) || typeof body.manageToken !== 'string' || !/^[a-f0-9]{48}$/i.test(body.manageToken)) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }

  const manageHash = createHash('sha256').update(body.manageToken).digest('hex')
  const cancelled = await db.update(mimoCapsules)
    .set({ status: 'cancelled', image: null, lockedAt: null })
    .where(and(
      eq(mimoCapsules.id, body.id),
      eq(mimoCapsules.manageHash, manageHash),
      inArray(mimoCapsules.status, ['pending_verification', 'scheduled']),
    ))
    .returning({ id: mimoCapsules.id })

  if (!cancelled.length) return NextResponse.json({ error: 'Capsule not found or already sent.' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
