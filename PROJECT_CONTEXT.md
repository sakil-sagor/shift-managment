# Project context

Handover for future work on the Glovo Rider Management System. This is the approved direction as of 7 Dec 2026, after Phase 10 dashboards were added. The Phase 7 migration is applied. Two Phase 8 migrations are written and not applied. Phases 9 and 10 did not add or apply a migration.

For every future phase, start a new Cursor Chat, read PROJECT_CONTEXT.md first, inspect the actual source code, and update PROJECT_CONTEXT.md comprehensively before declaring the phase complete.

Do not rebuild authentication. Do not start a later phase until it is explicitly approved. Do not run database migrations unless that phase asks for them and the change is approved.

## 1. Overview

The repo is an existing Next.js starter being extended into a single-company rider operations app. Riders (members) book weekly shifts on company-owned Glovo courier accounts. Admins approve bookings, accept work reports, and settle pay. External proxy workers can be assigned shifts and paid, and they do not get login accounts.

Phase 1 stabilized the starter. Phase 2 added the operational schema. Phase 3 added admin Glovo account management. Phase 4 added member profiles and the admin member screens. Phase 5 added admin weekly schedules and shifts. Phase 6 lets members request published shifts and lets admins approve, assign, cancel, and reassign them, including proxy workers. The starter still contains an older fitness product and a car-rental marketing site. Those stay until a later cleanup is approved.

## 2. Stack

- Next.js 16.5 App Router, React 19, TypeScript strict, Tailwind CSS 4, shadcn/ui
- Prisma 7 with `@prisma/adapter-pg` and PostgreSQL. The database URL is in `prisma.config.ts`, not in the Prisma schema
- Better Auth 1.7.29 with the admin plugin, email/password, and Google (Google client id and secret are not set in `.env`)
- Hono 4 on `app/api/[[...route]]/route.ts`
- TanStack Query and TanStack Table. The query client treats the first query key as a URL and uses `staleTime: Infinity`
- Yup on API input, Zod on the profile password form. Both are already installed
- IDs are ULIDs. Dates for shifts must be `timestamptz`. Operational timezone is `Europe/Madrid`
- Package manager: pnpm

Do not add dependencies without approval. Madrid conversion uses `Intl` in `lib/madrid-time.ts`. Do not add `date-fns-tz` or Luxon for this.

## 3. Architecture

| Area | Path | Access |
|---|---|---|
| Marketing and profile | `app/(main)` | Public. Profile requires a session in the page |
| Auth pages | `app/(main)/auth` | Guests. A session redirects to `/dashboard` |
| Admin | `app/dashboard` | Session, then `role === "admin"`. Anyone else goes to `/profile` |
| API | Hono modules in `app/api/features/<feature>/` | `*Module.ts` plus `*Service.ts` |

Shared API helpers: `app/api/lib/authHandler.ts`, `validateInput.tsx`, `pagination.ts`, `errorHandler.ts`. List responses use `{ data, meta }`.

Better Auth still owns `users`, `sessions`, `accounts`, and `verifications`. `accounts` means login providers. Glovo courier accounts are `glovo_accounts`. Rider data is `member_profiles`, one row per login user.

The generated client the app imports is `@/prisma/generated/client` (`prisma/generated`, gitignored). A stale client also exists at `generated/prisma`. Do not import it.

`middleware.ts` only checks that a Better Auth session cookie exists. It does not check roles. Next.js 16 warns that this file convention is deprecated in favor of `proxy`. Leave it until an auth change is approved.

## 4. Authentication and authorization

- Keep Better Auth, its four tables, sign-in, sign-up, email verification, ban, and `admin.createUser`. `lib/auth.ts` was not changed in Phase 5.
- Do not add rider columns onto `users` or `accounts`. Rider data belongs on `member_profiles`.
- `users.role` stays a string because the admin plugin owns it. Application values are `admin` and `member`. The plugin is called as `admin()` with no custom `roles`, so its TypeScript union is `"user" | "admin"`. At runtime, `createUser` still stores any string role unless `roles` is configured. Do not set `roles` just to type `member`: that replaces the default admin permissions and can break the existing users page.
- Public sign-up and the existing Users "Add User" action still create role `user` and do not create a member profile. Only `POST /api/members` assigns `member` and creates the profile.
- Admins stay on `/dashboard`. Members are redirected to `/profile` by `app/dashboard/layout.tsx`. The future member home is `app/(member)/member`. Do not put a member dashboard inside `app/dashboard`.
- `requiresAuth` and `requiresAdmin` live in `app/api/lib/authHandler.ts`.
- Current user API: `GET` and `PUT /api/users/me` require a session. `GET /api/users`, `GET /api/users/suggestions`, and `GET /api/users/:id` require an admin.
- Member API: admin routes use `requiresAdmin`. `GET /api/members/me` uses `requiresAuth` and loads only `session.user.id`.
- Schedule and shift routes all use `requiresAdmin`. Member shift routes are under `/api/member-shifts` and require a session whose role is `member`. Admins receive 403 there. Role `user` receives 404. Assignment and proxy-worker routes use `requiresAdmin`.
- Cloudinary sign, video delete, and profile image upload require a session.
- Page middleware does not protect `/api/*`. New Hono modules must apply `requiresAuth` or `requiresAdmin` themselves.

Deactivating a member changes `member_profiles.status` only. It does not ban the Better Auth user, so an inactive member can still sign in.

## 5. Completed phases

### Phase 1

Phase 1 stabilized the starter. No migration was added. Fitness and car-rental code was not removed.

- `userService` no longer selects `totalPoints`. That column does not exist. Profile and user-detail responses still include `totalPoints: 0` so the existing points UI does not crash.
- `hooks/useDashboard.ts` imported a missing module. `app/api/features/dashboard/dashboardService.ts` now exports a type only. There is no `/api/dashboard/overview` route.
- `hooks/useUserSuggestions.ts` was added because `components/ui/user-search-popover.tsx` already imported it.
- Unexpected API errors no longer return `err.stack`. Production 500s say "Internal server error".
- `app/api/places/autocomplete/route.ts` reads `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` instead of a hardcoded key.
- Button `isLoading`, badge `success` / `icon`, the user-table query type, and the reward-card import were fixed so `tsc --noEmit` passed.
- At the end of Phase 1, `tsc --noEmit` and `next build` both exited 0 with TypeScript build errors enabled.

Current `next.config.ts` again sets `typescript.ignoreBuildErrors` and `eslint.ignoreDuringBuilds` to `true`. That is a later edit. Do not treat the production build as a typecheck until those flags are off. Next.js 16 also warns that the `eslint` key in `next.config.ts` is unrecognized.

### Phase 2

Phase 2 added the operational schema and migration file. It did not seed money or change authentication. See section 10.

### Phase 3

Phase 3 adds admin Glovo account management. Routes live under `/api/glovo-accounts` and the page is `/dashboard/glovo-accounts`. Passwords are encrypted with AES-256-GCM before storage. The key is `GLOVO_CREDENTIAL_KEY`, a base64 value that must decode to 32 bytes. It is blank in `.env.example` and must not be committed. List and detail responses omit `credentialCiphertext`. There is no member reveal endpoint. Account writes append `audit_logs` rows for create, metadata update, credential update, activate, and deactivate. Those rows do not contain passwords or ciphertext.

Phase 3 did not run a migration. A later inspection found the Phase 2 migration already applied on the application database. See section 9.

`GET /api/glovo-accounts` accepts an optional `status=active|inactive` query, added in Phase 5 so the shift form can load active accounts. Omitting it still returns every status.

### Phase 4

Phase 4 adds member profile management for admins and a self-only profile read. It does not add a member dashboard, scheduling, money, proxy workers, or credential reveal. No schema change and no new migration.

`POST /api/members` calls `auth.api.createUser` with role `member`, then inserts `member_profiles`. Better Auth's own transaction cannot include that insert. If the profile insert fails, the service calls `auth.api.removeUser` with the admin request headers. Duplicate email returns 409. `member_profiles.userId` is unique.

`PUT /api/members/:id` updates `users.name`, `phone`, and `notes`. It does not change role, email, password, or status. `PATCH /api/members/:id/status` sets `active` or `inactive`.

