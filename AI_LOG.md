# AI Log: CIS 285 Final Project

**Student:** Daniel Raskin (danieras)
**AI tool:** Claude Code (Claude Opus 5.5) in VS Code, running in a GitHub Codespace
**Branch:** `feature/danieras-final`

This log lists the key prompts I gave the AI, what it produced, and what I checked or changed. I reviewed every output before committing it.

## Step 1: Setup

| Prompt (summary) | What the AI did | My check |
|---|---|---|
| "Take me through the rest of Step 1." | Confirmed the Codespace setup finished. PostgreSQL was listening on 5432, and `npm run dev` returned HTTP 200 on port 3000. Ran `npm test`: 42 suites and 510 tests passed. Created and pushed `feature/danieras-final`. | Opened port 3000, created a group with three people, and added an expense. The app worked. |

## Step 2, Part A: Existing architecture and data model

| Prompt (summary) | What the AI did | My check |
|---|---|---|
| "Move on to Part A." The assignment asks for `design/final/architecture.puml`, a component diagram of the existing system, and `design/final/data-model.puml`, a class diagram of every Prisma model. | Read `prisma/schema.prisma`, `src/trpc/routers/**`, `src/lib/*.ts`, `src/app/**` and `src/components/**`. Followed the imports to see which layer calls which. Wrote both diagrams. | Previewed both diagrams in the PlantUML extension and compared the models, enums and relations with `prisma/schema.prisma`. |

Corrections made while drawing the diagrams:

- The first draft of `architecture.puml` showed the domain modules (`balances.ts`, `totals.ts`) calling Prisma. Checking their imports showed they only use `getGroupExpenses` as a type, so the arrow was changed to "types and enums only".
- `Activity.participantId`, `Activity.expenseId` and `RecurringExpenseLink.groupId` are plain strings, not foreign keys, so they are drawn as notes rather than relationships.
- The PlantUML preview showed a syntax error at line 24 of `architecture.puml`. Labels containing `[groupId]` and `[trpc]` ended the `[component]` shorthand early. Fixed by using `component "label" as alias` for those two.
- `Expense` to `ExpensePaidFor` is drawn as `1..*` because `expenseFormSchema` requires at least one participant (`paidForMin1`). The database alone does not enforce this.

## Step 2, Part B: Feature plan (F1 Close a group)

| Prompt (summary) | What the AI did | My check |
|---|---|---|
| "Let's do F1. Write the feature plan." | Read the group-deletion feature (`deleteAt`, `DeleteGroupNotice`, `restore.procedure.ts`) as a pattern. Read the expense create, update and delete procedures and `src/lib/api.ts`. Found that the expense forms do not show server errors yet, and that other locales fall back to `en-US.json`. Wrote `docs/final/feature-plan.md` (5 FRs, 1 NFR, the design and the "add an expense" trace) and `design/final/sequence.puml`. | Read the plan against the assignment outline. Previewed `sequence.puml`. Had the plan reviewed by a second AI (section 5 of the plan). |
| "Here is ChatGPT's review. Apply the suggestions." (I pasted ChatGPT's review of the plan.) | Applied all 15 findings. Split FR-03 into update and delete. Listed all five tables in FR-02. Covered both reopen buttons in FR-04. Made NFR-01 specific. Added `api.test.ts`, a procedure test and a banner component test to the plan. Documented the single data source for `closedAt`. Removed `participantId`. Made a second close keep the first date. Scoped the concurrency and recurring-expense limits. Added the FR-03 and reopen flows to `sequence.puml`. Recorded the review in section 5 of the plan. | Previewed the updated `sequence.puml`. Read section 5 against ChatGPT's list. |
| "ChatGPT's second check found one fix. Apply it." | Fixed `sequence.puml`: the `NOT_FOUND` branch fell through to the success response and the banner. Success steps now sit inside the two success branches. Added row 16 to the review table in the plan. | Previewed the diagram again. |

## Step 3: Implementation

| Prompt (summary) | What the AI did | My check |
|---|---|---|
| "Committed and pushed. Let's start Step 3." (The prompt was the assignment's Step 3 prompt, adapted: implement exactly as in `docs/final/feature-plan.md`, follow the existing patterns, create the migration, write at least 3 Jest tests and a `seed:demo` script, run `npm test` and `npm run check-types`, and report.) | Added `Group.closedAt` and created migration `20261210024214_add_group_closed_at` with `prisma migrate dev`. Added `src/lib/group-closure.ts`, the guards in `createExpense`, `updateExpense` and `deleteExpense`, and `setGroupClosed()`. Added the `groups.setClosed` procedure, `FORBIDDEN`/`NOT_FOUND` mapping in four procedures, the "Closed" banner, the Settings card, error toasts in both expense forms, the `ClosedGroup` English strings, and the `seed:demo` script. Wrote 4 test files (52 new tests). | Ran `npm test`, `check-types`, `lint` and `check-formatting` myself. Checked in the browser on `/groups/final-demo`: the banner on every tab, error toasts on create, save and delete, Reopen from the banner and from Settings, then adding an expense. All worked. (At first I looked at another group, "Summer Vacations", which is open, so it correctly showed no banner.) |

Problems found and fixed during implementation:

- `prisma migrate dev` also rewrote the comment in the existing `prisma/migrations/migration_lock.toml`. It was restored, because the rules forbid changing existing migration files. `prisma migrate status` still reported the database up to date.
- The existing `updateExpense` tests mock a group with no `closedAt` field. A strict `!== null` check would have read that as closed, so a missing `closedAt` is treated as open.
- The Prisma 7 client is ESM-only and cannot be loaded from `tsx` scripts, so `seed:demo` uses `pg` directly, as the repo's own `perf/seed.ts` does.
- Jest could not load `src/trpc/init.ts`, because superjson is ESM-only. The procedure test therefore mocks `init.ts` with a plain tRPC instance and still runs the real zod input and error mapping. `jest.mock()` paths had to be relative, because SWC only rewrites `@/` in imports.
- The banner test failed in the Auckland timezone project, because 12:00 UTC is already the next day there. The test now uses a time that is the same date in both timezones.
- The AI ran an end-to-end check against the live server with `curl` (each rejected request, the input errors, closing twice, reopening, then creating an expense) and checked the row counts in PostgreSQL.

## Step 4: Test and deliver

| Prompt (summary) | What the AI did | My check |
|---|---|---|
| "Start Step 4. Do part 1, then tell me how to make the pull request." | Re-ran `npm test` (562 passed) and `npm run check-types` (passed) on the pushed commit, and confirmed the Test results table in the plan. Wrote the PR title and description, including the test results. Suggested opening the PR before merging, so the README section could link to it. | Created PR #1 from `feature/danieras-final` into `main` myself. |
| "Here's the PR link." | Added the "CIS 285 Final Project" section at the top of `README.md`: my name, the feature, the steps to try it at `/groups/final-demo`, links to the plan, PR, diagrams and AI log, and the credit to Spliit (MIT). | Read the README section and committed it to the PR branch. |
