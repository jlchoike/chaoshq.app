# ChaosHQ (`chaoshq.app`) — Feature, Interaction & Mode Specification

- **Repo:** `https://github.com/jlchoike/chaoshq.app`
- **Frontend:** Expo (React Native for Web) SPA (`apps/client`)
- **Backend:** Go (`apps/api`) on Cloud Run + Firestore (Native Mode)
- **Timezone:** `America/Detroit` (default quiet hours: `21:30–06:30`)

## Core Architectural Boundaries
1. **Private Family Surface (Phase 1 Active):** Board (`Day / Week / Month`), Multi-Channel Intake, Triage Firewall, Paper Bridge, and Zero-Noise Reminders.
2. **Triage Firewall Invariant:** No external or automated input (`sms_paste`, `photo_upload`, `paper_snapshot`, `ics_poll`, or future external proposals) may mutate Google Calendar or Google Tasks directly. Every candidate change enters `triage_diffs` as `pending` first.
3. **Shared Coordination Surface (`/share/[token]` — Phase 2 Deferred):** Zero-login Magic Links filtered through `SharedEventProjection` (strips Google Calendar IDs, `private_busy` work blocks, and internal `LinkedTask` items).
4. **Native iOS Extensions (Phase 3 Deferred):** Expo CNG cloud build (`eas build --platform ios`), iOS Share Sheet, EventKit bridge, and Home Screen Widgets.

## API Contract
See [`contracts/openapi.yaml`](../contracts/openapi.yaml) for the complete OpenAPI 3.0 route map across Private, Shared (Phase 2), Webhook, and Internal Scheduler surfaces.
