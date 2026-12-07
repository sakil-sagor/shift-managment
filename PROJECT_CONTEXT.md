# Project context

Handover for future work on the Glovo Rider Management System. This is the approved direction as of 7 Dec 2026, after Phase 4.

For every future phase, start a new Cursor Chat, read PROJECT_CONTEXT.md first, inspect actual source files, and update PROJECT_CONTEXT.md again before declaring that phase complete.

Do not rebuild authentication. Do not start a later phase until it is explicitly approved. Do not run database migrations unless that phase asks for them and the change is approved.

## 1. Overview

The repo is an existing Next.js starter being extended into a single-company rider operations app. Riders (members) book weekly shifts on company-owned Glovo courier accounts. Admins approve bookings, accept work reports, and settle pay. External proxy workers can be assigned shifts and paid, and they do not get login accounts.

Phase 1 stabilized the starter. Phase 2 added the operational schema. Phase 3 added admin Glovo account management. Phase 4 added member profiles and the admin member screens. The starter still contains an older fitness product and a car-rental marketing site. Those stay until a later cleanup is approved.

## 2. Stack

- Next.js 16.5 App Router, React 19, TypeScript strict, Tailwind CSS 4, shadcn/ui
- Prisma 7 with `@prisma/adapter-pg` and PostgreSQL. The database URL is in `prisma.config.ts`, not in the Prisma schema
- Better Auth 1.7.29 with the admin plugin, email/password, and Google (Google client id and secret are not set in `.env`)
- Hono 4 on `app/api/[[...route]]/route.ts`
- TanStack Query and TanStack Table. The query client treats the first query key as a URL and uses `staleTime: Infinity`
- Yup on API input, Zod on the profile password form. Both are already installed
- IDs are ULIDs. Dates for shifts must be `timestamptz`. Operational timezone is `Europe/Madrid`
- Package manager: pnpm

Do not add dependencies without approval.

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

- Keep Better Auth, its four tables, sign-in, sign-up, email verification, ban, and `admin.createUser`. `lib/auth.ts` was not changed in Phase 4.
- Do not add rider columns onto `users` or `accounts`. Rider data belongs on `member_profiles`.
- `users.role` stays a string because the admin plugin owns it. Application values are `admin` and `member`. The plugin is called as `admin()` with no custom `roles`, so its TypeScript union is `"user" | "admin"`. At runtime, `createUser` still stores any string role unless `roles` is configured. Do not set `roles` just to type `member`: that replaces the default admin permissions and can break the existing users page.
- Public sign-up and the existing Users "Add User" action still create role `user` and do not create a member profile. Only `POST /api/members` assigns `member` and creates the profile.
- Admins stay on `/dashboard`. Members are redirected to `/profile` by `app/dashboard/layout.tsx`. The future member home is `app/(member)/member`. Do not put a member dashboard inside `app/dashboard`.
- `requiresAuth` and `requiresAdmin` live in `app/api/lib/authHandler.ts`.
- Current user API: `GET` and `PUT /api/users/me` require a session. `GET /api/users`, `GET /api/users/suggestions`, and `GET /api/users/:id` require an admin.
- Member API: admin routes use `requiresAdmin`. `GET /api/members/me` uses `requiresAuth` and loads only `session.user.id`.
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

Phase 2 added the operational schema and migration file. It did not seed money or change authentication. See section 11.

### Phase 3

Phase 3 adds admin Glovo account management. Routes live under `/api/glovo-accounts` and the page is `/dashboard/glovo-accounts`. Passwords are encrypted with AES-256-GCM before storage. The key is `GLOVO_CREDENTIAL_KEY`, a base64 value that must decode to 32 bytes. It is blank in `.env.example` and must not be committed. List and detail responses omit `credentialCiphertext`. There is no member reveal endpoint. Account writes append `audit_logs` rows for create, metadata update, credential update, activate, and deactivate. Those rows do not contain passwords or ciphertext.

Phase 3 did not run a migration. A later inspection found the Phase 2 migration already applied on the application database. See section 9.

### Phase 4

Phase 4 adds member profile management for admins and a self-only profile read. It does not add a member dashboard, scheduling, money, proxy workers, or credential reveal. No schema change and no new migration.

