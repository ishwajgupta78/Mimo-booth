import { and, asc, eq, lte, lt, or, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { mimoCapsules } from '@/lib/db-schema'
import { escapeHtml, sendEmail } from '@/lib/capsule-email'

export const runtime = 'nodejs'
export const maxDuration = 60

const staleLockMs = 5 * 60_000
const maximumAttempts = 5

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return NextResponse.json({ error: 'Scheduled delivery is not configured.' }, { status: 503 })
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }

  const now = new Date()
  const staleBefore = new Date(now.getTime() - staleLockMs)
  const dueCapsules = await db.select()
    .from(mimoCapsules)
    .where(or(
      and(eq(mimoCapsules.status, 'scheduled'), eq(mimoCapsules.verified, true), lte(mimoCapsules.dueAt, now)),
      and(eq(mimoCapsules.status, 'sending'), lte(mimoCapsules.dueAt, now), lt(mimoCapsules.lockedAt, staleBefore)),
    ))
    .orderBy(asc(mimoCapsules.dueAt))
    .limit(10)

  let sent = 0
  let retried = 0
  let failed = 0

  for (const candidate of dueCapsules) {
    const claimable = or(
      and(eq(mimoCapsules.status, 'scheduled'), eq(mimoCapsules.verified, true), lte(mimoCapsules.dueAt, now)),
      and(eq(mimoCapsules.status, 'sending'), lte(mimoCapsules.dueAt, now), lt(mimoCapsules.lockedAt, staleBefore)),
    )
    const [capsule] = await db.update(mimoCapsules)
      .set({
        status: 'sending',
        attempts: sql`${mimoCapsules.attempts} + 1`,
        lockedAt: now,
      })
      .where(and(eq(mimoCapsules.id, candidate.id), claimable))
      .returning()

    if (!capsule) continue

    try {
      const attachments = capsule.image
        ? [{
            filename: `mimo-memory.${capsule.mime === 'image/jpeg' ? 'jpg' : capsule.mime === 'image/webp' ? 'webp' : 'png'}`,
            content: capsule.image.toString('base64'),
          }]
        : []
      await sendEmail(
        capsule.recipient,
        'Your MIMO memory has arrived',
        `<div style="font-family:Arial,sans-serif;color:#6d3545"><h1>A little memory from your past self</h1><h2>${escapeHtml(capsule.title)}</h2><p style="white-space:pre-wrap">${escapeHtml(capsule.message)}</p><p>mini moments, kept forever. — MIMO</p></div>`,
        attachments,
        `capsule-delivery/${capsule.id}`,
      )
      await db.update(mimoCapsules)
        .set({ status: 'sent', sentAt: new Date(), image: null, lastError: null, lockedAt: null })
        .where(eq(mimoCapsules.id, capsule.id))
      sent += 1
    } catch {
      const isFinalAttempt = capsule.attempts >= maximumAttempts
      await db.update(mimoCapsules)
        .set({
          status: isFinalAttempt ? 'failed' : 'scheduled',
          dueAt: isFinalAttempt ? capsule.dueAt : new Date(Date.now() + 10 * 60_000),
          lastError: 'Delivery failed.',
          lockedAt: null,
        })
        .where(eq(mimoCapsules.id, capsule.id))
      if (isFinalAttempt) failed += 1
      else retried += 1
    }
  }

  return NextResponse.json({ ok: true, processed: sent + retried + failed, sent, retried, failed })
}
