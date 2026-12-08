# Phase 7 — Work Reports and Performance Plan

This document is the approved Phase 7 plan. It does not implement work reports. Feature work stays blocked until a later, separate approval. The current schema can store one report per assignment and already audits revisions, but it cannot accept a report that has gross earnings without a payout rule and a full rental split.

## Conflicts to record

Trust the source over the docs where they differ.

- `PROJECT_CONTEXT.md` section 19 still lists work reports as not started, and offers credential reveal or work reports as the next phase. This task is the work-reports plan only. Credential reveal, wallets, ledger entries, settlements, proxy rates, proxy payments, payout rules, and the performance leaderboard stay out.
- Business rule 6 says every report stores the payout rule it used. `prisma/schema.prisma` makes `work_reports.financialRuleId` required, and `rider_assert_work_report_rule_account` rejects a rule that does not belong to the assignment’s Glovo account. No `financial_rules` rows are seeded. Phase 7 is forbidden to create or edit payout rules. A report insert is impossible until `financialRuleId` may be null.
- `work_reports_accepted_allocation_chk` (and the matching revision check) says an accepted report must either have `grossEarningsCents` and all four allocation columns null, or have gross plus `rentalCents`, `reserveCents`, `maintenanceCents`, and `remainingCents` summing to gross. Accepting a report that includes gross earnings therefore requires the allocation math this phase must not do. Tips and reported expenses are outside that check.
- Once status is `accepted`, `rider_work_reports_before_update` freezes times, minutes, orders, gross, tips, expenses, the four allocation columns, and `financialRuleId`. Notes, `financialPeriodId`, and review metadata can still change. A later phase cannot fill a null rule or null allocations on an accepted row unless that trigger grows a fill-once exception.
- There is no rejection-reason column. `notes` is the member’s shift note. `decisionNote` belongs to `shift_assignments`, not the report.
- `work_report_revisions.editedByUserId` is set from `current_setting('app.user_id')`. No service calls `set_config('app.user_id', ...)`, so the editor would be null.
- The unique key is one `work_reports` row per `shiftAssignmentId` for every status. A rejected report is not a second row. `app/api/features/assignments/assignmentService.ts` `assertNoWorkReport` blocks cancel and reassign when any report exists, including a rejected one. That matches the Phase 6 context sentence.
- `middleware.ts` only checks a session cookie. It does not check roles and does not protect `/api/*`. Member and assignment modules re-check the session inside the service. New routes must do the same.
- React Query uses `staleTime: Infinity` and treats the first query key as the URL. Prefix invalidation is the existing pattern in `app/(member)/member/member-ui.tsx`.
- Confirmed rule: a shift never crosses midnight in `Europe/Madrid`. `00:00` starts the next calendar date. `startsAt` and `endsAt` must be the same Madrid date, and actual report times must use that same date. `lib/madrid-time.ts` `resolveShiftRange` does the opposite today: when `endTime <= startTime` it sets `endDate` to the next day (around lines 318–319). `PROJECT_CONTEXT.md` section 13 and the Phase 5 checks treat Sunday 23:00–00:00 as valid because that end is the next Monday 00:00. Phase 7 does not keep that overnight behavior for reports. The schedule helper still allows it until shift writes are tightened.

## 1. Current implementation findings

Phase 6 is complete and is the pattern to copy.

- Admin assignment routes use `requiresAdmin` in the Hono module and `requireAdminId()` again in `app/api/features/assignments/assignmentService.ts`. Member routes use `requiresAuth` plus `requireMember()`: admin gets 403, role `user` and a missing profile get 404, inactive members may read and cancel their own pending request but may not request a shift.
- Writes lock `schedule_weeks` then the shift with `SELECT ... FOR UPDATE`, then use `updateMany` on the expected status so a second reviewer gets 409. Audit rows are append-only and contain ids, status, and notes, never credentials.
- Member UI is `app/(member)/member`, with nav in `MemberHeader`. Admin nav is `app/dashboard/_components/sidebar/menu.tsx`. List APIs return `{ data, meta }`. Input validation is Yup. Money in the schema is integer EUR cents.
- Madrid conversion stays in `lib/madrid-time.ts`. Do not add a timezone library. `resolveShiftRange` still returns a separate `endDate` and will move the end onto the next date when the end clock time is earlier than or equal to the start. Report code must not use that branch.
- Work reports are referenced only by `assertNoWorkReport`. There is no work-report module, page, or seed data.

## 2. Existing schema assessment

