# ATSPM End-to-End Test Suite: Design Document

**Status:** Draft v2 · **Date:** 2026-12-07 · **Scope:** `udot-atspm-development/Atspm`: WebUI 5.2.0, Config/Data/Report/Identity APIs, WatchDog, EventLogUtility

## 1. Purpose and scope

ATSPM has unit tests (about 40 Jest files in the WebUI, plus xUnit/MSTest projects for the .NET code) but nothing that tests the deployed stack. CI (`build.yml`) pushes containers on `main` without running any tests.

**Goals**

1. Prove the flows engineers depend on work through nginx, the WebUI, the APIs and Postgres.
2. Enforce authorization on the server, not only in the UI.
3. Catch report regressions with golden data. Bug tracker items BUG-001 to BUG-010 become permanent regression tests.
4. Show WCAG 2.1 AA conformance on every page state.
5. Gate every PR with a smoke tier that finishes in under 15 minutes and keeps full artifacts on failure.

**Out of scope:** load testing, penetration testing, exhaustive report-algorithm testing (unit tests cover that), and non-Postgres providers beyond one nightly smoke run.

**Not applicable to ATSPM today:** MFA, SMS, email verification at sign-up, payments and checkout, multi-tenancy, video and audio media, and dark mode (the palette exists in `theme.ts`, but nothing renders the toggle). Where a feature could be added later, the suite keeps a `test.fixme` placeholder.

## 2. System facts that shape the suite

| Area | Fact | Covered in |
|---|---|---|
| Topology | nginx (`:3000`/`:3443`) routes `/` to the Next.js WebUI and `/config`, `/data`, `/report`, `/identity` to four .NET APIs. Postgres 16 holds four databases: Config, Aggregation, EventLogs, Identity. The WebUI reads API URLs from `/api/get-env` at runtime. | §4 |
| Session | The Identity API issues a JWT that lasts 1 day. The WebUI stores `token`, `claims` and `loggedIn` in cookies JavaScript can read (`js-cookie`, not HttpOnly). | §6.1, §8 |
| UI gating | `Authorization.tsx`, `useViewPage` and `useSideBarPermission` decide access from the `claims` cookie, partly by substring matching. | §8.1 |
| Roles | `AtspmAuthorization.RoleClaimsMap`: 13 roles mapped to `Category:Action` permissions. | §5.2, §8.1 |
| API policy | Config `GET`s and all report endpoints are anonymous. Each report also has an anonymous `GET /test` that returns AutoFixture data. The Data API requires `Data:View`. Config writes require the matching `:Edit`/`:Delete` permission. | §8, §15 |
| Identity flows | Registration creates a user with no roles. Forgot-password emails a reset link and returns 200 for unknown emails. SSO is OIDC, and the callback puts the JWT in the query string of `/sso-login`. Logout doesn't revoke the JWT. | §6.1, §15 |
| Isolation | No tenant model. `UserJurisdiction` only routes Watchdog email. Isolation applies to each user's own profile, API keys, and user and role assignments. | §8.3 |
| URL state | Chart selections live in the URL (`nuqs`), and the user manual tells people to share these links. | §6.2, §6.5 |
| Files | Uploads: GPX and SRM CSV on Time-Space. Downloads: CSV export (built as a `data:` URI), chart PNG, PDF (LTGR, Speed Mgmt), XLSX, print. | §6.6 |
| Jobs | `WatchDog generate` scans and sends email. `EventLogUtility` downloads, decodes, imports and aggregates. `DeviceEmulator` simulates FTP, SFTP and HTTP-XML controllers. | §9 |
| Seeding | `DatabaseInstaller update --seed-admin` creates the admin, and `setup-test --location-count N --protocol` creates test locations. | §5 |
| External | OSM, Google and Esri tiles, a Google Street View proxy, SMTP, the "powered by" image. | §4 |
| Flags | `/api/feature-flags` turns on `speedManagementTool`. | §6.3 |
| Hygiene | `Atspm/.env`, committed to git, contains database, admin and JWT secrets. | §15 |

