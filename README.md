# ChaosHQ (`chaoshq.app`)

**Your family's calm home base for plans, helpers, Inbox review, Playbooks, and the Fridge Sheet — sitting right on top of Google Calendar and Google Tasks.**

- **Live Preview / Production:** https://chaoshq-hub.cloud.run
- **Stack:** Go 1.24 API + Static SPA Server on Cloud Run · Expo (React Native for Web) PWA · Firestore Enterprise (`chaoshq-db`) · Firebase Auth · Google Calendar & Tasks APIs · Gemini Vision (`gemini-3.5-flash-lite`)

---

## Core Architectural Invariants

1. **The Triage Firewall:** Nothing ingested from pasted texts, full-month calendar photos, forwarded emails, fridge sheet snapshots, Google Calendar pulls, or external caregiver proposals ever mutates the family calendar directly. Every candidate change enters `triage_diffs` as `pending` ("Inbox → Waiting") for explicit approval, inline editing/merging, or dismissal.
2. **Strict Shared Privacy Boundary (`/share/[token]`):** Zero-login Magic Links are backed by `SharedEventProjection`, which strips `private_busy` work blocks, `ownerId`, internal notes, Google Calendar IDs, and internal **Don't Forget** tasks. Playbook links additionally enforce strict `groupTag` isolation so neighbors invited to a School Carpool see *only* the carpool runs.
3. **Zero-Noise Heads-Up:** Scheduled nudges respect overnight **Do Not Disturb** quiet hours (`21:30–06:30 America/Detroit`), use deterministic idempotency IDs (`<trigger>_<YYYY-MM-DD>`), and never fire when there are zero actionable deltas.

---

## Key Features

- **Board (`Today` / `Week` / `Month`) & "Who's On It?":** Shared date anchor, color-coded categories, `private_busy` work blocks, linked **Don't Forget** prep reminders, 1-tap helper claiming, and **Text Today's Plan** via native mobile Share Sheet (`navigator.share()`).
- **Family Playbooks (8 Pre-Built Workflows):** 1-tap setup for **School Carpool** (with independent per-day AM Drop-Off & PM Pick-Up rider rosters), **Sports Season**, **Sitter / Grandparent Night**, **After-School Activities**, **Out-of-Town / Pet & House**, **Sick Day / Snow Day**, **Birthday Party / Hosting**, and **Meal Train / New Baby**.
- **Full-Month Calendar Photo Scanning:** Client-side image compression + `POST /v1/intake/parse-photo` powered by Gemini Vision (`gemini-3.5-flash-lite`) extracts up to 60 events from a single wall calendar, school schedule, or flyer into **Inbox → Waiting**, with one-tap **`Add All (N)`** approval.
- **Zero-Login Scoped Magic Links (`/share/[token]`):** Neighbors, grandparents, sitters, and carpool parents can view runs, claim single spots or **`Claim all Tue AMs`** recurring runs, toggle live **`Not riding`** AM/PM rider badges, and send quick status updates (`Need a swap!`, `Running 5 min late`) without creating an account.
- **Fridge Sheet (Paper Bridge):** Ink-friendly `@media print` 7-day counter sheet with ruled "Jot Down" lines plus photo/text capture back into Inbox.
- **PWA-First Experience:** Installable manifest + icons, Guided App Install flow (1-tap native prompt on Android/Chrome, 3-step visual guide on iOS Safari), offline-first Firestore IndexedDB cache, offline status banner, Home Screen Inbox badge count, Web Push scaffolding, Android `share_target`, and 1-tap Quick-Scan Photo FAB.
- **Interactive Onboarding:** 5-step Welcome Tour, dismissible **Quick Start (60 Seconds)** card, contextual Playbooks guide, and per-screen interaction overlays (replayable anytime via `? Guide`).

---

## Repository Structure

