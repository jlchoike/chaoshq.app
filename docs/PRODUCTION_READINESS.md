# ChaosHQ — Production Readiness Assessment & Gap Tracker

- **Assessment Date:** December 29, 2026
- **Current Environment:** Google Cloud Run (`chaoshq` in `us-west2`, Starter Tier project `innate-runway-ttpdm`), Firestore Enterprise (`chaoshq-db`), Firebase Auth, Gemini Developer API (`gemini-3.5-flash-lite`)
- **Overall Verdict:** **Ready for Private Family / Friends-and-Family Beta (1–25 households)** · **Not Yet Ready for Public Paid Launch** (4 `P0` gaps and 6 `P1` gaps identified below).

---

## Executive Summary by Domain

| Domain | Status | Summary |
| :--- | :--- | :--- |
| **1. Security & Privacy** | **PARTIAL** | Strong Firestore rules, strict Triage Firewall, and `SharedEventProjection` + `groupTag` scoping are live; secrets hygiene, `/internal/tick` auth, and photo-endpoint rate limiting are gaps (`GAP-03`, `GAP-04`, `GAP-07`). |
| **2. Multi-Member Data Model** | **GAP** | Household invite & roster exist (`households` collection), but client Firestore listeners still query by single `ownerId == uid` (`GAP-01`). |
| **3. Reliability & Concurrency** | **PARTIAL** | Cloud Run scale-to-zero + Firestore offline cache work well; Magic Link chip claiming needs Firestore `RunTransaction` for strict race-free locking (`GAP-05`), and listeners need rolling date windows (`GAP-06`). |
| **4. Push Notifications & Scheduler** | **GAP** | Client permission UI, `sw.js`, and subscription persistence are live, but server-side Web Push dispatch, VAPID keys, and Cloud Scheduler cron are not yet wired (`GAP-02`, `GAP-04`). |
| **5. Integrations (Google, Gemini, Email)** | **PARTIAL** | Gemini Vision works live on `gemini-3.5-flash-lite`; Google Workspace OAuth is still in Testing mode (`GAP-09`), and Cloudflare custom domain + Email Worker are not yet deployed (`GAP-08`). |
| **6. Observability & Alerting** | **GAP** | Basic Go `log.Printf` only; no structured JSON logging, error tracking (Sentry/Error Reporting), uptime checks, or GCP budget alerts (`GAP-10`). |
| **7. CI/CD & Testing** | **PARTIAL** | Strong unit test suite (`go test`, `go vet`, 24 Bun tests, `tsc --noEmit` via `make check`), but no GitHub Actions CI workflow or automated E2E smoke tests on PRs (`GAP-10`). |
| **8. FinOps & Cost Controls** | **PARTIAL** | Unit economics are strong (~\$0.06–\$0.08/household/mo), but photo scan caps and listener windowing must be added before public traffic (`GAP-06`, `GAP-07`). |
| **9. Legal, Privacy & Billing** | **GAP** | No Terms of Service, Privacy Policy, self-serve account/data deletion, or Stripe Checkout / Customer Portal yet (`GAP-12`). |

---

## Explicit Gap Register (Prioritized)

### P0 — Must Fix Before Public Launch

#### `GAP-01` · Multi-Member Household Shared Data Visibility
- **Current State:** `GET /v1/household` and `POST /v1/household/join` create a shared `households` document with up to 6 `memberUids`. However, `events`, `tasks`, `triage_diffs`, and `reminder_prefs` are still keyed and queried by individual `ownerId == uid` in [`householdStore.ts`](../apps/client/src/services/householdStore.ts) and [`firestore.rules`](../firestore.rules).
- **Impact:** An invited partner joins the household roster, but does not yet see the owner's live events, tasks, or Inbox on their own signed-in board.
- **Remediation:** Add `householdId` to `events`, `tasks`, `triage_diffs`, and `reminder_prefs`; update `firestore.rules` to authorize reads/writes when `request.auth.uid in get(/databases/$(database)/documents/households/$(resource.data.householdId)).data.memberUids` (or via custom auth claim); migrate existing single-user docs.