## 3. Tooling and layout

| Need | Choice | Reason |
|---|---|---|
| Runner | Playwright Test (TypeScript) | Chromium, Firefox and WebKit in one runner, an API client, per-role `storageState`, traces, video, HAR |
| Accessibility | `@axe-core/playwright` plus scripted keyboard and focus checks | Automated rules plus the interaction checks axe can't do |
| DB checks | `pg` with a read-only role | Assert writes directly |
| Visual | `toHaveScreenshot` (Chromium on Linux only) | Supplements chart assertions |
| Reports | HTML, JUnit, and an axe summary reporter | PR annotations and artifacts |

The suite lives in a new package, `Atspm/E2E/`, separate from the WebUI's Jest setup and Husky hooks.

```
Atspm/E2E/
  playwright.config.ts   docker-compose.e2e.yml   env/.env.e2e
  fixtures/   auth  api  db  mail  a11y  network
  data/       golden/  uploads/  personas.ts (generated)
  pages/      page objects
  tests/      smoke auth measures tools admin data rbac security a11y resilience jobs regression
  scripts/    seed  reset-db  gen-permission-matrix
```

## 4. Environment

**Compose overlay (`docker-compose.e2e.yml`)**

- **postgres** runs on `tmpfs`. After seeding, each database is snapshotted as a template, so a reset (`DROP` then `CREATE … TEMPLATE`) takes about a second.
- **database-installer** runs `update --seed-admin`, then `setup-test --location-count 25`, then the golden-data loader (§5.1).
- **mailpit** captures SMTP for Identity and WatchDog. Tests read messages through its REST API.
- **mock-oauth2-server** acts as the OIDC provider, with `AtspmSite` set to the local URL.
- **device-emulator** serves the devices of the `setup-test` locations.
- **watchdog** and **eventlogutility** sit under `profiles: [jobs]`. Tests start them with `docker compose run`.
- **Stubs:** `page.route` answers OSM, Google and Esri tile requests with a 1×1 PNG. Real-network contract tests for the Google proxy run nightly only.
- **Certificates** are self-signed and generated by a script. `ignoreHTTPSErrors` is set only for the local target.

**Targets**

| Target | Use | Data rule |
|---|---|---|
| local | Developers, PR CI | Seeded and reset on every run |
| staging | Post-deploy smoke and accessibility | `e2e-*` accounts and an `E2E-` prefix. Every test removes what it creates |
| production | Anonymous read-only health check at most | No writes, no test accounts. Global setup refuses `@mutates` tests |

**Determinism:** golden data sits on fixed dates (2025-01-15, which matches the Watchdog scan date). `page.clock` covers anything that uses "today". Time zone is `America/Denver`, with one project in `UTC`, because the axios layer strips `Z` from timestamps. Locale is `en-US`. `reducedMotion` and the chart test hook turn animation off.

## 5. Test data

### 5.1 Golden dataset (`data/golden/`, read-only)

- **5 locations** that between them cover advance, stop-bar, ped, preempt, TSP, ramp-meter and permissive/protected left-turn detection. They're exported with `TransferConfigCommand` from a scrubbed staging snapshot.
- **Raw event logs** for 2025-01-14 and 2025-01-15. The first day lets Watchdog's "recurring" logic be tested.
- **Expected outputs** at `expected/{measure}/{location}.json`, reviewed once by a traffic engineer. The comparison ignores volatile fields and allows numeric tolerances. When an algorithm changes, its expected output is updated in the same PR.
- **Bug fixtures**: each `BUG-xxx` gets a minimal event sequence and a `test.fail()` assertion that becomes a normal assertion when the bug is fixed.

### 5.2 Personas

`gen-permission-matrix.ts` reads `RoleClaimsMap` and generates these personas: `anonymous`, `noRole` (self-registered), `admin`, one user per role (13), and one user with two roles to check that permissions add up. Global setup logs each one in through the API and caches its `storageState`. Usernames include the run ID. Passwords are generated for each run and never logged.