`POST /api/members` calls `auth.api.createUser` with role `member`, then inserts `member_profiles`. Better Auth's own transaction cannot include that insert. If the profile insert fails, the service calls `auth.api.removeUser` with the admin request headers. Duplicate email returns 409. `member_profiles.userId` is unique.

`PUT /api/members/:id` updates `users.name`, `phone`, and `notes`. It does not change role, email, password, or status. `PATCH /api/members/:id/status` sets `active` or `inactive`.

The admin UI is `/dashboard/members` and `/dashboard/members/[id]`. `:id` is the member profile id. The sidebar includes Members.

## 6. Important paths

- `lib/auth.ts`, `lib/auth-client.ts` — Better Auth server and client
- `lib/prisma.ts` — Prisma 7 client
- `prisma/schema.prisma`, `prisma.config.ts`, `prisma/seed.ts` — schema, URL, admin seed (`admin@gmail.com`)
- `middleware.ts` — cookie gate for `/dashboard` and `/auth`
- `app/dashboard/layout.tsx` — admin role gate
- `app/dashboard/_components/sidebar/menu.tsx` — admin navigation
- `app/dashboard/users/users-table.tsx` — older admin user table, still uses client `admin.createUser`
- `app/dashboard/glovo-accounts/` — pattern used by the members UI
- `app/dashboard/members/` — member table, dialogs, and details
- `app/api/[[...route]]/route.ts` — register new Hono modules here
- `app/api/features/members/` — member module and service
- `schema/memberSchema.ts` — Yup schemas and the public `Member` type
- `providers/query-provider.tsx` — default fetcher
- `schema/paginationSchema.ts`, `schema/userSchema.ts`, `schema/authSchema.ts`, `schema/glovoAccountSchema.ts`
- `components/ui/data-table.tsx`, `date-picker.tsx`, `time-picker.tsx`

## 7. Approved business requirements

1. One company. No multi-tenant model.
2. Glovo courier accounts are company assets, separate from Better Auth `accounts`. One approved rider uses an account at a time. The login id and encrypted password are stored as `loginUsername` and `credentialCiphertext`, or both are null. There is no plaintext password column. The encryption key stays outside the database in `GLOVO_CREDENTIAL_KEY`. List APIs, dashboard payloads, logs, and public endpoints must not return ciphertext or plaintext. A later authenticated reveal endpoint may decrypt only for the member who holds the approved assignment for that shift, after checking the assignment and the shift. Proxy workers do not use that endpoint. Every reveal writes an `audit_logs` row with the actor, Glovo account, shift, and time, and must not include the secret. Do not put decrypted credentials in a React Query cache or other persistent browser storage.
3. A published week contains shifts. Timezone is `Europe/Madrid`. Week starts Monday.
4. A member or a proxy worker requests a shift. Status is requested, approved, rejected, or cancelled. Overlapping requested or approved assignments for the same person are rejected. Rejected and cancelled rows do not count. A PostgreSQL exclusion constraint is the backstop, and non-cancelled shifts on one Glovo account cannot overlap either.
5. Work reports are entered in this app: minutes, orders, cancellations, gross earnings. There is no Glovo API in the first version. Performance is calculated from accepted reports.
6. Money is EUR integer cents. Percentages are basis points and must sum to 10,000. Payout rules are immutable. Each report stores the rule id it used.
7. Wallet balance comes from an append-only ledger. Reserve and maintenance are fund ledgers fed by the payout rule. Settlements post ledger entries.
8. Proxy workers have no login unless a later phase links an optional user.
9. Audit log: actor, action, entity, before, after. Required for money, shifts, approvals, and settings. Glovo account writes already append audit rows. Member profile writes do not.
10. Admin and member dashboards are separate. Members never enter `/dashboard`.

## 8. Technical constraints

- Do not rename or replace Better Auth models. New tables use the existing lowercase plural style and relate to `users.id`.
- Do not store money as floats or edit a balance column without a ledger row in the same transaction.
- Lock the shift row when approving a booking. Lock the wallet row when posting a ledger entry.
- Store shifts as `timestamptz`, not local wall time.
- React Query will keep showing stale data until the mutation invalidates the exact URL key. Member mutations invalidate every query whose first key starts with `/api/members`.
- `images.remotePatterns` allows every HTTPS host.
- `.env.example` has contained live-looking secrets. Do not copy secrets into docs or commits. Rotate them if they were ever real.
- `lib/auth.ts` custom `/api/auth/verify-email` looks up the token in `verifications.identifier`. Leave it unless email verification is actually failing.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are unset. Email/password auth is the working method.
- Installed Better Auth password length is 8 to 128. Member create validation matches that.