The admin UI is `/dashboard/members` and `/dashboard/members/[id]`. `:id` is the member profile id. The sidebar includes Members.

### Phase 5

Phase 5 adds admin weekly schedules and shifts. No schema change and no new migration. Members cannot list shifts, book shifts, or open `/dashboard/schedules`.

A week is one `schedule_weeks` row. `weekStart` is a PostgreSQL `DATE` and must be a Monday. The API accepts and returns `YYYY-MM-DD`. The row is created as `draft`. Publish moves it to `published` and sets `publishedAt`. Close moves a published week to `closed` and sets `closedAt`. There is no reopen and no edit path for a published or closed week.

Shifts belong to one week and one Glovo account. Wall-clock date and `HH:mm` times are Europe/Madrid. They are stored as `timestamptz` on `startsAt` and `endsAt`. New shifts are `scheduled`. A draft update may set `cancelled`. Delete removes a draft shift row.

Schedule and shift writes append `audit_logs` rows. `audit_logs` is append-only, so those rows cannot be deleted later. They store ids, status, and times. They do not store Glovo credentials.

### Phase 6

Phase 6 adds shift assignments. No schema change and no new migration. The existing `shift_assignments` statuses, `shift_assignments_one_open`, `shift_assignments_one_approved`, and `shift_assignments_no_assignee_overlap` are the data model.

A member request inserts `requested`. Admin approve moves that row to `approved`. Direct assign promotes the assignee's existing `requested` row on that shift when one exists, and otherwise inserts `approved`. Reassign cancels the current `approved` row and promotes the replacement's `requested` row when one exists. The owner trigger still forbids changing the assignee on a row. Rejected and cancelled rows stay in the table. Approving or directly assigning auto-rejects the other `requested` rows on that shift.

Assignment writes require a `published` week and a `scheduled` shift. They lock the week row, then the shift row. An approved row with a `work_reports` row cannot be cancelled or reassigned. Inactive members can read their own history and cancel their own pending request. They cannot request, and admins cannot approve, directly assign, or reassign them. Deactivation does not change an existing `approved` row.

Close now returns 409, `Reject or cancel open shift requests before closing this week`, while any `requested` row remains. Approved rows are not changed by close. With no pending requests, close behaves as it did in Phase 5.

Proxy workers are an admin registry at `/dashboard/proxy-workers`. They have no login and no rate in this phase. Admin direct assign and reassign can target an active proxy worker. The assignee key is `proxy:{id}`.

Credential reveal is not implemented. List and detail responses still omit ciphertext and plaintext.

Member pages live at `/member`, not under `/dashboard`. `middleware.ts` now requires a session cookie for `/member` as well as `/dashboard`. The member layout checks the role. Admins are sent back to `/dashboard`.

## 6. Important paths

- `lib/auth.ts`, `lib/auth-client.ts` — Better Auth server and client
- `lib/prisma.ts` — Prisma 7 client
- `lib/madrid-time.ts` — Europe/Madrid conversion, week bounds, and shift instants
- `prisma/schema.prisma`, `prisma.config.ts`, `prisma/seed.ts` — schema, URL, admin seed (`admin@gmail.com`)
- `middleware.ts` — cookie gate for `/dashboard`, `/member`, and `/auth`
- `app/dashboard/layout.tsx` — admin role gate
- `app/dashboard/_components/sidebar/menu.tsx` — admin navigation, including Schedules, Proxy workers, and Audit log
- `app/dashboard/users/users-table.tsx` — older admin user table, still uses client `admin.createUser`
- `app/dashboard/glovo-accounts/` — Glovo account admin UI
- `app/dashboard/members/` — member table, dialogs, and details
- `app/dashboard/schedules/` — weekly schedule list and editor, including the published-week assignment panel
- `app/(member)/member/` — member weeks, shift requests, and own assignments
- `app/dashboard/proxy-workers/` — proxy worker registry
- `app/api/features/assignments/` — admin assignment module and service
- `app/api/features/member-shifts/` — member shift module
- `app/api/features/proxy-workers/` — proxy worker module
- `schema/assignmentSchema.ts`, `schema/proxyWorkerSchema.ts`
- `app/api/[[...route]]/route.ts` — register new Hono modules here
- `app/api/features/audit-logs/` — admin audit list and detail
- `app/dashboard/audit-logs/` — admin audit log page
- `app/api/features/dashboard/` — read-only admin and member dashboard aggregates
- `app/dashboard/_components/dashboardComp/` — admin dashboard
- `app/(member)/member/member-dashboard.tsx` — member dashboard on `/member`
- `schema/auditLogSchema.ts` — audit list and detail validation
- `app/api/features/members/` — member module and service
- `app/api/features/schedules/` — schedule module and service
- `schema/memberSchema.ts` — Yup schemas and the public `Member` type
- `schema/scheduleSchema.ts` — schedule and shift Yup schemas and public types
- `providers/query-provider.tsx` — default fetcher
- `schema/paginationSchema.ts`, `schema/userSchema.ts`, `schema/authSchema.ts`, `schema/glovoAccountSchema.ts`
- `components/ui/data-table.tsx`

The shared `components/ui/date-picker.tsx` only shows the current month and disables past days. The shared `components/ui/time-picker.tsx` hides past times and uses 15-minute steps. The schedule UI uses native `input type="date"` and `input type="time"` instead.

## 7. Approved business requirements

1. One company. No multi-tenant model.
2. Glovo courier accounts are company assets, separate from Better Auth `accounts`. One approved rider uses an account at a time. The login id and encrypted password are stored as `loginUsername` and `credentialCiphertext`, or both are null. There is no plaintext password column. The encryption key stays outside the database in `GLOVO_CREDENTIAL_KEY`. List APIs, dashboard payloads, logs, and public endpoints must not return ciphertext or plaintext. A later authenticated reveal endpoint may decrypt only for the member who holds the approved assignment for that shift, after checking the assignment and the shift. Proxy workers do not use that endpoint. Every reveal writes an `audit_logs` row with the actor, Glovo account, shift, and time, and must not include the secret. Do not put decrypted credentials in a React Query cache or other persistent browser storage.
3. A published week contains shifts. Timezone is `Europe/Madrid`. Week starts Monday.
4. A member or a proxy worker requests a shift. Status is requested, approved, rejected, or cancelled. Overlapping requested or approved assignments for the same person are rejected. Rejected and cancelled rows do not count. A PostgreSQL exclusion constraint is the backstop, and non-cancelled shifts on one Glovo account cannot overlap either.
5. Work reports are entered in this app: minutes, orders, cancellations, gross earnings. There is no Glovo API in the first version. Performance is calculated from accepted reports.
6. Money is EUR integer cents. Percentages are basis points and must sum to 10,000. Payout rules are immutable. Each report stores the rule id it used.
7. Wallet balance comes from an append-only ledger. Reserve and maintenance are fund ledgers fed by the payout rule. Settlements post ledger entries.
8. Proxy workers have no login unless a later phase links an optional user.
9. Audit log: actor, action, entity, before, after. Required for money, shifts, approvals, and settings. Glovo account, schedule, assignment, work report, financial, proxy, and member profile writes append audit rows. The admin viewer is `/dashboard/audit-logs`. Members cannot read the global log.
10. Admin and member dashboards are separate. Members never enter `/dashboard`.

## 8. Technical constraints

- Do not rename or replace Better Auth models. New tables use the existing lowercase plural style and relate to `users.id`.
- Do not store money as floats or edit a balance column without a ledger row in the same transaction.
- Lock the shift row when approving a booking. Lock the wallet row when posting a ledger entry. Schedule publish, close, and shift writes lock the parent `schedule_weeks` row with `SELECT ... FOR UPDATE`.
- Store shifts as `timestamptz`, not local wall time.
- React Query will keep showing stale data until the mutation invalidates the exact URL key. Member mutations invalidate every query whose first key starts with `/api/members`. Schedule mutations invalidate every query whose first key starts with `/api/schedules`.
- `images.remotePatterns` allows every HTTPS host.
- `.env.example` has contained live-looking secrets. Do not copy secrets into docs or commits. Rotate them if they were ever real.
- `lib/auth.ts` custom `/api/auth/verify-email` looks up the token in `verifications.identifier`. Leave it unless email verification is actually failing.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are unset. Email/password auth is the working method.
- Installed Better Auth password length is 8 to 128. Member create validation matches that.