```text
chaoshq.app/
├── apps/
│   ├── api/                        # Go HTTP API + static SPA server (Cloud Run)
│   │   ├── cmd/server/main.go      # Entrypoint, Firebase/Firestore/Vision wiring
│   │   └── internal/
│   │       ├── api/                # HTTP routes, auth middleware, sharing & intake handlers
│   │       ├── intake/             # Regex text/ICS parser + Gemini Vision photo parser
│   │       ├── models/             # Domain structs (Event, Task, TriageDiff, Household, MagicLink)
│   │       ├── reminders/          # Zero-noise quiet-hours & nudge evaluation engine
│   │       ├── share/              # SharedEventProjection, groupTag scope, recurring claim, riders
│   │       ├── store/              # HouseholdStore interface + FirestoreStore implementation
│   │       └── sync/               # Google Calendar incremental syncToken engine
│   └── client/                     # Expo (React Native for Web) PWA
│       ├── App.tsx                 # App shell, /share/[token] router, PWA & onboarding wiring
│       ├── public/                 # manifest.json, sw.js, index.html, 192/512px icons
│       └── src/
│           ├── components/         # Modals, Playbooks, Install UI, Quick Start, Family Sharing
│           ├── hooks/              # useHousehold state & API orchestration
│           ├── screens/            # Board, Inbox (Triage), Fridge Sheet, Heads-Up, SharedView
│           ├── services/           # Firestore store, Playbooks, Guide engine, PWA Install, Google Sync
│           └── utils/              # Schedule math, image compression, PWA & Web Push helpers
├── contracts/openapi.yaml          # OpenAPI 3.1 contract
├── docs/
│   ├── ARCHITECTURE.md             # C4 Model diagrams (Context, Container, Component) & sequences
│   ├── PRODUCTION_READINESS.md     # Production readiness checklist & explicit gap tracker
│   └── SPEC.md                     # Feature, interaction & API specification
├── firestore.rules                 # Firestore security rules (deployed to chaoshq-db)
└── Makefile                        # make test | make build | make check
```

---

## Local Development & Verification

### Prerequisites
- Go 1.24+
- Node.js 22+ & [Bun](https://bun.sh) (for fast client unit tests)

### Common Commands
```bash
# Run all Go unit tests, go vet, Bun client unit tests, and TypeScript typecheck
make test

# Build static Linux Go binary (./server) and Expo Web PWA bundle (./dist)
make build

# Run full test + vet + typecheck + build verification
make check
```

### Environment Variables

| Variable | Surface | Required | Description |
| :--- | :--- | :--- | :--- |
| `GCP_PROJECT_ID` | `apps/api` | Yes (Cloud) | Google Cloud project ID hosting Firestore & Firebase Auth |
| `HOUSEHOLD_TZ` | `apps/api` | No | Default household IANA timezone (default: `America/Detroit`) |
| `GEMINI_API_KEY` | `apps/api` | For Photo OCR | Google AI Studio (`AQ.*` or `AIza*`) key for Gemini Vision |
| `GEMINI_MODEL` | `apps/api` | No | Gemini model ID (default: `gemini-3.5-flash-lite`) |
| `INBOUND_EMAIL_SECRET` | `apps/api` | Recommended | Shared secret header (`X-ChaosHQ-Webhook-Secret`) for Email-to-Inbox |
| `GOOGLE_CLIENT_ID` | `apps/api` | For Google Sync | Public OAuth 2.0 Web Client ID served at runtime via `GET /v1/config` (recommended for Cloud Run) |
| `EXPO_PUBLIC_GOOGLE_CLIENT_ID` | `apps/client` | Optional (local dev) | Build-time override for the public OAuth 2.0 Web Client ID when running without the Go API |
| `EXPO_PUBLIC_VAPID_PUBLIC_KEY` | `apps/client` | For Web Push | Public VAPID key for browser `pushManager.subscribe` |

---

## Documentation Index

- **[Architecture & C4 Diagrams (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)** — C4 Level 1 (System Context), Level 2 (Containers), Level 3 (Components), and core sequence diagrams.
- **[Production Readiness & Gap Tracker (`docs/PRODUCTION_READINESS.md`)](docs/PRODUCTION_READINESS.md)** — Honest audit across Security, Reliability, Scale, Observability, CI/CD, Push, FinOps, and Legal/Billing with every gap prioritized (`P0`/`P1`/`P2`).
- **[Product & API Specification (`docs/SPEC.md`)](docs/SPEC.md)** — Detailed mode-by-mode behavior, invariants, and route map.
- **[OpenAPI Contract (`contracts/openapi.yaml`)](contracts/openapi.yaml)** — API schema definitions.
