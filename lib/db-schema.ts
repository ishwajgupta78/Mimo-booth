import { customType, integer, pgTable, text, timestamp, uuid, boolean } from 'drizzle-orm/pg-core'

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
})

export const mimoCapsules = pgTable('mimo_capsules', {
  id: uuid('id').primaryKey(),
  recipient: text('recipient').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  image: bytea('image'),
  mime: text('mime'),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  timezone: text('timezone').notNull(),
  verified: boolean('verified').notNull().default(false),
  verifyHash: text('verify_hash').notNull(),
  manageHash: text('manage_hash').notNull(),
  status: text('status').notNull().default('pending_verification'),
  attempts: integer('attempts').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  lastError: text('last_error'),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
})