## 9. Database migration status

Do not run `prisma migrate dev`, `prisma migrate deploy`, or `prisma db push` unless a later phase is explicitly approved to change the schema. Phase 8 created two migration files and did not apply them.

Applied on the application database, inspected on 7 Dec 2026 after the Phase 8 code was written:

- `20251201035305_dev` — original Better Auth tables
- `20261207173000_phase2_rider_schema` — operational schema, including `member_profiles`, `schedule_weeks`, `shifts`, checks, and `shifts_no_account_overlap`
- `20261207162541` — replaces `shift_assignments_one_open` with a partial unique index on `(shiftId, assigneeKey)` where status is `requested` or `approved`. This file was already in the repo and already applied. Phase 5 did not edit it.

Phase 5 did not create or apply a migration. `prisma validate` reported the schema valid. `shifts_no_account_overlap` was still present after the schedule tests.

Phase 7 added `prisma/migrations/20261207200000_phase7_work_reports/migration.sql`. It is applied. `_prisma_migrations` has a finished row for it, started `2026-12-07T19:47:45.994Z`. Live `financialRuleId` is nullable, `reviewNote` exists, and the accepted-update trigger freezes review metadata. `scripts/phase7-gate.ts` passed against that database: submit, edit, resubmit, reject with `reviewNote`, accept, revision history, accepted immutability, fill-once snapshot columns, proxy create, and accepted-only performance.

Phase 8 added two unapplied files:

- `prisma/migrations/20261207213000_phase8_finance_enums/migration.sql` adds `FundKind` values `rental` and `remaining`, and the ledger entry types for rental and remaining allocations, the remaining-fund distribution debit, and reversals of fund allocations, remaining distribution, and profit distribution.
- `prisma/migrations/20261207213100_phase8_finance_ledger/migration.sql` replaces `rider_ledger_entries_shape` and `rider_financial_periods_void_reversed`. It does not drop checks, exclusion constraints, or triggers.

PostgreSQL 18 cannot use a new enum value in the same transaction that adds it, so the function replacement is a second migration. `prisma migrate dev --create-only` was not used, because replaying `20261207162541` on a shadow database still drops `shift_assignments_one_open` before Phase 2 creates it. Do not apply either file until a later message explicitly approves `prisma migrate deploy`. Until then, posting a period fails with `Apply the Phase 8 ledger migration before posting rental or remaining funds.`

`prisma migrate dev --create-only` could not create the Phase 7 file. `migrate dev` replays every migration onto an empty shadow database in filename order. `20261207162541` drops `shift_assignments_one_open` before Phase 2 creates it, so the shadow database fails. `prisma migrate diff` from the live database was used instead. Its `DROP INDEX` / `CREATE UNIQUE INDEX` for `shift_assignments_one_open` was removed because that index already matches the schema. Do not reorder or edit the applied migration files.

When apply is explicitly approved later, `prisma migrate deploy` is the command that applies only this missing file and inserts its `_prisma_migrations` row. It does not replay the three applied migrations and does not repair the shadow-database ordering bug. Later `migrate dev` runs can still fail on that replay, and they can emit `DROP` statements for custom Phase 2 constraints and triggers. Create those later migrations with `--create-only` and remove those drops before apply. Do not use `prisma db push`. `GLOVO_CREDENTIAL_KEY` is not set and must not be committed.

The unapplied accepted-update trigger freezes operational fields, notes, `reviewNote`, `reviewedAt`, `reviewedByUserId`, and `submittedAt`. Each of those changes raises `accepted report financial snapshot is immutable`. `updatedAt` stays writable. `createdAt` is outside that freeze. `financialRuleId`, `financialPeriodId`, and the four allocation columns remain fill-once from null. The update trigger still writes a revision of the pre-image row.

## 10. Phase 2 schema

Generator `previewFeatures` includes `partialIndexes`. Output remains `prisma/generated`. Auth columns and the four auth models are unchanged except relation fields on `users`.

Operational models: `glovo_accounts`, `financial_rules`, `member_profiles`, `proxy_workers`, `proxy_worker_rates`, `schedule_weeks`, `shifts`, `shift_assignments`, `work_reports`, `work_report_revisions`, `financial_periods`, `financial_distribution_allocations`, `wallets`, `fund_accounts`, `ledger_entries`, `payment_settlements`, `proxy_payments`, `proxy_payment_events`, `expenses`, `audit_logs`.

`member_profiles`: `id`, unique `userId` with `onDelete: Restrict`, optional `phone`, `status` (`active` | `inactive`, default `active`), optional `notes`, `createdAt`, `updatedAt`.

`schedule_weeks`: `id`, unique `weekStart` (`DATE`), `status` (`draft` | `published` | `closed`), `publishedAt`, `closedAt`, `createdByUserId`, `createdAt`, `updatedAt`. SQL check `schedule_weeks_monday_chk` requires `ISODOW = 1`.

`shifts`: `id`, `scheduleWeekId`, `glovoAccountId`, `startsAt`, `endsAt` (`timestamptz`), `status` (`scheduled` | `cancelled`), `createdAt`, `updatedAt`. SQL check `shifts_time_order_chk` requires `endsAt > startsAt`. Exclusion `shifts_no_account_overlap` uses `tstzrange(startsAt, endsAt, '[)')` for the same `glovoAccountId` where `status <> cancelled`.

Money is integer EUR cents. Rule shares are basis points and must sum to 10,000. Rules, rates, ledger rows, revisions, proxy payment events, and audit rows are append-only. Reserve and maintenance are `fund_accounts` per Glovo account. Remaining profit is pooled on `financial_periods` and split to member wallets. Rental is `rentalCents` on the accepted report, not a fund and not a payable. Reported shift expenses stay on the report and are not a reimbursement workflow. An accepted report's financial snapshot cannot be edited in place.

Migration: `prisma/migrations/20261207173000_phase2_rider_schema/migration.sql`. It starts with `BEGIN` and ends with `COMMIT`. Custom SQL adds `btree_gist`, NULL-safe checks, three exclusion constraints (`shifts_no_account_overlap`, `shift_assignments_no_assignee_overlap`, `financial_periods_no_overlap`), copy and immutability triggers, the ledger balance cache, and an audit guard that rejects credential material. The assignee exclusion covers `requested` and `approved`.

## 11. Weekly schedule lifecycle

`draft → published → closed`

- Draft: an admin can add, update, and delete shifts.
- Published: shift create, update, and delete return 409, "Published schedules cannot be edited". There is no correction or reopen endpoint.
- Closed: the same writes return 409, "Closed schedules are read-only".
- Close is allowed only from `published`. Closing a draft returns 409. Closing a published week that still has a `requested` assignment returns 409, `Reject or cancel open shift requests before closing this week`. Approved assignments do not block close and are not changed by it.
- Publish is allowed only from `draft`. Publishing an empty week, or a week whose shifts are all `cancelled`, returns 400. At least one `scheduled` shift is required.
- Every shift on the week, including cancelled shifts, must reference a Glovo account that still exists and is `active` before publish.
- Publish and shift writes run in one interactive transaction. The week row is locked with `FOR UPDATE` before validation, so a second publish waits and then sees the new status.
- Duplicate `weekStart` returns 409, "A schedule for this week already exists".
- A shift id that does not belong to the schedule id in the URL returns 404. It is not updated or deleted.

## 12. Shift conflict rules

- The same Glovo account cannot have overlapping non-cancelled shifts, including shifts on other weeks.
- Different Glovo accounts may overlap.
- Ranges are half-open `[start, end)`. Back-to-back shifts are allowed.
- A `cancelled` shift does not block a new shift. Draft update is how a shift becomes `cancelled`.
- The application check returns 409 with the conflicting Madrid time, for example "This Glovo account already has a shift from 09:00 to 12:00 on 2026-12-14."
- If the database exclusion still fires, Postgres `23P01` / Prisma errors that name `shifts_no_account_overlap` return 409, "This Glovo account already has an overlapping shift."
- Do not remove or weaken `shifts_no_account_overlap` or `shift_assignments_no_assignee_overlap`.
- `requested` and `approved` assignments for the same `assigneeKey` cannot overlap. Rejected and cancelled rows do not count. Back-to-back ranges are allowed. A second `approved` row on one shift is rejected by `shift_assignments_one_approved`.

