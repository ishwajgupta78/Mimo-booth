import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { mimoCapsules } from '@/lib/db-schema'
import { escapeHtml, isSameOrigin, sendEmail } from '@/lib/capsule-email'

export const runtime = 'nodejs'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const maximumImageBytes = 2_500_000
const maximumRequestBytes = 4 * 1024 * 1024

function invalid(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return invalid('Request origin is not allowed.', 403)
  const contentLength = Number(request.headers.get('content-length') || 0)
  if (contentLength > maximumRequestBytes) return invalid('The upload is too large.', 413)

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return invalid('Invalid request body.')
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalid('Invalid request body.')

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  const message = typeof body.message === 'string' ? body.message.trim() : ''
  const dueAt = new Date(typeof body.dueAt === 'string' ? body.dueAt : '')
  const timezone = typeof body.timezone === 'string' ? body.timezone.trim() : ''

  if (!emailPattern.test(email) || email.length > 254) return invalid('Enter a valid email address.')
  if (!title || title.length > 90 || !message || message.length > 2000) {
    return invalid('Add a title and a message under 2,000 characters.')
  }
  if (!Number.isFinite(dueAt.getTime()) || dueAt.getTime() < Date.now() + 60_000 || dueAt.getTime() > Date.now() + 5 * 365 * 86_400_000) {
    return invalid('Choose a delivery time at least one minute from now and within five years.')
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone })
  } catch {
    return invalid('Choose a valid time zone.')
  }
  if (timezone.length > 80) return invalid('Choose a valid time zone.')

  let image: Buffer | null = null
  let mime: string | null = null
  if (body.imageData) {
    if (typeof body.imageData !== 'string') return invalid('Use a PNG, JPEG, or WebP image.')
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(body.imageData)
    if (!match) return invalid('Use a PNG, JPEG, or WebP image.')
    image = Buffer.from(match[2], 'base64')
    if (image.length > maximumImageBytes) return invalid('The image must be smaller than 2.5 MB.', 413)
    mime = match[1]
  }

  const id = randomUUID()
  const verifyToken = randomBytes(24).toString('hex')
  const manageToken = randomBytes(24).toString('hex')
  const verifyHash = createHash('sha256').update(verifyToken).digest('hex')
  const manageHash = createHash('sha256').update(manageToken).digest('hex')

  try {
    await db.insert(mimoCapsules).values({
      id,
      recipient: email,
      title,
      message,
      image,
      mime,
      dueAt,
      timezone,
      verifyHash,
      manageHash,
    })
  } catch {
    return invalid('Capsule service is temporarily unavailable. Please try again.', 503)
  }

  const verifyUrl = new URL('/time-capsule/verify.html', request.url)
  verifyUrl.searchParams.set('id', id)
  verifyUrl.searchParams.set('token', verifyToken)
  try {
    await sendEmail(
      email,
      'Confirm your MIMO Time Capsule',
      `<div style="font-family:Arial,sans-serif;color:#6d3545"><h2>A little memory, coming soon</h2><p>Confirm that you want this message delivered later.</p><p><a href="${verifyUrl.toString()}">Confirm my capsule</a></p></div>`,
      [],
      `capsule-confirmation/${id}`,
    )
  } catch {
    await db.update(mimoCapsules)
      .set({ status: 'failed', image: null, lastError: 'Confirmation email could not be sent.' })
      .where(eq(mimoCapsules.id, id))
      .catch(() => undefined)
    return invalid('We could not send the confirmation email. Check the email address and try again.', 502)
  }

  return NextResponse.json({ ok: true, id, manageToken }, { status: 201 })
}