### 5.3 Isolation and cleanup

- Created entities get the prefix `E2E-{worker}-{nanoid}`. A lint rule blocks writes to golden IDs.
- Tests that change global state (roles, users, menu items, measure defaults) run in a `serial` project with one worker.
- Every create registers itself with a cleanup registry, which deletes in reverse order through the API and falls back to SQL. CI also resets the databases from templates for every job. A nightly job sweeps `E2E-*` records older than 24 hours from staging.

## 6. Functional coverage

**P0** runs on every PR in every browser. **P1** runs on every PR in Chromium. **P2** runs nightly.

### 6.1 Authentication and account

| ID | Scenario | Pri |
|---|---|---|
| AUTH-01 | Admin logs in: lands on `/`, cookies set with `Secure`, admin menu shown | P0 |
| AUTH-02 | Register: account works but has no claims and no admin menu | P1 |
| AUTH-03 | Log out: cookies cleared, protected routes redirect. Replaying the old JWT against `/profile` is recorded (see §15) | P0 |
| AUTH-04 | Forgot password: Mailpit gets the email, the link opens `/change-password`, the new password works and the old one fails | P1 |
| AUTH-05 | Reset link used twice, or tampered with: rejected | P1 |
| AUTH-06 | Change password while logged in, through `/verify-user` then `/change-password` | P1 |
| AUTH-07 | SSO through the mock IdP ends logged in with the mapped claims | P1 |
| AUTH-08 | SSO denied: `/login?error=` shows the message as escaped text | P1 |
| AUTH-09 | After SSO, the token is gone from the URL and history and isn't sent in any `Referer` | P1 |
| AUTH-10 | Forgot password for an unknown email gives the same response as for a known one | P1 |
| AUTH-11 | Forgot password with no SMTP configured shows a friendly error for the 503 | P2 |
| AUTH-12 | Profile edits persist after reload and after logging in again | P1 |

### 6.2 Performance Measures

| ID | Scenario | Pri |
|---|---|---|
| PM-01 | Location from the list, golden date, PCD, Generate: one chart per phase, and the response matches the golden JSON | P0 |
| PM-02 | Location picked from the map. Area, region, jurisdiction and chart-type filters narrow the markers | P1 |
| PM-03 | Calendar greys out days with no data. "SAME DAY" sets End | P1 |
| PM-04 | Every measure type matches its golden output. Data-driven across every report endpoint | P1 |
| PM-05 | Options (Consecutive Count, First Seconds of Red, Percentile Split, Bin Size) change both the request and the output | P1 |
| PM-06 | Chart toolbar: PNG download, data table, Sync Zoom, View Config | P1 |
| PM-07 | Plan labels appear, and plan 254 shows as "Free" | P2 |
| PM-08 | Opening the share URL in a new context restores the location, measure, dates, options and charts | P0 |

### 6.3 Tools and reports

| ID | Scenario | Pri |
|---|---|---|
| TOOL-01 | Link Pivot: results, PCD drill-down, open in Time-Space | P1 |
| TOOL-02 | Time-Space: historic and average modes, sequence selector, legend, export | P1 |
| TOOL-03 | Time of Day: dates across years, peak windows, location table (BUG-005, BUG-006) | P1 |
| TOOL-04 | Aggregate Charts: data type, grouping, readable legend (BUG-008) | P1 |
| TOOL-05 | Left Turn Gap: data check, report, PDF (BUG-001, 002, 003, 010) | P1 |
| TOOL-06 | TSP and Pedestrian Activity reports: run and export | P1 |
| TOOL-07 | Watchdog page: issue types, dashboard for the golden date, ignore an event | P1 |
| TOOL-08 | Speed Management, with the flag on and off: report and PDF | P2 |
| TOOL-09 | FAQ and About show seeded content | P2 |

### 6.4 Admin CRUD

