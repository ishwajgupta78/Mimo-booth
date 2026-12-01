type EmailAttachment = {
  filename: string
  content: string
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)
}

function getSender() {
  const explicitSender = process.env.MIMO_FROM_EMAIL || process.env.RESEND_FROM_EMAIL
  if (explicitSender) return explicitSender

  const domain = process.env.RESEND_EMAIL_DOMAIN?.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '')
  if (!domain || !/^[a-z0-9.-]+$/i.test(domain)) {
    throw new Error('Resend email domain is not configured')
  }

  return `MIMO Time Capsule <hello@${domain}>`
}

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  attachments: EmailAttachment[] = [],
  idempotencyKey?: string,
) {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) throw new Error('Resend is not configured')

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify({ from: getSender(), to: [to], subject, html, attachments }),
  })

  if (!response.ok) throw new Error(`Resend rejected the message (${response.status})`)
}

export function isSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  return !origin || origin === new URL(request.url).origin
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