`work_reports` fields that Phase 7 uses: `shiftAssignmentId` (unique), `actualStartsAt`, `actualEndsAt` (`timestamptz`), `minutesWorked`, `completedOrders`, `cancelledOrders`, optional `grossEarningsCents`, `tipsCents`, `reportedExpenseCents`, `notes`, `status` (`submitted` | `accepted` | `rejected`, default `submitted`), `submittedAt`, `reviewedAt`, `reviewedByUserId`.

Leave null in this phase: `financialPeriodId`, `rentalCents`, `reserveCents`, `maintenanceCents`, `remainingCents`. `financialRuleId` cannot stay required; see section 12.

Database already enforces end after start, non-negative measures, one report per assignment, assignment immutability on the report, and append-only revisions. Indexes exist for status plus `submittedAt`, `actualStartsAt`, reviewer, and rule. Glovo account and member filters join through `shift_assignments`. No extra index is required.

`work_report_revisions` copies the operational snapshot, status, notes, and rule. It does not copy `submittedAt`, `reviewedAt`, or `reviewedByUserId`. Revision 1 is inserted after insert from the new row. Each update, before the new values are stored, inserts the previous row as the next revision. The first edit therefore stores the original snapshot twice (revision 1 and revision 2). Keep that. Do not delete revisions. The live row is always the current state.

## 3. Business workflow

A member submits one report for their own `approved` assignment after the scheduled shift end is in the past. The week may be `published` or `closed`. The shift must still be `scheduled`. Actual times are separate from `shifts.startsAt` / `endsAt` and from the copied assignment times.

Actual times stay separate from the scheduled `startsAt` / `endsAt` values, but they belong to the same Madrid calendar date as that shift. The report payload has `startTime` and `endTime` (`HH:mm`) and no `date` or `endDate`. The server reads the shift’s Madrid date from `startsAt` through `lib/madrid-time.ts`, converts both clock times on that date, and stores `timestamptz`. It does not roll an earlier end time onto the next day.

Midnight boundary:

- The shift’s own `startsAt` and `endsAt` must format to one Madrid date. If they do not, submission returns 409, “This shift crosses midnight and cannot have a work report.”
- `00:00` is the start of the next date, so it is not a valid end for the previous date. December 10, 18:00–23:59 stays on December 10. December 11, 00:00–06:00 is a different shift.
- `endTime` must be strictly after `startTime` on that same date. `18:00`–`00:00`, `18:00`–`02:00`, and equal times are 400.
- Actual instants must format back to that same Madrid date. A client cannot pick another day.
- Actual clock times may differ from the scheduled clock times. They still cannot leave the shift date.

`minutesWorked` is an integer the client may omit; the server then uses whole minutes between the actual instants, rounding down. If the client sends it, it must be from 0 through that elapsed minute count, so a break can lower it and it cannot exceed the actual window. Orders, cents, and minutes cannot be negative. Omitted money fields are null, not zero. Null gross means “not reported” and is excluded from the earnings sum.

Inactive members may submit and read reports for assignments they already hold. They still cannot request new shifts. A member never targets another member or a proxy assignment.

While status is `submitted`, the owner may correct the same row. After rejection, the owner may correct it and the service sets status back to `submitted`, clears review fields, and keeps the rejection text on the previous revision and audit row. There is no second report row.

Admins review the queue. Only `submitted` rows can be accepted or rejected. Rejection requires a reason. Accepted operational numbers cannot be edited or reopened.

Proxy workers have no login. An admin creates and corrects the report on that proxy’s approved assignment. Ordinary members never receive proxy names, proxy ids, or proxy reports.

## 4. Report lifecycle

```mermaid
stateDiagram-v2
  [*] --> submitted: member or admin proxy insert
  submitted --> submitted: owner correction
  submitted --> accepted: admin accept
  submitted --> rejected: admin reject with reason
  rejected --> submitted: owner resubmit
  accepted --> [*]
```

Accepted has no exit. The database already rejects a status change away from accepted and rejects changes to the operational snapshot. The application also rejects note-only edits on accepted rows, which the current trigger would still allow.

Cancel and reassign of an approved assignment stay blocked as soon as any report row exists.

## 5. Revision and audit strategy

Do not insert revision rows from application code. The triggers already do it.

Inside the same transaction, before the report write, run `SELECT set_config('app.user_id', actorUserId, true)` so `editedByUserId` is the actor. Audit rows record the decision the revision table does not fully store:

