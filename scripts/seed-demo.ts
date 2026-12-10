/**
 * CIS 285 final (feature F1, "Close a group"): creates the demo group
 * `final-demo` with three participants and a few expenses, and leaves it
 * CLOSED so the "Closed" banner is visible at /groups/final-demo right away.
 *
 *   npm run seed:demo
 *
 * Idempotent: it deletes and recreates only the `final-demo` group (the delete
 * cascades to its participants, expenses, shares and activity log), inside one
 * transaction. Every other group is left alone.
 *
 * Talks to postgres through `pg` rather than Prisma, for the same reason as
 * perf/seed.ts: the generated Prisma 7 client is ESM-only and cannot be loaded
 * from the CommonJS context tsx runs scripts in.
 */
import 'dotenv/config'
import { Client } from 'pg'

const GROUP_ID = 'final-demo'

const PARTICIPANTS = [
  { id: 'final-demo-alice', name: 'Alice' },
  { id: 'final-demo-bob', name: 'Bob' },
  { id: 'final-demo-charlie', name: 'Charlie' },
] as const

// Amounts are in cents. Split EVENLY between all three, so `shares` is 1.
const EXPENSES = [
  {
    id: 'final-demo-exp-1',
    title: 'Hotel',
    amount: 36000,
    paidById: 'final-demo-alice',
    daysAgo: 6,
  },
  {
    id: 'final-demo-exp-2',
    title: 'Dinner',
    amount: 9000,
    paidById: 'final-demo-bob',
    daysAgo: 5,
  },
  {
    id: 'final-demo-exp-3',
    title: 'Museum tickets',
    amount: 4500,
    paidById: 'final-demo-charlie',
    daysAgo: 4,
  },
] as const

function databaseUrl() {
  const url =
    process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_PRISMA_URL
  if (!url) {
    throw new Error(
      'POSTGRES_URL_NON_POOLING or POSTGRES_PRISMA_URL must be set (see .env).',
    )
  }
  return url
}

/** A date-only value `days` before today, as `yyyy-mm-dd`. */
function daysAgo(days: number) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

async function main() {
  const client = new Client({ connectionString: databaseUrl() })
  await client.connect()
  try {
    await client.query('BEGIN')

    await client.query('DELETE FROM "Group" WHERE id = $1', [GROUP_ID])

    await client.query(
      `INSERT INTO "Group" (id, name, information, currency, "currencyCode", "createdAt", "closedAt")
       VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
      [
        GROUP_ID,
        'Final demo',
        'Demo group for the CIS 285 final project (feature F1: Close a group).',
        '$',
        'USD',
      ],
    )

    for (const participant of PARTICIPANTS) {
      await client.query(
        'INSERT INTO "Participant" (id, name, "groupId") VALUES ($1, $2, $3)',
        [participant.id, participant.name, GROUP_ID],
      )
    }

    for (const [index, expense] of EXPENSES.entries()) {
      await client.query(
        `INSERT INTO "Expense"
           (id, "groupId", "expenseDate", title, "categoryId", amount, "paidById",
            "isReimbursement", "splitMode", "createdAt", "recurrenceRule")
         VALUES ($1, $2, $3, $4, 0, $5, $6, false, 'EVENLY',
                 NOW() - make_interval(mins => $7), 'NONE')`,
        [
          expense.id,
          GROUP_ID,
          daysAgo(expense.daysAgo),
          expense.title,
          expense.amount,
          expense.paidById,
          // Distinct createdAt values keep the list order stable.
          EXPENSES.length - index,
        ],
      )
      for (const participant of PARTICIPANTS) {
        await client.query(
          'INSERT INTO "ExpensePaidFor" ("expenseId", "participantId", shares) VALUES ($1, $2, 1)',
          [expense.id, participant.id],
        )
      }
    }

    await client.query('COMMIT')
    console.log(
      `Seeded group "${GROUP_ID}" (closed) with ${PARTICIPANTS.length} participants and ${EXPENSES.length} expenses.`,
    )
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  console.error('seed:demo failed:', error)
  process.exit(1)
})
