# Project context

Handover for future work on the Glovo Rider Management System. This is the approved direction as of 7 Dec 2026. Do not rebuild authentication. Do not start a later phase until it is explicitly approved. Do not run database migrations unless that phase asks for them.

## 1. Overview

The repo is an existing Next.js starter being extended into a single-company rider operations app. Riders (members) book weekly shifts on company-owned Glovo courier accounts. Admins approve bookings, accept work reports, and settle pay. External proxy workers can be assigned shifts and paid, and they do not get login accounts.

The product is not built yet. The starter still contains an older fitness product and a car-rental marketing site. Those stay until a later cleanup is approved.

## 2. Stack

- Next.js 16.5 App Router, React 19, TypeScript strict, Tailwind CSS 4, shadcn/ui
- Prisma 7 with `@prisma/adapter-pg` and PostgreSQL. The database URL is in `prisma.config.ts`, not in the Prisma schema
- Better Auth 1.7 with the admin plugin, email/password, and Google (Google client id and secret are not set in `.env`)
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

Better Auth still owns `users`, `sessions`, `accounts`, and `verifications`. `accounts` means login providers. Glovo courier accounts are `glovo_accounts`. The Prisma schema also contains the operational models from Phase 2. The application database has not had that migration applied, so a database at `20251201035305_dev` still has only the four auth tables.

The generated client the app imports is `@/prisma/generated/client` (`prisma/generated`, gitignored). A stale client also exists at `generated/prisma`. Do not import it.

`middleware.ts` only checks that a Better Auth session cookie exists. It does not check roles. Next.js 16 warns that this file convention is deprecated in favor of `proxy`. Leave it until an auth change is approved.

## 4. Authentication and authorization

- Keep Better Auth, its four tables, sign-in, sign-up, email verification, ban, and `admin.createUser`.
- Do not add rider columns onto `users` or `accounts`. Rider data belongs on a future `member_profiles` row.
- `users.role` stays a string because the admin plugin owns it. Application values are `admin` and `member`.
- Admins stay on `/dashboard`. Members need a future route outside that layout, planned as `app/(member)/member`. A member dashboard inside `app/dashboard` will redirect them to `/profile`.
- `requiresAuth` and `requiresAdmin` live in `app/api/lib/authHandler.ts`.
- Current user API: `GET` and `PUT /api/users/me` require a session. `GET /api/users`, `GET /api/users/suggestions`, and `GET /api/users/:id` require an admin.
- Cloudinary sign, video delete, and profile image upload require a session.
- Page middleware does not protect `/api/*`. New Hono modules must apply `requiresAuth` or `requiresAdmin` themselves.

## 5. Phase 1 completed changes

Phase 1 stabilized the starter. No migration was added. Fitness and car-rental code was not removed.

- `userService` no longer selects `totalPoints`. That column does not exist. Profile and user-detail responses still include `totalPoints: 0` so the existing points UI does not crash.
- `hooks/useDashboard.ts` imported a missing module. `app/api/features/dashboard/dashboardService.ts` now exports a type only. There is no `/api/dashboard/overview` route.
- `hooks/useUserSuggestions.ts` was added because `components/ui/user-search-popover.tsx` already imported it.
- Unexpected API errors no longer return `err.stack`. Production 500s say "Internal server error".
- `app/api/places/autocomplete/route.ts` reads `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` instead of a hardcoded key.
- Button `isLoading`, badge `success` / `icon`, the user-table query type, and the reward-card import were fixed so `tsc --noEmit` passed.
- At the end of Phase 1, `tsc --noEmit` and `next build` both exited 0 with TypeScript build errors enabled.

Current `next.config.ts` again sets `typescript.ignoreBuildErrors` and `eslint.ignoreDuringBuilds` to `true`. That is a later edit. Do not treat the production build as a typecheck until those flags are off.

## 6. Important paths

- `lib/auth.ts`, `lib/auth-client.ts` — Better Auth server and client
- `lib/prisma.ts` — Prisma 7 client
- `prisma/schema.prisma`, `prisma.config.ts`, `prisma/seed.ts` — schema, URL, admin seed (`admin@gmail.com`)
- `middleware.ts` — cookie gate for `/dashboard` and `/auth`
- `app/dashboard/layout.tsx` — admin role gate
- `app/dashboard/_components/sidebar/menu.tsx` — admin navigation
- `app/dashboard/users/users-table.tsx` — pattern for admin tables
- `app/api/[[...route]]/route.ts` — register new Hono modules here
- `providers/query-provider.tsx` — default fetcher
- `schema/paginationSchema.ts`, `schema/userSchema.ts`, `schema/authSchema.ts`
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
9. Audit log: actor, action, entity, before, after. Required for money, shifts, approvals, and settings.
10. Admin and member dashboards are separate. Members never enter `/dashboard`.

