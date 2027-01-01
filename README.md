# Aura Admin

A standalone Next.js dashboard over Aura's Supabase Postgres. It is **read-only, with one exception**: the app versions behind the force-update gate. It shows:

- who the users are;
- when each one was last active, and what they last did;
- how many people were active in the last hour, 24 hours, 7 days and 30 days;
- a live activity feed;
- the app versions per store, which you can edit (see "App versions" below);
- test and sandbox users (App Review, TestFlight, Play testers, the team), which you can delete through the backend (see "Test users" below).

It is fully independent of the mobile app and the backend:

- **Separate repo:** this repo was split out of the Aura monorepo (`eb-aura-manifest-daily`, formerly `apps/admin`) with its git history. It shares no code or packages with it.
- **The database belongs to the backend.** This app connects straight to the Postgres the backend manages and reads what is there. It has **no migrations, no schema and no Supabase project config of its own**, and it must never get any: every table, column, role and policy it relies on is created by the backend repo's `supabase/migrations`. When a page needs something new from the database, add the migration in the backend repo first, then the query here.
- **No schema changes of its own:** it adds no tables, migrations or endpoints. The `app_config` table it edits, and the `admin_actions` audit log and `/v1/admin/*` endpoints behind Test users, belong to the backend's migrations and API.
- **Missing tables are expected.** A page whose table has not reached a database yet (for example `tts_usage` before its migration) shows an empty state that names the migration, instead of failing.
- **Read-only, except app versions:** the only database write is one fixed `UPDATE` of `app_config` (see Security). Deleting test users is done by the **backend**, which the dashboard calls server-to-server; the dashboard's own database connection never deletes anything.