Each case checks that the change persists after a reload, in a fresh browser context, and in the database: values, `AuditInfo` user and time, and soft or hard delete as designed.

| ID | Entity | Specific checks | Pri |
|---|---|---|---|
| CRUD-01 | Locations | Approaches, detectors and devices. Copy to new version. Delete one version vs. all versions. Deep link to `/admin/locations/{id}` | P0 |
| CRUD-02 | Routes | Add locations, reorder by mouse and by keyboard, distances | P1 |
| CRUD-03 | Areas, Regions, Jurisdictions | Deleting a record that's in use is blocked or warns | P1 |
| CRUD-04 | Products, Device Configurations | Protocol and port validation, a configuration in use | P1 |
| CRUD-05 | Menu Items | A new item appears in the sidebar | P2 |
| CRUD-06 | FAQ (Jodit) | Formatting is kept. Script and event-handler payloads are sanitized | P1 |
| CRUD-07 | Measure Defaults | A new default pre-fills the options | P2 |
| CRUD-08 | Users | A role change shows up in claims at next login. A deleted user can't log in | P0 |
| CRUD-09 | Roles | A custom role grants exactly the claims it was given | P1 |
| CRUD-10 | Impacts, Impact Types, Segments, Versions | Flag on | P2 |
| CRUD-11 | Detector and measure comments | Comment appears on the chart page | P2 |
| CRUD-12 | Usage | Report runs create entries, and filters work | P2 |
| CRUD-13 | API keys | Create, list in `my-keys`, authenticate with it, revoke, then rejected | P1 |

### 6.5 Navigation

| ID | Scenario | Pri |
|---|---|---|
| NAV-01 | Every sidebar and topbar link works, the active state is right, and the admin menu matches the claims | P0 |
| NAV-02 | Back and forward keep URL state without re-running reports unnecessarily | P1 |
| NAV-03 | A logged-out deep link goes to `/login`. The return-to-target behavior is recorded | P1 |
| NAV-04 | 404 page, error boundary, `/unauthorized` | P1 |
| NAV-05 | DataGrid pagination, sorting and page size | P1 |

### 6.6 Files

| ID | Scenario | Pri |
|---|---|---|
| FILE-01 | CSV export: filename pattern, header row, and a row count that matches the database | P0 |
| FILE-02 | A 7-day high-resolution export completes or fails cleanly. The `data:` URI length limit is a known risk | P2 |
| FILE-03 | GPX: valid track is drawn. Wrong type, malformed XML, empty and oversized files give clear errors | P1 |
| FILE-04 | SRM CSV: valid, bad header, wrong delimiter, UTF-8 BOM | P1 |
| FILE-05 | PDF: valid file (magic bytes and `pdf-parse`) containing the location name | P1 |
| FILE-06 | PNG and XLSX downloads open correctly | P2 |
| FILE-07 | Print media layout fits the page | P2 |

## 7. Negative paths and resilience

**Forms (FORM-xx)**, run on every admin form, the auth forms and the report option panels:

- missing required fields: inline error, submit blocked, focus on the first invalid field;
- invalid formats: email, lat/long, IP, port 0 or 65536, negative bin size, phase outside 1–16;
- boundaries: maximum length plus one (from EF configuration), Start after End, ranges that are too long, dates before the earliest data;
- special input: apostrophes, emoji, right-to-left text, HTML and SQL metacharacters. All are stored exactly and rendered inert;
- duplicates: location identifier, role name, registration email;
- Identity password-policy errors are shown in the UI.

**States (STATE-xx)**

- No data for the chosen date, or a fresh install with no records: an empty-state message, never a blank chart or a crash.
- 500+ locations (`setup-test`): the list, map clustering and admin table stay responsive (search under 2 s).
- A route with 30+ locations in Link Pivot and Time-Space.
- 200-character names are truncated with a tooltip and don't break the layout.
- Missing optional data: no coordinates, no lane, no device configuration.

**Interruptions (RES-xx)**