- `work_report.submit`, `work_report.update`, `work_report.resubmit`, `work_report.accept`, `work_report.reject`
- entity type `work_reports`
- before/after contain ids, status, actual times, minutes, orders, cents, notes, and `reviewNote`
- never credentials, ciphertext, or plaintext passwords

Original snapshot: revision 1 at insert. Each later write appends the pre-image. Acceptance and rejection are updates, so they append the previous submitted snapshot and leave the live row as the decision. Concurrent updates serialize on the report row lock; the unique `(workReportId, revisionNumber)` pair is the backstop.

Admin corrections of a member’s numbers are not allowed. The admin rejects with a reason. The member resubmits. Admin edits are allowed only for a proxy report in `submitted` or `rejected`. Accepted proxy reports are frozen the same way as member reports.

`reviewNote` is required for reject, optional and unused for accept, and cleared on the live row when the owner resubmits. The rejected revision and the audit row keep the reason.

## 6. API endpoints

New module: `app/api/features/work-reports/`, mounted in `app/api/[[...route]]/route.ts` at `/work-reports`. Register `/mine` and `/performance` before `/:id`. Yup schemas live in `schema/workReportSchema.ts`. Responses never include `credentialCiphertext`, `loginUsername`, allocation cents, `financialRuleId`, wallet ids, or ledger ids.

Member routes: module `requiresAuth`, service `requireMember()` with the Phase 6 status codes. Every query is forced to `memberProfileId = session profile`. A proxy or other member’s id is 404.

- `GET /api/work-reports/mine` — own reports. Query: `page`, `limit`, optional `status`, Madrid `from`, `to`. `{ data, meta }`. Each item: report id, assignment id, one Madrid `date`, scheduled `startTime` and `endTime`, Glovo account label only, actual `startTime` and `endTime` on that same date, minutes, orders, optional cents, notes, status, `reviewNote`, `submittedAt`, `reviewedAt`. Responses do not include `endDate`.
- `GET /api/work-reports/mine/eligible` — own approved assignments whose scheduled end is past, shift scheduled, week published or closed, and no report or a rejected report. No proxy rows.
- `GET /api/work-reports/mine/:id` — own report plus own revision history. 404 otherwise.
- `POST /api/work-reports/mine` — body `shiftAssignmentId`, `startTime`, `endTime`, optional `minutesWorked`, `completedOrders`, `cancelledOrders`, optional cents, optional `notes`. No `date` and no `endDate`. 201. The shift date is taken from the assignment. Transaction in section 11. Cross-midnight clock times and a shift that already spans two Madrid dates are rejected as in section 3.
- `PUT /api/work-reports/mine/:id` — same measure body without assignment id, still without `date` or `endDate`. Allowed for own `submitted` or `rejected` row. Rejected becomes `submitted`. 409 when accepted or no longer owned. The same same-date checks run again.
- `GET /api/work-reports/mine/performance` — query optional `from`, `to`, `glovoAccountId`. Own accepted reports only. Shape in section 8.

Admin routes: `requiresAdmin` and `requireAdminId()`.

- `GET /api/work-reports` — queue. Query: pagination, optional `status`, `memberProfileId`, `proxyWorkerId`, `glovoAccountId`, Madrid `from`, `to`. Date filter is `actualStartsAt` in `[Madrid start of from, Madrid start of the day after to)`. Include assignee display: member name or proxy display name, account label, status. No credentials.
- `GET /api/work-reports/:id` — detail, assignee, one Madrid date, scheduled versus actual `startTime` and `endTime`, revisions ascending, latest `reviewNote`. No `endDate`.
- `POST /api/work-reports` — same measure body as member create: `shiftAssignmentId`, `startTime`, `endTime`, and the optional measures. No `date` or `endDate`. Assignment must be approved, proxy, scheduled shift, ended, week published or closed, and have no report. The same midnight checks apply. A member assignment returns 409 “Proxy reports are entered by an admin on the proxy assignment.” Members use `/mine`.
- `PUT /api/work-reports/:id` — proxy report only, and only while `submitted` or `rejected`. Member reports return 409.
- `PATCH /api/work-reports/:id/accept` — empty body. Live status must be `submitted`. Sets `accepted`, `reviewedAt`, `reviewedByUserId`. Does not write allocation columns.
- `PATCH /api/work-reports/:id/reject` — body `{ reviewNote }` trimmed, 1–500 characters. Sets `rejected` plus reviewer fields.
- `GET /api/work-reports/performance` — optional `from`, `to`, `glovoAccountId`, `memberProfileId`, `proxyWorkerId`. Accepted rows only. Supplying both member and proxy returns 400.

