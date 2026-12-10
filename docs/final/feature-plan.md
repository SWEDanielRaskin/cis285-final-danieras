# Feature plan: F1 Close a group

**Student:** Daniel Raskin (danieras) | **Branch:** `feature/danieras-final` | **Repository:** a copy of [Spliit](https://github.com/spliit-app/spliit) made from the course template

A group can be closed, for example when a trip is over, so that users can no longer change its expenses. While a group is closed, the server refuses requests to create, edit or delete its expenses, and every page of the group shows a "Closed" banner. A "Reopen group" button undoes it. Closing affects user requests only: automatic recurring-expense generation is unaffected (see Out of scope).

## 1. Existing system (Part A)

### Architecture: [`design/final/architecture.puml`](../../design/final/architecture.puml)

Spliit is a Next.js App Router application with three layers on the server.

- **Presentation.** Most screens are client components in `src/app/groups/**` and `src/components/` (shadcn/ui in `src/components/ui/`). They use the tRPC React client in `src/trpc/client.tsx` (React Query with superjson). A few server components, such as `groups/[groupId]/layout.tsx`, read data directly through `src/app/cached-functions.ts`.
- **API.** Every tRPC request goes to the route handler `src/app/api/trpc/[trpc]/route.ts`. It passes the request to `appRouter` in `src/trpc/routers/_app.ts`, which holds the `groups` and `categories` routers. Each procedure lives in its own `*.procedure.ts` file and validates its input with zod, mostly schemas from `src/lib/schemas.ts`.
- **Logic and data access.** Procedures call the data-access functions in `src/lib/api.ts` and the pure calculation modules (`balances.ts`, `shares.ts`, `totals.ts`). Only `api.ts` and a few other server modules use the Prisma client from `src/lib/prisma.ts`, which talks to PostgreSQL through the `pg` driver adapter.

A few paths bypass tRPC: the CSV/JSON export, S3 upload, cron and health route handlers, and two server actions that call OpenAI. S3 and OpenAI are switched off unless environment variables are set. UI text comes from `messages/*.json` through next-intl.

### Data model: [`design/final/data-model.puml`](../../design/final/data-model.puml)

A **Group** owns its **Participants**, **Expenses** and **Activity** log entries. Deleting a group cascades to all three.

- Each **Expense** has one payer and a `paidFor` list of **ExpensePaidFor** rows, one per participant. This is the join table between Expense and Participant, and its composite key is `(expenseId, participantId)`. Its `shares` value is read according to the expense's **SplitMode**: `EVENLY`, `BY_SHARES`, `BY_PERCENTAGE` or `BY_AMOUNT`.
- Amounts are stored as integers in minor units (cents).
- An expense can have one optional **Category**, any number of **ExpenseDocument** receipt images, and at most one **RecurringExpenseLink**, which drives automatic repeats under its **RecurrenceRule**.
- **Activity** records each change with an **ActivityType**. Its `participantId` and `expenseId` are plain strings rather than foreign keys, so the log keeps its entries after an expense is deleted.
- `Group.deleteAt` holds a scheduled deletion date. Its "deletion notice" banner is the pattern this feature reuses.

### Request trace: "add an expense"

1. `src/app/groups/[groupId]/expenses/create/page.tsx` is a server component. It renders `CreateExpenseForm` (`create-expense-form.tsx`), which loads the group with `trpc.groups.get` and the categories with `trpc.categories.list`.
2. `expense-form.tsx` uses react-hook-form with `zodResolver(expenseFormSchema)` to validate on the client. On submit it converts amounts to minor units and calls `onSubmit`.
3. `CreateExpenseForm` calls `trpc.groups.expenses.create.useMutation().mutateAsync({ groupId, expenseFormValues, participantId, expenseId })`. `src/trpc/client.tsx` sends this as a batched `POST /api/trpc/groups.expenses.create` with superjson.
4. `src/app/api/trpc/[trpc]/route.ts` calls `fetchRequestHandler`. That routes through `_app.ts`, `groups/index.ts` and `groups/expenses/index.ts` to `createGroupExpenseProcedure` in `groups/expenses/create.procedure.ts`.
5. The procedure's `.input(z.object({ groupId, expenseFormValues: expenseFormSchema, participantId, expenseId }))` validates the input again on the server.
6. `createExpense()` in `src/lib/api.ts` then does the following:
   - loads the group (`getGroup`);
   - checks that the payer and every `paidFor` participant belong to the group;
   - writes an `Activity` row with `logActivity(CREATE_EXPENSE)`;
   - calls `prisma.expense.create`, with nested `paidFor.createMany`, `documents.createMany`, and an optional `recurringExpenseLink`.
7. `src/lib/prisma.ts` (PrismaClient with PrismaPg) inserts rows into `Expense`, `ExpensePaidFor`, `ExpenseDocument` and `Activity` in PostgreSQL.
8. The procedure returns `{ expenseId }`. The form invalidates the `groups.expenses` and `groups.stats` queries and navigates to `/groups/{groupId}`.

## 2. Existing code I will change

| File | What it does today | Change |
|---|---|---|
| `prisma/schema.prisma` | Defines all models | Add `Group.closedAt` |
| `prisma/migrations/<timestamp>_add_group_closed_at/` | *(new)* | Migration created with `prisma migrate dev` |
| `src/lib/api.ts` | Data access, including `createExpense`, `updateExpense` and `deleteExpense` | Call `assertGroupOpen()` in all three before any write; add `setGroupClosed()` |
| `src/lib/group-closure.ts` | *(new)* | `isGroupClosed()`, `assertGroupOpen()` and `GroupClosedError` |
| `src/lib/group-closure.test.ts` | *(new)* | Unit tests for the helpers |
| `src/lib/api.test.ts` | Prisma-mocked tests of `getGroupExpenses` and `updateExpense` | Add tests: create, update and delete on a closed group throw and write nothing; the same calls on an open group still write; `setGroupClosed` closes, reopens, keeps the first close date, and reports an unknown group |
| `src/trpc/routers/groups/setClosed.procedure.ts` | *(new)* | `groups.setClosed` procedure |
| `src/trpc/routers/groups/setClosed.procedure.test.ts` | *(new)* | Input validation and error codes through `appRouter.createCaller`, with `src/lib/api` mocked |
| `src/trpc/routers/groups/index.ts` | Registers the group procedures | Register `setClosed` |
| `src/trpc/group-closure-errors.ts` | *(new, added during implementation)* | Maps `GroupClosedError` to `FORBIDDEN` and `GroupNotFoundError` to `NOT_FOUND`, so all four procedures share one mapping |
| `src/trpc/routers/groups/expenses/{create,update,delete}.procedure.ts` | Create, update and delete one expense | Turn `GroupClosedError` into `TRPCError` `FORBIDDEN` |
| `src/app/groups/[groupId]/closed-group-notice.tsx` | *(new)* | "Closed" banner with a "Reopen group" button. Reads the group from `useCurrentGroup()` |
| `src/app/groups/[groupId]/closed-group-notice.test.tsx` | *(new)* | Component test with Testing Library, which the repository already uses in `form.test.tsx` |
| `src/app/groups/[groupId]/layout.client.tsx` | Wraps every group page; queries `trpc.groups.get` and provides it through `CurrentGroupProvider`; shows `DeleteGroupNotice` | Also render `ClosedGroupNotice` |
| `src/app/groups/[groupId]/edit/edit-group.tsx` | Group settings page | Add the "Close group" / "Reopen group" button; invalidate `groups` queries after each change |
| `src/app/groups/[groupId]/expenses/create-expense-form.tsx` | Sends the create mutation; a server error is currently not shown | Show the server's message in a toast and keep the form input |
| `src/app/groups/[groupId]/expenses/edit-expense-form.tsx` | Sends the update and delete mutations. This is the only place an expense can be deleted | Same toast for rejected updates and deletes |
| `messages/en-US.json` | English UI text (other locales fall back to it) | New `ClosedGroup` strings |
| `scripts/seed-demo.ts`, `package.json` | *(new script)* | Idempotent `seed:demo` that creates group `final-demo` |

## 3. Requirements

| ID | Requirement | Acceptance criterion |
|---|---|---|
| **FR-01** | A user can close an open group from its settings page | **Given** an open group, **when** the user clicks "Close group" on the Settings tab, **then** `Group.closedAt` is set in the database, and the "Closed" banner appears under the group header. The banner is rendered by the group layout, so it appears on every page of the group. This is checked on the Expenses, Balances, Stats, Activity and Settings tabs |
| **FR-02** | The server rejects new expenses in a closed group | **Given** a closed group, **when** a create-expense request is sent, through the form or directly to `groups.expenses.create`, **then** the server answers `FORBIDDEN` with "This group is closed. Reopen it to change expenses." and no `Expense`, `ExpensePaidFor`, `ExpenseDocument`, `RecurringExpenseLink` or `Activity` record is created. The form shows the message and keeps its input |
| **FR-03** | The server rejects edits to, and deletion of, expenses in a closed group | **(a) Update.** **Given** a closed group containing an expense, **when** a request is sent directly to `groups.expenses.update`, **then** the server answers `FORBIDDEN`, and the expense, its related records and the `Activity` log are unchanged. **(b) Delete.** **Given** the same group, **when** a request is sent directly to `groups.expenses.delete`, **then** the server answers `FORBIDDEN`, and the expense still exists with its related records unchanged. (a) and (b) are tested separately |
| **FR-04** | A user can reopen a closed group | **Given** a closed group, **when** the user clicks "Reopen group", either on the banner or on the Settings tab, **then** `Group.closedAt` is null in the database (not just hidden in the UI), the banner disappears after the `groups.get` query is refetched, and creating, editing and deleting expenses all succeed again |
| **FR-05** | `groups.setClosed` validates its input on the server | **Given** `groupId` is empty, missing or not a string, or `closed` is missing or not a boolean (for example the string `"true"`), **then** the request is rejected with `BAD_REQUEST`. **Given** an unknown `groupId`, **then** it is rejected with `NOT_FOUND`. In every case nothing is changed. Closing an already closed group succeeds and keeps the original `closedAt` |
| **NFR-01** | Existing features keep working | **Given** the feature is merged: (1) all of Spliit's existing Jest tests and `npm run check-types` pass; (2) in an open group, creating, editing and deleting an expense still succeed, checked by unit tests in `api.test.ts` and manually; (3) a closed group can still be viewed, and its balances, stats, activity and CSV/JSON export show the same values as before it was closed |

**Out of scope:**
- **Concurrent requests.** The check runs when a request loads the group. A request that starts after the group is closed is always rejected. A create, edit or delete that is already running when the group is closed may still finish. Fully serializing them would need a row lock or a serializable transaction around the existing `api.ts` functions. That is more than this feature needs, because Spliit has no real-time collaboration.
- **Recurring expenses.** Their automatic generation (`createRecurringExpenses`) is not paused while a group is closed.
- **Permissions on who may close a group.** Spliit has no user accounts, and anyone with the link can already edit everything.
- **Group settings.** Changes to the group's name and participants are not blocked while it is closed.
- **Activity-log entries** for closing and reopening.
- **Translations** other than English. Other locales fall back to English.
- **Hiding the "Create expense" buttons.** The server check is the guard, and the banner explains it.

## 4. Design

**Database.** Add `closedAt DateTime?` to `Group`. Null means open, and a date means closed since then, which the banner can show. The migration is `prisma/migrations/<timestamp>_add_group_closed_at`, created with `npx prisma migrate dev --name add_group_closed_at`. It is one `ALTER TABLE "Group" ADD COLUMN "closedAt" TIMESTAMP(3)`, so existing groups stay open. No old migration is edited.

**API.**
- **New `groups.setClosed`** is a mutation with input `z.object({ groupId: z.string().min(1), closed: z.boolean() })`. No permission or activity logging is in scope, so it takes no `participantId`. It calls `setGroupClosed(groupId, closed)` in `src/lib/api.ts`:
  - **Close:** `prisma.group.updateMany({ where: { id, closedAt: null }, data: { closedAt: new Date() } })`. Only an open group is updated, so closing twice keeps the first date. If no row was updated, a lookup tells the two cases apart: an already closed group is a successful no-op, and a missing group throws, which the procedure turns into `NOT_FOUND`.
  - **Reopen:** `updateMany({ where: { id }, data: { closedAt: null } })`. Zero rows means the group does not exist, so `NOT_FOUND`.
- **Changed `groups.expenses.create`, `update` and `delete`.** `createExpense`, `updateExpense` and `deleteExpense` call `assertGroupOpen(group)` right after loading the group and before any write, including the `Activity` row that `createExpense` writes before the expense. `deleteExpense` does not load the group today, so it gains a `getGroup` call. The procedures catch `GroupClosedError` and throw `TRPCError({ code: 'FORBIDDEN', message })`. Their existing zod input is unchanged.
- **Read.** `groups.get` already returns the whole `Group` row, so `closedAt` reaches the UI with no new query.

**How `closedAt` reaches the UI.** There is a single source: the client-side `trpc.groups.get` query.
- `layout.client.tsx` already runs this query and shares the group through `CurrentGroupProvider`.
- `ClosedGroupNotice` and `EditGroup` read it with `useCurrentGroup()`.
- After every `setClosed` call, from either button, the UI calls `utils.groups.invalidate()`, so the query refetches and every page updates.
- The server layout's `cached.getGroup` is only used for the page `<title>`, so it cannot show stale closure state.

**UI.**
- **Every group page** (layout): a red-bordered card under the header reading "This group is closed. Expenses can't be added, edited or deleted. Closed on {date}." with a **Reopen group** button. It reuses the `DeleteGroupNotice` pattern.
- **Settings tab** (`/groups/{id}/edit`): a "Close group" section with a **Close group** button. When the group is closed, the button reads **Reopen group** instead.
- **Expense create and edit forms:** if the server rejects a create, update or delete, a destructive toast shows its message, and the form keeps its input.

```text
+--------------------------------------------------------------+
| Final demo                     [Expenses][Balances][Settings]|
+--------------------------------------------------------------+
| ! Closed                                                     |
|   This group is closed. Expenses can't be added, edited or   |
|   deleted. Closed on December 10, 2026.  [ Reopen group ]    |
+--------------------------------------------------------------+
| Expenses ...                                                 |
```

**Sequence diagram:** [`design/final/sequence.puml`](../../design/final/sequence.puml) covers:
- closing the group (FR-01), including the invalid-input and unknown-group paths (FR-05);
- a create request rejected while closed (FR-02);
- update and delete requests rejected while closed, each through its own procedure (FR-03);
- reopening from the banner or from Settings, followed by the query refetch (FR-04).

Each flow goes from the UI to the tRPC client, the procedure, `src/lib/api.ts`, and then Prisma and PostgreSQL.

**Tests.** The Jest tests (at least 3 required) are planned in this table; it also lists the manual checks.

| Area | Test | Expected |
|---|---|---|
| `group-closure.test.ts` | `isGroupClosed` with `closedAt` null, and with a date | `false`, `true` |
| | `assertGroupOpen` on an open group, and on a closed group | No error; throws `GroupClosedError` |
| `api.test.ts` (Prisma mocked) | `createExpense`, `updateExpense`, `deleteExpense` on a closed group | Each throws `GroupClosedError`; no `create`, `update`, `delete` or `activity.create` call is made |
| | The same three calls on an open group | They write as before (NFR-01) |
| | `setGroupClosed(id, true)` on an open group, then `(id, false)` | `closedAt` set, then cleared |
| | `setGroupClosed(id, true)` on an already closed group | No update; the original date is kept |
| | `setGroupClosed('missing', true)` | Throws (the procedure maps this to `NOT_FOUND`) |
| `setClosed.procedure.test.ts` | `{ groupId: '', closed: true }`, `{ groupId: 'abc', closed: 'true' }`, `{ closed: true }` | `BAD_REQUEST`; `setGroupClosed` not called |
| | Unknown group; valid input | `NOT_FOUND`; success |
| `closed-group-notice.test.tsx` | Open group; closed group | Renders nothing; renders the message and a "Reopen group" button |
| Manual (Codespace) | FR-01 to FR-04 end to end on `/groups/final-demo`, including the error toast keeping form input, reopening from both places, and creating an expense after reopening | As in the acceptance criteria |

**Demo data.** `npm run seed:demo` creates group `final-demo` ("Final demo") with participants Alice, Bob and Charlie and three expenses. The group is seeded **closed**, so the banner is visible at `/groups/final-demo` right away. The script is idempotent: it deletes and recreates only that group.

## 5. AI review

The plan was reviewed by **ChatGPT** on 2026-12-10. It rated the first draft 8/10 and found the architecture sound: `closedAt`, a single `setClosed` mutation, the check in the data-access layer, and reuse of the deletion-notice pattern. It reported these problems, which were handled as follows. A second ChatGPT pass found one more (row 16).

| # | Review finding | Change made |
|---|---|---|
| 1 | The sequence diagram did not cover FR-03 | Added separate update and delete sections, each with its own procedure participant |
| 2 | FR-02 named only `Expense` and `Activity` as not written | Now lists all five tables an expense can write to |
| 3 | FR-03 combined update and delete | Split into acceptance criteria (a) and (b), each tested directly against its procedure |
| 4 | FR-04 did not cover both reopen buttons, or check the database | Names both buttons and requires `closedAt` to be null in the database |
| 5 | NFR-01 was too broad | Lists specific regression checks |
| 6 | `src/lib/api.test.ts` was missing from the file list | Added, with the tests it gets |
| 7 | No UI tests | Added a component test for the banner (Testing Library is already in the repository). The other UI behavior is covered by manual acceptance tests rather than a new test setup |
| 8 | It was unclear how `closedAt` reaches the banner | Documented that the single source is the client `groups.get` query, refetched after every change |
| 9 | Race between closing and an in-flight expense request | Kept the simpler check, and documented the guarantee and its limit under Out of scope rather than adding row locks |
| 10 | Recurring expenses contradicted "expenses can no longer change" | The summary now says closing blocks user requests, and recurring generation is unaffected |
| 11 | `participantId` in `setClosed` was unused | Removed from the input |
| 12 | Closing twice reset the date | Close now updates only an open group, so the first date is kept and closing twice is a successful no-op |
| 13 | Reopen did not show the query refetch | Added the `groups.get` invalidation to the reopen flow in the diagram |
| 14 | Validation tests covered only empty and non-boolean values | Added missing fields and wrong types |
| 15 | Where is the delete UI? | `edit-expense-form.tsx` is the only place an expense can be deleted, and it is in the file list |
| 16 | Second review: in the diagram, the `NOT_FOUND` branch fell through to the success response and the banner | Moved the success response, refetch and banner inside the two success branches, so `NOT_FOUND` ends the flow |

## 6. Test results

Run in the Codespace on `feature/danieras-final`, 2026-12-10.

| Check | Result |
|---|---|
| `npm test`: 48 suites, 562 tests (each suite runs in two timezones) | **Pass** |
| `npm run check-types` | **Pass** |
| `npm run lint` (exit code 0; only warnings, all in pre-existing code) | **Pass** |
| `npm run check-formatting` | **Pass** |
| `npx prisma migrate status`: 29 migrations, database up to date | **Pass** |
| `npm run seed:demo`, run twice in a row: one closed `final-demo` group with 3 participants, 3 expenses and 9 shares | **Pass** |

| Requirement | How it was tested | Result |
|---|---|---|
| FR-01 Close | Unit: `setGroupClosed(id, true)` updates only an open group and sets a date (`api.test.ts`); the banner renders with its date and a Reopen button (`closed-group-notice.test.tsx`). API: `groups.setClosed {closed: true}` returns OK and `closedAt` is set in the database. | **Pass** |
| FR-02 Reject new expenses | Unit: `createExpense` on a closed group throws `GroupClosedError` with no `activity.create` or `expense.create` call (`api.test.ts`). API: `groups.expenses.create` on `final-demo` returns `FORBIDDEN` "This group is closed. Reopen it to change expenses."; the database still has 3 expenses and 0 activity rows. | **Pass** |
| FR-03 Reject edit and delete | Unit: `updateExpense` (a) and `deleteExpense` (b) on a closed group each throw with no writes (`api.test.ts`). API: `groups.expenses.update` and `groups.expenses.delete` each return `FORBIDDEN`; the expense is unchanged and still exists | **Pass** |
| FR-04 Reopen | Unit: `setGroupClosed(id, false)` clears `closedAt` (`api.test.ts`); the banner's Reopen button calls `setClosed {closed: false}` and refetches (`closed-group-notice.test.tsx`). API: reopen returns OK, `closedAt` is null in the database, and a new expense is then created (4 expenses, 1 activity row). | **Pass** |
| FR-05 Input validation | Unit: empty, missing and non-string `groupId`, `closed: "true"` and a missing `closed` give `BAD_REQUEST` without calling the data layer; an unknown group gives `NOT_FOUND`; closing twice keeps the first date (`setClosed.procedure.test.ts`, `api.test.ts`). API: the same `BAD_REQUEST` and `NOT_FOUND` responses from the running server; closing twice leaves `closedAt` unchanged | **Pass** |
| Manual browser checks (FR-01 to FR-04) | On `/groups/final-demo`: the banner on every tab; Reopen from the banner; Close and Reopen from Settings; the create, edit and delete forms show the error toast and keep their input while closed; adding an expense works after reopening | **Pass** (checked by Daniel in the Codespace browser) |
| NFR-01 Existing features | All 510 original Jest tests still pass. New unit tests: `createExpense` and `deleteExpense` in an open group still write. All seven group pages (`/groups/final-demo`, expenses, create expense, edit, balances, stats, activity) return HTTP 200 | **Pass** |
