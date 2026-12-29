<div align="center">
  <img src="public/logo.png" alt="PactKeeper Logo" width="96" />
  <h1>PactKeeper Admin Portal (High Counsel)</h1>
  <p>
    <strong>Central Administration, Governance &amp; Live Operations System</strong> for the Tactical Strategy RPG <strong>PactKeeper (SRPG)</strong><br />
    SEP490 — Software Engineering Capstone Project (FPT University) · Active Branch Scope: <code>develop</code>
  </p>
</div>

---

## Visual Walkthrough & Demo Media

> Watch the animated tour below covering the core Operations, LiveOps, and Security Governance modules (12 screens). All published media has browser chrome removed and sensitive infrastructure identifiers (host IPs, server paths) redacted.

<div align="center">
  <img src="docs/media/admin-portal-tour.gif" alt="PactKeeper Admin Portal Animated Walkthrough" width="100%" />
</div>

- **Full HD Walkthrough Video (MP4, 1280×704, crossfade transitions):** [Watch / Download `docs/media/admin-portal-tour.mp4`](docs/media/admin-portal-tour.mp4)
- **Full-Resolution Screenshots (13 sanitized screens):** See [Visual Showcase (UI Gallery)](#visual-showcase-ui-gallery) or browse [`docs/media/screenshots/`](docs/media/screenshots/).

---

## 1. Project Overview & System Context

**PactKeeper Admin Portal** is the internal operations and governance web application used by **Administrators**, **Moderators**, and **Technical Support** specialists to monitor live services, moderate player accounts, operate LiveOps content, reconcile PayOS billing, and handle real-time player support for **PactKeeper**.

### System Architecture & Integration Boundaries

```mermaid
flowchart LR
    Staff["Staff Operator\n(Admin / Moderator / Tech Support)"] --> SPA["Admin_Pactkeeper SPA\nReact 19 · TypeScript · Astryx UI"]
    SPA -->|"HTTPS /api/* & /hubs/*"| Proxy["Reverse Proxy\nVite Dev Proxy (3001) / Vercel Edge"]
    Proxy -->|"REST + JWT Bearer"| API["Backend_Pactkeeper\n.NET 9 API + RBAC"]
    Proxy <-->|"SignalR WebSocket"| Hubs["SignalR Hubs\nLobbyHub · SupportHub"]
    API <--> DB[("MongoDB\nGameInventoryDb & GridFS")]
    API <--> PayOS["PayOS Gateway\nOrders & HMAC Webhooks"]
    API <--> Ports["Dedicated Match Servers\nGame Ports Pool"]
```

- **Frontend SPA:** React 19 + TypeScript + Vite single-page application built on the **Astryx Design** component system (`@astryxdesign/core`, `@stylexjs/stylex`) and **Tailwind CSS v4** with a custom `pactkeeper` Light/Dark theme.
- **Backend API & Realtime Transport:** Communicates exclusively with the PactKeeper `.NET 9` Backend through relative reverse-proxied paths:
  - REST API: `/api/*` (configurable via `VITE_API_BASE_URL`, defaults to `/api`)
  - SignalR Hubs: `/hubs/*` (Lobby presence & Live Support / Ticket sync)
- **Reverse Proxy Isolation:** Local development proxies `/api` and `/hubs` via `vite.config.ts` (`VITE_BACKEND_TARGET`); production routes through Vercel Edge rewrites (`vercel.json`, excluded from Git) so upstream server origins remain decoupled from source control.
- **Workspace Productivity Features:** Role-aware sidebar with customizable tab/group ordering, `Ctrl+K` Command Palette (`CommandPalette`), built-in per-route operator guides (`pageGuides.ts`), Light/Dark theme toggle, and guided Demo Stepper presets (`DemoStepperBar`).

---

## 2. Security Architecture & Access Control

This portal operates over live player data, financial ledgers, and server infrastructure. All engineering and operational workflows follow strict defense-in-depth practices.

### 2.1 Authentication & Session Lifecycle
- **Credential-Only Sign-In:** Staff authenticate at `/login` via `POST /api/Auth/login` using provisioned credentials. Hardcoded default credentials and dev quick-fill shortcuts are intentionally excluded from source code.
- **Scoped Session Storage:** Active sessions store `adminToken`, `adminName`, `adminRole`, `adminPermissions`, and `adminLoginAt` in browser `sessionStorage` (cleared automatically when the browser tab closes or on explicit logout).
- **Automatic Session Invalidation:**
  - Client-side JWT expiry (`exp`) is verified before every outgoing Axios request (`src/api/adminClient.ts`) and polled every 30 seconds in `src/App.tsx`.
  - Any `HTTP 401 Unauthorized` response immediately clears session state, records a `SESSION_EXPIRED` event, and redirects to `/login`.
- **Self-Service Password Rotation:** Authenticated staff can update their own password through `ChangePasswordModal` in the portal header.

```mermaid
sequenceDiagram
    actor Staff as Staff Operator
    participant SPA as Admin Portal SPA
    participant API as Backend Auth / Security API
    participant Cache as RolePermissionCache
    participant DB as MongoDB

    Staff->>SPA: Submit credentials at /login
    SPA->>API: POST /api/Auth/login
    API->>DB: Load staff account & verify PBKDF2-SHA256 hash
    alt Invalid credentials or LOCKED / BANNED
        API->>DB: Write AdminLoginHistory (FAILED)
        API-->>SPA: 401 Unauthorized / 403 Forbidden
    else Valid credentials & ACTIVE
        API->>DB: Resolve AdminRoleDefinitions & log SUCCESS
        API-->>SPA: 200 OK (JWT + role + effective permissions)
        SPA->>SPA: Persist token & sanitized permissions in sessionStorage
        SPA->>API: GET /api/admin/security/me/permissions (on session load)
        API->>Cache: Validate JWT & fetch live role permissions
        API-->>SPA: Active permission keys (enforced on routes & actions)
    end
```

### 2.2 Dynamic Role-Based Access Control (RBAC)
Permissions are synchronized live from the backend (`GET /api/admin/security/me/permissions`) on session load and enforced simultaneously by backend `[RequirePermission]` attributes and frontend route/action guards (`src/utils/permissions.ts`).

- **Managed Staff Roles (3):** `Admin`, `Moderator`, and `Technical Support` (internal `Server` accounts are hidden from staff management views).
- **Admin-Exclusive Security Boundary:** `security.accounts`, `security.roles`, and `security.audit` (`/security`) are strictly locked to `Admin` and cannot be granted to non-Admin roles.
- **Strict View-Only Enforcement:** Operational modules distinguish `.view` and `.manage` permissions (e.g., `balance.view` vs `balance.manage`, `rewards.view` vs `rewards.manage`, `events.view` vs `events.manage`, `payments.view` vs `payments.manage`) and render read-only states when write privileges are absent.
- **Permission Sanitization:** Stored and fetched permission lists are validated against the canonical 23-key `PERMISSION_CATALOG`; unknown or retired keys (such as the deprecated `payments.troubleshoot`) are stripped.

#### Complete Permission & Default Role Matrix (23 Permissions / 8 Groups)

| Permission Group | Permission Key | Risk Level | Route(s) | Default: Admin | Default: Moderator | Default: Tech Support | Scope |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :--- |
| **Server & Infrastructure** | `dashboard.view` | `LOW` | `/`, `/infrastructure` | Yes | Configurable | Yes | CCU, server health, game ports & overview |
| **Server & Infrastructure** | `server.killswitch` | `CRITICAL` | `/infrastructure` | Yes | Configurable | Yes | Block logins, pause matchmaking, force-stop all |
| **Server & Infrastructure** | `system.config` | `CRITICAL` | `/infrastructure` | Yes | Configurable | Configurable | Maintenance controls, game ports, limits & flags |
| **Players & Balances** | `players.view` | `LOW` | `/players` | Yes | Yes | Configurable | Inspect profiles, story progress, inventory & history |
| **Players & Balances** | `players.ban` | `HIGH` | `/players` | Yes | Yes | Configurable | Temporary/permanent Ban, Unban & moderation notices |
| **Players & Balances** | `treasury.adjust` | `CRITICAL` | `/players` | Yes | Configurable | Configurable | Adjust Gold/Gems, stats, units, weapons, trinkets & pity |
| **Matches & Logs** | `matches.view` | `LOW` | `/matches` | Yes | Yes | Yes | View live & historical match sessions |
| **Matches & Logs** | `matches.logs` | `MEDIUM` | `/matches` | Yes | Configurable | Yes | Read, filter, copy & download match server logs |
| **Balance & Versions** | `balance.view` | `LOW` | `/balance` | Yes | Yes | Configurable | View winrate, pickrate & patch telemetry |
| **Balance & Versions** | `balance.manage` | `CRITICAL` | `/balance` | Yes | Configurable | Configurable | Publish latest/minimum versions, download URLs & notes |
| **Game Content & Economy** | `rewards.view` | `LOW` | `/rewards` | Yes | Yes | Configurable | Browse quests & reward rules (read-only) |
| **Game Content & Economy** | `rewards.manage` | `HIGH` | `/rewards` | Yes | Configurable | Configurable | Create, edit & toggle quest/reward rules |
| **Game Content & Economy** | `events.view` | `LOW` | `/events` | Yes | Configurable | Configurable | View live events, schedules & cycle status |
| **Game Content & Economy** | `events.manage` | `HIGH` | `/events` | Yes | Configurable | Configurable | Activate, re-cycle, reset progress & disable events |
| **Game Content & Economy** | `shops.manage` | `HIGH` | `/shops` | Yes | Configurable | Configurable | Schedule & manage in-game Gem shops and limits |
| **Game Content & Economy** | `gacha.manage` | `HIGH` | `/gacha` | Yes | Configurable | Configurable | Manage banners, drop-weight pools & pity thresholds |
| **Game Content & Economy** | `content.manage` | `HIGH` | `/content` | Yes | Configurable | Configurable | Manage Units, Chapters, Weapons, Trinkets & Classes (Skills read-only) |
| **Payments & Top-Up** | `payments.view` | `MEDIUM` | `/payments` | Yes | Configurable | Configurable | View PayOS VND revenue, charts, receipts & CSV export |
| **Payments & Top-Up** | `payments.manage` | `HIGH` | `/payments`, `/top-up` | Yes | Configurable | Configurable | Reconcile/cancel pending orders; create, toggle & delete Top-Up Packs |
| **Support** | `support.chat` | `LOW` | `/support` | Yes | Configurable | Yes | Reply in live SignalR chat & resolve support tickets |
| **Security & Access** | `security.accounts` | `CRITICAL` | `/security` | **Admin Only** | No | No | Create, assign role, lock/unlock & reset staff accounts |
| **Security & Access** | `security.roles` | `CRITICAL` | `/security` | **Admin Only** | No | No | Edit dynamic RBAC permission matrix |
| **Security & Access** | `security.audit` | `HIGH` | `/security` | **Admin Only** | No | No | Inspect server-authoritative Audit Logs & Login History |

### 2.3 Sensitive Action Guardrails & Server-Only Audit Trail
- **Confirmation & Rationale Modal (`SensitiveActionModal`):** High- and critical-risk operations (bans, currency edits, emergency killswitches, destructive deletions, live event/banner mutations) require a documented audit reason (minimum 5 characters or curated operational preset) and optional keyword confirmation for `CRITICAL` actions.
- **Server-Authoritative Logging:** Audit events (`POST /api/admin/audit-logs`) and login histories are sourced strictly from the backend API rather than local browser storage, recording actor identity, role, target entity, rationale, and before/after state snapshots.

### 2.4 Secret Management & Reconnaissance Prevention (CWE-200)
To prevent infrastructure enumeration and credential leakage:
- **Never commit** `.env`, `.env.*`, `*.local`, `vercel.json`, or `.vercel/` (all enforced in `.gitignore`).
- **Never store** real backend IP addresses, private VPS hostnames, internal ports, JWT signing keys, or production staff passwords in source files, comments, commit messages, or documentation.
- **Production Proxy Safety:** Always terminate client traffic over HTTPS on Vercel and forward `/api/*` and `/hubs/*` through server-side rewrites; SignalR automatically switches to proxy-safe transports in production builds (`!import.meta.env.DEV`).
- **Operational Hygiene:** Follow least-privilege role assignment, verify settled PayOS receipts before issuing Gem compensation, and rotate affected staff credentials immediately if accidental exposure is suspected.

---

## 3. Functional Modules & Capabilities

The portal exposes **14 protected operational routes** (plus `/login` and `/no-access`), grouped into three sidebar sections defined in `src/constants/navigation.ts`:

### Group 1: Operations
1. **Dashboard (`/`) — `DashboardOverview.tsx`**
   - Live KPI strip (online/in-battle players, active matches, revenue overview, server health summary) and game ports overview.
   - Unified multi-source player presence tracker (`ONLINE`, `IN BATTLE`, `OFFLINE`) powered by `playerPresenceService.ts` and `useRealtimePresence`.
2. **Infrastructure (`/infrastructure`) — `InfrastructureOps.tsx`**
   - **Health & Game Ports:** Real-time VPS CPU/RAM metrics, MongoDB status, and `GamePortsPanel` (lock/unlock ports for new matches, auto-refresh intervals 5s–30s, detection of externally occupied ports, single-match Force Stop).
   - **Emergency Access Controls:** Toggle **Block Player Logins**, **Block Matchmaking Queues**, or trigger **Force Stop All Active Matches** with audit logging.
3. **Players (`/players`) — `PlayerManagement.tsx`**
   - Searchable multi-source player directory with `PlayerInspectorModal` (account status, Gold/Gems, rank stats, owned Units/Weapons/Trinkets, gacha pity, story progress, match history).
   - Account moderation (temporary/permanent Ban & Unban), targeted or global player notifications (`Warning`, `Moderation`, `System`, `Announcement` with expiry presets), and audited currency/stats adjustments.
4. **Matches (`/matches`) — `MatchSupervision.tsx`**
   - Browse live and archived PvP, Ranked, Friendly, and Story matches by mode, player, date, or Match ID.
   - `MatchLogInspector`: Inspect raw server log files or match history logs with severity filtering (`ERROR`, `WARN`, `SYSTEM`, `INFO`), search, pagination, clipboard copy, local download, and Force Stop for hung sessions.
5. **Support (`/support`) — `LiveSupport.tsx`**
   - **Live Chat Desk:** Bidirectional SignalR messaging (`/hubs/support`) with image attachments, quick-reply templates, and deep links to related match logs.
   - **Support Tickets Workspace (`SupportTicketsPanel`):** Track player-submitted tickets, update resolution statuses, inspect CSAT ratings, and receive live SignalR updates.
6. **Payments (`/payments`) — `PaymentManagement.tsx`**
   - PayOS VND revenue analytics, daily sales trend charts (`recharts`), and status filters (`PAID`, `PENDING`, `CANCELLED`).
   - Receipt detail inspection, pending order reconciliation/cancellation (`payments.manage`), and audited **CSV export** (UTF-8 BOM formatted).

### Group 2: LiveOps & Game Management
7. **Balance & Versions (`/balance`) — `BalanceAnalytics.tsx`**
   - Match telemetry across Units, Weapons, Trinkets, and Skills with automatic outlier highlighting (`>= 60%` or `<= 40%` winrate) and direct jump links to tune stats in `/content`.
   - Client version publishing: update latest version, minimum supported version, download link, and patch notes (`balance.manage`).
8. **Quests & Rewards (`/rewards`) — `RewardManagement.tsx`**
   - Manage quest and reward rules bound to player activities (PvP/Ranked, Story, Gacha, Top-Up, Shop), target counts, conditions, and live Active/Paused toggles.
9. **Events (`/events`) — `EventManagement.tsx`**
   - Monitor and control live events (**Login 7 Days**, **X2 First Top-Up**, **Ascension Rewards**, **Visit Website**).
   - Start new custom-duration event cycles with optional player progress reset; toggling X2 First Top-Up synchronizes immediately with in-game and Web Top-Up storefronts.
10. **Shops (`/shops`) — `ShopManagement.tsx`**
    - Create and schedule permanent or limited-time Gem shops, stock Units/Weapons/Trinkets/Gems, configure `Lifetime` / `Daily (00:00 UTC)` / `Weekly (Monday UTC)` purchase limits, and toggle draft/open visibility.
11. **Gacha Banners (`/gacha`) — `GachaManagement.tsx`**
    - Create, schedule, activate, or pause summon banners and inspect draw statistics.
    - `GachaPoolEditor` + `gachaPoolValidation.ts`: Enforces exact `10,000` basis-point (`100.00%`) drop-weight balancing, duplicate reward detection, and pity threshold configuration.
12. **Game Content (`/content`) — `ContentManagement.tsx`**
    - Manages 6 SRPG definition catalogs:
      - **Editable (CRUD with guarded deletions):** Heroes/Units, Chapters/Scenes, Weapons, Trinkets, and Classes. Combat stat edits apply on the next match without a client patch.
      - **Read-Only:** **Skills** is intentionally read-only and synced directly from server reference data to prevent broken combat bindings.
13. **Top-Up Packs (`/top-up`) — `TopUpManagement.tsx`**
    - Manage storefront Gem packs and item bundles (`payments.manage`) with 6-tier `GemArt` crystal icons and shortcut to the player Web Top-Up portal.
    - Supports filtering (`All` / `Gems` / `Bundles`), creating new packs, toggling storefront availability, and guarded deletion. **In-place editing of existing packs is intentionally disabled** to preserve historical order integrity.

### Group 3: Governance (Admin Exclusive)
14. **Security & Access (`/security`) — `SecurityGovernance.tsx`**
    - Staff Account Management (create accounts, assign roles across the 3 staff tiers, lock/unlock, reset passwords).
    - Dynamic RBAC Matrix Editor (live updates synced to backend & active sessions).
    - Server-only Audit Log Viewer with before/after diff inspection and filtered CSV export.
    - Login History Monitor (successful logins, failed attempts, expired sessions, blocked access).

---

### Visual Showcase (UI Gallery)

All screenshots below are captured from the live PactKeeper Admin Portal interface and sanitized for public documentation (browser chrome stripped; host IP and server filesystem path redacted).

#### Operations Modules

| Executive Dashboard (`/`) | Infrastructure & Game Ports (`/infrastructure`) |
| :---: | :---: |
| ![Executive Dashboard](docs/media/screenshots/01-dashboard.png) | ![Infrastructure and Game Ports](docs/media/screenshots/02-infrastructure-ports.png) |
| *Live KPIs, PayOS revenue summary, game data & presence overview* | *VPS CPU/RAM, database ping & dedicated server port pool management* |

| Emergency Access Controls (`/infrastructure?tab=controls`) | Player Directory & Moderation (`/players`) |
| :---: | :---: |
| ![Emergency Access Controls](docs/media/screenshots/03-emergency-controls.png) | ![Player Management](docs/media/screenshots/04-players.png) |
| *Instant login gate, matchmaking queue pause & Force Stop All* | *Multi-source presence filters, broadcast notices & CSV export* |

| Match Supervision & Server Logs (`/matches`) | Live Support Desk (`/support`) |
| :---: | :---: |
| ![Match Supervision and Server Logs](docs/media/screenshots/05-matches-logs.png) | ![Live Support Desk](docs/media/screenshots/06-live-support.png) |
| *Match directory with live syntax-highlighted VPS log stream (host redacted)* | *Real-time SignalR support queue, quick replies & player profile jump* |

#### Monetization & LiveOps Modules

| PayOS Revenue & Ledger (`/payments`) | Balance Analytics & Releases (`/balance`) |
| :---: | :---: |
| ![PayOS Revenue Analytics](docs/media/screenshots/07-payments-revenue.png) | ![Balance Analytics](docs/media/screenshots/08-balance-analytics.png) |
| *Paid VND revenue, daily trends, order ledger & audited CSV export* | *Winrate/pickrate telemetry with automatic ≥60% / ≤40% outlier alerts* |

| Quests & Rewards (`/rewards`) | Live Events Control (`/events`) |
| :---: | :---: |
| ![Quests and Rewards](docs/media/screenshots/09-quests-rewards.png) | ![Live Events Control](docs/media/screenshots/10-events.png) |
| *Rule-driven quests with live player progress & completion tracking* | *Timed cycles for Login 7 Days & X2 First Top-Up with instant sync* |

<details>
<summary><strong>Expand Gacha Banner Editor &amp; Security Governance Screenshots (3 screens)</strong></summary>

<br />

| Gacha Banner Editor (`/gacha`) | Dynamic RBAC Matrix (`/security`) |
| :---: | :---: |
| ![Gacha Banner Editor](docs/media/screenshots/11-gacha-banners.png) | ![Dynamic RBAC Permissions](docs/media/screenshots/12-rbac-permissions.png) |
| *Schedule windows, hard pity guarantee &amp; 100.00% balanced reward pools* | *Role-based permission matrix with risk-level badges across 3 staff tiers* |

| Server-Authoritative Audit Log (`/security`) |
| :---: |
| ![Server-Authoritative Audit Log](docs/media/screenshots/13-audit-log.png) |
| *Filterable operator action trail with severity levels &amp; CSV export* |

</details>

---

## 4. Tech Stack & Project Structure

### Technology Stack (verified from `package.json`)

| Layer | Technology | Version | Purpose |
| :--- | :--- | :---: | :--- |
| **UI Runtime** | React / React DOM | `^19.2.8` | Component-based SPA rendering & `React.lazy` code splitting |
| **Language** | TypeScript | `~6.0.2` | Strict static typing & DTO contracts |
| **Build Tool** | Vite | `^8.2.0` | Dev server (port `3001`), proxy & production bundler |
| **Design System** | `@astryxdesign/core` + `@stylexjs/stylex` | `^0.7.16` / `^0.19.2` | Standardized enterprise UI primitives & theme tokens |
| **Styling** | Tailwind CSS v4 (`@tailwindcss/vite`) | `^4.3.3` | Utility styling & layout composition |
| **Routing** | React Router DOM | `^7.18.2` | Nested SPA routing & RBAC route guards |
| **State Management** | Zustand + React Context | `^5.0.15` | Client state, workspace preferences & theme mode |
| **HTTP Client** | Axios | `^1.19.0` | REST transport with JWT & 401 expiry interceptors |
| **Realtime** | `@microsoft/signalr` | `^10.0.11` | Live player presence, support chat & ticket sync |
| **Data Visualization** | Recharts | `^3.10.1` | Revenue trends & telemetry charts |
| **Icons** | Lucide React | `^1.33.0` | Consistent vector iconography |
| **Static Linter** | Oxlint | `^1.75.0` | Fast lint verification (`.oxlintrc.json`) |

### Directory Structure

```text
Admin_Pactkeeper/
├── docs/
│   └── media/
│       ├── admin-portal-tour.gif        # Auto-playing animated walkthrough (12 screens)
│       ├── admin-portal-tour.mp4        # Full HD H.264 walkthrough video (1280x704)
│       └── screenshots/                 # 13 sanitized full-resolution UI screenshots
├── public/                              # Static public assets & game imagery
├── themes/                              # Astryx theme source configuration
├── src/
│   ├── api/
│   │   ├── adminClient.ts               # Axios instance, JWT attachment & 401/expiry guard
│   │   └── matchLogApi.ts               # Match server log retrieval & formatting API
│   ├── components/
│   │   ├── ui/                          # CommandPalette, DemoStepperBar, KpiSummaryStrip,
│   │   │                                # CopyableIdChip, EmberAtmosphere, ImageLightboxModal,
│   │   │                                # ScrollableDataPanel, ScrollReveal, SkeletonBlock
│   │   ├── AstryxRoot.tsx               # Theme & Astryx provider root
│   │   ├── ChangePasswordModal.tsx      # Staff self-service password change dialog
│   │   ├── ConsolePage.tsx              # Standard page header, guide trigger & action bar
│   │   ├── GachaPoolEditor.tsx          # Basis-point balanced gacha pool editor
│   │   ├── GamePortsPanel.tsx           # Dedicated server port pool & lock controls
│   │   ├── GemArt.tsx                   # 6-tier SVG crystal graphics
│   │   ├── Header.tsx                   # Top bar, role badge, Ctrl+K & account actions
│   │   ├── Layout.tsx                   # Shell combining Sidebar, Header & DemoStepperBar
│   │   ├── LogTerminalView.tsx          # Syntax-highlighted server log renderer
│   │   ├── MatchLogInspector.tsx        # Dual-source match/VPS log explorer
│   │   ├── PlayerInspectorModal.tsx     # Full player profile, gear, story & history modal
│   │   ├── RouterLinkAdapter.tsx        # Astryx Link <-> React Router adapter
│   │   ├── SensitiveActionModal.tsx     # Mandatory audit rationale & keyword confirmation
│   │   ├── Sidebar.tsx                  # Permission-filtered & reorderable navigation
│   │   ├── SupportTicketsPanel.tsx      # Support ticket queue, status & CSAT panel
│   │   ├── SystemConfigPanel.tsx        # Standalone system configuration component
│   │   └── TechnicalDiagnosticsPanel.tsx# Standalone diagnostics component
│   ├── constants/                       # links.ts, navigation.ts, pageGuides.ts, rewardSchema.ts
│   ├── context/                         # ThemeModeProvider, WorkspacePrefsContext
│   ├── hooks/                           # useRealtimePresence, useKeyboardShortcuts,
│   │                                    # useInteractiveFeel, useThemeMode
│   ├── pages/                           # 15 page modules:
│   │   ├── Login.tsx                    # Staff authentication gateway
│   │   ├── DashboardOverview.tsx        # /
│   │   ├── InfrastructureOps.tsx        # /infrastructure
│   │   ├── PlayerManagement.tsx         # /players
│   │   ├── MatchSupervision.tsx         # /matches
│   │   ├── LiveSupport.tsx              # /support
│   │   ├── PaymentManagement.tsx        # /payments
│   │   ├── BalanceAnalytics.tsx         # /balance
│   │   ├── RewardManagement.tsx         # /rewards
│   │   ├── EventManagement.tsx          # /events
│   │   ├── ShopManagement.tsx           # /shops
│   │   ├── GachaManagement.tsx          # /gacha
│   │   ├── ContentManagement.tsx        # /content
│   │   ├── TopUpManagement.tsx          # /top-up
│   │   └── SecurityGovernance.tsx       # /security
│   ├── services/                        # 8 domain service modules (adminSecurityService,
│   │                                    # balanceService, gameEventService, playerPresenceService,
│   │                                    # rewardRuleService, shopService, systemConfigService,
│   │                                    # technicalDiagnosticsService)
│   ├── styles/                          # Custom interaction styles
│   ├── themes/pactkeeper/               # Compiled Astryx PactKeeper theme artifacts
│   ├── types/                           # Shared TypeScript interfaces & union types
│   ├── utils/                           # authSession, gachaPoolValidation, logFormat,
│   │                                    # navLayout, permissions, presence, presenceAstryx
│   ├── App.tsx                          # Root router, session watcher & RBAC guards
│   └── main.tsx                         # Application bootstrap
├── .gitignore                           # Excludes .env*, vercel.json, .vercel, dist, node_modules
├── .oxlintrc.json                       # Oxlint rule configuration
├── package.json                         # Dependencies & npm scripts
├── tsconfig.json                        # TypeScript project references
└── vite.config.ts                       # Vite dev server (port 3001) & dynamic API/Hub proxy
```

---

## 5. Environment Configuration & Local Development

### Prerequisites
- **Node.js:** LTS `v18+` (recommended `v20+` or `v22+`) and **npm**
- A running instance of **PactKeeper Backend** (`.NET 9` API, default local port `5276`)

### Step-by-Step Setup

1. **Clone and switch to `develop`:**
   ```bash
   git clone https://github.com/VHoangThang2004/Admin_Pactkeeper.git
   cd Admin_Pactkeeper
   git checkout develop
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Create a local `.env` file (never commit this file):**
   ```env
   # Target backend origin used by Vite's dev proxy for /api and /hubs
   VITE_BACKEND_TARGET=http://localhost:5276

   # Optional: override client API base path (defaults to /api)
   # VITE_API_BASE_URL=/api
   ```
   > On Windows PowerShell:
   > ```powershell
   > Set-Content -Path .env -Value "VITE_BACKEND_TARGET=http://localhost:5276"
   > ```

4. **Start the development server:**
   ```bash
   npm run dev
   ```
   The portal starts at `http://localhost:3001` with automatic proxying for `/api` and WebSocket `/hubs`.

### Available NPM Scripts

| Script | Command | Purpose |
| :--- | :--- | :--- |
| `npm run dev` | `vite` | Start local development server on port `3001` |
| `npm run lint` | `oxlint` | Run static lint checks across all TypeScript/TSX files |
| `npm run build` | `tsc -b && vite build` | Run full TypeScript project build check and bundle production assets into `dist/` |
| `npm run preview` | `vite preview` | Preview the compiled production bundle locally |
| `npm run astryx` | Astryx CLI | Design system theme CLI tooling |

---

## 6. Software Development Process, Quality Gates & Security Checklist

### Branching & Release Workflow
- **`develop`:** Primary active integration branch for feature work, bug fixes, and UI/RBAC refinements.
- **`main`:** Production-ready release branch merged from `develop` via reviewed Pull Requests.
- **Commit Convention:** Conventional Commits (`feat(...)`, `fix(...)`, `refactor(...)`, `docs(...)`).

### Pre-Commit / Pre-PR Verification Gates
Run these checks locally before opening a Pull Request:
```bash
# 1. TypeScript strict compilation check (no output emitted)
npx tsc -b --noEmit

# 2. Static lint check (must report 0 warnings and 0 errors)
npm run lint

# 3. Full production bundle verification
npm run build
```

> **Testing Scope Transparency:** Automated static verification (`tsc -b` and `oxlint`) runs directly inside this repository. Automated backend unit tests (xUnit) and API integration tests live in `Backend_Pactkeeper/Tests`. Frontend automated unit/E2E tests (e.g., Vitest / Playwright) are not yet configured in `package.json`; UI and RBAC flows are currently verified through manual role-based test scenarios.

### Pre-Deployment Security Checklist
- [ ] Run `git status` and confirm `.env`, `.env.*`, `vercel.json`, and `.vercel/` are untracked/ignored.
- [ ] Confirm no real backend IP addresses, private hostnames, tokens, or staff credentials were added to source code or docs.
- [ ] Verify RBAC enforcement across all 3 roles (`Admin`, `Moderator`, `Technical Support`), including view-only restrictions and `/security` Admin-only blocking.
- [ ] Verify `HTTP 401` and expired JWT handling redirects cleanly to `/login` and clears `sessionStorage`.
- [ ] Verify `npm run lint` and `npm run build` pass with zero errors.

---

## 7. Production Deployment & Automated CI/CD (GitHub Actions + Vercel)

Because `vercel.json` contains the upstream proxy destination and is intentionally excluded from Git, production deployments run via **GitHub Actions** ([`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml)), which generates `vercel.json` dynamically from GitHub Secrets and deploys using the **Vercel CLI**.

### 7.1 Automated CI/CD Pipeline (Recommended)
- **CI Gate (`ci` job):** Runs on every push and Pull Request targeting `develop` or `main` — checks CWE-200 file hygiene (ensuring `.env*`, `vercel.json`, and `.vercel/*` are untracked), then executes `npm ci`, `npx tsc -b --noEmit`, `npm run lint`, and `npm run build`.
- **Auto-Deploy (`deploy-production` job):** Runs automatically after `ci` passes on every push to `main` (or manually via **Actions → Run workflow**). It generates `vercel.json` from `BACKEND_ORIGIN`, runs `vercel pull`, `vercel build --prod`, and `vercel deploy --prebuilt --prod --yes`, then performs post-deploy smoke checks on `/` and `/login`.

#### Required GitHub Repository Secrets
Configure these under **GitHub Repo → Settings → Secrets and variables → Actions**:

| Secret | Required | Source |
| :--- | :---: | :--- |
| `VERCEL_TOKEN` | Yes | Vercel Dashboard → Account Settings → Tokens |
| `VERCEL_ORG_ID` | Yes | `projects[0].orgId` in local `.vercel/repo.json` (or Vercel Team Settings) |
| `VERCEL_PROJECT_ID` | Yes | `projects[0].id` in local `.vercel/repo.json` (or Vercel Project Settings) |
| `BACKEND_ORIGIN` | Yes | Upstream Backend origin (e.g. `https://api.example.com`, no trailing slash) |
| `PROD_PUBLIC_URL` | Optional | Production custom domain for post-deploy smoke checks |

### 7.2 Manual Deployment Fallback (Local Vercel CLI)
If deploying manually from a local machine, create an ignored `vercel.json` (never commit):
```json
{
  "rewrites": [
    {
      "source": "/api/:path*",
      "destination": "https://<your-backend-host>/api/:path*"
    },
    {
      "source": "/hubs/:path*",
      "destination": "https://<your-backend-host>/hubs/:path*"
    },
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```
> Replace `<your-backend-host>` with your actual backend origin only in your local/ignored `vercel.json`. Prefer HTTPS between Vercel and the upstream backend whenever TLS is configured.

```bash
npm i -g vercel
vercel login
vercel --prod
```

---

## 8. Operator Quick Runbook

1. **Signing In (`/login`):** Select your staff role (`Admin`, `Moderator`, or `Tech Support`) and sign in with credentials provisioned by an Administrator. If your account has no assigned permissions, the portal routes to `/no-access`.
2. **Handling Live Incidents (`/infrastructure` & `/matches`):**
   - Inspect VPS CPU/RAM, database latency, and port allocation in **Infrastructure**.
   - Lock problematic game ports, Force Stop individual stuck matches in **Matches**, or engage emergency killswitches (`Block Logins`, `Block Matchmaking`, `Force Stop All`) with a documented audit rationale.
3. **Player Moderation & Billing Support (`/players`, `/payments`, `/support`):**
   - Cross-check PayOS receipts in **Payments** before adjusting Gem balances in **Players**.
   - Record the related ticket ID or order code in the mandatory audit reason modal when applying bans or treasury adjustments.
4. **LiveOps Rotations (`/events`, `/gacha`, `/shops`, `/content`, `/top-up`):**
   - Validate gacha pools to exactly `100.00%` (`10,000` bp) before activating banners.
   - To replace an active Top-Up Pack, disable storefront visibility on the old pack and create a new pack entry rather than mutating historical SKUs.

---

## 9. Implementation Progress & Roadmap

### Current Status on `develop`

| Module / Area | Route / Scope | Status | Primary Codebase Evidence |
| :--- | :--- | :---: | :--- |
| **Auth, Session Expiry & Dynamic RBAC (23 permissions)** | `/login`, `/security`, global guards | **Implemented** | `Login.tsx`, `App.tsx`, `adminClient.ts`, `permissions.ts`, `authSession.ts` |
| **Dashboard & Multi-Source Presence** | `/` | **Implemented** | `DashboardOverview.tsx`, `playerPresenceService.ts`, `useRealtimePresence.ts` |
| **Infrastructure, Game Ports & Killswitches** | `/infrastructure` | **Implemented** | `InfrastructureOps.tsx`, `GamePortsPanel.tsx`, `systemConfigService.ts` |
| **Player Directory, Inspector, Bans & Notifications** | `/players` | **Implemented** | `PlayerManagement.tsx`, `PlayerInspectorModal.tsx` |
| **Match Supervision & Server Log Inspector** | `/matches` | **Implemented** | `MatchSupervision.tsx`, `MatchLogInspector.tsx`, `matchLogApi.ts` |
| **Live Support Chat & Support Tickets (SignalR + CSAT)** | `/support` | **Implemented** | `LiveSupport.tsx`, `SupportTicketsPanel.tsx` |
| **PayOS Ledger, Reconciliation & CSV Export** | `/payments` | **Implemented** | `PaymentManagement.tsx` |
| **Top-Up Packs Storefront Catalog** | `/top-up` | **Implemented** | `TopUpManagement.tsx`, `GemArt.tsx` |
| **Balance Analytics & Version Releases** | `/balance` | **Implemented** | `BalanceAnalytics.tsx`, `balanceService.ts` |
| **Quests & Reward Rules** | `/rewards` | **Implemented** | `RewardManagement.tsx`, `rewardRuleService.ts` |
| **Live Events Control & Cycle Management** | `/events` | **Implemented** | `EventManagement.tsx`, `gameEventService.ts` |
| **In-Game Gem Shops** | `/shops` | **Implemented** | `ShopManagement.tsx`, `shopService.ts` |
| **Gacha Banners & Basis-Point Pool Validation** | `/gacha` | **Implemented** | `GachaManagement.tsx`, `GachaPoolEditor.tsx`, `gachaPoolValidation.ts` |
| **SRPG Game Content CMS (5 CRUD + Read-Only Skills)** | `/content` | **Implemented** | `ContentManagement.tsx` |
| **Security Governance & Server-Only Audit/Login Logs** | `/security` | **Implemented** | `SecurityGovernance.tsx`, `adminSecurityService.ts`, `SensitiveActionModal.tsx` |
| **Workspace UX (Theme, Nav Reorder, Ctrl+K, Guides)** | Global shell | **Implemented** | `Sidebar.tsx`, `Header.tsx`, `CommandPalette.tsx`, `pageGuides.ts` |

### Planned / Future Enhancements
- [ ] **Automated Frontend Test Suite:** Add Vitest unit tests (for RBAC guards, pool validators, CSV formatters) and Playwright E2E regression tests.
- [ ] **Mass Item / Compensation Mailer:** Extend global broadcast notifications to support bulk item/currency gift attachments with batch audit tracking.
- [ ] **Merge & Release Synchronization:** Sync latest `develop` refinements into `main` prior to final release cut.

---

## License & Attribution

Developed for **SEP490 — Software Engineering Capstone Project** at **FPT University** by the **PactKeeper Development Team**. All rights reserved.