Errors follow the current handler: 400 validation `{ validationError }`, 401, 403, 404, 409 conflict message, 500 without a stack in production. Duplicate assignment key is 409 “This assignment already has a work report.”

## 7. UI plan

Member `app/(member)/member/reports/page.tsx`: eligible shifts, submit dialog, own report list with status and rejection reason, and the six performance figures. Add a Reports link in `MemberHeader`. Do not put this under `/dashboard`.

The submit and edit dialogs show the shift’s Madrid date as read-only text and two native time inputs. There is no date picker and no end-date field. Copy states that `00:00` belongs to the next day, so the end time must stay after the start time on the shown date. December 10, 18:00–23:59 is one shift; December 11, 00:00–06:00 is another. Client-side validation repeats the same-date rule before submit. Lists and detail show one date plus start and end times, never a separate end date.

Admin `app/dashboard/work-reports/page.tsx` and `[id]/page.tsx`: queue table, filters, detail, accept, reject with required reason, revision list, performance summary. The proxy report form uses the same read-only date and two time inputs. Add a sidebar item. Use the existing table, badge, button, and dialog components. Layout stays usable below `sm`. The schedule shift editor is unchanged in this phase.

Query keys are the request URLs. Mutations invalidate every query whose first key starts with `/api/work-reports`. Member and admin caches do not overlap by session, but both prefixes match, which is the same approach as `/api/members` and `/api/schedules`.

## 8. Performance formulas

Compute with aggregates over `status = accepted` only. Do not add counter columns.

- Total accepted working time: `SUM(minutesWorked)`. Response includes integer `totalMinutes` and `totalHours` as minutes divided by 60, for display. Empty set is 0.
- Total completed orders: `SUM(completedOrders)`.
- Total cancelled orders: `SUM(cancelledOrders)`.
- Total reported gross: `SUM(grossEarningsCents)` where the column is not null, plus `reportsMissingGross`. Null is not treated as zero.
- Average orders per hour: `completed * 60 / totalMinutes`. If `totalMinutes` is 0, the value is null.
- Cancellation rate: `cancelled / (completed + cancelled)`. If both counts are 0, the value is null. It does not use hours as the denominator. Response includes the raw counts and a ratio.

The same formulas serve the member self view, one member, one proxy, one Glovo account, a date range, and the admin unfiltered overview. Tips and reported expenses stay on the report and are not part of these six figures. No leaderboard.

## 9. Proxy worker handling

Proxy assignment key remains `proxy:{id}` with `proxyWorkerId` set and `memberProfileId` null. The admin report uses that assignment id. The member eligible query filters `memberProfileId` to the caller, so proxy rows cannot appear. Performance for a proxy is admin-only. This phase does not create `proxy_payments`, rates, or expenses.

## 10. Authorization and security

Page gates stay as they are: member layout and dashboard layout. API authorization is explicit in the module and repeated in the service. Role `user` gets 404 on member report routes. Admins get 403 on `/mine`. Members get 403 on admin routes.

Selects omit Glovo credential columns. Audit JSON must not contain those keys; the existing audit guard rejects ciphertext and password fields.

## 11. Transaction and concurrency

Submission and review use one interactive transaction:

1. `set_config('app.user_id', actor, true)`.
2. Lock the week row, then the shift row, in that order, matching Phase 6 so a report insert cannot race cancel or reassign.
3. Lock the assignment row `FOR UPDATE` and re-read status.
4. For a new report, insert. For a decision, `updateMany` where `id` and `status = submitted`. Count other than 1 returns 409.
5. Write the audit row in the same transaction.

The revision trigger runs on the insert or update. A second reviewer waits on the row lock, then sees the new status and gets 409. Do not write wallets, ledger entries, periods, or allocations.

## 12. Database migration assessment

Operational fields, the one-report unique key, measure checks, and revision triggers are sufficient. Three gaps are required, in one new migration created later with `--create-only` and hand-checked so it does not drop Phase 2 constraints:

- `financialRuleId` nullable on `work_reports` and `work_report_revisions`. `rider_assert_work_report_rule_account` returns immediately when the rule id is null. When it is set, the Glovo account match stays.
- Replace the accepted allocation check on both tables so accepted plus gross plus all four allocation columns null is valid. If any allocation column is non-null, the current sum-to-gross rule still applies. Phase 7 writes nulls only.
- Add nullable `reviewNote` to both tables and to `rider_insert_work_report_revision`.
- Extend the accepted immutability trigger: freeze `notes` as well. Allow `financialRuleId`, `financialPeriodId`, and the four allocation columns to change only while the old value is null. A second change still raises “accepted report financial snapshot is immutable.” This is what lets Phase 8 fill money once without reopening operational numbers.

