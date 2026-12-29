# ChaosHQ (`chaoshq.app`) — Feature, Interaction & API Specification

- **Repository:** `https://github.com/jlchoike/chaoshq.app`
- **Live URL:** `https://chaoshq-hub.cloud.run`
- **Frontend:** Expo (React Native for Web) PWA (`apps/client`)
- **Backend:** Go 1.24 (`apps/api`) on Cloud Run (`us-west2`) + Firestore Enterprise (`chaoshq-db`)
- **Default Timezone & Quiet Hours:** `America/Detroit` (`21:30–06:30`)

---

## 1. UX Vocabulary Standard (Kitchen-Counter Family Voice)

ChaosHQ intentionally avoids software/PM jargon (`triage`, `diff`, `merge`, `parse`, `intake`, `logistics`, `chip`, `nudge`) in user-facing copy:

| Internal Term | User-Facing Copy |
| :--- | :--- |
| Board (`day`/`week`/`month`) | **Today**, **Week**, **Month** |
| Triage queue | **Inbox** (`Waiting` / `Added` / `Updated` / `Skipped`) |
| Paper Bridge | **Fridge Sheet** |
| Reminders | **Heads-Up** & **Do Not Disturb** |
| Logistics Chips | **Who's On It?** (`+ Pitch In`, `Jamie's on it`, `Needs someone`) |
| Linked Tasks | **Don't Forget** |
| Event | **Plan** |

---

## 2. Core Surfaces & Features

### Private Family Surface (Firebase Auth Google Sign-In)
1. **Board (`Today` / `Week` / `Month`):** Shared `selectedDate`, category colors, `private_busy` work blocks, **Don't Forget** reminders with `Clear All (N)`, **Who's On It?** helper pills, live per-run **AM Drop-Off / PM Pick-Up Riders**, **Text Today's Plan** (`navigator.share()` + clipboard fallback), and Google Calendar/Tasks push (`☁↑`).
2. **Family Playbooks (8 Templates):** 1-tap wizard for **School Carpool** (with independent AM & PM rider rosters), **Sports Season**, **Sitter / Grandparent Night**, **After-School Activities**, **Out-of-Town / Pet & House**, **Sick Day / Snow Day**, **Birthday Party / Hosting**, and **Meal Train / New Baby**. Automatically attaches a `groupTag` and creates a scoped Magic Link.
3. **Inbox (Triage Firewall):** Multi-channel capture from pasted texts, `.ics` feeds, **full-month calendar/flyer photo scanning** (Gemini `gemini-3.5-flash-lite`, up to 60 events/photo), Google Calendar pulls, Email-to-Inbox forwards, and external caregiver suggestions. Supports inline edits, `Update Plan`, `Skip`, and bulk **`Add All (N)`**.
4. **Fridge Sheet:** Ink-friendly `@media print` 7-day counter sheet with ruled "Jot Down" lines, plus photo or text capture back into Inbox.
5. **Heads-Up & Family Sharing:** Quiet-hours rules, actionable Coming Up nudges, Web Push **Phone Alerts** (+ test notice & iOS Home Screen install hint), **Magic Links**, **Multi-Member Household** invites (`/?join=<code>`, up to 6 members), and **Email-to-Inbox** address (`inbox+<alias>@chaoshq.app`).
6. **PWA & Onboarding:** `manifest.json` + icons + `sw.js` + Firestore offline cache, Guided App Install banner/modal, Offline banner, Home Screen Inbox badge, Android `share_target`, Quick-Scan Photo FAB, 5-step Welcome Tour, Quick Start 60-Second overlay, and per-screen guides (`? Guide`).

### Shared Coordination Surface (`/share/[token]` — Zero Login)
- Strictly backed by `SharedEventProjection` + optional `groupTag` scoping (strips `private_busy` blocks, `ownerId`, internal notes, and **Don't Forget** tasks).
- Permission tiers: `view_only`, `claim_logistics`, `propose_changes`.
- Supports remembered guest name, single-run claiming, 1-tap **`Claim all Tue AMs`** recurring weekday claiming, live AM/PM **`Not riding`** rider toggles, and quick carpool status updates (`Need a swap!`, `Not riding today`, `Running 5 minutes late`, `In the pickup line now`) routed into private Inbox.

---

## 3. Live HTTP API Route Map (`apps/api`)

| Surface | Method & Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| Health | `GET /v1/health` | Public | Service health & runtime status |
| Private | `GET /v1/board` | Firebase JWT | Events, tasks & pending Inbox count |
| Private | `GET /v1/triage` | Firebase JWT | List Inbox items (`?status=`) |
| Private | `POST /v1/triage/{id}/resolve` | Firebase JWT | Approve, merge, or dismiss Inbox item |
| Private | `POST /v1/intake` | Firebase JWT | Submit raw text / photo fallback to Inbox |
| Intake | `POST /v1/intake/parse` | Optional JWT | Parse single text / `.ics` note |
| Intake | `POST /v1/intake/parse-photo` | Optional JWT | Gemini Vision multi-event monthly calendar OCR |
| Private | `GET /v1/reminders/preferences` | Firebase JWT | Load quiet hours & nudge rules |
| Private | `PUT /v1/reminders/preferences` | Firebase JWT | Update quiet hours & nudge rules |
| Private | `GET /v1/reminders/pending` | Firebase JWT | Evaluate active Heads-Up nudges |
| Private | `POST /v1/reminders/push-subscription` | Firebase JWT | Persist Web Push subscription |
| Private | `GET /v1/household` | Firebase JWT | Load/create household roster, invite code & email alias |
| Private | `POST /v1/household/join` | Firebase JWT | Join household via invite code (max 6 members) |
| Private | `GET /v1/magic-links` | Firebase JWT | List household Magic Links |
| Private | `POST /v1/magic-links` | Firebase JWT | Create scoped Magic Link (`groupTag`, `permission`) |
| Shared | `GET /v1/share/{token}` | Public Token | `SharedEventProjection` filtered by `groupTag` |
| Shared | `POST /v1/share/{token}/chips/{chipId}/claim` | Public Token | Claim/unclaim helper spot (`409` on conflict) |
| Shared | `POST /v1/share/{token}/chips/claim-recurring` | Public Token | Claim/unclaim all matching weekday AM/PM runs |
| Shared | `POST /v1/share/{token}/events/{eventId}/riders` | Public Token | Toggle AM/PM rider (`riding: true/false`) |
| Shared | `POST /v1/share/{token}/proposals` | Public Token | Submit external update → Private Inbox (`pending`) |
| Shared | `POST /v1/share/{token}/follow` | Firebase JWT | Follow carpool/playbook onto your own ChaosHQ board |
| Shared | `DELETE /v1/share/{token}/follow` | Firebase JWT | Unfollow a shared carpool/playbook |
| Shared | `GET /v1/shared-groups` | Firebase JWT | List groups you organize, co-organize, or follow |
| Shared | `GET /v1/shared-groups/events` | Firebase JWT | Fetch followed shared-group events for your board |
| Shared | `POST /v1/shared-groups/{token}/co-organizer` | Firebase JWT | Promote/demote a Co-Organizer (`adminUids`) |
| Shared | `POST /v1/shared-groups/{token}/extend` | Firebase JWT | Organizer or Co-Organizer extends runs by N weeks |
| Webhook | `POST /v1/webhooks/google-calendar` | Webhook | Fast-ack Google Calendar push notification |
| Webhook | `POST /v1/webhooks/inbound-email` | Shared Secret | Cloudflare Email Worker → Private Inbox (`pending`) |
| Internal | `POST /internal/tick` | Scheduler *(GAP-04)* | Evaluate scheduled nudges idempotently |

See [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) for C4 diagrams and [`docs/PRODUCTION_READINESS.md`](PRODUCTION_READINESS.md) for the production readiness checklist and open gaps.