#### `GAP-02` · Server-Side Web Push / FCM Delivery & VAPID Keys
- **Current State:** [`sw.js`](../apps/client/public/sw.js) handles `push` and `notificationclick` deep links, [`pushNotifications.ts`](../apps/client/src/utils/pushNotifications.ts) requests permission and posts to `POST /v1/reminders/push-subscription`, and [`reminder_engine.go`](../apps/api/internal/reminders/reminder_engine.go) creates idempotent `sync_nudges`. However, **no outbound Web Push payload is sent yet** and `EXPO_PUBLIC_VAPID_PUBLIC_KEY` is not configured.
- **Impact:** Users can test local notifications on-device, but background scheduled Heads-Up alerts won't wake closed phones yet.
- **Remediation:** Generate VAPID keypair (or configure FCM Web Push certificate), store private key in Secret Manager, and dispatch signed Web Push payloads inside `handleInternalTick` whenever `CreateNudgeIfNotExists` returns `created == true`.

#### `GAP-03` · Secret Rotation & Google Secret Manager Migration
- **Current State:** `GEMINI_API_KEY` was shared during development and set as a plain Cloud Run environment variable; `INBOUND_EMAIL_SECRET` is not yet provisioned.
- **Impact:** Plain env vars appear in Cloud Run revision specs; keys exposed in transcripts should be rotated before public launch.
- **Remediation:** Rotate `GEMINI_API_KEY` in Google AI Studio, store `GEMINI_API_KEY`, `INBOUND_EMAIL_SECRET`, `INTERNAL_TICK_TOKEN`, and `VAPID_PRIVATE_KEY` in **Google Secret Manager**, and mount via `--set-secrets` on Cloud Run.

#### `GAP-04` · Authentication on `/internal/tick` & Cloud Scheduler Provisioning
- **Current State:** `POST /internal/tick` in [`handlers.go`](../apps/api/internal/api/handlers.go) is currently unauthenticated (reachable on the public Cloud Run URL), and the 15-minute Cloud Scheduler cron job has not been created yet (Starter Tier restriction / billing prerequisite).
- **Impact:** Anyone could invoke `/internal/tick` directly, and scheduled nudges do not run automatically yet.
- **Remediation:** Require Cloud Scheduler OIDC JWT (or constant-time `X-Internal-Tick-Secret` header from Secret Manager) on `POST /internal/tick`, and provision `family-hub-reminder-tick` (`*/15 * * * *`, `America/Detroit`) once on a standard GCP billing project.

---

### P1 — Must Fix Before Scaling Past ~100 Families

#### `GAP-05` · Firestore Transactions for Concurrent Magic Link Chip Claims
- **Current State:** `handleShareClaimChip` and `handleShareClaimRecurring` read events, validate no double-claim in Go memory, and call `UpdateEventChips`.
- **Impact:** Under simultaneous taps by two neighbors within the same ~50ms window, last-write-wins could overwrite a claim.
- **Remediation:** Wrap `UpdateEventChips` and `UpdateEventRiders` in `s.client.RunTransaction(ctx, ...)` so concurrent claims are strictly serializable at the database level.

#### `GAP-06` · Unbounded Firestore Listeners & Data Archiving
- **Current State:** [`householdStore.ts`](../apps/client/src/services/householdStore.ts) subscribes to *all* `events` and `triage_diffs` owned by the user with no date bound or limit.
- **Impact:** After 2–3 years of family usage, each app open will re-read 1,500+ historical documents, inflating Firestore read costs and slowing startup.
- **Remediation:** Scope live `events` subscriptions to a rolling window (e.g., `today - 30 days` to `today + 120 days`), fetch older months on demand when browsing **Month**, and limit resolved `triage_diffs` to the last 30 days (or add Firestore TTL policies).

#### `GAP-07` · Rate Limiting & Per-Household Gemini Vision Quota
- **Current State:** `POST /v1/intake/parse-photo` allows optional auth (so Preview Mode can test it) and has no per-IP or per-household rate limiting or monthly scan cap.
- **Impact:** Public traffic or a bot could burn through `GEMINI_API_KEY` quota or inflate paid Gemini token bills.
- **Remediation:** Require authenticated Firebase ID token on `POST /v1/intake/parse-photo`, enforce an in-memory/Firestore per-household monthly counter (e.g., 3 scans/mo on Free, 50 scans/mo on Paid), and add IP-based rate limiting on all public `/v1/share/*` and `/v1/intake/*` endpoints.

