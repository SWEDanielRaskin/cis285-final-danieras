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
