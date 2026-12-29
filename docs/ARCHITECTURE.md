# ChaosHQ — System Architecture (C4 Model)

This document describes ChaosHQ's architecture using the **C4 Model** (Levels 1–3) plus key runtime sequence diagrams. All diagrams reflect the actual implemented codebase in [`apps/api`](../apps/api) and [`apps/client`](../apps/client).

---

## C4 Level 1 — System Context

Who uses ChaosHQ and which external systems it integrates with.

```mermaid
flowchart TB
    Parent["Person: Household Parent<br/>(Signed-in Google Account)<br/>Manages plans, Inbox, Playbooks & Fridge Sheet"]
    Neighbor["Person: Neighbor / Grandparent / Sitter<br/>(Zero-Login Guest)<br/>Claims carpool/helper spots & toggles riders via Magic Link"]

    ChaosHQ["Software System: ChaosHQ<br/>(chaoshq.app)<br/>Family schedule triage, Playbooks, Fridge Sheet & scoped sharing"]

    GoogleCal["External System: Google Calendar & Tasks<br/>(calendar/v3 & tasks/v1)<br/>System of record for events & prep tasks"]
    Gemini["External System: Google Gemini API<br/>(gemini-3.5-flash-lite)<br/>Multimodal Vision OCR for monthly calendars & flyers"]
    Firebase["External System: Firebase Auth & Firestore<br/>(chaoshq-db)<br/>Google Sign-In JWTs & real-time document store"]
    Cloudflare["External System: Cloudflare DNS & Email Routing<br/>(chaoshq.app)<br/>Custom domain & inbound email forwarding"]

    Parent -->|"Plans, scans photos, approves Inbox,<br/>prints Fridge Sheet (HTTPS / PWA)"| ChaosHQ
    Neighbor -->|"Views scoped schedule, claims runs,<br/>toggles AM/PM riders (HTTPS /share/token)"| ChaosHQ

    ChaosHQ -->|"Pulls events to Inbox & pushes<br/>confirmed plans (OAuth2 GSI)"| GoogleCal
    ChaosHQ -->|"Sends compressed calendar/flyer<br/>photos for multi-event JSON extraction"| Gemini
    ChaosHQ -->|"Verifies ID tokens & syncs<br/>real-time household state"| Firebase
    Cloudflare -->|"Forwards inbox+alias@chaoshq.app<br/>emails via webhook"| ChaosHQ
```

---

## C4 Level 2 — Container Diagram

Runtime deployable containers, data stores, and network boundaries.

```mermaid
flowchart TB
    subgraph ClientDevice["User Device (Mobile / Desktop Browser or Installed PWA)"]
        PWA["Container: Expo Web SPA<br/>(React Native Web + TypeScript)<br/>Today/Week/Month, Inbox, Playbooks, SharedView"]
        SW["Container: Service Worker (sw.js)<br/>Offline shell cache, push display,<br/>notificationclick deep-linking"]
        IDB["Container: IndexedDB Local Cache<br/>Firestore persistentLocalCache +<br/>UI guide/guest-name preferences"]
    end

    subgraph GCP["Google Cloud Platform (Project: innate-runway-ttpdm, us-west2)"]
        CloudRun["Container: Go API & SPA Server<br/>(Cloud Run, osonly24, max=1)<br/>Serves /dist + /v1/* REST API + /internal/tick"]
        Firestore["Container: Firestore Enterprise<br/>(Database: chaoshq-db)<br/>events, tasks, triage_diffs, reminder_prefs,<br/>households, magic_links, sync_nudges, push_subscriptions"]
        FBAuth["Container: Firebase Auth<br/>Google Sign-In & ID Token issuance"]
        Scheduler["Container: Cloud Scheduler (Planned/Gap)<br/>15-min cron hitting POST /internal/tick"]
    end

    GeminiAPI["External: Gemini Developer API<br/>generativelanguage.googleapis.com"]
    GWorkspace["External: Google Calendar & Tasks APIs<br/>googleapis.com"]
    CFWorker["External: Cloudflare Email Worker<br/>POST /v1/webhooks/inbound-email"]

    PWA <-->|"Offline cache & push events"| SW
    PWA <-->|"Offline reads/writes"| IDB
    PWA -->|"Google Sign-In"| FBAuth
    PWA <-->|"Real-time onSnapshot listeners<br/>(governed by firestore.rules)"| Firestore
    PWA -->|"Direct OAuth2 GSI sync<br/>(in-memory access token)"| GWorkspace
    PWA -->|"Photo OCR, Magic Links, Households,<br/>SharedView /v1/share/* (HTTPS JSON)"| CloudRun

    CloudRun -->|"Verify Bearer ID tokens"| FBAuth
    CloudRun <-->|"Admin SDK reads/writes"| Firestore
    CloudRun -->|"POST generateContent<br/>(x-goog-api-key header)"| GeminiAPI
    Scheduler -->|"POST /internal/tick"| CloudRun
    CFWorker -->|"POST /v1/webhooks/inbound-email"| CloudRun
```