## 9. Database migration status

Do not run `prisma migrate dev`, `prisma migrate deploy`, or `prisma db push` unless a later phase is explicitly approved to change the schema.

Applied on the application database, inspected during Phase 4:

- `20251201035305_dev` — original Better Auth tables
- `20261207173000_phase2_rider_schema` — operational schema, including `member_profiles`
- `20261207162541` — replaces `shift_assignments_one_open` with a partial unique index on `(shiftId, assigneeKey)` where status is `requested` or `approved`. This file was already in the repo and already applied. Phase 4 did not edit it.

Phase 2 originally applied its migration on a scratch database and rolled it back. By the time Phase 4 started, the application database already had the Phase 2 migration and `20261207162541` finished. `member_profiles` exists with the schema columns. Phase 4 created one temporary member to verify the API and UI, then deleted that user, profile, session, and account. After cleanup: 1 user, role `admin`, 0 member profiles.

Later `migrate dev` runs can emit `DROP` statements for the custom Phase 2 constraints and triggers. Create those migrations with `--create-only` and remove those drops before apply. `GLOVO_CREDENTIAL_KEY` is not set and must not be committed.

## 10. Phase 2 schema

Generator `previewFeatures` includes `partialIndexes`. Output remains `prisma/generated`. Auth columns and the four auth models are unchanged except relation fields on `users`.

Operational models: `glovo_accounts`, `financial_rules`, `member_profiles`, `proxy_workers`, `proxy_worker_rates`, `schedule_weeks`, `shifts`, `shift_assignments`, `work_reports`, `work_report_revisions`, `financial_periods`, `financial_distribution_allocations`, `wallets`, `fund_accounts`, `ledger_entries`, `payment_settlements`, `proxy_payments`, `proxy_payment_events`, `expenses`, `audit_logs`.

`member_profiles`: `id`, unique `userId` with `onDelete: Restrict`, optional `phone`, `status` (`active` | `inactive`, default `active`), optional `notes`, `createdAt`, `updatedAt`.

Money is integer EUR cents. Rule shares are basis points and must sum to 10,000. Rules, rates, ledger rows, revisions, proxy payment events, and audit rows are append-only. Reserve and maintenance are `fund_accounts` per Glovo account. Remaining profit is pooled on `financial_periods` and split to member wallets. Rental is `rentalCents` on the accepted report, not a fund and not a payable. Reported shift expenses stay on the report and are not a reimbursement workflow. An accepted report's financial snapshot cannot be edited in place.

Migration: `prisma/migrations/20261207173000_phase2_rider_schema/migration.sql`. It starts with `BEGIN` and ends with `COMMIT`. Custom SQL adds `btree_gist`, NULL-safe checks, three exclusion constraints (`shifts_no_account_overlap`, `shift_assignments_no_assignee_overlap`, `financial_periods_no_overlap`), copy and immutability triggers, the ledger balance cache, and an audit guard that rejects credential material. The assignee exclusion covers `requested` and `approved`.

## 11. Phase 4 files

Created:

- `schema/memberSchema.ts`
- `app/api/features/members/memberModule.ts`
- `app/api/features/members/memberService.ts`
- `app/dashboard/members/page.tsx`
- `app/dashboard/members/members-table.tsx`
- `app/dashboard/members/members-api.ts`
- `app/dashboard/members/[id]/page.tsx`
- `app/dashboard/members/[id]/member-details.tsx`

Modified:

- `app/api/[[...route]]/route.ts` — mounts `/members`
- `app/dashboard/_components/sidebar/menu.tsx` — Members link
- `PROJECT_CONTEXT.md`

## 12. API endpoints

| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | `/api/members` | admin | Paginated `{ data, meta }`. Search name, email, and phone. |
| GET | `/api/members/me` | session | The signed-in user's profile only. 404 when that user has no profile. |
| GET | `/api/members/:id` | admin | One profile. 404 when missing. `:id` is the profile id. |
| POST | `/api/members` | admin | Creates a Better Auth user with role `member` and a profile. 201. Duplicate email is 409. |
| PUT | `/api/members/:id` | admin | Updates name, phone, and notes. |
| PATCH | `/api/members/:id/status` | admin | Body `{ status: "active" \| "inactive" }`. |