| ID | Scenario |
|---|---|
| RES-01 | The JWT expires mid-flow: the next call gets a 401 and the user lands on login with a message. What happens to unsaved edits is decided in §15 |
| RES-02 | Two tabs: logging out in one affects the other. Concurrent edits to one location: current behavior recorded |
| RES-03 | Going offline during Generate shows an error that can be retried, and the retry works once back online |
| RES-04 | A 10 s API delay shows a loading state. Navigating away cancels the request |
| RES-05 | An API 500 or nginx 502 shows the error-boundary fallback, not a white screen |
| RES-06 | Reloading in the middle of an edit in the location editor |

## 8. Security

### 8.1 Role-based access

- **UI:** for every persona and admin page, check menu visibility, what a direct visit does (render, `/unauthorized` or `/login`), and whether Edit and Delete controls show.
- **API:** for every persona, endpoint and verb, check the status code. The endpoint list comes from the OpenAPI specs in `WebUI/api-specs`, and **an endpoint with no expected status fails the run**, so every new endpoint gets an explicit policy.
- **SEC-01, cookie tampering:** as `noRole`, set the cookie `claims=Admin` and open `/admin/users`. The UI may render, but every data call must return 403 and no user data may appear. This is the most important test in the suite.
- **SEC-02, substring matching:** a claim name that contains "admin" or another claim name (e.g. `Report:ViewAdmin`) unlocks nothing.

### 8.2 Unauthenticated access

- **SEC-03:** every protected route redirects without showing protected content first.
- **SEC-04:** mutating endpoints reject a missing token, an expired token, a token signed with the wrong key, and `alg: none`.
- **SEC-05:** anonymous reads (Config `GET`s, report data, `/test`) behave as the §15 decision says.

### 8.3 Data isolation

- **SEC-06:** user A can't change user B's profile by editing the payload.
- **SEC-07:** a UserAdmin can't grant themselves Admin through `users/update` or `roles/add`.
- **SEC-08:** A's `my-keys` never lists B's keys, and A can't revoke them.
- **SEC-09:** OData `$expand` on public endpoints can't reach user data (for example `UserJurisdictions`).
- **SEC-10:** stored XSS in every free-text field that's shown elsewhere renders as inert text.

## 9. Integrations and background jobs

| ID | Scenario |
|---|---|
| JOB-01 | Ingest: the emulator serves a template file, EventLogUtility imports it, rows land in EventLogs, and Timing & Actuation shows them. The remote file is deleted when `DeleteRemoteFile=true` |
| JOB-02 | The Siemens decoder handles the `.datZ` template |
| JOB-03 | A corrupt file, bad credentials or an unreachable host is logged and skipped, leaves no partial rows, and the other devices still process |
| JOB-04 | Aggregation fills the Aggregation DB, and Aggregate Charts shows the result |
| JOB-05 | WatchDog for 2025-01-15 writes log events, the dashboard shows them, and Mailpit receives email only for qualified recipients by jurisdiction. Ignored events are left out |
| JOB-06 | Running WatchDog twice for the same date creates no duplicates |
| JOB-07 | `WeekdayOnly` on a Saturday saves the scan and sends no email |
| JOB-08 | Each of the 11 alert types fires from crafted data |
| INT-01 | Email content: correct recipients, working links, user data escaped |
| INT-02 | OIDC: claim mapping and the already-linked case of `link-external-login` |
| INT-03 | Google proxy (nightly, real network): works with a key and fails cleanly without one |

Jobs are awaited with `expect.poll` against the API or the database, never with fixed sleeps.

## 10. Accessibility (WCAG 2.1 AA)

### 10.1 Automated scans

`scan(page, label)` runs axe with the tags `wcag2a`, `wcag2aa`, `wcag21a` and `wcag21aa`, leaves out the decorative tile pane, and attaches the results. It covers every page in its initial, loaded, empty, error and validation-error states, plus every dialog, drawer, menu, popover, listbox, date picker and toast. Violations that already exist go into `a11y-baseline.json`. CI fails on any new violation, and the baseline is only allowed to shrink.

