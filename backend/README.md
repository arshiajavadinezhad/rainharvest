# RainHarvest Backend

The backend of the smart rainwater harvesting system: it receives data from ESP32 devices over MQTT, stores it, makes irrigation decisions and serves a REST + SignalR API to the panel.

- Architecture and decisions: [PLAN.md](PLAN.md)
- Device ↔ backend contract (for firmware): [docs/mqtt.md](docs/mqtt.md)
- Live data contract (for the panel): [docs/realtime.md](docs/realtime.md)

---

## For panel developers: up and running in 5 minutes

All you need is **Docker** (Docker Desktop, or Docker Engine + Compose v2). You do not need to install .NET.

The `docker-compose.yml` lives in the **repository root** and runs the whole project. All `docker compose` commands below are run from the repository root.

```bash
git clone git@github.com:fkarabacakli/rainharvest.git
cd rainharvest
docker compose --profile backend up -d --build   # everything except the panel container
cd frontend && npm run dev                        # panel with hot reload on http://localhost:5173
```

To run the panel in Docker as well (no Node needed), use `--profile full` instead: the panel is then served on http://localhost:8080. See the [root README](../README.md).

The first run takes a few minutes because images are downloaded and built. Then:

| What | Where |
|---|---|
| API documentation (Scalar) | http://localhost:5255/scalar/ |
| OpenAPI (for generating a client) | http://localhost:5255/openapi/v1.json |
| SignalR hub | http://localhost:5255/hubs/live |
| Health check | http://localhost:5255/health |

Four backend services run: **api**, **simulator** (two fake devices: `node1`, `node2`), **db** (PostgreSQL + TimescaleDB) and **mosquitto** (MQTT broker). The simulator sends data every 5 seconds and runs 10× faster than real time: weather and soil change quickly, and irrigation happens more often.

### Login credentials (local development only)

| User | Password | What they see |
|---|---|---|
| `admin` | `admin-dev-password` | Everything, including admin endpoints |
| `demo` | `demo-dev-password` | Only `node1` and `node2` in the "Demo Ev" site |

In Scalar, **Authentication → OAuth2** is preselected and the fields are filled with the admin credentials. Press **Authorize**; the token is added automatically. To try the regular user view, enter the `demo` credentials instead.

### Connecting from the panel

- **Login:** `POST /api/v1/auth/token`, form-urlencoded: `grant_type=password&username=…&password=…`. The response contains `access_token` (valid for 8 hours) and `user`.
- **Requests:** `Authorization: Bearer <access_token>` header.
- **Live data:** SignalR, see the section below.
- **CORS:** `http://localhost:5173` (Vite), `:3000` and `:4200` are allowed. If you use another port, add `PANEL_ORIGIN=http://localhost:8081` to `.env` in the repository root and restart with `docker compose --profile backend up -d`.

```ts
const body = new URLSearchParams({ grant_type: "password", username: "demo", password: "demo-dev-password" });
const res = await fetch("http://localhost:5255/api/v1/auth/token", { method: "POST", body });
const { access_token, user } = await res.json();

const devices = await fetch("http://localhost:5255/api/v1/devices", {
  headers: { Authorization: `Bearer ${access_token}` },
}).then((r) => r.json());
```

### Live data (SignalR)

Load the **initial state** of the screen via REST; listen for subsequent changes via SignalR. There is no need to keep reloading the page or to send requests every second (polling).

**Install:**

```bash
npm install @microsoft/signalr
```

**Connect** (with the `access_token` you got at login):

```ts
import { HubConnectionBuilder, HubConnectionState, LogLevel } from "@microsoft/signalr";

const connection = new HubConnectionBuilder()
  .withUrl("http://localhost:5255/hubs/live", {
    accessTokenFactory: () => accessToken, // access_token from the /auth/token response
  })
  .withAutomaticReconnect() // if the connection drops, retries after 0, 2, 10, 30 s
  .configureLogging(LogLevel.Warning)
  .build();

// Event names must be spelled exactly like this (case-sensitive).
connection.on("ReadingReceived", ({ deviceId, reading }) => {
  // reading: { receivedAt, levelPct, soilPct, ph, turbidityNtu, raining, flowLpm, flowTotalL, ... }
});
connection.on("DeviceStatusChanged", ({ deviceId, isOnline, at }) => { /* update the online badge */ });
connection.on("ActuatorStateChanged", ({ deviceId, pumpOn, valveOpen, irrigating }) => { /* pump/valve icon */ });
connection.on("CommandUpdated", (command) => { /* command.status: Sent → Accepted → Completed (or Rejected/Expired) */ });
connection.on("AlertRaised", (alert) => { /* show a notification: alert.message, alert.severity */ });
connection.on("AlertResolved", (alert) => { /* remove the alert from the list */ });
connection.on("AlertAcknowledged", (alert) => { /* mark as "seen" */ });

// Events missed while disconnected are not resent: refresh the screen from REST.
connection.onreconnected(() => reloadFromRest()); // /devices, /alerts ...

await connection.start();
```

**Events:**