Public member fields: `id`, `userId`, `name`, `email`, `phone`, `status`, `notes`, `createdAt`, `updatedAt`. Responses omit password, sessions, accounts, and ban fields.

Existing Glovo account routes remain `/api/glovo-accounts`. Existing user routes remain `/api/users`.

## 13. Environment

No new environment variable in Phase 4.

Still required for the app: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`. Credential writes still need `GLOVO_CREDENTIAL_KEY` and fail before insert when it is unset. Google OAuth stays unset. Do not commit real secrets.

## 14. Verification from Phase 4

These commands were actually run:

- `pnpm exec prisma validate` — schema valid. No schema edit.
- `pnpm exec tsc --noEmit` — exit 0.
- `pnpm lint` — failed. Next.js 16 no longer accepts `next lint` and reports the project directory `lint` as missing.
- `pnpm exec eslint` on the new member files — did not start. `typescript-eslint` does not support the installed TypeScript 7.0.

API checks against the running app, with the seeded admin and one temporary member, then cleanup:

- Unauthenticated `GET /api/members`, `GET /api/members/me`, and `POST /api/members` returned 401.
- Admin list returned `{ data: [], meta }` before create, then the created member.
- Admin `GET /api/members/me` returned 404 because the admin has no profile.
- Create returned 201 with role stored as `member`. The response had no password or ban fields.
- Duplicate email returned 409, "A user with this email already exists".
- A second profile insert for the same `userId` failed with PostgreSQL `23505` and was rolled back.
- Missing id returned 404.
- PUT updated name, phone, and notes and ignored a submitted `role: "admin"`. The user role stayed `member`.
- PATCH set status to `inactive`.
- Search by the updated name returned that member.
- The member session could read `GET /api/members/me` and received only that profile.
- The member session received 403 for list, create, get-by-id, update, and status.
- `GET /dashboard` with the member cookie returned 307 to `/profile`.
- `GET /dashboard` with the admin cookie returned 200.
- Admin UI: members table, phone search, empty search ("No data found"), edit dialog saved a phone and the table updated, create dialog rejected a 5-character password, and the details page showed name, email, phone, status, notes, and joined date.

The temporary member was deleted. The database was left with one admin user and zero member profiles.

## 15. Known limitations

- Inactive members can still sign in. Status is not a ban.
- Sign-up and the Users admin screen still create role `user` without a member profile. `GET /api/members/me` is 404 for those users.
- Member writes do not append `audit_logs`.
- `middleware.ts` does not check roles. The dashboard layout does.
- `next.config.ts` ignores TypeScript and ESLint during `next build`. Run `tsc --noEmit` before trusting a production build.
- `pnpm lint` and ESLint cannot run on TypeScript 7 with the installed `typescript-eslint`.
- `GLOVO_CREDENTIAL_KEY` is unset, so Glovo credential writes fail before insert.
- Google sign-in is not configured.
- Member dashboard, weekly schedules, shifts, bookings, work reports, wallets, settlements, proxy workers, financial distribution, performance leaderboard, and credential reveal are not implemented.
- Admin home and settings are still placeholders. Fitness and car-rental starter screens remain.

## 16. Next phase

Do not start the next phase until it is explicitly approved.

Next phase: weeks and shifts. Draft, publish, and close a week. Timezone `Europe/Madrid`. Week starts Monday. Shifts are `timestamptz`. Members should see published weeks only, through the API that phase adds. Do not build the member dashboard route in that phase unless the phase explicitly includes it. The planned member home remains `app/(member)/member`.

Still do not implement, until their own phases:

- Shift booking or approval
- Glovo credential reveal
- Work reports and performance
- Wallets, payout rules, and settlements
- Proxy workers
- Financial distribution
- Performance leaderboard
- Audit log viewer
- Admin overview dashboard

For every future phase, start a new Cursor Chat, read PROJECT_CONTEXT.md first, inspect actual source files, and update PROJECT_CONTEXT.md again before declaring that phase complete.