No report rows are expected. Existing rows, if any, remain valid because a non-null rule and a stricter accepted snapshot still satisfy the new checks. Do not run the migration as part of writing this plan.

Not required: a new column or check for the midnight rule, new performance tables, a new status, or dropping revisions. Same-date validation stays in the service and uses `lib/madrid-time.ts`. The database already requires `actualEndsAt > actualStartsAt`. It does not know the Madrid calendar date, and this phase does not add that constraint. `resolveShiftRange` is not changed, so existing shift writes can still store an overnight shift; report submission then returns 409.

## 13. Testing checklist

Add a script in the style of the Phase 6 checks. Cover unauthenticated 401, member versus admin, role `user` 404, own-assignment submit, other member 404, proxy assignment rejected for a member, missing or non-approved assignment, duplicate report 409, negative numbers, minutes above the actual window, accept and reject, blank rejection reason 400, second reviewer 409, revision rows preserved and not deleted, accepted rows included in aggregates, submitted and rejected excluded, zero-order null rate, zero-minute null orders-per-hour, null gross excluded from the sum, proxy admin create hidden from members, and response JSON without credential fields.

Midnight cases, using the shift’s Madrid date and no `endDate` in the body or response:

- 18:00–23:59 on a December 10 shift is stored on December 10.
- 00:00–06:00 is accepted only for a shift whose Madrid date is December 11, and it stays on December 11.
- `endTime` earlier than or equal to `startTime` (18:00–00:00, 18:00–02:00, 10:00–10:00) returns 400 and does not store the next day.
- A body that includes `date` or `endDate` is stripped or rejected, and cannot move the report onto another day.
- An approved shift whose stored start and end already fall on different Madrid dates returns 409, and no report row is created.
- Actual start and end both format back to the assignment’s Madrid date.

Do not add a test that expects an overnight report to succeed.

Re-run the Phase 5 and Phase 6 assignment checks: overlap, approve, cancel blocked when a report exists, reassign blocked when a report exists. Browser: member submit, see rejection, resubmit; admin filter, accept, reject, open revision history, see performance change only after accept. Check a narrow viewport for both screens.

`pnpm exec tsc --noEmit` is the typecheck. `next build` still ignores TypeScript errors.

## 14. Files expected later

Created now: `PHASE_7_PLAN.md`.

Create later, after a separate implementation approval: `schema/workReportSchema.ts`, `app/api/features/work-reports/workReportModule.ts`, `workReportService.ts`, member and admin pages, and one migration SQL file.

Modify later: `app/api/[[...route]]/route.ts`, `app/dashboard/_components/sidebar/menu.tsx`, `app/(member)/member/member-ui.tsx`, `prisma/schema.prisma`, and `PROJECT_CONTEXT.md` when the feature phase finishes.

## 15. Implementation order

After a separate implementation approval: migration and client generation, service and routes, member UI, admin UI, API checks, browser checks, then context doc. Writing this plan does not start that sequence.

## 16. Risks and assumptions

- Assumption: no production work reports exist yet. Confirm before applying the migration.
- Assumption: a rejected report is corrected in place because the unique key forbids a second row.
- Assumption: scheduled shift end in the past is what “completed” means. Actual clock times may differ from the scheduled clock times. They must still be the shift’s Madrid date, and the end must be strictly later on that date. Overnight reports are not supported.
- Assumption: integer cents on the API, euros only in the UI.
- Conflict left in place: `resolveShiftRange` and the Phase 5 Sunday 23:00–00:00 check still allow a shift to end on the next Madrid date. Phase 7 does not change that helper. New overnight shifts can still be saved, and those assignments cannot receive a work report until shift writes reject them.
- Risk: a later change to `resolveShiftRange` must invert the Phase 5 expectation that Sunday 23:00–00:00 returns 201. That change is not part of this phase.
- Risk: Phase 8 must use the fill-once exception and must not treat null allocations as a calculated zero split.
- Risk: `migrate dev` can emit drops of custom constraints. Create the SQL with `--create-only` and remove those drops.
- Out of scope: credential reveal, payout rules, wallets, ledger, settlements, proxy pay, leaderboard, audit-log screen, and the placeholder admin home.

## 17. Planning-step confirmation

`PHASE_7_PLAN.md` is the only file added for this approval. No application code, Prisma schema, migration, database record, or dependency was changed. Work-report implementation has not started.