| Event | When it arrives | What to do in the panel |
|---|---|---|
| `ReadingReceived` | Every ~5–10 s from each device | Add a point to the chart, update the values on the cards |
| `DeviceStatusChanged` | A device connected/disconnected | Online/offline badge |
| `ActuatorStateChanged` | Pump or valve state changed | Pump/valve icons, "irrigating" indicator |
| `CommandUpdated` | A command was sent or its status changed | State of the "Irrigate" button: pending → started → done/rejected |
| `AlertRaised` | New alert | Notification/toast |
| `AlertResolved` | The cause of the alert went away | Remove the alert from the active list |
| `AlertAcknowledged` | Someone acknowledged the alert | "Seen" marker |

Payloads have the same shape as the REST responses: `CommandUpdated` = the `GET .../commands/{id}` response, `Alert*` = an item of `GET /alerts`. Field names are camelCase, enums are strings (`"Accepted"`, `"WaterQualityBad"`). Detailed contract: [docs/realtime.md](docs/realtime.md).

**Who receives what:** The server sends a user only the events of devices in the sites they are a member of; `admin` receives everything. You do not need to filter in the panel. If you are on a single device's page, filter events by `deviceId`.

**Example: the "Irrigate" button**

```ts
const res = await fetch(`http://localhost:5255/api/v1/devices/${deviceId}/commands`, {
  method: "POST",
  headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
  body: JSON.stringify({ action: "irrigate", durationS: 60 }),
});
// 202: command sent. 409: device offline. 400: invalid request.
const command = await res.json(); // command.id, command.status === "Sent"
// Track the result through CommandUpdated events (match on command.id):
// Accepted → irrigation started, Completed → finished, Rejected → command.statusReason (e.g. "water_quality")
```

**To try it out:**

1. Open the panel as the `demo` user and connect: `ReadingReceived` events start arriving every few seconds.
2. Put `SIM_SCENARIO=drought` in `.env` in the repository root and run `docker compose up -d simulator`: shortly after, the backend irrigates automatically. `CommandUpdated` and `ActuatorStateChanged` events arrive.
3. With `SIM_SCENARIO=bad-water`, `AlertRaised` (`WaterQualityBad`) arrives; switching back to `normal` brings `AlertResolved`.
4. Send a command from Scalar (`POST /devices/node1/commands`): it shows up in the panel at the same time.

**Watch out:**

- **Tokens last 8 hours.** The token is only checked when connecting; an open connection keeps running after it expires. But when the connection drops, reconnecting with the old token gets a 401. So `accessTokenFactory` must return the **current** token every time it is called (get a new one first if it has expired).
- **A user added to a new site** only starts receiving that site's events **after reconnecting**.
- **If you get a CORS error,** the panel's address is not on the allowed list (see `PANEL_ORIGIN` above).
- **Connection details:** The library first calls `POST /hubs/live/negotiate`, then switches to WebSocket. The token is sent in the URL as `?access_token=`; this is accepted only for `/hubs`, so use the header for REST requests.
- **Checking in the browser:** In DevTools → Network → **WS** you can see the `hubs/live` connection and incoming messages.

### Changing the scenario

The simulator's behavior is controlled by the `.env` file in the repository root (example: [.env.example](../.env.example)):

```bash
SIM_SCENARIO=drought        # normal | rain | drought | bad-water | flaky
SIM_DEVICES=node1,node2
```

```bash
docker compose up -d simulator
```

| Scenario | What you should see in the panel |
|---|---|
| `normal` | Occasional rain, the tank fills, the soil dries slowly |
| `rain` | Constant rain, no irrigation |
| `drought` | The soil dries quickly → the backend irrigates automatically (`CommandUpdated`, `ActuatorStateChanged`) |
| `bad-water` | pH ~5.2, turbidity ~60 → `WaterQualityBad` alert, irrigation is blocked |
| `flaky` | The device disconnects every ~45 s → `DeviceOffline` opens/closes; buffered readings replay after reconnect |
| `leak` | Flow stays above zero while pump is off and valve closed → `UnexpectedFlow` alert |
| `blocked-pipe` | Drought triggers irrigation but flow stays near zero → `PumpNoFlow` alert |

### Common commands

```bash
docker compose --profile full ps                # what is running
docker compose --profile full logs -f api       # API logs
docker compose --profile full logs -f simulator # what the devices are sending
docker compose --profile full stop              # stop (data is kept)
docker compose --profile full down -v           # delete everything, start from scratch
docker compose --profile full up -d --build     # if the backend code changed (after git pull)
```

### Troubleshooting

- **`port is already allocated` (5255, 5432 or 1883):** Something else is using that port; probably an API started with `dotnet run` or a local PostgreSQL. Stop it, or pick another port in `.env`, e.g. `API_PORT=5256`.
- **CORS error in the browser:** The panel's address is not on the allowed list. See the `PANEL_ORIGIN` setting above.
- **The `demo` user sees no devices:** The simulator may not be running (`docker compose --profile full ps`). Devices go online with their first telemetry.
- **I want to get rid of old data:** `docker compose --profile full down -v`.

---

## For backend developers

Requirements: .NET 10 SDK and Docker.

```bash
# from the repository root
docker compose up -d db mosquitto                     # infrastructure only

# from backend/
dotnet run --project src/RainHarvest.Api              # http://localhost:5255/scalar
dotnet run --project tools/RainHarvest.DeviceSimulator -- --devices node1 --scenario drought --speed 30
dotnet test                                           # integration tests require Docker (Testcontainers)
```

Project structure, milestones and design decisions are in [PLAN.md](PLAN.md).
