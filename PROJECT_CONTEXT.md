# Project context

Handover for future work on the Glovo Rider Management System. This is the approved direction as of 7 Dec 2026, after the Phase 7 code was written. The Phase 7 migration has not been applied.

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
- `app/dashboard/_components/sidebar/menu.tsx` — admin navigation, including Schedules and Proxy workers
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
9. Audit log: actor, action, entity, before, after. Required for money, shifts, approvals, and settings. Glovo account writes and schedule/shift writes already append audit rows. Member profile writes do not.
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

Do not run `prisma migrate dev`, `prisma migrate deploy`, or `prisma db push` unless a later phase is explicitly approved to change the schema. Phase 7 created a migration file and did not apply it.

Applied on the application database, inspected again on 7 Dec 2026 after the Phase 7 code was written:

- `20251201035305_dev` — original Better Auth tables
- `20261207173000_phase2_rider_schema` — operational schema, including `member_profiles`, `schedule_weeks`, `shifts`, checks, and `shifts_no_account_overlap`
- `20261207162541` — replaces `shift_assignments_one_open` with a partial unique index on `(shiftId, assigneeKey)` where status is `requested` or `approved`. This file was already in the repo and already applied. Phase 5 did not edit it.

Phase 5 did not create or apply a migration. `prisma validate` reported the schema valid. `shifts_no_account_overlap` was still present after the schedule tests.

Phase 7 added `prisma/migrations/20261207200000_phase7_work_reports/migration.sql` and changed `work_reports` and `work_report_revisions` in `prisma/schema.prisma`. The SQL file is not applied. Phase 7 is not fully verified.

A read-only catalog check on 7 Dec 2026 found `_prisma_migrations` finished for `20251201035305_dev`, `20261207162541`, and `20261207173000_phase2_rider_schema` only. `20261207200000_phase7_work_reports` is absent. Live `financialRuleId` is still `NOT NULL` on `work_reports` and `work_report_revisions`. `reviewNote` is not a column. `work_reports`, `financial_rules`, and `shifts` each have 0 rows. The live `rider_assert_work_report_rule_account`, `rider_insert_work_report_revision`, and `rider_work_reports_before_update` functions do not mention `reviewNote`. `shifts_no_account_overlap`, `shift_assignments_no_assignee_overlap`, `financial_periods_no_overlap`, and `shift_assignments_one_open` are present. That index is still the partial unique index on `(shiftId, assigneeKey)` where status is `requested` or `approved`.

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
- Member writes do not append `audit_logs`. Schedule, shift, assignment, and proxy-worker writes do.
- `middleware.ts` does not check roles. The dashboard layout and the member layout do.
- `next.config.ts` ignores TypeScript and ESLint during `next build`. Run `tsc --noEmit` before trusting a production build.
- `pnpm lint` and ESLint cannot run on TypeScript 7 with the installed `typescript-eslint`.
- `GLOVO_CREDENTIAL_KEY` is unset, so Glovo credential writes fail before insert.
- Google sign-in is not configured.
- Published and closed weeks cannot be corrected. There is no reopen.
- Ambiguous fall-back times are stored as the earlier Madrid instant. The UI does not ask which occurrence the admin meant.
- The shift form and the assignment member list each load active records in pages of 100.
- Work-report application code is in place, but the Phase 7 migration is not applied, so report reads and writes that touch `reviewNote` or a null payout rule fail against the current database. Wallets, proxy rates and payments, financial distribution, and credential reveal are not implemented. An approved assignment that already has a work report cannot be cancelled or reassigned.
- Admin home and settings are still placeholders. Fitness and car-rental starter screens remain.

## 19. Next phase

Do not start the next phase until it is explicitly approved.

Phase 7 is not fully verified. The migration remains unapplied. `prisma/migrations/20261207200000_phase7_work_reports/migration.sql` now freezes `reviewNote`, `reviewedAt`, `reviewedByUserId`, and `submittedAt` on an accepted row. `updatedAt` stays writable, and `createdAt` is outside that freeze. Do not apply that file until a later message explicitly approves `prisma migrate deploy`. After that approval, rerun `scripts/phase7-check.ts` against the migrated database. Do not start Phase 8, wallets, ledger entries, settlements, proxy pay, or credential reveal until that is approved.

Credential reveal, if approved later, must check the approved assignment, audit the reveal without the secret, and must not return credentials from ordinary list or detail responses. Proxy assignments do not qualify. `GLOVO_CREDENTIAL_KEY` is still unset.

The member home is `app/(member)/member`. Do not put it inside `app/dashboard`.

Still do not implement, until their own phases:

- Glovo credential reveal
- Applying the Phase 7 migration and the report scenarios that need it
- Wallets, payout rules, and settlements
- Proxy worker rates and payments
- Financial distribution
- Performance leaderboard
- Audit log viewer
- Admin overview dashboard

## 20. Phase 7

Phase 7 adds work reports and performance, and it removes overnight shift creation. The migration is written and not applied. Do not seed financial rules.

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

- Phase 7 is not fully verified. The migration remains unapplied.
- Report list, detail, create, edit, accept, and reject cannot succeed until the migration is applied.
- `prisma migrate dev --create-only` cannot replay the existing migration history on a shadow database. Apply later with `prisma migrate deploy` only after explicit approval.
- Overnight shifts can no longer be created through the schedule API. A row inserted outside that API still cannot be requested or assigned.
- Accepted-report fill-once fields are for Phase 8. This phase does not calculate allocations.

For every future phase, start a new Cursor Chat, read PROJECT_CONTEXT.md first, inspect the actual source code, and update PROJECT_CONTEXT.md comprehensively before declaring the phase complete.
