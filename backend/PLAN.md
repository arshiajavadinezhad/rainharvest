# Backend Plan — RainHarvest

> Status: **Draft, awaiting approval.** Coding starts once M0 is approved.
> Related: [../architecture.md](../architecture.md) (system architecture, MQTT contract), [../requirements.md](../requirements.md)

## 1. Purpose and scope

The backend receives data from ESP32 devices over MQTT, stores it, runs the rules and offers the panel team a **REST + SignalR API**.

**In scope**
- Receiving and validating telemetry, actuator state and device status (LWT) over MQTT
- Persistent storage (PostgreSQL + TimescaleDB)
- Rule engine: irrigation, water quality
- Manual command API (pump, valve)
- Threshold settings and publishing a retained `config` to the device
- Alerts: storage + SignalR
- Historical queries and CSV export (for Python analysis)
- JWT authentication
- **Sites:** each user only sees the devices of the sites (home, office…) they are a member of; a user can be a member of several sites
- OpenAPI + Scalar
- **Device simulator** and **docker-compose** (local Mosquitto)

**Out of scope**
- The panel UI (another team member builds it; the backend only provides the contract)
- External notification channels (Telegram etc.). Removed for now; alerts appear in the panel via SignalR. They can easily be brought back later by adding a notification step to the `RaiseAlert` slice.
- Firmware
- A full OAuth2 authorization server, refresh tokens, a user sign-up screen (in the first version)
- Roles within a site and users adding members to their own sites; for now all management is done by Admins (see §5, cheap to add later)
- Users adding a device with a claim code; Admins assign devices
- Per-device MQTT passwords and broker ACLs. All devices share one MQTT account (school project; can be added later if needed, see §13)
- Managed cloud platforms (PaaS); deployment is done on our own VPS with docker compose (M6)

## 2. Decisions