### 10.2 Keyboard

Four journeys use only Tab, Shift+Tab, Enter, Space, the arrow keys and Esc: running a chart (location from the list, keyboard date entry, Generate, toolbar), creating a location with an approach and a detector, reordering a route, and exporting data. A trap detector confirms that focus always moves on, including through the Leaflet map, the chart canvases and Jodit. Choosing a location must never require the map.

### 10.3 Focus

- Every focusable element has a visible indicator: computed outline or box-shadow, plus sample screenshots.
- Dialogs take focus, keep it inside, close on Esc, and give focus back to the element that opened them.
- After Generate or a route change, focus or an announcement lands on the new content.
- A skip link to `main` exists and works. It's likely missing today (§11).

### 10.4 Semantics

- One `h1` per page, and no skipped heading levels.
- `banner`, `nav`, `main` and `contentinfo` landmarks are present, and labeled where repeated.
- Every input has an accessible name. Page objects locate fields with `getByLabel`, so this is checked constantly.
- Each chart has `role="img"`, an `aria-label` summary, and a data table reachable by keyboard as its text alternative.

### 10.5 Visual

- axe `color-contrast` checks text: 4.5:1, or 3:1 for large text.
- Chart series colors are checked against the chart background (non-text contrast, 3:1) through the chart test hook, because axe can't read canvas pixels.
- Reflow at 320 px wide and at 200% zoom: no horizontal page scroll. Data tables and charts are exempt.
- With WCAG text-spacing CSS applied, no text is clipped.

### 10.6 Announcements

- Toasts use `role="status"`, and errors use `role="alert"`.
- Field errors set `aria-invalid` and are linked with `aria-describedby`.
- Generating, no-data and export states are announced through a live region.
- Key widgets are covered by `toMatchAriaSnapshot`.

### 10.7 Images and motion

- Every image has `alt`. Decorative images use `alt=""`. Map markers have names.
- A lint rule fails any `<video>` or `<audio>` without captions, to guard against media being added later.
- With reduced motion requested, chart animation is off, the GPX animation starts paused, and nothing moves on its own.

### 10.8 Manual release gate

Each release, run the four keyboard journeys with NVDA and Firefox and with VoiceOver and Safari, and record the results in `E2E/a11y/manual-checklist.md`. This covers what automation can't: label quality, reading order, and whether chart summaries make sense.

## 11. Testability changes to the app

1. Add `data-testid` only where roles and labels aren't enough: Generate, chart containers, toolbar actions, table rows.
2. When `NEXT_PUBLIC_E2E=true`, expose chart instances on `window.__atspmCharts`, so tests can read `getOption()` and turn off animation.
3. Have nginx add `X-Request-Id` and the APIs log it, so a test trace can be matched to backend logs.
4. Add `/health` endpoints. Compose should wait on them, not on `service_started`.
5. Compile any test-only seed endpoint only when `ASPNETCORE_ENVIRONMENT=E2E`.
6. Add a skip link and a `main` landmark.

## 12. Execution and CI

### 12.1 Browser and device projects

| Project | Viewport | When |
|---|---|---|
| Chromium | 1440×900 | Every PR, full suite |
| Firefox, WebKit | 1440×900 | PR smoke, full suite nightly |
| Edge (`msedge`) | 1440×900 | Nightly smoke |
| iPad (WebKit) | 1024×1366 | Nightly smoke and accessibility |
| Pixel 7, iPhone 14 | 390×844 | Nightly smoke and accessibility |

The aim is that mobile is usable, not optimized: the sidebar collapses, the map responds to touch, the date picker works, and charts are readable.

### 12.2 Configuration essentials