## 13. Timezone

`lib/madrid-time.ts` converts Madrid wall-clock times with `Intl` and `timeZone: "Europe/Madrid"`. It does not use a fixed offset.

- `weekStart` is written as UTC midnight of the calendar date so the `DATE` column does not shift. Monday is checked with the UTC weekday, and `schedule_weeks_monday_chk` remains the database backstop.
- A shift must lie inside `[Monday 00:00, next Monday 00:00)` in Madrid. An end exactly at the next Monday 00:00 is allowed. A Sunday shift that runs past that instant is rejected.
- A shift must start and end on the same Europe/Madrid calendar date. `endTime <= startTime` is rejected. `00:00` belongs to the next date, so `23:00–00:00` and `18:00–02:00` are invalid. `23:00–23:59` is valid. `weekBounds` is unchanged.
- A local time that does not exist on the spring-forward day is 400. Checked for 2026-03-29 02:30.
- A local time that occurs twice on the fall-back day uses the earlier instant, the offset still in effect before the clock goes back. 2026-10-25 02:30 is stored as `2026-10-25T00:30:00.000Z`.
- API shifts include both UTC instants and Madrid `date`, `endDate`, `startTime`, and `endTime`. The editor renders those fields and does not convert zones itself.
- The shared date and time pickers are not used. See section 6.

## 14. Phase 5 files

Created:

- `lib/madrid-time.ts`
- `schema/scheduleSchema.ts`
- `app/api/features/schedules/scheduleModule.ts`
- `app/api/features/schedules/scheduleService.ts`
- `app/dashboard/schedules/page.tsx`
- `app/dashboard/schedules/schedules-table.tsx`
- `app/dashboard/schedules/schedules-api.ts`
- `app/dashboard/schedules/schedule-status.tsx`
- `app/dashboard/schedules/[id]/page.tsx`
- `app/dashboard/schedules/[id]/schedule-editor.tsx`

Modified:

- `app/api/[[...route]]/route.ts` — mounts `/schedules`
- `app/dashboard/_components/sidebar/menu.tsx` — Schedules link
- `schema/glovoAccountSchema.ts` — optional list `status`
- `app/api/features/glovo-accounts/glovoAccountModule.ts` — list query schema
- `app/api/features/glovo-accounts/glovoAccountService.ts` — status filter
- `PROJECT_CONTEXT.md`

## 15. API endpoints

Schedule routes require an admin. Unauthenticated requests return 401. Any other role returns 403.

| Method | Path | Behavior |
|---|---|---|
| GET | `/api/schedules` | Paginated `{ data, meta }`. Optional `search` is a `YYYY-MM-DD` week start. Optional `status` is `draft`, `published`, or `closed`. Each row has week start, week end, status, shift count, distinct account count, and timestamps. |
| GET | `/api/schedules/:id` | The week and its shifts, ordered by `startsAt`. Includes the Glovo account label and status. No credential fields. |
| POST | `/api/schedules` | Body `{ weekStart }`. Creates a draft. 201. Duplicate week is 409. A non-Monday is 400. |
| PATCH | `/api/schedules/:id/publish` | Validates and publishes a draft. |
| PATCH | `/api/schedules/:id/close` | Closes a published week. |
| POST | `/api/schedules/:id/shifts` | Adds a `scheduled` shift to a draft. Body: `glovoAccountId`, Madrid `date`, `startTime`, `endTime`. 201. |
| PUT | `/api/schedules/:id/shifts/:shiftId` | Updates a draft shift, including `status` `scheduled` or `cancelled`. |
| DELETE | `/api/schedules/:id/shifts/:shiftId` | Deletes a draft shift. |

`GET /api/glovo-accounts` still returns `{ data, meta }` and now accepts optional `status`.

Existing member routes remain `/api/members`. Existing user routes remain `/api/users`.

Phase 6 assignment routes:

| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | `/api/member-shifts/weeks` | member | Published and closed weeks. Inactive members can read. |
| GET | `/api/member-shifts/weeks/:id` | member | Scheduled shifts with availability. Draft weeks are 404. |
| GET | `/api/member-shifts/assignments` | member | The caller's own rows. |
| POST | `/api/member-shifts/shifts/:shiftId/requests` | active member | Creates `requested`. Inactive members receive 403. |
| PATCH | `/api/member-shifts/assignments/:id/cancel` | member | Cancels the caller's own `requested` row. |
| GET | `/api/assignments` | admin | Paginated assignment rows. No credentials. |
| GET | `/api/schedules/:id/assignment-summary` | admin | Scheduled shifts, approved assignee, and request count. |
| POST | `/api/shifts/:shiftId/assignments` | admin | Direct assign. Promotes an existing request for that assignee. |
| PATCH | `/api/assignments/:id/approve` | admin | Approves a request. |
| PATCH | `/api/assignments/:id/reject` | admin | Rejects a request, including one from an inactive member. |
| PATCH | `/api/assignments/:id/cancel` | admin | Cancels `requested`, or `approved` when no work report exists. |
| POST | `/api/assignments/:id/reassign` | admin | Cancels the approved row and promotes or inserts the replacement. |
| GET, POST | `/api/proxy-workers` | admin | List and create proxy workers. |
| PATCH | `/api/proxy-workers/:id` | admin | Update name, phone, or notes. |
| PATCH | `/api/proxy-workers/:id/status` | admin | Activate or deactivate. |

## 16. Environment

No new environment variable in Phase 5.