| Page                           | What it shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Overview** `/`               | <ul><li>Active users for the last 1 hour, 24 hours, 7 days and 30 days (with DAU/WAU and DAU/MAU)</li><li>Totals, sign-ups, onboarding completion and plans</li><li>Active-by-hour chart (24 h) and daily-active chart (30 days, with sign-ups)</li><li>The people active in the last 24 hours, what people did, generation pipeline health, latest activity</li><li>Devices: people seen in the last 30 days by platform, OS version and app version, plus installs opened and never signed in</li></ul>                                        |
| **Users** `/users`             | <ul><li>Every account with last active, last action, plan, onboarding status, sign-up date, sign-in method, platform and app version, source, install location (country)</li><li>Search by name, email or user id</li><li>Filters: active in 24 h, 7 d or 30 d, inactive 30+ days, plan, onboarding, platform (or no device info yet), app version below X</li><li>Sort options (including app version, oldest first) and pagination</li><li>Filters live in the URL, so a view can be bookmarked or shared</li></ul>                            |
| **User** `/users/:id`          | <ul><li>Full activity timeline grouped by day</li><li>Active days in the last 30, usage counts</li><li>Subscription mirror, profile facts, source (Facebook, Instagram, TikTok…) and location, notification settings</li><li>Devices (each app install, then sign-in sessions) and recent generation jobs, with the device she was most likely on next to failed or unfinished ones</li></ul>                                                                                                                                                    |
| **App versions** `/app-config` | <ul><li>Per store (iOS, Android): the minimum version (below it the app is blocked until updated) and the latest version (below it the app suggests an update)</li><li>The store link and an optional message shown on the update screen</li><li>Raising the minimum needs an explicit confirmation</li><li>Apps pick changes up within about a minute</li></ul>                                                                                                                                                                                 |
| **Activity** `/activity`       | <ul><li>Every event in the last hour, 24 hours, 7 days or 30 days</li><li>Filter by action, with an option to include system events</li><li>Optional auto-refresh</li></ul>                                                                                                                                                                                                                                                                                                                                                                      |
| **AI usage** `/ai-usage`       | <ul><li>LLM cost, calls, tokens, failure rate and latency from `llm_usage` (#32, #37)</li><li>Range (today, 7/30/90 days, custom up to 92 days, UTC days) and artifact / model filters</li><li>Daily cost stacked by artifact, tokens by kind, breakdowns by artifact and model (p50/p95), failures by `error_code`, top users by cost</li><li>Test accounts (internal or sandbox) left out of top users and cost per active user unless toggled on</li><li>Warns about unpriced models; explains itself when the migration is missing</li></ul> |
| **Test users** `/test-users`   | <ul><li>Accounts with a sandbox purchase and/or in `internal_accounts`, filterable</li><li>Select up to 50, preview exactly what would be removed (rows per table, audio files), type to confirm, see a result per user</li><li>Delete the whole account (same path as in-app “Delete account”) or remove only the sandbox purchase</li><li>Mark an account as internal; audit log of every run</li></ul>                                                                                                                                        |

## Run it

Needs Node 24 (`.nvmrc`) and pnpm 11.

```bash
pnpm install
cp .env.example .env.local   # fill it in (see below)
pnpm dev                     # http://localhost:3100
```

Production:

```bash
pnpm build
pnpm start                   # port 3100
```

### Environment

| Variable                            | Required |                                                                                                                                                                                                                                                   |
| ----------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                      | yes      | <ul><li>The Postgres connection string: the same one the backend uses for migrations (Supabase → Connect → Session pooler, port 5432).</li><li>For extra safety, use a dedicated read-only role (see "Read-only role" below).</li></ul>           |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | yes      | The Clerk publishable key (Clerk dashboard → API keys). Public: it is sent to the browser.                                                                                                                                                        |
| `CLERK_SECRET_KEY`                  | yes      | The Clerk secret key. Server only.                                                                                                                                                                                                                |
| `ADMIN_TIMEZONE`                    | no       | The IANA zone for day and hour buckets and timestamps, for example `Asia/Kolkata`. Default `UTC`.                                                                                                                                                 |
| `DATABASE_SSL_CA`                   | no       | Path to the Supabase CA certificate. With it, the server certificate is verified. Without it, TLS is still encrypted but unverified, which is the backend's behaviour too.                                                                        |
| `WEB_DATABASE_URL`                  | no       | <ul><li>The **website's** Supabase project (eb-aura-manifest-daily-web), where its `/support` form saves `support_messages`. Powers **Support → Website**.</li><li>Same format as `DATABASE_URL`. Read-only; see "Website inbox" below.</li></ul> |
| `WEB_DATABASE_SSL_CA`               | no       | CA certificate for the website project. Defaults to `DATABASE_SSL_CA`.                                                                                                                                                                            |
| `ADMIN_API_URL`                     | no       | The backend's URL (`https://…`; `http://localhost` only locally). Powers **Test users**. Set together with `ADMIN_API_SECRET`.                                                                                                                    |
| `ADMIN_API_SECRET`                  | no       | At least 32 random characters, the **same value** as the backend's `ADMIN_API_SECRET`. Sent only from this server, never to a browser.                                                                                                            |

The app builds without any of these set. Missing or invalid variables are reported on the page by name only.

## Data freshness and Refresh

Changing pages never waits on the database. Each read is cached on the server (Next.js's data cache, shared by every server instance, so a cold Vercel function serves it too) and in the browser (TanStack Query, plus 5 minutes of router cache), and it stays until someone asks for new data:

- **Refresh** in the header re-reads the open page's data from the database. Other pages keep their cached data until you refresh them.
- Saving app versions or switches, or deleting test users, clears the affected data at once.
- Overview, Activity and Support have an **Auto-refresh** toggle, off by default.
- As a safety net, data older than an hour is re-read once on the next visit (`MAX_AGE_S` in `src/lib/cache.ts`).

Each page's header says when its data was read. When you add a page query, list its cache groups in `src/lib/refresh-groups.ts`; a unit test fails until you do.

## How "active" is defined

Nothing in Aura writes an activity log. `profiles.last_active_at` only follows sign-ins and session refreshes (the `sync_last_active` database job, every 15 minutes), which is enough for the backend's "inactive for 7 days" checks but too coarse here. So activity is **derived** from timestamps the app already writes.

The full list lives in [`src/lib/activity.ts`](src/lib/activity.ts). An event counts as **activity** when _she_ did it:

- **Opened the app:** taken from the session refresh (`auth.sessions.refreshed_at` / `updated_at`, or the newest `auth.refresh_tokens` row on older GoTrue). The app refreshes the session about hourly while open, and on the first open after the token has expired.
- **Account:** signed up, signed in.
- **Onboarding:** answered questions, finished.
- **Profile:** edited the profile, edited a memory, added a person or a never-include word.
- **Generation:** requested the letter, a manifest, a refine or a guided affirmation.
- **Listening:** played, finished, kept or favorited a moment.
- **Affirmations:** revealed or saved one.
- **Gratitude:** wrote an entry.
- **Notifications:** opened one, turned on push.
- **Purchases:** started a subscription, changed plan.

These are **system events**. They never count as activity. The user page lists them in their own **System activity** card, apart from **User activity**; the Activity page hides them unless you include them:

- pushes sent;
- subscription syncs (`SYNC`, `SYNC_FREE`, `SYNC_CANCELLED`): the backend re-reading the plan from RevenueCat. The app can trigger one, but so do the scheduler and store webhooks, and the row doesn't say which;
- store-side billing events: `RENEWAL`, `CANCELLATION`, `EXPIRATION`, `BILLING_ISSUE` and similar. These happen on the store's schedule, not because she opened the app.

These are **not activity at all**:

- **Cron work:** the pregenerated daily moment, the daily affirmation, milestone and winback letters.
- **Daily jobs:** `daily` and `affirmation_daily` jobs share one idempotency-key format between the cron and the app's on-open fallback, so they can't be attributed to her.

"Last active" is the newest activity event. "Active in 24 h" means at least one activity event in the last 24 hours.

Notes:

- **No listening data yet:** the app never writes `moments.played_at` or `completed_at`, so "Played / Finished a moment" never appears. Those events will show up automatically once the app starts writing those columns.
- **Plan status** follows the backend's own premium rule (`subscriptions.service.ts`): premium with no expiry, or an expiry still in the future. "Lapsed" means the user had premium at some point.

## Privacy

The dashboard shows **what kind of thing** someone did, never what they wrote:

- **Not shown:** gratitude text, letters or moment bodies, desires, memories, or people's names.
- **Page titles:** user page titles carry only a short id, never a name.
- **Indexing:** every response is `noindex`.

## Security

- **Read-only by construction.** Every page runs its queries inside one `BEGIN … READ ONLY` transaction (repeatable read, so all numbers on a page come from one snapshot), with a 20-second statement timeout. Postgres itself rejects any write, whatever role the connection string carries.
- **One write: app versions.** `updateAppConfig` in `src/lib/db.ts` is the only code that opens a writable transaction. It runs one fixed `UPDATE` of `app_config`'s four editable columns (`min_version`, `latest_version`, `store_url`, `message`) for one platform. It is called only from the `saveAppConfig` Server Function, which checks the session first and validates the values (`src/lib/app-config.ts`). The table's own constraints check them again. A save only applies if the row hasn't changed since the page loaded, so two people editing at once can't silently overwrite each other. Each save is logged on the server as `[admin/app-config] …` with the admin's email.
- **Push messages go through the backend.** The Users, user and Notifications pages send through `/v1/admin/messages` with `ADMIN_API_SECRET`. The browser asks for the next 100 people until nobody is left; if it stops, **Resume** in the history continues, and nobody gets the same message twice.
- **Test users go through the backend.** The Test users page calls `/v1/admin/*` on the backend with `ADMIN_API_SECRET`, from Server Functions that check the session first. The backend holds the service role, re-checks every safety rule and deletes through its one deletion path; see "Test users" below.
- **Devices:** device facts only (platform, model, OS, app version and build, locale, time zone, push permission), from `app_installs` and `user_devices` (#29). No advertising id, serial number or location is stored.
- **All values are bind parameters.** The only things interpolated into SQL are fixed fragments from `activity.ts`, `devices.ts`, `plan.ts` and `queries.ts`. Search escapes `LIKE` wildcards.
- **Sign-in:** [Clerk](https://clerk.com), admins only (see "Sign-in (Clerk)" below).
  - Signed-out requests are sent to `/sign-in` by `clerkMiddleware` in `src/proxy.ts`, and every page and Server Function checks again with `requireAdmin()` (`src/lib/auth.ts`).
  - An admin is a Clerk user whose public metadata is `{"role": "admin"}`. A signed-in user without it sees `/not-authorized`.
  - Sign-up is off: the Clerk instance runs in Restricted mode and the app has no sign-up page.
- **Headers:** CSP restricted to this origin plus the Clerk origins sign-in needs (set in `src/proxy.ts`), `X-Frame-Options: DENY`, `nosniff`, `no-referrer`, no `X-Powered-By`.
- **Connection pool:** small (4 connections), so the dashboard never starves the backend of pooler slots.

### Read-only role (recommended for production)

Read-only transactions already block writes. A dedicated role adds a second, independent guard: the credentials can't write even outside this app. Run this once in the Supabase SQL editor, then put the role in `DATABASE_URL`:

```sql
create role aura_admin_ro login password '<strong password>';
grant usage on schema public, auth to aura_admin_ro;
grant select on all tables in schema public to aura_admin_ro;
grant select on auth.users, auth.sessions, auth.refresh_tokens to aura_admin_ro;
alter role aura_admin_ro set default_transaction_read_only = on;
```

For the Supabase session pooler, the user is `aura_admin_ro.<project-ref>`.

**App versions with this role.** The `app_config` migration gives `aura_admin_ro` (if it exists when the migration runs) `select` on the table, `update` on only its four editable columns, and the row-level-security policies it needs. If you create the role after that migration has run, run this too:

```sql
grant select on public.app_config to aura_admin_ro;
grant update (min_version, latest_version, store_url, message) on public.app_config to aura_admin_ro;
create policy app_config_admin_select on public.app_config for select to aura_admin_ro using (true);
create policy app_config_admin_update on public.app_config for update to aura_admin_ro using (true) with check (true);
```

**Devices with this role (#30).** The device-info migration (`20261127000000_user_devices`) gives `aura_admin_ro` `select` on `app_installs` (one row per install, from the first launch) and `user_devices` (which accounts used which install), with read policies, if the role exists when it runs. If you create the role later, run:

```sql
grant select on public.app_installs, public.user_devices to aura_admin_ro;
create policy app_installs_admin_select on public.app_installs for select to aura_admin_ro using (true);
create policy user_devices_admin_select on public.user_devices for select to aura_admin_ro using (true);
```

Until the migration reaches a database, the Devices card, the users list's device column and its platform / app-version filters show an empty state instead of failing.

The save opens its transaction with `BEGIN READ WRITE`, which overrides the role's read-only default for that one statement. Every other page stays read-only.

### Website inbox (Support → Website)

The website keeps its own Supabase project. Its `/support` form writes to
`public.support_messages` there (website repo:
`supabase/migrations/20261125000000_create_support_messages.sql`), and the
admin reads it over `WEB_DATABASE_URL`, in the same read-only transactions as
every other page. Without the variable, the tab explains how to connect it;
without the table, it says to run that migration.

The table has row-level security (the website's public key may only insert),
so a dedicated read-only role needs a select policy too. Run this once in the
**website** project's SQL editor, then put the role in `WEB_DATABASE_URL`
(pooler user `aura_admin_ro.<website-project-ref>`):

```sql
create role aura_admin_ro login password '<strong password>';
grant usage on schema public to aura_admin_ro;
grant select on public.support_messages to aura_admin_ro;
create policy support_messages_admin_select on public.support_messages
  for select to aura_admin_ro using (true);
alter role aura_admin_ro set default_transaction_read_only = on;
```

The project's own `postgres` user also works (it bypasses row-level security), but the role above can only read that one table.

## Sign-in (Clerk)

Admins sign in with [Clerk](https://clerk.com). Only people you invite can get in.

1. Create a Clerk application (one for development, one for production) and copy its keys into `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` (locally in `.env.local`, in production in the host's environment variables).
2. **Turn sign-up off:** Configure → Restrictions → Sign-up mode → **Restricted**. Accounts then exist only when you invite them (Users → Invite).
3. **Mark admins:** for each admin, Users → the user → Metadata → Public: `{"role": "admin"}`. Anyone without it is turned away at `/not-authorized`, even if they have an account.
4. **Recommended, for fast page changes:** Sessions → Customize session token → `{"metadata": "{{user.public_metadata}}", "email": "{{user.primary_email_address}}"}`. The proxy and the server then read the role and email from the signed token. Without it, every page change waits on one extra Clerk API call. A role change applies within about a minute, when Clerk refreshes the token.
5. Optional: under User & authentication, allow only Google and require MFA.

The admin's email from Clerk is what the Test users audit log and the app-versions server log record.

## Test users

App Review, TestFlight and Play license testers (and the team) pile up in production, because production accepts sandbox purchases on purpose (#14). The **Test users** page removes them safely (#62).

**Who is listed.** Accounts whose `subscription_state.is_sandbox` is true and/or that are in `internal_accounts`. The list is only a suggestion: `is_sandbox` describes the current subscription, so a real customer who once tested can appear. Nothing is ever deleted automatically.

**The flow.** Tick rows in the table (up to 50) → **Clean up** opens a dialog: choose delete or reset → **Preview** (a dry run: rows per table, audio files, and who is protected and why) → type the phrase (`DELETE 7 USERS`) → per-user result with a progress bar. The audit log records the signed-in Clerk admin. The run is sent in chunks of 5 users, so no request outlasts a proxy timeout; if the connection drops, **Continue** picks up where it stopped.

**Two actions.**

- **Delete the account completely** (default): the backend's `AccountService`, exactly like in-app "Delete account" (audio files, every personal table, the auth user, then RevenueCat and PostHog best effort). Optional: also delete the installs only these users ever used, and their `llm_usage` rows (no effect until the #32 table is deployed). Shared installs are always kept.
- **Remove only the sandbox purchase**, keeping the account: resets `subscription_state` to free. Optional: also delete the RevenueCat customer, so an active sandbox subscription doesn't sync back (skipped for anyone with real purchase history).

**What protects real customers** (all enforced in the backend, `apps/backend/src/admin/`):

- RevenueCat is asked right before each user is processed. Anyone with a live **production** purchase is skipped, unless they are in `internal_accounts`. The page's “Mark as internal” refuses accounts with a live real purchase (or when RevenueCat can't be checked), so a pasted wrong id can't expose a customer; a paying team member has to be flagged by hand in SQL. If RevenueCat can't be reached, non-internal users are skipped too.
- Every delete is scoped to one previewed user id; there is no bulk `where is_sandbox` delete.
- The preview is signed and expires after 15 minutes. The backend only processes the users, mode and options in it, and checks the typed phrase again.
- Every run is written to `admin_actions`: who, when, which ids, counts per table and the result per user, with no personal content. A run has one row per preview, even if a response is lost and the run is continued. It stays after the users are gone, and the page shows the latest runs.

**Setup.**

1. Deploy the backend so migration `20261127020000_admin_sandbox_purge.sql` runs.
2. Generate a secret (`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`) and set it as `ADMIN_API_SECRET` on **both** the backend and this dashboard. Set `ADMIN_API_URL` here to the backend's URL. Restart both.
3. Make sure the backend has `REVENUECAT_SECRET_KEY`. Without it, only internal accounts can be deleted.

Without the variables, the page explains what to set. With the read-only role, the audit log needs `select` on `admin_actions`; the migration grants it when the role exists, otherwise run:

```sql
grant select on public.admin_actions to aura_admin_ro;
create policy admin_actions_admin_select on public.admin_actions for select to aura_admin_ro using (true);
```

## Deploying

The app is an ordinary Next.js server: `pnpm build`, then `pnpm start`. Deploy it on its own; nothing in the backend's deploy builds or ships it.

- **Where:** a host behind its own access control is ideal, for example Vercel with deployment protection, or a private network. Clerk sign-in is the only lock otherwise. Add the two Clerk keys to the host's environment variables before deploying.
- **Order of deploys:** when a page reads a new table or column, deploy the backend (which runs its migrations) before this app. Until then the page shows its empty state.

## Development

```bash
pnpm lint
pnpm typecheck
pnpm test          # node --test over src/**/*.test.ts
pnpm build && pnpm e2e   # Playwright smoke tests against the production build
pnpm format        # prettier, config in config/prettier.config.js

```

- **UI:** shadcn/ui on Tailwind v4 with the default neutral theme (`src/app/theme.css`, primitives in `src/components/ui`, shared admin pieces such as `PageHeader`, `SectionCard`, `StatCard`, filters and `FormField` in `src/components/admin`). Tables use one `DataTable` on TanStack Table (`src/components/data-table`).
- **How a page loads data:** the Server Component parses the URL, prefetches the page's query by calling its loader directly (`src/lib/loaders.ts`), and hands it to the browser with `<HydrationBoundary>`. The client view reads the same query with `useQuery` (`src/queries/<page>.ts`), which refetches from an admin-only GET Route Handler at `/api/admin/<page>`. Filters live in the URL through nuqs (`useListParams`), parsed by the same `parseXParams` function on the server, in the Route Handler and in the browser.
- **Writes:** App versions, switches and Test users save through Server Functions called from `useMutation`; forms use TanStack Form, confirmations use AlertDialog or Dialog, and results show as sonner toasts. Every Server Function checks the admin session itself.
- **Config:** the TypeScript, ESLint and Prettier bases live in `config/` and belong to this repo alone.
- **SQL references:** comments and empty states point at files in the backend repo (for example `supabase/migrations/…` or `apps/backend/src/…`). Those paths are in `eb-aura-manifest-daily`, not here.
- **Tests:** the pure modules in `src/lib` (`*.test.ts`) run under Node's built-in test runner. That is why they import each other with explicit `.ts` extensions, and why logic that hooks and Server Functions share (`url-state.ts`, `form-values.ts`) lives there.
- **Smoke tests:** `e2e/smoke.spec.ts` runs with no Clerk keys and no database. It checks that only `/sign-in` is reachable, that there is no sign-up page, that every page and `/api/admin` route turns a signed-out visitor away, and that the security headers are set. Run `pnpm build` first.