---

## C4 Level 3 — Component Diagram (Backend `apps/api`)

Internal package structure of the static Go binary ([`apps/api`](../apps/api)).

```mermaid
flowchart LR
    subgraph GoBinary["Container: apps/api (Go 1.24 Static Binary)"]
        Main["cmd/server/main.go<br/>Bootstraps Firebase Auth, Firestore,<br/>VisionConfig & http.Server"]

        subgraph APIPkg["internal/api"]
            Handlers["handlers.go<br/>Board, Triage, Intake, Photo OCR,<br/>Reminders, Webhooks, SPA + no-cache"]
            ShareHandlers["sharing_handlers.go<br/>Households, Magic Links, /v1/share/*,<br/>Recurring Claim, Riders, Inbound Email, Push"]
        end

        subgraph DomainPkgs["Pure Domain Modules (100% Unit-Tested)"]
            Intake["internal/intake<br/>parser.go (text/.ics regex)<br/>vision.go (Gemini Vision multi-event)"]
            Share["internal/share<br/>projection.go (SharedEventProjection,<br/>groupTag scope, ClaimRecurringChips,<br/>ToggleRiderOnEvent, ExtractEmailAlias)"]
            Reminders["internal/reminders<br/>reminder_engine.go (quiet hours,<br/>zero-noise triggers, deep links)"]
            Sync["internal/sync<br/>google_sync.go (syncToken recovery)"]
        end

        Store["internal/store<br/>HouseholdStore interface &<br/>FirestoreStore implementation"]
        Models["internal/models<br/>Shared domain structs"]
    end

    Main --> Handlers
    Main --> Store
    Handlers --> Intake
    Handlers --> Reminders
    Handlers --> Sync
    Handlers --> Store
    ShareHandlers --> Share
    ShareHandlers --> Intake
    ShareHandlers --> Store
    Intake --> Models
    Share --> Models
    Reminders --> Models
    Store --> Models
```

---

## C4 Level 3 — Component Diagram (Frontend `apps/client`)

Internal module structure of the Expo Web PWA ([`apps/client`](../apps/client)).

```mermaid
flowchart TB
    App["App.tsx<br/>Routes /share/[token] vs AuthenticatedApp,<br/>PWA install, ?join=, share_target, Onboarding"]

    subgraph Screens["Screens"]
        Board["BoardScreen.tsx<br/>Today / Week / Month, Who's On It?,<br/>AM/PM Riders, Don't Forget, Playbooks CTA"]
        Triage["TriageScreen.tsx<br/>Inbox queue, Photo/Calendar scan,<br/>Inline diff edit, Add All (N)"]
        Paper["PaperBridgeScreen.tsx<br/>@media print 7-day Fridge Sheet<br/>+ photo/note capture"]
        RemindersUI["RemindersScreen.tsx<br/>Do Not Disturb, Coming Up nudges<br/>+ FamilySharingPanel"]
        SharedUI["SharedViewScreen.tsx<br/>Zero-login /share/[token] view,<br/>Recurring claim, AM/PM riders, quick updates"]
    end

    subgraph Overlays["Modals & Guided Overlays"]
        PlaybookUI["PlaybookModal.tsx (8 workflows)"]
        QuickStart["QuickStartOverlay.tsx & WelcomeTourModal.tsx"]
        InstallUI["InstallAppBanner.tsx & InstallAppModal.tsx"]
        QuickFab["QuickScanFab.tsx & OfflineBanner.tsx"]
    end

    subgraph Services["Hooks & Pure Services"]
        Hook["useHousehold.ts"]
        StoreClient["householdStore.ts + householdDomain.ts"]
        PlaybookEng["playbooks.ts (pure generator)"]
        GuideEng["guideEngine.ts + pwaInstall.ts"]
        GoogleSync["googleAuth.ts + workspaceSync.ts"]
        PWAUtils["pwa.ts + pushNotifications.ts + imageUpload.ts"]
    end

    App --> Screens
    App --> Overlays
    App --> Hook
    Hook --> StoreClient
    Hook --> GoogleSync
    PlaybookUI --> PlaybookEng
    Board --> PWAUtils
    Triage --> PWAUtils
    RemindersUI --> PWAUtils
    App --> GuideEng
```

