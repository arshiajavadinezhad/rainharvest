# RainHarvest

Smart rainwater harvesting and irrigation management system. ESP32 devices send sensor data over MQTT; the backend stores it, runs the irrigation and water-quality rules, and serves a REST + SignalR API to the web panel.

| Folder | What |
|---|---|
| [`backend/`](backend/) | ASP.NET Core (.NET 10) API, device simulator, tests. See [backend/README.md](backend/README.md) |
| [`frontend/`](frontend/) | React + Vite web panel. See [frontend/README.md](frontend/README.md) |
| [`docker/`](docker/) | Configuration for the infrastructure containers (Mosquitto) |
| [`docker-compose.yml`](docker-compose.yml) | Runs the whole project |
| [DEPLOY.md](DEPLOY.md) | Running it in production on a VPS |
| [architecture.md](architecture.md) | System architecture (hardware, layers, control logic) |
| [requirements.md](requirements.md) | Electronics and software list |

## Run everything with one command

All you need is **Docker** (Docker Desktop, Colima, or Docker Engine + Compose v2). No .NET or Node installation is needed.

```bash
git clone git@github.com:fkarabacakli/rainharvest.git
cd rainharvest
docker compose --profile full up -d --build
```

The first run takes a few minutes because images are downloaded and built. Then:

| What | Where |
|---|---|
| **Web panel** | http://localhost:8080 |
| API documentation (Scalar) | http://localhost:5255/scalar/ |
| Health check | http://localhost:5255/health |

Five services run: **web** (the panel, served by nginx, which also proxies `/api` and `/hubs` to the API), **api**, **simulator** (two fake devices: `node1`, `node2`), **db** (PostgreSQL + TimescaleDB) and **mosquitto** (MQTT broker).

### Login credentials (local development only)

| User | Password | What they see |
|---|---|---|
| `admin` | `admin-dev-password` | Everything, including admin pages |
| `demo` | `demo-dev-password` | Only `node1` and `node2` in the "Demo Ev" site |

## Profiles