#### `GAP-08` · Custom Domain (`chaoshq.app`) TLS & Cloudflare Email Worker
- **Current State:** App is live at `https://chaoshq-hub.cloud.run`. Domain `chaoshq.app` is registered on Cloudflare, and `POST /v1/webhooks/inbound-email` is implemented, but custom domain mapping (`chaoshq.app`) and the Cloudflare Email Routing Worker forwarding `inbox+*@chaoshq.app` are not yet deployed.
- **Impact:** Magic Links and Email-to-Inbox addresses currently reference `chaoshq-hub.cloud.run` / unrouted `@chaoshq.app`.
- **Remediation:** Map `chaoshq.app` to Cloud Run (or Firebase Hosting / Cloudflare proxy), add `chaoshq.app` to Firebase Auth authorized domains and Google OAuth origins, and deploy a 20-line Cloudflare Email Worker posting to `https://chaoshq.app/v1/webhooks/inbound-email` with `X-ChaosHQ-Webhook-Secret`.

#### `GAP-09` · Google Workspace OAuth App Verification
- **Current State:** The Google OAuth 2.0 Web Client ID (`calendar.events` + `tasks` scopes) is in **Testing** mode (capped at 100 manually listed test users and shows an "Unverified app" warning).
- **Impact:** Public users cannot connect Google Calendar & Tasks until verified.
- **Remediation:** Publish Privacy Policy & Terms of Service on `chaoshq.app`, record the short OAuth scope demo video, and submit for Google OAuth verification (takes ~2–4 weeks).

#### `GAP-10` · CI/CD Pipeline, Structured Logging, Error Tracking & Budget Alerts
- **Current State:** Tests (`make check`) are run manually before deploy; Go logs plain text; no uptime probe, error alerting, or GCP billing budget alert is configured.
- **Impact:** Regressions could slip into `main`, and production errors or unexpected spend would go unnoticed.
- **Remediation:**
  1. Add `.github/workflows/ci.yml` running `make check` on every push/PR.
  2. Switch Go `log.Printf` to `log/slog` JSON structured logs (automatically parsed by Cloud Logging).
  3. Add a Cloud Monitoring uptime check on `GET /v1/health` and a **\$5/month GCP Billing Budget Alert** (50%, 90%, 100%) + Artifact Registry image cleanup policy.

---

### P2 — Before Scaling Past ~1,000 Families / Paid Launch

#### `GAP-11` · Magic Link Revocation, Expiry Cleanup & Firestore Backups
- **Current State:** Users can create and list Magic Links (`POST/GET /v1/magic-links`), and expired links return `410 Gone`, but there is no UI button to revoke an active link early, and no automated Firestore Point-in-Time Recovery (PITR) or scheduled export backup.
- **Remediation:** Add `DELETE /v1/magic-links/{token}` + "Revoke" button in [`FamilySharingPanel.tsx`](../apps/client/src/components/FamilySharingPanel.tsx), and enable Firestore PITR / weekly GCS export backups.

#### `GAP-12` · Legal Compliance, Account Deletion & Stripe Billing
- **Current State:** No Terms of Service, Privacy Policy, self-serve "Delete My Account & Family Data" button, or Stripe Checkout / Customer Portal for the planned \$25–\$29/year Household Pass.
- **Remediation:** Add `/privacy` and `/terms` static pages, implement `DELETE /v1/account` (cascading delete across all user/household collections), and integrate Stripe Checkout + Stripe Customer Portal + webhook updating `households/{id}.plan`.

---

## What *Is* Already Production-Grade Today

- **Triage Firewall Invariant:** Enforced across text, `.ics`, Google Calendar pulls, Gemini Vision monthly photos, caregiver proposals, and inbound email webhooks.
- **Privacy Boundary (`/share/[token]`):** Unit-tested `SharedEventProjection` + `groupTag` scoping strictly strips `private_busy`, `ownerId`, internal notes, and tasks.
- **Firestore Security Rules (`firestore.rules`):** Audited 5/5, strict `hasAll`/`hasOnly` field validation, owner-only access, default deny on all server-only collections (`households`, `magic_links`, `push_subscriptions`, `sync_nudges`).
- **Offline-First PWA Shell:** Service Worker with network-first HTML + cache-first hashed bundles, `Cache-Control: no-cache` on `index.html`/`sw.js`/`manifest.json`, and Firestore IndexedDB persistence.
- **Automated Test Suite (`make check`):** Go unit tests across `api`, `intake`, `reminders`, `share`, and `sync` + `go vet` + 24 client Bun unit tests (260 assertions) + `tsc --noEmit`.