## 8. Technical constraints

- Do not rename or replace Better Auth models. New tables use the existing lowercase plural style and relate to `users.id`.
- Do not store money as floats or edit a balance column without a ledger row in the same transaction.
- Lock the shift row when approving a booking. Lock the wallet row when posting a ledger entry.
- Store shifts as `timestamptz`, not local wall time.
- React Query will keep showing stale data until the mutation invalidates the exact URL key.
- `images.remotePatterns` allows every HTTPS host.
- `.env.example` has contained live-looking secrets. Do not copy secrets into docs or commits. Rotate them if they were ever real.
- `lib/auth.ts` custom `/api/auth/verify-email` looks up the token in `verifications.identifier`. Leave it unless email verification is actually failing.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are unset. Email/password auth is the working method.

## 9. Remaining phases

Do them in order. Each phase needs approval before code or a migration.

1. **Schema.** Done in Phase 2. The client is generated. Money was not seeded. The migration file exists and has not been applied to the application database.
2. **Members.** Profile API and admin member table. Role `member`. Confirm admins still reach `/dashboard` and members do not.
3. **Glovo accounts.** Admin CRUD for identity and ciphertext. Reveal is a separate authenticated endpoint, only for the member with the approved assignment. Do not return secrets from list APIs.
4. **Weeks and shifts.** Draft, publish, close. Members see published weeks only.
5. **Assignments.** Request and review, with the row lock and exclusion constraint.
6. **Work reports and performance.** Submit, accept, reject. Stats read accepted reports.
7. **Payout rules, wallets, funds, settlements.** One financial phase.
8. **Proxy workers.** Same assignment path, paid through `proxy_payments`. They have no wallet and no profit-distribution row. No login unless an optional user is linked.
9. **Audit log.** Write it from the services above, then add the admin viewer.
10. **Dashboards.** Admin overview and `app/(member)/member`, after the data they show exists.

## 10. Status

Phase 1 is complete. Phase 2 added the operational schema and migration file. It did not apply that migration to the application database, seed money, or change authentication. Admin home and settings are still placeholders. Member dashboard, scheduling, money, proxy workers, and audit behavior do not exist yet.

Do not start Phase 3 until it is explicitly approved. Applying `20261207173000_phase2_rider_schema` to the application database also needs explicit approval.

Last verified in Phase 2: `pnpm exec prisma validate`, `pnpm exec prisma generate`, and `pnpm exec tsc --noEmit` exited 0. `next.config.ts` still ignores TypeScript and ESLint errors during build. Run `tsc --noEmit` before trusting a production build.

## 11. Phase 2 schema

Generator `previewFeatures` includes `partialIndexes`. Output remains `prisma/generated`. Auth columns and the four auth models are unchanged except relation fields on `users`.

Operational models: `glovo_accounts`, `financial_rules`, `member_profiles`, `proxy_workers`, `proxy_worker_rates`, `schedule_weeks`, `shifts`, `shift_assignments`, `work_reports`, `work_report_revisions`, `financial_periods`, `financial_distribution_allocations`, `wallets`, `fund_accounts`, `ledger_entries`, `payment_settlements`, `proxy_payments`, `proxy_payment_events`, `expenses`, `audit_logs`.

Money is integer EUR cents. Rule shares are basis points and must sum to 10,000. Rules, rates, ledger rows, revisions, proxy payment events, and audit rows are append-only. Reserve and maintenance are `fund_accounts` per Glovo account. Remaining profit is pooled on `financial_periods` and split to member wallets. Rental is `rentalCents` on the accepted report, not a fund and not a payable. Reported shift expenses stay on the report and are not a reimbursement workflow. An accepted report's financial snapshot cannot be edited in place.

Migration: `prisma/migrations/20261207173000_phase2_rider_schema/migration.sql`. It starts with `BEGIN` and ends with `COMMIT`. Custom SQL adds `btree_gist`, NULL-safe checks, three exclusion constraints (`shifts_no_account_overlap`, `shift_assignments_no_assignee_overlap`, `financial_periods_no_overlap`), copy and immutability triggers, the ledger balance cache, and an audit guard that rejects credential material. The assignee exclusion covers `requested` and `approved`.

The migration was applied and rolled back on a scratch database only. A forced error before `COMMIT` left the new tables absent. The application database was checked before and after and does not contain `glovo_accounts`.

Later `migrate dev` runs can emit `DROP` statements for these custom constraints and triggers. Create those migrations with `--create-only` and remove those drops before apply. `GLOVO_CREDENTIAL_KEY` is not set in this phase and must not be committed.