Still required for the app: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`. Credential writes still need `GLOVO_CREDENTIAL_KEY` and fail before insert when it is unset. Schedule tests created Glovo accounts through Prisma with no credentials, which the pair check allows. Google OAuth stays unset. Do not commit real secrets.

## 17. Verification from Phase 5

These commands were actually run:

- `pnpm exec prisma validate` — schema valid. No schema edit.
- `pnpm exec tsc --noEmit` — exit 0, including after the final UI copy change.
- `pnpm lint` — failed. Next.js 16 no longer accepts `next lint` and reports the project directory `lint` as missing. ESLint was not claimed as passed.

API checks against the running app, then cleanup:

- Unauthenticated `GET /api/schedules` returned 401.
- A non-admin session received 403 for list and create.
- Tuesday `2026-12-08` returned 400. Monday `2026-12-07` returned 201 with `weekStart` `2026-12-07` and `weekEnd` `2026-12-13`.
- The same Monday again returned 409.
- Publish with no scheduled shift returned 400. Close of a draft returned 409.
- An inactive Glovo account returned 400.
- A shift at Madrid 09:00–12:00 was stored as `2026-12-07T08:00:00.000Z`.
- A second account at the same time returned 201. The same account at 11:00–13:00 returned 409. The same account at 12:00–15:00 returned 201.
- Cancelling the 09:00–12:00 shift returned 200, and a new 09:00–11:00 shift on that account returned 201.
- Updating that shift through a different schedule id returned 404. A missing schedule returned 404.
- Sunday 23:00–00:01 returned 400. Sunday 23:00–00:00 returned 201. Phase 7 later rejected that overnight end. See section 20.
- Publish returned 200. A later shift update returned 409. Close returned 200. A later delete returned 409.
- `2026-03-29` 02:30 returned 400. `2026-03-29` 03:30 was stored as `2026-03-29T01:30:00.000Z`.
- `2026-10-25` 02:30 was stored as `2026-10-25T00:30:00.000Z`.
- Two concurrent overlapping creates for one account returned 201 and 409.
- `GET /api/schedules?search=2026-12-07&status=closed` returned that one week.
- `GET /api/glovo-accounts?status=active` returned only active accounts.
- Schedule detail JSON did not contain `credential`.
- `shifts_no_account_overlap` was still present.

The admin UI was exercised in the browser while signed in as the seeded admin:

- `/dashboard/schedules` is in the sidebar and shows an empty list, a week-start search, and a status filter.
- A Tuesday was rejected in the create dialog with "Week start must be a Monday".
- Monday 14 Dec 2026 opened the editor for 14–20 Dec, with Monday through Sunday and a Draft badge.
- Adding a 09:00–12:00 shift on the active test account updated the day and the counts without a manual reload.
- A second 10:00–13:00 shift on the same account showed "This Glovo account already has a shift from 09:00 to 12:00 on 2026-12-14."
- Returning to the list showed the new draft row.

The browser Publish click was not completed. Publish, published immutability, and close were verified through the API.

Temporary users, Glovo accounts, shifts, and schedule weeks were deleted. The database was left with one admin user, zero schedule weeks, and zero Phase 5 Glovo accounts. Append-only `audit_logs` rows from the test remain. They do not contain credentials.

A browser hydration notice on the schedules page was `data-cursor-ref` attributes injected by the browser tool, not a server/client text mismatch in the app.

## 18. Known limitations

- Inactive members can still sign in. Status is not a ban.
- Sign-up and the Users admin screen still create role `user` without a member profile. `GET /api/members/me` is 404 for those users.
- Member create, profile update, and activate/deactivate append `audit_logs`. An unchanged profile or status does not. The password is not stored.
- `middleware.ts` does not check roles. The dashboard layout and the member layout do.
- `next.config.ts` ignores TypeScript and ESLint during `next build`. Run `tsc --noEmit` before trusting a production build.
- `pnpm lint` and ESLint cannot run on TypeScript 7 with the installed `typescript-eslint`.
- `GLOVO_CREDENTIAL_KEY` is unset, so Glovo credential writes fail before insert.
- Google sign-in is not configured.
- Published and closed weeks cannot be corrected. There is no reopen.
- Ambiguous fall-back times are stored as the earlier Madrid instant. The UI does not ask which occurrence the admin meant.
- The shift form and the assignment member list each load active records in pages of 100.
- Work reports, financial rules, periods, wallets, settlements, proxy rates and payments, and expenses are implemented. Posting a period, voiding a posted period, and creating rental or remaining funds fail until the two Phase 8 migrations are deployed. Reserve and maintenance expenses can be posted on the current database. An approved assignment that already has a work report cannot be cancelled or reassigned. A voided period does not release its reports, because `financialPeriodId` is fill-once.
- Admin settings are still a placeholder. The admin home is the Phase 10 operations dashboard. Fitness and car-rental starter screens remain.

## 19. Next phase

Do not start the next phase until it is explicitly approved.

Phase 7 is applied and `scripts/phase7-gate.ts` passed. Phase 8 is implemented in application code. Do not apply `20261207213000_phase8_finance_enums` or `20261207213100_phase8_finance_ledger` until a later message explicitly approves `prisma migrate deploy`. Phase 9 and Phase 10 are implemented and did not change the schema. Do not start Phase 11.

Credential reveal, if approved later, must check the approved assignment, audit the reveal without the secret, and must not return credentials from ordinary list or detail responses. Proxy assignments do not qualify. `GLOVO_CREDENTIAL_KEY` is still unset.

The member home is `app/(member)/member`. Do not put it inside `app/dashboard`.

Still do not implement, until their own phases:

- Glovo credential reveal
- Applying the Phase 8 ledger migrations
- Performance leaderboard

## 20. Phase 7

Phase 7 adds work reports and performance, and it removes overnight shift creation. The migration was applied after this section was first written. `scripts/phase7-gate.ts` passed on 7 Dec 2026. The historical notes below describe the implementation. Do not seed financial rules from Phase 7; Phase 8 creates rule versions through the admin API.

### Same-day shifts

`resolveShiftRange` no longer rolls an earlier or equal end time onto the next date. `assertInstantInsideWeek` rejects a stored shift whose Madrid start and end dates differ. Publish uses that check. Request, approve, direct assign, and reassign return 409, `This shift crosses midnight and cannot be requested or assigned.` Cancel and reject of an existing row are not blocked by that rule. The schedule editor says `00:00` is the next day and that `23:00–23:59` stays on the shown date. A legacy row whose dates differ can still render as “next day”.

### Work reports

A report belongs to one approved assignment. The week may be published or closed. The shift must still be scheduled, and its scheduled end must be in the past. Inactive members may submit and read reports for assignments they already hold. They still cannot request a new shift.

The body accepts `startTime` and `endTime` only. `date` or `endDate` is 400 before Yup strips unknown keys. The server uses the shift’s Madrid date. Actual end must be strictly later on that date. `minutesWorked` is a required integer greater than zero and cannot exceed the elapsed actual minutes. Completed and cancelled orders are required integers of at least zero. Omitted money fields stay null. Explicit zero is valid. Negatives and decimals are 400.

Members edit their own submitted report and resubmit a rejected report on the same row. Accepted reports are immutable in the service. Admins create and edit proxy reports only. Accept and reject apply only to `submitted`. Reject requires a trimmed `reviewNote` of 1–500 characters. Any report, including a rejected one, still blocks assignment cancel and reassign.

Performance uses accepted reports only. Tips and expenses are not in the figures. `averageOrdersPerHour` and `cancellationRate` are null when their denominators are zero. Null gross is excluded from the sum and counted in `reportsMissingGross`.

Writes run in one transaction: `set_config('app.user_id', ..., true)`, lock the week, lock the shift, lock the assignment, recheck, write, then append `audit_logs`. Revision rows come from the database triggers, not from application inserts. Audit actions are `work_report.submit`, `work_report.update`, `work_report.resubmit`, `work_report.accept`, and `work_report.reject`.

### Schema change waiting for approval

Phase 7 is not fully verified. The migration remains unapplied. No database data was changed for this audit.

`financialRuleId` is optional on `work_reports` and `work_report_revisions`. `reviewNote` is a nullable text column with a 1–500 character check when present. `minutesWorked` checks become `> 0` on those two tables only. Accepted reports may keep all four allocation columns null, including when gross earnings are present. Explicit zero is valid. If any allocation column is non-null, all four are required and must sum to gross. That check applies when status is `accepted`. `rider_assert_work_report_rule_account` returns immediately when the rule id is null.

On an accepted row, `rider_work_reports_before_update` raises `accepted report financial snapshot is immutable` when status, assignment, actual times, minutes, orders, gross, tips, reported expenses, notes, `reviewNote`, `reviewedAt`, `reviewedByUserId`, or `submittedAt` change. Gross, tips, and expenses cannot move from null to a value after acceptance. `financialRuleId`, `financialPeriodId`, `rentalCents`, `reserveCents`, `maintenanceCents`, and `remainingCents` can change only from null to a value. A non-null snapshot value cannot change or return to null. `updatedAt` stays writable. `createdAt` is outside this freeze. The update trigger still inserts a revision of the old row through `rider_insert_work_report_revision`. That revision function was not changed by the review-metadata freeze.

The file drops and recreates only the four report measure and allocation checks, and it replaces only the rule, revision-insert, and before-update functions. It does not drop indexes, exclusion constraints, or triggers. `rider_work_reports_before_insert` and `rider_work_reports_after_insert` stay as written in Phase 2 and call the replaced functions.

### Files

Created: `schema/workReportSchema.ts`, `app/api/features/work-reports/workReportModule.ts`, `app/api/features/work-reports/workReportService.ts`, `app/(member)/member/reports/page.tsx`, `app/(member)/member/reports/member-reports.tsx`, `app/dashboard/work-reports/page.tsx`, `app/dashboard/work-reports/work-reports-table.tsx`, `app/dashboard/work-reports/work-reports-ui.tsx`, `app/dashboard/work-reports/[id]/page.tsx`, `app/dashboard/work-reports/[id]/report-detail.tsx`, `scripts/madrid-time-check.ts`, `scripts/phase7-check.ts`, and the unapplied migration SQL.

Modified: `lib/madrid-time.ts`, `app/api/features/assignments/assignmentService.ts`, `app/dashboard/schedules/[id]/schedule-editor.tsx`, `app/api/[[...route]]/route.ts`, `app/(member)/member/member-ui.tsx`, `app/dashboard/_components/sidebar/menu.tsx`, `prisma/schema.prisma`, and this file.

### Endpoints

Member routes use `requiresAuth` and then the member service check. Admin on `/mine` is 403. Role `user` and a missing profile are 404. Admin routes use `requiresAdmin`.

| Method | Path | Behavior |
|---|---|---|
| GET | `/api/work-reports/mine` | Own reports. `{ data, meta }`. |
| GET | `/api/work-reports/mine/eligible` | Own ended approved assignments with no report, or a rejected report. |
| GET | `/api/work-reports/mine/:id` | Own report and revisions. |
| POST | `/api/work-reports/mine` | Submit a report. 201. |
| PUT | `/api/work-reports/mine/:id` | Correct a submitted report or resubmit a rejected one. |
| GET | `/api/work-reports/mine/performance` | Own accepted performance. |
| GET | `/api/work-reports` | Admin queue. Search matches member or proxy name. |
| GET | `/api/work-reports/:id` | Admin detail and revisions. |
| POST | `/api/work-reports` | Proxy report only. 201. |
| PUT | `/api/work-reports/:id` | Edit a proxy report that is not accepted. |
| PATCH | `/api/work-reports/:id/accept` | Accept a submitted report. No allocation columns. |
| PATCH | `/api/work-reports/:id/reject` | Reject with `reviewNote`. |
| GET | `/api/work-reports/performance` | Accepted performance. Member and proxy filters together are 400. |

Responses omit `endDate`, credentials, `financialRuleId`, and allocation cents. The member UI is `/member/reports`. The admin UI is `/dashboard/work-reports` and `/dashboard/work-reports/[id]`.

### Code-level review

This is a source reading of the work-report module and service. It is not a passing runtime test.

Member submit and edit run in one transaction: set `app.user_id`, lock the week, shift, and assignment, require an approved ended scheduled shift on a published or closed week, and reject a cross-midnight shift. A member can correct a `submitted` report and resubmit a `rejected` report on the same row. Resubmit clears `reviewNote`, `reviewedAt`, and `reviewedByUserId`. An accepted report returns 409 from the service. Admin accept and reject run only from `submitted`. Accept writes the reviewer and time, and it writes no allocation columns and no payout rule. Reject stores a trimmed `reviewNote` of 1–500 characters. Proxy create and edit use the same measures path and refuse a member assignment.

The service does not insert `work_report_revisions`. The insert trigger stores revision 1. The update trigger stores the previous row. Performance sums accepted reports only, excludes tips and expenses, returns null rates when the denominator is zero, and counts null gross in `reportsMissingGross`. Report queries select the Glovo account label only. Responses omit credentials, `endDate`, `financialRuleId`, and allocation cents. Report audit payloads do not include ciphertext.

### Tests possible before migration

These commands were run before this final SQL correction. This audit did not re-run them. The read-only catalog check in section 9 was run for the final audit and did not write data.

- `pnpm exec tsx scripts/madrid-time-check.ts` — passed. `23:00–23:59` is valid. `23:00–00:00`, `18:00–02:00`, and equal times are invalid. `2026-03-29 02:30` is still a spring gap. `2026-10-25 02:30` is still `2026-10-25T00:30:00.000Z`. A stored cross-date shift fails `assertInstantInsideWeek`.
- `pnpm exec tsx scripts/phase7-check.ts` against `http://localhost:3000` — the pre-migration checks passed. Unauthenticated `GET /api/work-reports/mine` was 401. Admin on that route was 403. Role `user` was 404. `23:00–00:00`, `18:00–02:00`, and equal times were 400. `23:00–23:59` was 201 with the same end date. A same-day request and approve succeeded. A Prisma-inserted overnight shift was rejected for request, approve, direct assign, and reassign. Cancelling the pending overnight request returned 200. `POST /api/work-reports/mine` returned 500, `work report rule must belong to the shift Glovo account`, because the nullable-rule trigger is not applied yet.
- `pnpm exec prisma validate` — schema valid.
- `pnpm exec tsc --noEmit` — exit 0.
- `pnpm exec next build` — exit 0. It still ignores TypeScript errors in `next.config.ts`. The build lists `/member/reports`, `/dashboard/work-reports`, and `/dashboard/work-reports/[id]`.

