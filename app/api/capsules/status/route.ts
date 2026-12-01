import { createHash } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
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
  const [capsule] = await db.select({
    status: mimoCapsules.status,
    dueAt: mimoCapsules.dueAt,
    sentAt: mimoCapsules.sentAt,
  })
    .from(mimoCapsules)
    .where(and(eq(mimoCapsules.id, body.id), eq(mimoCapsules.manageHash, manageHash)))
    .limit(1)

  if (!capsule) return NextResponse.json({ error: 'Capsule not found.' }, { status: 404 })

  return NextResponse.json({
    status: capsule.status,
    due_at: capsule.dueAt.toISOString(),
    sent_at: capsule.sentAt?.toISOString() ?? null,
  })
}
