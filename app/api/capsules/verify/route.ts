import { createHash } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { mimoCapsules } from '@/lib/db-schema'
import { isSameOrigin, isUuid } from '@/lib/capsule-email'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  let body: { id?: unknown; token?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid link.' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid link.' }, { status: 400 })
  }

  if (!isUuid(body.id) || typeof body.token !== 'string' || !/^[a-f0-9]{48}$/i.test(body.token)) {
    return NextResponse.json({ error: 'Invalid link.' }, { status: 400 })
  }

  const verifyHash = createHash('sha256').update(body.token).digest('hex')
  const updated = await db.update(mimoCapsules)
    .set({ verified: true, status: 'scheduled' })
    .where(and(
      eq(mimoCapsules.id, body.id),
      eq(mimoCapsules.verifyHash, verifyHash),
      eq(mimoCapsules.status, 'pending_verification'),
    ))
    .returning({ id: mimoCapsules.id })

  if (!updated.length) return NextResponse.json({ error: 'This confirmation link is invalid or has already been used.' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