| # | Topic | Decision | Rationale |
|---|---|---|---|
| D1 | Platform | .NET 10 (LTS), ASP.NET Core Minimal API | SDK 10 is installed on the machine |
| D2 | Architecture | **Vertical slice**, single web project | Layer projects would only be ceremony at this size |
| D3 | Slice pattern | One file per feature: endpoint + request/response + handler | To change a feature you look in one place |
| D4 | Mediator | **No MediatR**; plain handler classes | The license changed, and we don't need it |
| D5 | Endpoint registration | `IEndpoint` + assembly scanning | Keeps `Program.cs` from bloating |
| D6 | MQTT input | Slices implement `IMqttHandler`, `MqttWorker` routes by topic | MQTT becomes an entry point just like HTTP |
| D7 | Communication between slices | In-process events (`Channel<T>` based) | Rules and alerts are not coupled directly to the telemetry slice |
| D8 | Database | **PostgreSQL 17 + TimescaleDB**, EF Core + Npgsql | Telemetry is a time series. Hypertables, time bucketing, continuous aggregates, compression and retention policies come built in. See §7 |
| D9 | Auth | **The API issues its own JWT** (HMAC-SHA256), validation via the standard `AddJwtBearer` | Simple. Thanks to the resource-server design, endpoint code will not change if we move to Keycloak later |
| D10 | Roles and sites | Two global roles: `Admin`, `User`. Access is determined by **site membership**; there are no roles within a site | See §5. Site roles can be added later with a column on `site_members` |
| D20 | Site assignment | Only Admins assign devices to sites and users to sites | The simplest safe model |
| D22 | Pre-registration (plug and play) | An Admin registers the device with id + site before its first connection; once the device connects it appears directly in its site. The id is flashed at the factory or derived from the ESP32 MAC | The user sees their device without doing anything |
| D21 | No site in the topic | The MQTT topic stays `rainwater/<deviceId>/...` | The device does not know its site; moving it requires no firmware change |
| D11 | API documentation | `Microsoft.AspNetCore.OpenApi` + Scalar, a single OAuth2 (password flow) security scheme, Development only | Scalar logs in by itself via "Authorize" |
| D23 | Single login entry point | Only `POST /auth/token` (OAuth2 password grant); no separate JSON login | Standard format; on a move to Keycloak only the URL changes for clients |
| D12 | Real-time data | SignalR (`/hubs/live`), contract in [docs/realtime.md](docs/realtime.md). The token is accepted via `?access_token=` only under `/hubs` | OpenAPI does not cover SignalR; browsers cannot send headers on WebSocket |
| D24 | CORS | Allowed origins come from the `Cors:AllowedOrigins` setting; in Development `:5173`, `:3000`, `:4200`. `AllowCredentials` is on (the SignalR JS client negotiates with credentials); since authentication uses a bearer token rather than a cookie, there is no CSRF risk | The panel will run on a different origin |
| D13 | Error model | `ProblemDetails` (RFC 9457), validation errors per field | The panel handles a single format |
| D14 | API path | `/api/v1/...` | |
| D15 | Time | UTC everywhere, ISO 8601. The server receive time is authoritative; the device time is stored separately | The ESP32 clock can drift |
| D16 | External notifications | None for now | Removed to narrow the scope |
| D17 | Broker | Development: local Mosquitto (docker). **Production: Mosquitto on the VPS**, only 8883 (TLS) exposed to the internet; HiveMQ Cloud is not used | Everything on one server, no external accounts or quotas |
| D25 | Deployment | Our own VPS; a single server, `docker-compose.prod.yml`. HTTPS via Caddy (Let's Encrypt), the database is not exposed | The simplest, fully controlled path at school-project scale |
| D26 | MQTT TLS | Our own small CA: a script generates a CA + server certificate (domain/IP SAN, 2–3 years); the ESP32 firmware embeds the CA certificate. Inside the Docker network API ↔ Mosquitto uses plain 1883 | Let's Encrypt's 90-day renewal and Caddy's root-owned key file cause trouble for Mosquitto; with our own CA there is no renewal hassle and no domain is required |
| D18 | Secrets | `dotnet user-secrets` (local), environment variables (docker). No secrets in the repo | |
| D19 | Source of truth | For actuator state, **the `state` reported by the device** is authoritative, not the command sent | Safety rules live on the ESP32; the device may reject a command |

## 3. Solution structure

```
rainharvest/                    (repository root)
├─ docker-compose.yml           (whole project: db, mosquitto, api, simulator, web)
├─ .env.example
├─ docker/
│  └─ mosquitto/
│     ├─ mosquitto.conf
│     └─ init.sh                (generates the password file for the development users: api, simulator)
├─ frontend/                    (panel; Dockerfile + nginx.conf serve it and proxy /api and /hubs)
└─ backend/
   └─ (below)

backend/
├─ RainHarvest.slnx
├─ PLAN.md
├─ docs/
│  ├─ realtime.md               (SignalR contract)
│  └─ mqtt.md                   (topic and payload contract; moved from architecture.md)
├─ src/
│  ├─ RainHarvest.Api/
│  │  ├─ Program.cs
│  │  ├─ Features/
│  │  │  ├─ Auth/          Login, GetCurrentUser
│  │  │  ├─ Users/         CreateUser, ListUsers
│  │  │  ├─ Devices/       HandleDeviceStatus (MQTT), ListDevices, GetDevice
│  │  │  ├─ Telemetry/     IngestTelemetry (MQTT), GetLatestReading, GetReadingHistory, ExportReadingsCsv
│  │  │  ├─ Commands/      SendCommand, HandleDeviceState (MQTT), ListCommands, GetCommand, CommandTimeoutWorker
│  │  │  ├─ Settings/      GetSettings, UpdateSettings
│  │  │  ├─ Rules/         IrrigationRule, WaterQualityRule
│  │  │  ├─ Alerts/        RaiseAlert, ListAlerts, AcknowledgeAlert
│  │  │  └─ Live/          LiveHub
│  │  ├─ Domain/           Device, Reading, DeviceCommand, DeviceSettings, Site, User (Alert: M4)
│  │  ├─ Infrastructure/
│  │  │  ├─ Persistence/   AppDbContext, Migrations (including Timescale SQL), Seed
│  │  │  ├─ Mqtt/          MqttWorker, MqttPublisher, MqttOptions, TopicRouter
│  │  │  ├─ Auth/          JwtTokenIssuer, JwtOptions
│  │  │  └─ Events/        InProcessEventBus
│  │  └─ Common/           IEndpoint, IMqttHandler, ProblemDetails mappings, pagination
│  └─ RainHarvest.Contracts/     (MQTT payload DTOs only; shared by Api and Simulator)
├─ tools/
│  └─ RainHarvest.DeviceSimulator/
└─ tests/
   ├─ RainHarvest.Api.UnitTests/          (rules, handlers)
   └─ RainHarvest.Api.IntegrationTests/   (WebApplicationFactory + Testcontainers: TimescaleDB + Mosquitto)
```

**Note:** `RainHarvest.Contracts` is the only exception. Because the MQTT payload is shared between the backend and the simulator, it is shared rather than copied. It contains no logic, only records.

## 4. API contract (first version)

Everything is under `/api/v1`. The panel team can generate a client from `/openapi/v1.json`.

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/auth/token` | anonymous | OAuth2 password grant (form: `grant_type=password`, `username`, `password`) → `{access_token, token_type, expires_in, user}`. Errors in RFC 6749 format (`invalid_grant`, `unsupported_grant_type`). Used by the panel and by Scalar's "Authorize" button. The token is sent in the `Authorization: Bearer <token>` header |
| GET | `/auth/me` | logged in | The current user + the sites they are a member of |
| GET | `/users` | Admin | User list |
| POST | `/users` | Admin | Create a user (`User` or `Admin`) |
| GET | `/sites` | logged in | Admin: all sites. User: the sites they are a member of |
| POST | `/sites` | Admin | Create a site |
| GET | `/sites/{id}` | site member | Site + its devices |
| PUT | `/sites/{id}` | Admin | Rename the site |
| GET | `/sites/{id}/members` | Admin | Members |
| PUT | `/sites/{id}/members/{userId}` | Admin | Add a member (idempotent) |
| DELETE | `/sites/{id}/members/{userId}` | Admin | Remove a member |
| POST | `/devices` | Admin | Pre-registration: `{id, name, siteId?}`. 409 if the id already exists |
| PUT | `/devices/{id}/name` | Admin | Change the device's display name with `{name}` |
| PUT | `/devices/{id}/site` | Admin | Assign the device to a site with `{siteId}`, remove it from its site with `{siteId: null}` |
| GET | `/devices` | logged in | Admin: all devices (including those without a site). User: devices of the sites they are a member of |
| GET | `/devices/{id}` | has device access | Device details + latest reading + actuator state |
| GET | `/devices/{id}/readings/latest` | has device access | Latest reading |
| GET | `/devices/{id}/readings` | has device access | Raw readings: `from`, `to` (at most 24 hours), `limit`; returns `nextFrom` if there is more |
| GET | `/devices/{id}/readings/aggregate` | has device access | Bucketed statistics: `bucket` = 1m (≤7 days), 15m (≤90 days), 1h (≤400 days), `from`, `to` |
| GET | `/devices/{id}/readings/export.csv` | has device access | CSV |
| POST | `/devices/{id}/commands` | has device access | `{action, durationS?}`; action = `irrigate`, `stop`, `pump_on`, `pump_off`, `valve_open`, `valve_close` → **202** + command (status `Sent`). Device offline: **409**, no broker: **503** |
| GET | `/devices/{id}/commands` | has device access | Command history, newest first (`limit`, default 50) |
| GET | `/devices/{id}/commands/{commandId}` | has device access | A single command and its status: `Sent`, `Accepted`, `Rejected`, `Completed`, `Expired` |
| GET | `/devices/{id}/settings` | has device access | Thresholds |
| PUT | `/devices/{id}/settings` | Admin | Update thresholds → publish a retained `config` |
| GET | `/alerts` | logged in | Alerts for the devices the user can access, newest first. `status=active` (default; not closed) / `resolved` / `all`, `deviceId`, `limit` |
| POST | `/alerts/{id}/ack` | has device access | Acknowledge the alert (seen). Does not close it; idempotent |
| GET | `/health` | anonymous | DB + MQTT connection |

**Why is there a separate `irrigate` command?** The valve is on the outlet, after the pump. Irrigation must follow the sequence "open valve → start pump → stop pump → close valve". The **device** manages this sequence and the interlock (the pump does not run against a closed valve). The backend and the panel only say "irrigate for this long". The individual pump and valve commands are for maintenance, and the device rejects those that violate the interlock.

**"Has device access"** = an Admin, or a user who is a member of the device's site. For someone without access the response is **404**, not 403; that way nobody can tell whether someone else's device exists.

**Why do commands return 202?** The command is forwarded to MQTT, but the device decides the outcome. The device responds in its `state` message with `lastCommandId`. For now the panel sees the result via `GET .../commands/{commandId}`, and from M4 on as `CommandUpdated` over SignalR. If the device is offline, the backend returns **409**.

## 5. Authentication and authorization

- `POST /auth/token` (OAuth2 password grant) → a JWT signed with HMAC-SHA256. Claims: `sub`, `name`, `role` (`Admin`/`User`), `exp`. Lifetime: 8 hours (configurable).
- **The site list is not put into the token.** Access is checked against the database on every request; that way a user removed from a site loses access even before their token expires.
- Passwords are hashed with `PasswordHasher<User>`.
- The first Admin is seeded from configuration at startup.
- Authorization policies: by default **every endpoint requires login** (fallback policy); `AdminOnly` is for Admins only.
- **Device access is checked in one place:** all endpoints under `/devices/{deviceId}/...` go through a shared endpoint filter that resolves the `deviceId` in the route (Admin → allowed; User → is the device's `site_id` among their memberships; otherwise 404). Slices do not rewrite this check and cannot forget it.
- An integration test scans every `/devices/{deviceId}` route in the application and verifies that all of them return 404 for a foreign user. Newly added endpoints are automatically covered by this test.
- **Pre-registration:** An Admin registers the device together with its site via `POST /devices`. The upsert on the first MQTT message only updates `is_online` and `last_seen_at`; it does not touch `site_id` or `name`.
- **Devices without a site:** A device that was not pre-registered is registered automatically on its first message, with an empty `site_id`, and only Admins can see it. A random device never shows up in anyone's panel.
- **How site roles can be added later:** add a `role` column (default `Member`) to `site_members`; the access filter checks "is the role sufficient?" instead of "is a member?". Existing data and endpoints do not break.
- SignalR: the token arrives as the `access_token` query parameter and is read via `JwtBearerEvents.OnMessageReceived`.
- In Scalar the OAuth2 scheme is preselected; in Development the seed admin credentials are prefilled. "Authorize" fetches the token and adds it to requests by itself.
- **The ESP32 and the simulator do not use JWT.** They connect to the broker with their own MQTT username and password.
- **Migration path to Keycloak:** set `JwtOptions.Authority` and remove the `Auth/Token` slice; clients use Keycloak's token URL in the same format. Other endpoints do not change.

## 6. Real-time contract (SignalR)

Hub: `/hubs/live`. A connecting user **automatically** joins the group of every site they are a member of (Admins additionally join the `admins` group, which sees all devices). Events are sent to the device's site group. If membership changes, the new groups take effect when the client reconnects.

| Event | Payload |
|---|---|
| `ReadingReceived` | Reading DTO |
| `ActuatorStateChanged` | `{deviceId, pumpOn, valveOpen, irrigating, at}` |
| `CommandUpdated` | Command DTO (when its status changes) |
| `DeviceStatusChanged` | `{deviceId, isOnline, at}` |
| `AlertRaised` / `AlertResolved` / `AlertAcknowledged` | Alert DTO |

Details, an example flow and a TypeScript client: [docs/realtime.md](docs/realtime.md).

## 7. Data model

- **User:** Id, Username, PasswordHash, Role (`Admin`/`User`), CreatedAt
- **Site:** Id, Name, CreatedAt
- **SiteMember:** SiteId, UserId, AddedAt. PK `(SiteId, UserId)`. No role column for now.
- **Device:** Id (string, e.g. `node1`), Name, **SiteId?** (null = no site; becomes null if the site is deleted), IsOnline, LastSeenAt
  - If a device moves to another site, its history moves with it.
- **Reading** (hypertable): DeviceId, ReceivedAt, DeviceTs, LevelPct, LevelCm, TurbidityNtu, Ph, WaterTempC?, Raining, SoilPct, FlowLpm, FlowTotalL, Rssi
  - PK: `(DeviceId, ReceivedAt)`. No separate Id (see TimescaleDB usage).
- **Device** also holds the actuator state last reported by the device: PumpOn, ValveOpen, Irrigating, StateReportedAt.
- **DeviceCommand:** Id, DeviceId, Action, DurationS?, Source (Manual/Rule), RequestedBy?, Reason? (the rule's rationale), Status (Sent/Accepted/Rejected/Completed/Expired), StatusReason?, CreatedAt, UpdatedAt. Command history and the audit trail live in this table (instead of a separate ActuatorEvent table).
- **DeviceSettings:** DeviceId, PhMin, PhMax, TurbidityMaxNtu, LevelMinPct, SoilDryPct, SoilWetPct, IrrigationDurationS, IrrigationCooldownS, PumpMaxS, AutoIrrigation, UpdatedAt, UpdatedBy. If there is no row, defaults apply (pH 6–8.5, turbidity ≤25, level ≥15%, soil 30%/60%, 60 s irrigation, 10 min cooldown, pump ≤300 s).
- **Alert:** Id, DeviceId, Type, Severity, Message, RaisedAt, AcknowledgedAt?, AcknowledgedBy?

**Volume:** one reading every 10 seconds, about 8.6 thousand per device per day, about 3.1 million rows per year.

### TimescaleDB usage

| Topic | Decision |
|---|---|
| Hypertable | **Only `readings`.** Time column `received_at` (`timestamptz`), chunk interval 1 day. The other tables are small and stay regular tables. |
| Primary key | A unique index on a hypertable must include the time column. PK: `(device_id, received_at)`. No separate `Id` column. A second row for the same device with the exact same timestamp is skipped with `ON CONFLICT DO NOTHING`. **Note:** Because the timestamp is the server receive time, MQTT QoS 1 duplicates arrive with different times and this does not filter them. This rare case means at most one extra sample; accepted. |
| Foreign keys | No FKs from other tables to `readings`. There is an FK `readings.device_id → devices.id`. |
| History queries | Raw readings are read from the `/readings` endpoint. For `/readings/aggregate`, `1m` is read from the raw table with `time_bucket`, while `15m` and `1h` are read from **continuous aggregates** (`readings_15m`, `readings_1h`). Average, min and max per bucket; for rain, "did it rain" (bool_or). |
| Continuous aggregate refresh | `add_continuous_aggregate_policy`, every few minutes. Real-time aggregation is enabled, so the last few minutes also show up in results. |
| Backfilled data | Telemetry arriving in real time shows up in the aggregates immediately. Data written into the past (backfill), however, only shows up at the next refresh (15m: ≤5 min, 1h: ≤30 min). If needed, `CALL refresh_continuous_aggregate(...)` refreshes immediately; the integration test does this too. |
| Compression | Chunks older than 7 days are compressed (`segmentby = device_id`). |
| Retention | Raw data is kept for **90 days**, aggregates **indefinitely**. Long-term charts are drawn from the aggregates. The periods are configurable. |
| Relationship with EF Core | EF manages the tables and the regular schema. The hypertable, continuous aggregates and policies are set up with **raw SQL in migrations** (`migrationBuilder.Sql`). Aggregates are mapped in EF as keyless entities on views. |
| Bucket queries | Bucket queries are written with `FromSql` / `SqlQuery`, not LINQ (`time_bucket` is not a function EF knows). |
| CSV export | Large ranges are written via streaming, not buffered in memory. |
| License | Compression and continuous aggregates are covered by the Timescale License; using them on our own server is free. In Docker the `timescale/timescaledb` image with the full feature set is used (not the Apache-only `-oss` image). |

`actuator_events` and `alerts` are also time-based, but their volume is small. A regular table + a `(device_id, at)` index is enough. They can be converted to hypertables later if needed.

## 8. Rules

Rules are written as pure functions: `(reading, settings, last state, now) → decision`. Most of the tests live here.

- **Irrigation** (`Features/Rules/IrrigationRule.cs`, runs on every stored reading):
  - If `SoilPct < SoilDryPct`, `irrigate` is sent (`durationS` = `IrrigationDurationS`). The command goes through the same path as a manual command; its source is `Rule` and its rationale ("soil 22% < 30%") is recorded.
  - The rule ends an irrigation it started itself early with `stop` once `SoilPct ≥ SoilWetPct` (the upper bound of the hysteresis). It does not touch irrigation started manually by a user.
  - Irrigation is **not** done when: auto irrigation is off, a command is awaiting a response, irrigation is already running, it is raining, the tank is below `LevelMinPct`, the water quality is bad, or `IrrigationCooldownS` has not passed since the last automatic irrigation.
  - The cooldown counts from the last automatic `irrigate` command regardless of its outcome. That way, even if the device keeps rejecting, a new command is not sent on every reading.
- **Water quality:** If pH is out of range or turbidity is above the limit, no automatic irrigation happens and a `WaterQualityBad` alert opens. The device also blocks irrigation on its side (double protection). Because dirty water can enter the tank, the alert message should direct the user to check the tank.
- **Alerts** (`Features/Alerts/AlertRule.cs`, pure function):

  | Type | Severity | Opens | Closes automatically |
  |---|---|---|---|
  | `WaterQualityBad` | Warning | pH out of range or turbidity above the limit | pH within 0.1 inside the range and turbidity below 90% of the limit |
  | `TankLow` | Warning | Tank below `LevelMinPct` | Tank above `LevelMinPct + 5` |
  | `DeviceOffline` | Critical | `status = offline` (LWT or clean shutdown) | Device back online |

  - **Deduplication:** A device has at most one open alert of each type (filtered unique index in the database).
  - **Auto-close (decision):** When the cause goes away, the alert closes by itself. The closing threshold is kept slightly stricter than the opening one (hysteresis), so a value hovering around the threshold does not keep opening and closing the alert.
  - **Acknowledging** is only a "seen" record; it does not close the alert.
  - **Telemetry gaps:** There is no separate "no telemetry for 60 s" check. The broker detects network drops via keep-alive (15 s × 1.5) and publishes the LWT, so `DeviceOffline` already opens.

## 9. Device simulator

`tools/RainHarvest.DeviceSimulator`: a .NET console app that behaves like an ESP32.

- Sends telemetry every 10 seconds. The interval is configurable; there is an accelerated mode.
- Sets an LWT (`offline`) when connecting and publishes `online` once connected.
- Mimics what the firmware must do in the `DeviceController` class (`docs/mqtt.md`): listens to `cmd` and `config`, applies the irrigation sequence and the pump/valve interlock, rejects commands that violate the safety limits, and publishes a retained `state` on every change.
- Physics: 200 L tank, 4 L/min flow during irrigation; the tank level drops, soil moisture rises, and the `flowTotalL` counter advances. Durations are in simulation time (`--speed`).
- **Scenarios** (`--scenario`): `normal` (hourly showers), `rain` (constant rain), `drought` (no rain, soil dries quickly: the backend irrigates automatically), `bad-water` (pH ~5.2, turbidity ~60: irrigation is blocked), `flaky` (the connection drops via LWT every ~45 s and returns after 10 s)
- Multiple devices: `--devices node1,node2`
- Used both for the backend's end-to-end tests and for the panel team's hardware-free development.

## 10. Docker

`docker-compose.yml` in the **repository root** (it covers the whole project, panel included):

| Service | Image | Port | Note |
|---|---|---|---|
| `db` | `timescale/timescaledb` (PostgreSQL 17, with a pinned version tag) | 5432 | Persistent in a volume. Healthcheck: `pg_isready` |
| `mosquitto` | `eclipse-mosquitto:2` | 1883 | Password file, anonymous access disabled |
| `api` | `backend/src/RainHarvest.Api/Dockerfile` | 5255 → 8080 | Profiles: `full`, `backend` |
| `simulator` | `backend/tools/RainHarvest.DeviceSimulator/Dockerfile` | — | Profiles: `full`, `backend` |
| `web` | `frontend/Dockerfile` (Vite build → nginx) | 8080 → 80 | Profile: `full`. nginx proxies `/api` and `/hubs` to `api`, so the panel and the API share one origin (no CORS) |

- **Backend development:** `docker compose up -d db mosquitto` + running the API from the IDE (for debugging).
- **Panel development:** `docker compose --profile backend up -d` + `npm run dev` in `frontend/` (hot reload on :5173; the API allows this origin via CORS).
- **Full demo:** `docker compose --profile full up -d --build` brings everything up; the panel is on http://localhost:8080.
- Migrations are applied automatically on API startup in Development and in `docker-compose.prod.yml` (`Database:MigrateOnStartup`; a single API instance, so nothing races).
- The `api` service does not start until the `db` healthcheck passes (`depends_on: condition: service_healthy`).
- The local Mosquitto runs without TLS (1883). In production devices connect with TLS (8883), while the API uses plain 1883 inside the Docker network.

## 11. Test strategy

| Level | What | Tool |
|---|---|---|
| Unit | Rules, payload validation, role policies, token generation | xUnit |
| Integration | HTTP endpoints + real TimescaleDB + real Mosquitto: publish a message, read it from the API. Bucket queries and continuous aggregates are tested here (EF InMemory or SQLite cannot emulate them) | WebApplicationFactory + Testcontainers. Containers start once per test collection; each test uses its own random device id, so no cleanup is needed between tests |
| End-to-end (manual) | Simulator scenarios + Scalar | docker compose |

**Goal:** Rules and MQTT handlers are tested thoroughly. One happy-path test each is enough for simple CRUD endpoints.

## 12. Milestones

Each with a **definition of done**:

| | Scope | Done when |
|---|---|---|
| **M0** Skeleton | Solution, projects, `IEndpoint`/`IMqttHandler` infrastructure, DbContext + first migration (including the readings hypertable), ProblemDetails, OpenAPI + Scalar, `/health` (DB + MQTT), docker-compose (TimescaleDB + Mosquitto), `dotnet test` without CI | `docker compose up db mosquitto` + `dotnet run` → migrations are applied, `readings` becomes a hypertable, Scalar opens, `/health` is green |
| **M1** Telemetry end to end | Contracts, IngestTelemetry, Devices (LWT), latest/history endpoints, **the simulator's `normal` scenario** | While the simulator runs, `/devices/node1/readings/latest` returns live data. The integration test passes |
| **M2** Auth and sites | Token endpoint, me, users, seed admin, Scalar OAuth2, sites, memberships, device assignment and pre-registration (`POST /devices`), device access filter on the M1 endpoints, simulator-free test data | 401 without a token; 403 for a User on an Admin endpoint. User A sees only their own site's devices, B's device returns 404 for A; only Admins see devices without a site. A pre-registered device appears directly in its site after its first MQTT message. The test scanning all `/devices/{deviceId}` routes passes |
| **M3** Commands, settings, rules | SendCommand (202/409), state handling, settings + retained config, irrigation and quality rules, simulator support for cmd/config and scenarios | In the `drought` scenario the backend starts the pump automatically. Rule unit tests pass |
| **M4** Alerts and live data | Alerts, deduplication, SignalR hub, `docs/realtime.md` | In the `bad-water` scenario an alert is stored, the `AlertRaised` SignalR event is seen and the alert is listed in `/alerts` |
| **M5** Analytics and delivery | CSV export, the `full` docker profile, README (setup, guide for the panel team) | The panel team can bring the system up on their own machine using only the README |
| **M6** Production (VPS) | `docker-compose.prod.yml` (Caddy, API, TimescaleDB, Mosquitto); Production configuration and secrets from the `.env` on the server; demo data and Scalar disabled (Scalar can be enabled via a setting); Mosquitto TLS (8883) + CA/certificate generation script; per-IP rate limit on `/auth/token` (forwarded headers for the real client IP behind Caddy); Docker log size limit; `pg_dump` backup script and restore note (TimescaleDB pre/post restore); `DEPLOY.md` (DNS, firewall 22/80/443/8883, initial setup, updates, backups); production connection and CA in `docs/mqtt.md` | On a clean VPS following the `DEPLOY.md` steps: login works over HTTPS, a real ESP32 or the simulator connects over 8883/TLS and sends data, plain 1883 and 5432 are not reachable from outside, the token endpoint hits the rate limit, and a backup can be taken and restored |

**Coordination with the panel team:** A draft OpenAPI is shared at the end of M0. From M1 on, the panel developer can see real data with the simulator.

## 13. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| The ESP32 payload turns out different from the plan | Ingest breaks | `docs/mqtt.md` is approved early with the firmware team. Validation errors are logged, the message is skipped, the service does not crash |
| Rule oscillation (pump keeps switching on and off) | Hardware wear | Hysteresis + cooldown + maximum run time on the device |
| Alert flood | The panel and the alert list fill up with noise | No new alert opens while one is open |
| MQTT disconnection | Data loss | Automatic reconnect, visible in `/health`. A persistent session (clean session = false) is evaluated in M3 |
| TLS MQTT will be tried for the first time in production | Devices cannot connect on demo day | In M6 the simulator is tested against the VPS with `--tls`; one real attempt with the ESP32 |
| Internet-facing server | Brute-force login attempts, leaked development secrets | No development secrets or demo data in production; rate limit on the token endpoint; only 22/80/443/8883 open |
| Single server, single disk | Data loss | Daily `pg_dump`, instructions for copying backups off the server |
| EF Core does not know Timescale objects | Migrations may break the hypertable, bucket queries do not fit LINQ | Timescale objects only in raw SQL migrations; bucket queries with `FromSql`. The integration test verifies that `readings` is a hypertable |
| Environment setup for team members | Installing PostgreSQL for everyone is a hassle | The database runs only via docker-compose; no local installation needed |
| Forgetting the access check on a new endpoint | Another user's data leaks | The check lives in one shared filter; a test scans all `/devices/{deviceId}` routes |
| Device spoofing over MQTT: every client can write to every `rainwater/<id>/...` topic | A device can send data on behalf of another | **Accepted deliberately** (school project). If needed: a dedicated password for each device along with its id, MQTT username = device id, broker ACL `rainwater/%u/#`. No backend change required |
| JWT key leak | Unauthorized access | The key is kept in user-secrets and environment variables, at least 256 bits |

## 14. Open points

- For M6: a domain name (required for HTTPS; a free subdomain also works), whether the panel will be served from the same server, the VPS's operating system and RAM

- The firmware team approving the finalized `cmd`/`state`/`config` contract in `docs/mqtt.md`; `DeviceControllerTests` shows the expected behavior
- Whether to use a persistent MQTT session on reconnect (M3)
- Whether the device id will be flashed at the factory or derived from the MAC (firmware team). If MAC is chosen, `esp_efuse_mac_get_default` should be used, and the byte order must match the label on the box

## 15. Current status

**The Docker part of M5 is done** (2026-11-22):
- `docker compose --profile full up -d --build` brings up the API, simulator, TimescaleDB and Mosquitto with a single command; no .NET installation needed. In Docker the API is also at `http://localhost:5255`.
- Demo data in Development: the `demo` user, the "Demo Ev" site, with `node1` and `node2` in it (`Seed:DemoData`). Both the admin and regular user views can be tried on first launch.
- [README.md](README.md) for the panel developer: setup, login credentials, connection example, changing scenarios, troubleshooting.
- CORS fixed with `AllowCredentials` for the SignalR JS client (negotiate is done with credentials).
- Setup from scratch with an empty database verified: migrations and seed, login as `demo`, devices online, CORS, **SignalR over a real WebSocket** (`ReadingReceived` arrived).
- Remaining for M5: CSV export.

**M4 done** (2026-11-22):
- Alerts: `WaterQualityBad`, `TankLow`, `DeviceOffline`; deduplication, auto-close with hysteresis, acknowledgement. `GET /alerts`, `POST /alerts/{id}/ack`.
- SignalR hub `/hubs/live`: a user only receives events from their own sites. Events: `ReadingReceived`, `DeviceStatusChanged`, `ActuatorStateChanged`, `CommandUpdated`, `AlertRaised`/`Resolved`/`Acknowledged`. Contract in [docs/realtime.md](docs/realtime.md).
- Events are carried by in-process domain events; alerts and SignalR listen to the same events and do not know about each other.
- CORS added via configuration.
- **Bug fix:** The device access filter kicked in even when a handler had a query parameter named `deviceId`, returning 404 for `GET /alerts?deviceId=`. It now runs only when `{deviceId}` is in the route; a regression test was added.
- Verified in a real environment: a `bad-water` device in furkan's home site opened a `WaterQualityBad` alert, and the teammate did not see it. The hub negotiate request returns 200 with a query token and 401 without one. CORS only allows permitted origins.

**M3 done** (2026-11-22):
- The `cmd`, `state` and `config` contract is finalized ([docs/mqtt.md](docs/mqtt.md)).
- Commands: `POST /devices/{id}/commands` (202), history and single-command queries. The device's `state` response moves the command status forward; a command with no response for 30 s becomes `Expired`.
- Settings: `GET`/`PUT /devices/{id}/settings`. A retained `config` is published when they change and every time the device comes online.
- The irrigation rule is written as a pure function and triggered by the in-process `TelemetryReceived` event.
- The simulator mimics the firmware logic, the physics and 5 scenarios.
- Verified in a real environment: on the `drought` device, the backend started irrigation when the soil dropped to 29.8% (Sent → Accepted → Completed, 4 L of water). No automatic command went to the `bad-water` device; a manually sent command was rejected by the device with `water_quality`. The `flaky` device went offline via LWT and came back.

**M2 done** (2026-11-22):
- JWT login (`/auth/token`, `/auth/me`), users, sites, memberships, device pre-registration and site assignment.
- Every endpoint requires login by default. The open ones: `/auth/token`, `/health`, `/system/info`, and OpenAPI and Scalar in Development.
- Device access lives in a single group filter: every endpoint whose handler takes a `deviceId` parameter is protected automatically. Manually verified that the tests turn red when the filter is disabled.
- The first Admin is created from the `Seed:AdminUsername` / `Seed:AdminPassword` settings (Development: `admin` / `admin-dev-password`). It is not recreated while any Admin exists.
- Usernames are case-insensitive; an unknown user and a wrong password get the same response time and the same 401.
- The device name can be changed with `PUT /devices/{id}/name` (Admin); auto-registered devices are named this way too.

**M1 done** (2026-11-22):
- Telemetry and device status are received over MQTT. Unknown devices are registered automatically on their first message (name = id).
- Malformed JSON, missing fields and physically out-of-range values are logged and skipped; the service keeps running.
- If the device timestamp is before 2024 (NTP not synced), it is ignored.
- Endpoints: `/devices`, `/devices/{id}`, `/readings/latest`, `/readings` (paged), `/readings/aggregate`.
- The `readings_15m` and `readings_1h` continuous aggregates, columnstore compression after 7 days and a 90-day retention policy were set up. Tested by rolling the migration back and reapplying it.
- Simulator (`normal` scenario): each device has its own connection, a retained "offline" LWT and an accelerable clock. On Ctrl+C and SIGTERM it publishes "offline" and shuts down cleanly.
- The MQTT contract was written in [docs/mqtt.md](docs/mqtt.md).

**M0 skeleton written** (2026-11-22):
- Stayed on .NET 10 (LTS). EF Core, OpenAPI and test packages are pinned to 10.0.x so that .NET 11 packages don't get installed; `global.json` selects SDK 10.
- For now there are only the `devices` and `readings` tables. The other tables will be added in the milestone they belong to.
- Column and table names are snake_case via `EFCore.NamingConventions`.

**Commands:**

```bash
docker compose up -d db mosquitto                  # from the repository root
dotnet run --project src/RainHarvest.Api          # http://localhost:5255/scalar
dotnet run --project tools/RainHarvest.DeviceSimulator -- --devices node1,node2 --interval 2 --speed 60
dotnet test                                        # integration tests require Docker
```