---

## Core Runtime Sequences

### 1. Full-Month Calendar Photo Scan (Triage Firewall)

```mermaid
sequenceDiagram
    actor Parent
    participant PWA as Expo Web PWA
    participant API as Go API (/v1/intake/parse-photo)
    participant Gemini as Gemini 3.5 Flash-Lite
    participant FS as Firestore (chaoshq-db)

    Parent->>PWA: Selects wall calendar / school flyer photo
    PWA->>PWA: Resizes & compresses to <=1600px JPEG (canvas)
    PWA->>API: POST /v1/intake/parse-photo {imageBase64, hintMonth}
    API->>Gemini: POST generateContent (x-goog-api-key, JSON schema)
    Gemini-->>API: {"events": [ ...up to 60 dates... ]}
    API->>API: Normalize dates, times, categories & helper chips
    API-->>PWA: 200 OK {items: [...], usedVision: true}
    PWA->>FS: Batch write items to triage_diffs (status="pending")
    Note over Parent,FS: Triage Firewall: Calendar is untouched until reviewed
    Parent->>PWA: Edits/skips exceptions, taps "Add All (N)"
    PWA->>FS: Creates events + marks triage_diffs status="approved"
```

### 2. Multi-Family Carpool Magic Link (Zero-Login, Scoped)

```mermaid
sequenceDiagram
    actor Organizer as Organizer Parent
    actor Neighbor as Neighbor Parent (No Login)
    participant PWA as ChaosHQ PWA / SharedView
    participant API as Go API (/v1/share/*)
    participant FS as Firestore (chaoshq-db)

    Organizer->>PWA: Playbooks -> School Carpool (AM/PM riders, 4 wks)
    PWA->>FS: Creates Mon-Fri AM/PM events with groupTag + riders
    PWA->>API: POST /v1/magic-links {groupTag, permission="propose_changes"}
    API->>FS: Writes magic_links/{token}
    API-->>Organizer: Returns /share/{token} link

    Neighbor->>PWA: Opens /share/{token} from text message
    PWA->>API: GET /v1/share/{token}
    API->>FS: Reads magic_link + owner events
    API->>API: ProjectSharedEventsForGroup(events, groupTag)
    Note over API: Strips private_busy, other family events, notes & tasks
    API-->>Neighbor: Returns carpool-only AM/PM runs & rider rosters

    Neighbor->>API: POST /v1/share/{token}/chips/claim-recurring (All Tue AMs)
    API->>FS: Updates open Tuesday AM chips (skips already-claimed weeks)
    Neighbor->>API: POST /v1/share/{token}/events/{id}/riders (Leo -> Not riding)
    API->>FS: Updates AM run riders (PM run stays independent)
```

### 3. Neutral Shared Carpool Group: "Add to My Board" & Co-Organizer Handoff

When another carpool parent also uses ChaosHQ, they can follow the carpool onto their own board and optionally be promoted to **Co-Organizer** (`adminUids`) to extend future weeks or take over ownership without breaking zero-login access for everyone else.

```mermaid
sequenceDiagram
    actor Org as Original Organizer
    actor Sarah as Neighbor Sarah (ChaosHQ User)
    participant API as Go API (/v1/shared-groups/*)
    participant FS as Firestore (shared_groups + events)

    Sarah->>API: POST /v1/share/{token}/follow (Firebase JWT)
    API->>FS: Adds Sarah's uid to shared_groups/{token}.followerUids
    Sarah->>API: GET /v1/shared-groups/events
    API-->>Sarah: Projects carpool runs directly onto Sarah's Today/Week board

    Org->>API: POST /v1/shared-groups/{token}/co-organizer {targetUid: Sarah, promote: true}
    API->>FS: Adds Sarah's uid to shared_groups/{token}.adminUids
    Sarah->>API: POST /v1/shared-groups/{token}/extend {weeks: 2}
    API->>FS: Generates next 2 weeks of Mon-Fri carpool runs under groupTag
```