The admin UI was opened while signed in as the seeded admin, including a 390px-wide viewport. `/dashboard/work-reports` is in the sidebar. The performance summary rendered zeros, and the orders-per-hour and cancellation-rate figures were em dashes. Search, status, and date filters are on the page. The proxy dialog opens and says no ended same-day proxy assignment is available. The report table showed “Reports could not be loaded” because `reviewNote` is not in the database yet.

The check script removed its schedules, shifts, assignments, Glovo account, profiles, and accounts. Three member users from those checks remain (`phase7-member-...@example.com`) because assignment audit rows point at them and `audit_logs` rejects the `ON DELETE SET NULL` update. They have no profiles. Shifts and work reports are zero. No financial rules were seeded.

### Tests requiring migration approval

These have not been executed. They need the Phase 7 migration on the database:

- Successful member submit, edit, and resubmit.
- Admin accept and reject, including a stored `reviewNote`.
- Proxy report create and edit.
- Revision rows, including `reviewNote` on the pre-image.
- Accepted-row immutability for operational fields, notes, and review metadata, and fill-once behavior for the snapshot columns.
- Accepted allocation cases: all null, explicit zero, and the four-column sum.
- A null `financialRuleId` insert.
- Performance totals calculated from accepted rows.
- Member report page, and admin list, detail, submit, accept, and reject in the browser.

### Known limits after Phase 7

- The Phase 7 migration is applied and `scripts/phase7-gate.ts` passed. The older `scripts/phase7-check.ts` still treats a failed report insert as success. Use the gate script.
- `prisma migrate dev --create-only` cannot replay the existing migration history on a shadow database.
- Overnight shifts can no longer be created through the schedule API. A row inserted outside that API still cannot be requested or assigned.
- Accepted-report fill-once fields are written by Phase 8 during period calculation, not at accept time.

## 21. Phase 8

Phase 8 adds financial rules, periods, fund and wallet balances, settlements, proxy pay, and expenses. Fitness and car rental were not changed. No migration was applied.

### Formulas

Money is integer EUR cents. Shares are basis points. For gross `G` and shares `r`, `s`, `m`:

- rental = `floor(G * r / 10000)`
- reserve = `floor(G * s / 10000)`
- maintenance = `floor(G * m / 10000)`
- remaining = `G - rental - reserve - maintenance`

The remainder stays on remaining, so the four columns sum to gross. `lib/finance-money.ts` uses `BigInt`. A one-cent gross with a 25/7/5/63 split becomes `0 + 0 + 0 + 1`.

Equal and custom member shares use the largest remainder. Ties go to the smaller member id. Hours use accepted minutes as the weight and leave `shareBps` null. Custom amounts must sum exactly to the distributable pool, and the server derives basis points that sum to 10000. Proxy pay is `floor(hourlyRateCents * minutesWorked / 60)`.

### Rules and periods

`financial_rules` stay append-only. The admin creates a new version. The applicable version is the latest `effectiveFrom` at or before the report's `actualStartsAt` for that Glovo account. A later version does not rewrite a stored snapshot.

A period uses inclusive Madrid dates and is stored as a half-open `[start midnight, day after end midnight)` range. Calculate accepts only `accepted` reports in that window. Submitted or rejected reports block calculation. Null gross blocks it. Active members with an included report share the remaining cents from their own reports. Inactive members and proxy reports are snapshotted, and their remaining stays in the remaining fund after posting. They do not get a wallet credit.

Calculate fills a null snapshot once, inserts distribution rows while the period is `open`, then sets `calculated`. Reopen returns a calculated period to `open` so the distribution can be replaced. The report snapshot is not rewritten. Post writes the ledger and sets `posted`. Void reverses remaining-fund debits and profit credits first, then fund allocation credits, then sets `voided`. Void does not clear `financialPeriodId`, so those reports cannot move to another period.

### Ledger

Each Glovo account has four funds: `rental`, `reserve`, `maintenance`, and `remaining`. A non-zero component credits that fund. A member share then debits the remaining fund and credits the member wallet. Zero amounts are stored on the report and omitted from the ledger because `amountCents <> 0`. Idempotency keys are `{kind}:{workReportId}`, `remaining-debit:{allocationId}`, `profit:{allocationId}`, `settlement:{id}`, `expense:{id}`, and `reversal:{entryId}`.