| Command | Starts | Use it for |
|---|---|---|
| `docker compose --profile full up -d --build` | db, mosquitto, api, simulator, **web** | Trying out or demoing the whole system |
| `docker compose --profile backend up -d --build` | db, mosquitto, api, simulator | Panel development: run `npm run dev` in `frontend/` (http://localhost:5173, hot reload) |
| `docker compose up -d db mosquitto` | db, mosquitto | Backend development: run the API from the IDE |

Run all `docker compose` commands from the repository root.

## Watching MQTT traffic from your computer

Useful to see what the simulator or a real ESP32 sends, and what the backend sends back.

**With a GUI client** ([MQTTX](https://mqttx.app/), MQTT Explorer, …):

| Setting | Value |
|---|---|
| Host | `localhost` (or the computer's LAN IP from another machine), protocol `mqtt://` |
| Port | `1883` (no TLS) |
| Username / password | `simulator` / `simulator-dev` |
| MQTT version | 3.1.1 or 5, both work |

After connecting, **add a subscription**. The client shows nothing until you do, and MQTTX suggests `testtopic/#` by default, which nobody publishes to. Use:

| Topic | Shows |
|---|---|
| `rainwater/#` | Everything: telemetry, status, state, commands, config |
| `rainwater/+/telemetry` | Sensor readings only (every 5 s per simulated device) |
| `rainwater/node1/#` | Everything from or to one device |

Right after subscribing you immediately get the retained `status`, `state` and `config` messages; telemetry follows every few seconds.

**Without installing anything** (uses the Mosquitto image's client):

```bash
docker compose exec mosquitto mosquitto_sub -u simulator -P simulator-dev -t 'rainwater/#' -v
```

## Connecting a real ESP32 (local network)

While the stack is running, the MQTT broker listens on port `1883` of the computer running Docker, on all network interfaces. An ESP32 on the **same Wi-Fi network** can connect to it directly.

| Setting | Value |
|---|---|
| Broker host | The LAN IP of the computer running Docker (see below), e.g. `192.168.1.50` |
| Port | `1883` (plain MQTT, no TLS) |
| Username / password | `simulator` / `simulator-dev` (shared development account; anonymous access is disabled) |
| Client ID | Unique per device: `esp32-<deviceId>`, e.g. `esp32-node3` |
| Keep-alive | 15 s |
| Last Will | Topic `rainwater/<deviceId>/status`, payload `offline`, QoS 1, retain |
| After connecting | Publish `online` to `rainwater/<deviceId>/status` (QoS 1, retain) |
| Telemetry | Publish JSON to `rainwater/<deviceId>/telemetry` every 10 s |
| Subscribe to | `rainwater/<deviceId>/cmd` and `rainwater/<deviceId>/config` (QoS 1) |

The full contract (payload fields, valid ranges, commands, `state` replies) is in [backend/docs/mqtt.md](backend/docs/mqtt.md).

**Find the computer's LAN IP:**

| OS | Command |
|---|---|
| macOS | `ipconfig getifaddr en0` |
| Windows | `ipconfig` → "IPv4 Address" of the Wi-Fi adapter |
| Linux | `hostname -I` |

**Minimal Arduino example** (`WiFi.h`, `PubSubClient`):

```cpp
#include <WiFi.h>
#include <PubSubClient.h>

const char* BROKER    = "192.168.1.50";  // LAN IP of the computer running Docker
const char* DEVICE_ID = "node3";         // must not clash with the simulator (node1, node2)

WiFiClient net;
PubSubClient mqtt(net);

void connectMqtt() {
  String clientId    = String("esp32-") + DEVICE_ID;
  String statusTopic = String("rainwater/") + DEVICE_ID + "/status";

  mqtt.setServer(BROKER, 1883);
  mqtt.setKeepAlive(15);
  mqtt.setBufferSize(512);  // the default 256 bytes is tight for the telemetry JSON

  // clientId, user, password, willTopic, willQos, willRetain, willMessage
  if (mqtt.connect(clientId.c_str(), "simulator", "simulator-dev",
                   statusTopic.c_str(), 1, true, "offline")) {
    mqtt.publish(statusTopic.c_str(), "online", true);
    mqtt.subscribe((String("rainwater/") + DEVICE_ID + "/cmd").c_str(), 1);
    mqtt.subscribe((String("rainwater/") + DEVICE_ID + "/config").c_str(), 1);
  }
}
```

**Things to watch out for:**

- **Use a device id the simulator does not use.** The simulator runs `node1` and `node2`. Pick another id (e.g. `node3`) or stop the simulator with `docker compose stop simulator`. Two clients with the same id knock each other off and mix up the data.
- **A new device is visible only to `admin` at first.** A device that was not registered beforehand is registered automatically on its first message, without a site. To show it to the `demo` user, sign in as `admin` and assign it to the "Demo Ev" site (`PUT /api/v1/devices/{id}/site`, e.g. from Scalar), or register it beforehand with `POST /api/v1/devices`.
- **The computer's IP can change.** Reserve a fixed IP for it in the router (DHCP reservation), or resolve the computer's `.local` name with mDNS on the ESP32.
- **Some networks block devices from reaching each other** (client isolation: university, guest and public Wi-Fi). If the ESP32 cannot connect at all, use a phone hotspot that both the computer and the ESP32 join.
- **The computer's firewall** may block incoming connections on port 1883. Allow it if the connection is refused.
- **Check that it works:** `docker compose logs -f mosquitto` shows each connection with its client ID and username (or the reason it was refused). `docker compose logs -f api` shows telemetry the backend rejected (missing fields, out-of-range values); valid messages are not logged. The device appears in `GET /api/v1/devices` and in the panel after its first valid telemetry.

## Settings

Copy [.env.example](.env.example) to `.env` (next to `docker-compose.yml`) to change ports, credentials or the simulator scenario. For example:

```bash
SIM_SCENARIO=drought   # normal | rain | drought | bad-water | flaky | leak | blocked-pipe
WEB_PORT=8081
```

Then apply it with `docker compose --profile full up -d`. The scenarios are described in [backend/README.md](backend/README.md#changing-the-scenario).

## Common commands

```bash
docker compose --profile full ps                # what is running
docker compose --profile full logs -f api       # API logs
docker compose --profile full logs -f web       # panel / proxy logs
docker compose --profile full stop              # stop (data is kept)
docker compose --profile full down -v           # delete everything, start from scratch
docker compose --profile full up -d --build     # after a git pull (rebuilds changed images)
```