```
retries: CI ? 2 : 0            // passes on retry are reported as flaky
workers: CI ? 4 : default
use: { trace/video: 'retain-on-failure', screenshot: 'only-on-failure',
       timezoneId: 'America/Denver', locale: 'en-US', reducedMotion: 'reduce' }
globalSetup: wait for health → check target → seed → log in personas
projects: setup → chromium | firefox(@smoke) | webkit(@smoke) | serial(workers: 1)
```

**Tags:** `@smoke`, `@a11y`, `@rbac`, `@security`, `@mutates`, `@serial`, `@jobs`, `@visual`, `@regression:BUG-xxx`, `@flag:speed`.

### 12.3 Workflows (`.github/workflows/e2e.yml`)

| Trigger | Runs | Budget |
|---|---|---|
| Pull request touching `Atspm/**` | Smoke on three engines, full Chromium suite (minus jobs and visual), the full RBAC API matrix, axe on smoke pages | ≤ 15 min, 4 shards |
| Push to `main` | Same as a PR. `build.yml` pushes images only if it passes | ≤ 15 min |
| Nightly | Every project, jobs, full accessibility, visual, large data, SQL Server smoke | ≤ 60 min |
| Staging deploy | Read-mostly smoke and accessibility | ≤ 10 min |
| Manual | Any tag or project | n/a |

**Artifacts on failure:** HTML report, traces, videos, screenshots, HAR, axe JSON and HTML, logs from every container, Mailpit messages, and a dump of the tables the run touched. They're kept for 14 days. JUnit results annotate the PR, and new accessibility violations are posted as a PR comment.

**Flakiness:** a test that passes only on retry goes on a weekly triage list and is fixed or quarantined (`test.fixme` plus a ticket) within 5 working days. An ESLint rule bans `waitForTimeout`.

## 13. Rollout

| Phase | Deliverables | Done when |
|---|---|---|
| 0 Foundations (1–2 wk) | Package, compose overlay, health checks, personas, DB reset, CI running one test | Green CI run with artifacts |
| 1 Smoke + RBAC (2 wk) | AUTH-01/03, PM-01/08, CRUD-01/08, NAV-01, FILE-01, SEC-01, RBAC API matrix, axe baseline | PR gate on |
| 2 Core (3–4 wk) | Golden data, PM-04, tools, all CRUD, files, forms, keyboard, focus | 80% of P0 and P1 automated |
| 3 Depth (3 wk) | Jobs, resilience, browser and device projects, visual checks, live regions, bug regressions | Nightly green 5 days running |
| 4 Ongoing | Visual baselines, staging runs, manual accessibility pass, baseline ratchet | Flaky rate under 2% |

## 14. Risks

| Risk | Mitigation |
|---|---|
| Charts render to canvas | Chart test hook plus golden JSON. Screenshots only supplement them |
| Golden outputs drift as algorithms change | Expected JSON is versioned and reviewed in the same PR |
| Slow stack startup | Cached images, `tmpfs` Postgres, template databases |
| UI gating gives false confidence | Every UI permission check has a matching API check (§8.1) |
| Third-party map services | Stubbed in CI, real calls nightly only |

## 15. Open decisions

The suite asserts whatever is decided here. Until then, the affected tests record the current behavior.

1. **Anonymous reads.** Should Config `GET`s, report data and the report `/test` endpoints be public? The code hints that gating was planned (policies commented out, `ReportControllerAuthBase` unused). Recommendation: keep public read-only views if UDOT wants them, and remove or gate `/test`.
2. **Logout.** Is a JWT that still works for up to a day after logout acceptable? If not, use short-lived tokens with refresh, or a deny-list.
3. **Expired session.** What happens to unsaved admin edits?
4. **Upload limits.** Maximum size and accepted schema for GPX and SRM files.
5. **Mobile.** Is it "usable" or "supported"?
6. **SSO token handoff.** Keep the token in the query string and clean up history, or move to a code exchange or an HttpOnly cookie.
7. **Committed secrets.** Rotate the secrets in `Atspm/.env` and remove it from git. E2E uses its own throwaway `.env.e2e` either way.