The current database does not yet have the rental and remaining enum values or the new reversal types. Post and void of a posted period fail until both Phase 8 migrations are deployed. Settlement debit, settlement reversal, expense debit, and expense reversal already work. There is no free-form wallet adjustment. Wallet and fund balances change only through the existing ledger cache trigger.

### Endpoints

Admin writes use `requiresAdmin` and a second admin check in the service. Member reads are only `/api/wallets/mine` and `/api/settlements/mine`.

| Method | Path | Behavior |
|---|---|---|
| GET, POST | `/api/financial-rules` | List and create a rule version. |
| GET, POST | `/api/financial-periods` | List and create a period. |
| GET | `/api/financial-periods/:id` | Period, reports, allocations, reconciliation. |
| POST | `/api/financial-periods/:id/calculate` | Fill snapshots and draft distribution. |
| POST | `/api/financial-periods/:id/reopen` | Calculated period back to open. |
| POST | `/api/financial-periods/:id/post` | Ledger post. Blocked until the Phase 8 migrations are deployed. |
| POST | `/api/financial-periods/:id/void` | Reverse posted entries. Blocked until those migrations are deployed. |
| GET | `/api/funds` | Fund balances. |
| GET | `/api/ledger` | Ledger rows. Filters: account, period, wallet. |
| GET | `/api/wallets` | Admin member balances. |
| GET | `/api/wallets/mine` | Signed-in member only. Admin is 403. |
| GET, POST | `/api/settlements` | Admin list and create. |
| GET | `/api/settlements/mine` | Signed-in member only. |
| POST | `/api/settlements/:id/post` | Debit the wallet if the locked balance covers it. |
| POST | `/api/settlements/:id/void` | Reverse a posted debit, or cancel a pending row. |
| GET, POST | `/api/proxy-worker-rates` | Append-only rate history. |
| GET, POST | `/api/proxy-payments` | List and calculate one payment per accepted proxy report. |
| GET | `/api/proxy-payments/outstanding` | Pending count and amount. |
| POST | `/api/proxy-payments/:id/pay` | Mark paid. |
| POST | `/api/proxy-payments/:id/void` | Void unless an expense is linked. |
| GET | `/api/proxy-payments/:id/events` | Payment event history. |
| GET, POST | `/api/expenses` | Account expenses. An optional fund posts `expense_debit`. |
| POST | `/api/expenses/:id/reverse` | `expense_reversal`. Does not change report gross. |

Admin pages: `/dashboard/financial-rules`, `/dashboard/financial-periods`, `/dashboard/financial-periods/[id]`, `/dashboard/funds`, `/dashboard/wallets`, `/dashboard/settlements`, `/dashboard/proxy-payments`, `/dashboard/expenses`.

### Tests

`pnpm exec tsx scripts/phase7-gate.ts` passed. The expected immutability errors were raised by the database.

`pnpm exec tsx scripts/phase8-check.ts` passed. It checked basis-point totals, integer remainder, per-account rule selection, a later rule not rewriting October reports, equal, hours, and custom distribution, inactive members left out, period overlap, duplicate calculation without rewriting the snapshot, ledger append-only, settlement overpay, one of two concurrent 600-cent settlements against a 600-cent balance, expense debit and reversal without changing gross, proxy rate history, and a duplicate proxy payment. Period post returned 409, `Apply the Phase 8 ledger migration before posting rental or remaining funds.`

The admin financial pages were opened while signed in, including a 390px-wide viewport. Creating a rule version from `/dashboard/financial-rules` stored version 3. Posting a calculated period from the detail page showed the migration message. `/dashboard/funds`, `/dashboard/wallets`, `/dashboard/settlements`, `/dashboard/expenses`, and `/dashboard/proxy-payments` rendered.

### Known limits after Phase 8

- The two Phase 8 migrations are not applied. Rental funds, remaining funds, period post, and period void do not work on the live database yet.
- A voided period cannot release its accepted reports for a replacement period.
- Financial rules cannot be edited or deactivated in place. A new version is the only change.
- There is no generic wallet adjustment. Corrections are settlement void, expense reversal, or, after the migrations, period void.
- If a member has already withdrawn a distribution, voiding that period fails because the wallet cannot go negative. Void the settlement first.
- `scripts/phase7-check.ts` is still the pre-migration check. It is not the Phase 7 gate.

## 22. Phase 9

Phase 9 adds the admin audit viewer and member audit coverage. It uses the existing `audit_logs` table. No migration was created or applied. Fitness and car rental were not changed. Phase 8 ledger behavior was not changed.

### Architecture

`audit_logs` stays append-only. `rider_audit_logs_guard` still rejects update and delete, and it still rejects an insert whose JSON contains `credentialCiphertext`, `credential_ciphertext`, or a `"password"` key. There is no second audit table and no new column. A Glovo account is resolved when the row is read: the entity itself when the entity is a Glovo account, the live shift, assignment, work report, financial rule, financial period, expense, or proxy payment when that row still exists, and otherwise `glovoAccountId` stored in `before` or `after`.

New assignment and work-report audit JSON includes `glovoAccountId` and `shiftId` on the same row that was already written. Older rows resolve the account only while the related row still exists. A deleted shift keeps the account only when the JSON already stored `glovoAccountId`. Settlements, proxy workers, and proxy rates do not belong to a Glovo account.

### Coverage

These actions already existed and were not duplicated:

- `glovo_account.created`, `updated`, `credentials_updated`, `activated`, `deactivated`
- `schedule_week.create`, `publish`, `close`
- `shift.create`, `update`, `delete` (a cancellation is `shift.update`)
- `assignment.request`, `approve`, `reject`, `cancel`, `direct_assign`, `reassign`
- `proxy_worker.create`, `update`, `activate`, `deactivate`
- `work_report.submit`, `update`, `resubmit`, `accept`, `reject`
- `financial_rule.create`
- `financial_period.create`, `calculate`, `reopen`, `post`, `void`
- `settlement.create`, `post`, `void`
- `proxy_rate.create`
- `proxy_payment.create`, `pay`, `void`
- `expense.create`, `reverse`

Distribution rows are part of `financial_period.calculate`. There is no separate distribution event and no free-form wallet or fund adjustment.

Phase 9 added the missing member events, in the same transaction as the profile change:

- `member.create` after the profile insert. Better Auth `createUser` stays outside that transaction. If the audit insert fails, the profile rolls back and the new login is removed. The password is not copied into the audit JSON.
- `member.update` when the name, phone, or notes actually change.
- `member.activate` and `member.deactivate` when the status actually changes.

An unchanged member update or status change writes nothing. Member profile triggers do not read `app.user_id`, so those writes do not call `set_config`. Schedule, assignment, work-report, and financial writes already set it where their triggers require it.

### API and UI

Both routes use `requiresAdmin`, and the service calls `requireAdminId` again. There is no create, update, or delete route.

| Method | Path | Behavior |
|---|---|---|
| GET | `/api/audit-logs` | Paginated `{ data, meta }`, newest first. Filters: `search`, `actorUserId`, `action`, `entityType`, `glovoAccountId`, `from`, `to`. Dates are Europe/Madrid calendar days. Search matches actor name, actor email, action, entity type, and entity id. It does not scan JSON. |
| GET | `/api/audit-logs/:id` | One row plus sanitized `before` and `after`. |

List rows include the actor, action, entity type, entity id, resolved Glovo account, related shift, assignment, work report, schedule week, and financial period ids when they can be recovered, and `createdAt`. Responses drop keys named `password`, `credentialCiphertext`, `credential_ciphertext`, `token`, `sessionToken`, `apiKey`, and `secret` at any depth. `loginUsername` stays, because existing Glovo account audit rows already store it and the admin account screen already shows it. It is not the password or the ciphertext.

The page is `/dashboard/audit-logs`, linked from the admin sidebar. It has the filters, a paginated table, loading, error, and empty states, and a detail dialog. The table scrolls horizontally on a narrow viewport. The page itself stays within the viewport.

### Tests

`pnpm exec tsc --noEmit` exited 0.

`pnpm exec tsx scripts/phase9-check.ts` passed against `http://localhost:3000`. Prisma printed the expected `P0001` errors for the blocked update, delete, and password insert. The script still exited 0.

- Unauthenticated list was 401. A member session was 403. Admin list and detail were 200.
- Page size 1 returned different rows on page 1 and page 2.
- Action, entity type, actor, Glovo account, and Madrid date filters returned the expected subset. Another Glovo account did not match the approval.
- `PUT` and `DELETE` on an audit id did not change the row. Direct update and delete raised `audit_logs is append-only`.
- Member create wrote one `member.create` row and the response did not contain the password. An unchanged profile update and a repeated deactivation did not add another row.
- Assignment approval wrote one `assignment.approve` row, with `glovoAccountId` and `shiftId` in the metadata. A second approve was 409 and did not add a row.
- Work report accept and reject each wrote one audit row.
- Financial rule create and expense create each wrote one audit row. Period calculate succeeded. Period post returned 409, `Apply the Phase 8 ledger migration before posting rental or remaining funds.`, and no `financial_period.post` row was committed.
- A transaction that changed member notes and then inserted an audit payload containing `"password"` rolled back both the notes and the audit insert.

The admin page was opened while signed in, including a 390px-wide viewport. Search and the action filter reduced the table to the deactivation. The detail dialog showed the before and after status and did not show a password. The sidebar includes Audit log. The page width matched the viewport, and the table scrolled inside its container.

The check left its member, Glovo accounts, schedule, accepted and rejected reports, calculated period, rule, and expense in the database. Audit rows cannot be deleted, and deleting the member user would try to null `actorUserId`, which the append-only trigger rejects.

### Known limits after Phase 9

- Period post and period void still fail until the two Phase 8 migrations are applied. Do not apply them without an explicit approval.
- A voided period still cannot release its accepted reports.
- Settlements, proxy workers, and proxy rates have no Glovo account.
- Older assignment and work-report rows resolve a Glovo account only while the related row still exists.
- `loginUsername` remains visible to admins in Glovo account audit metadata.
- There is no member view of the global audit log.

## 23. Phase 10

Phase 10 adds the admin operations dashboard and the member personal dashboard. No schema change and no migration. Fitness and car rental were not changed. Period posting and voiding were not changed. The two Phase 8 migrations stay unapplied.

### Routes

Both routes are read-only. Dates are required `YYYY-MM-DD` query parameters. A reversed range is 400. Bounds are Europe/Madrid midnight through the start of the day after `to`, using the same conversion as work reports.

| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | `/api/dashboard/admin` | admin | Operational counts, accepted performance, posted snapshot sums, current ledger balances, and recent audit rows. |
| GET | `/api/dashboard/member` | member | The caller's shifts, accepted performance, recent reports, and wallet. Admin is 403. Role `user` is 404. |

`requiresAdmin` and `requiresAuth` run first. The services call `requireAdminId` and `requireMemberProfileId` again. A member id in the query is ignored.

The admin page is `/dashboard`. The member dashboard is the top of `/member`, above the existing published-weeks list. Weeks stay at `/member#weeks`. Members do not enter `/dashboard`.

### What the date filter changes

Today, this week, this month, and a custom range are computed in Europe/Madrid. This week is Monday through Sunday. This month is the Madrid calendar month.

The range applies to scheduled shifts, accepted and submitted reports, accepted performance, completed member shifts, posted snapshot sums, and audit rows. It does not rewrite current balances.

These stay current, and the UI says so: Glovo and member counts, in-progress assignments, the pending request queue, fund balances, wallet balances, settlement totals, outstanding proxy pay, and the count of calculated periods.

### Figures

Accepted hours, orders, rates, and accepted gross come from `workReportService.performance` and `performanceMine`. That gross is accepted work-report income. It is not posted income.

Posted gross, rental, reserve, maintenance, and remaining are sums of the stored snapshot columns on reports whose `financialPeriodId` points at a period with status `posted` and whose `actualStartsAt` is in range. Calculated periods are a count only. `remainingPoolCents` and period-detail reconciliation are not shown.

Reserve and maintenance balances are sums of `fund_accounts.cachedBalanceCents` from `fundService.list`. Rental and remaining are the same sum only when those `FundKind` values exist in PostgreSQL. Until the Phase 8 enum migration is applied they are `unavailable`, not zero. Wallet total is `SUM(wallets.cachedBalanceCents)`. Outstanding proxy pay comes from `proxyPaymentService.outstanding`.

Scheduled shifts are `scheduled` shifts whose start falls in the range. Currently assigned means an approved assignment on a scheduled shift where the current instant is inside `[startsAt, endsAt)`. A completed member shift is that member's approved scheduled shift that has already ended and whose start falls in the range. Upcoming shifts are the member's future approved shifts, soonest first, capped at five for the list. The count is the full count.

Recent audit rows use the sanitized list shape from `auditLogService.list`, limited to eight, with no before/after JSON. Dashboard JSON does not include `loginUsername`, passwords, or credential ciphertext.

The member wallet block is `walletService.mine`. The balance is the ledger cache. Settlement rows are the latest 50, and the UI says that. The balance is not a sum of those rows.

### Files

Created: `schema/dashboardSchema.ts`, `app/api/features/dashboard/dashboardModule.ts`, `app/dashboard/_components/dashboardComp/admin-dashboard.tsx`, `app/(member)/member/member-dashboard.tsx`, `components/date-range-filter.tsx`, `scripts/phase10-check.ts`.

Modified: `lib/madrid-time.ts`, `app/api/features/dashboard/dashboardService.ts`, `app/api/[[...route]]/route.ts`, `app/dashboard/_components/dashboardComp/dashboardOverview.tsx`, `hooks/useDashboard.ts`, `app/(member)/member/page.tsx`, `app/(member)/member/member-ui.tsx`, and this file.

`hooks/useDashboard.ts` now requests `/api/dashboard/admin`. Dashboard queries set `staleTime` to 30 seconds. Other queries keep `staleTime: Infinity`.

### Tests

`pnpm exec tsc --noEmit` exited 0.

`pnpm exec tsx scripts/phase10-check.ts` passed against `http://localhost:3000`.

- Unauthenticated admin and member routes were 401. A reversed range was 400 for an admin.
- An admin on the member route was 403. A member on the admin route was 403. A role `user` sign-up on the member route was 404, and that user was removed.
- Dashboard JSON did not contain `loginUsername`, `credentialCiphertext`, or `password`.
- Accepted performance on the admin dashboard matched `GET /api/work-reports/performance` for the same Madrid day.
- Rental and remaining availability matched `pg_enum` for `FundKind`. With the Phase 8 enum migration unapplied, those balances are unavailable.
- A temporary future shift and an in-progress approved shift changed the scheduled count by 2 and the in-progress count by 1. The in-progress shift was not listed as upcoming for the member. Those rows were deleted.

The admin page was opened while signed in, including a 390px-wide viewport. The page width matched the viewport. Today, this week (7–13 Dec 2026), and custom dates rendered. An end date before the start date showed the range error. Rental and remaining showed unavailable. Posted amounts stayed €0.00 while calculated periods showed a count only. Recent activity used existing action names such as `member.create`, `work_report.accept`, and `financial_period.calculate`.

The member home was not signed in through the browser. The member API response and the page component were checked. A browser hydration notice on the admin page was `data-cursor-ref` attributes injected by the browser tool, the same notice recorded in Phase 5.

The check left the member `phase10-dashboard@example.com` because `member.create` wrote an audit row. It did not leave the temporary shifts, Glovo accounts, or schedule week.

### Known limits after Phase 10

- Period post and period void still fail until the two Phase 8 migrations are applied. Rental and remaining fund cards stay unavailable until those enum values exist.
- Posted snapshot totals stay 0 until a period is actually posted. A calculated period is not posted income.
- Wallet, fund, settlement, and proxy figures are current ledger values. There is no as-of balance for a past date.
- Member settlement history is still the latest 50 rows from `walletService.mine`.
- Expenses are not summarized on the dashboard. They stay on `/dashboard/expenses`.

For every future phase, start a new Cursor Chat, read PROJECT_CONTEXT.md first, inspect the actual source code, and update PROJECT_CONTEXT.md comprehensively before declaring the phase complete.
