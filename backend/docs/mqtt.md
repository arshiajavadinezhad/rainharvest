# MQTT Contract

> The contract between the firmware (ESP32), the backend and the simulator.
> The code counterparts live in the `src/RainHarvest.Contracts` project; the JSON examples are pinned by unit tests (`TelemetryPayloadJsonTests`).
> Status: all topics are **final** (`telemetry`, `status`: M1; `cmd`, `state`, `config`: M3).

## Connection

| Setting | Value |
|---|---|
| Broker | Development: local Mosquitto `localhost:1883` (no TLS). Production: Mosquitto on the VPS, `<domain>:8883` (TLS, see [below](#production-connection-tls)) |
| Credentials | Username and password required; anonymous connections are disabled |
| Client ID | Unique per device, suggested: `esp32-<deviceId>`. A second client connecting with the same ID kicks the first one off |
| Keep-alive | 15 s recommended |
| Clean session | `true` |
| **Last Will** | Topic `rainwater/<deviceId>/status`, payload `offline`, **retain = true**, QoS 1 |

Right after connecting, the device must publish `online` to `rainwater/<deviceId>/status` (retain = true, QoS 1).

### Production connection (TLS)

- Host: the server's domain, port `8883`, username `device`. The password is `MQTT_DEVICE_PASSWORD` in the server's `.env`.
- The broker's certificate is signed by our own CA. Embed `docker/mosquitto/certs/ca.crt` in the firmware; do not use `setInsecure()`, which accepts any server.
- Connect with exactly the name the certificate was created for.
- The device clock must be set (NTP) before connecting, otherwise the certificate's dates cannot be checked.
- The account may publish only `telemetry`, `status` and `state`, and subscribe only to `cmd` and `config`.

```cpp
#include <WiFiClientSecure.h>

const char* CA_CERT = R"(-----BEGIN CERTIFICATE-----
...contents of ca.crt...
-----END CERTIFICATE-----
)";

WiFiClientSecure net;
PubSubClient mqtt(net);

void setupTls() {
  configTime(0, 0, "pool.ntp.org");
  while (time(nullptr) < 1700000000) delay(200);  // wait for NTP
  net.setCACert(CA_CERT);
  mqtt.setServer("panel.example.com", 8883);
}
```

## Device identity

`<deviceId>` may contain only letters, digits, `-` and `_`, at most 64 characters (e.g. `node1`, `rh-a1b2c3d4e5f6`). The backend ignores messages from topics that do not follow this rule.

- **Every device's id is unique and fixed.** It is either flashed into the firmware at the factory or derived from the ESP32's MAC address (e.g. `rh-` + the MAC in lowercase hex). The id is written on the box.
- **Plug and play:** An Admin registers the device with its id and site before its first connection. When the device sends its first message, it appears directly in the user's site.
- A device that was not pre-registered is registered automatically on its first message without a site, and only Admins can see it.
- **Security (out of scope, can be added later if needed):** Currently all devices share one MQTT account. The fix: each device gets its own MQTT password along with its id. The MQTT username becomes the device id, and the broker ACL allows the device to write only to `rainwater/<its own id>/#`. That way ids cannot be spoofed.

## Topics

| Topic | Direction | QoS | Retain | Body | Status |
|---|---|---|---|---|---|
| `rainwater/<id>/telemetry` | device → | 0 or 1 | no | JSON, below | final |
| `rainwater/<id>/status` | device → | 1 | **yes** | plain text: `online` / `offline` | final |
| `rainwater/<id>/state` | device → | 1 | yes | JSON, below | final |
| `rainwater/<id>/cmd` | → device | 1 | no | JSON, below | final |
| `rainwater/<id>/config` | → device | 1 | yes | JSON, below | final |

## `telemetry`

Every 10 seconds. JSON field names are **camelCase**. Unknown fields are ignored, so fields can be added without breaking the contract.

```json
{
  "messageId": "node3-00000042",
  "ts": 1763800000,
  "replayed": false,
  "levelPct": 64.2,
  "levelCm": 38.5,
  "turbidityNtu": 12.0,
  "ph": 6.9,
  "waterTempC": 18.4,
  "raining": true,
  "soilPct": 31,
  "flowLpm": 0.0,
  "flowTotalL": 142.7,
  "rssi": -61
}
```

| Field | Type | Required | Valid range | Description |
|---|---|---|---|---|
| `levelPct` | number | yes | 0–100 | Tank fill level, % |
| `levelCm` | number | yes | 0–1000 | Water height, cm |
| `turbidityNtu` | number | yes | 0–5000 | Turbidity, NTU |
| `ph` | number | yes | 0–14 | pH |
| `raining` | bool | yes | | Whether the rain sensor is wet |
| `soilPct` | number | yes | 0–100 | Soil moisture, % |
| `flowLpm` | number | yes | 0–100 | Instantaneous outlet flow, L/min |
| `flowTotalL` | number | yes | 0–1 000 000 | Total outflow since the device was powered on, L |
| `rssi` | integer | yes | −127–0 | Wi-Fi signal, dBm |
| `ts` | integer | no | | Device clock, Unix seconds. Ignored if NTP is not synced (before 2024) |
| `waterTempC` | number | no | −20–80 | DS18B20 water temperature, °C |
| `messageId` | string | no* | 1–96 printable characters | Stable sample ID; reuse unchanged on retries and replay |
| `replayed` | bool | no | | True when sending a sample buffered during an outage |

**Validation:** If a required field is missing, `null` or of the wrong type, or if any value is out of range, the backend drops **the whole message** and logs it. An out-of-range value means a wiring, calibration or firmware bug; storing it would corrupt averages and rules.

**Time:** `received_at` remains the server receive time and TimescaleDB partition key. The original ESP32 measurement time is stored in `device_ts` when its clock is synchronized. Replayed readings are marked `is_recovered = true`; they stay available as history but do not trigger current irrigation or flow-anomaly rules.

**Offline recovery:** Devices that support a persistent queue should assign each sample a stable `messageId`, save the sample and original `ts` to flash, and resend it with `replayed: true` after reconnecting. Use QoS 1 and remove a queued sample only after its matching publish acknowledgement. The backend stores a receipt unique to `(deviceId, messageId)`; repeated delivery is ignored. Older firmware may omit these two fields and remains compatible, but does not receive replay-level de-duplication.

## `status`

Plain text, case-insensitive: `online` or `offline`.

- `online`: published by the device itself when it connects.
- `offline`: published by the broker as the Last Will (when the device disconnects unexpectedly). If the device sends a clean `DISCONNECT` when shutting down, it must publish this itself first, because the Last Will is not triggered on a clean disconnect.
- An empty retained message clears the retained state; the backend ignores it.
- Every incoming `telemetry` message also marks the device as online.

## `cmd` (backend → device, QoS 1, no retain)

```json
{"commandId": "0193a0b4-…", "action": "irrigate", "durationS": 60}
```

| `action` | `durationS` | What the device must do |
|---|---|---|
| `irrigate` | required | Open valve → start pump → when the time is up, stop pump → close valve |
| `stop` | — | Stop the running irrigation or pump, close the valve |
| `pump_on` | required | Maintenance: start the pump (the valve must be open) |
| `pump_off` | — | Maintenance: stop the pump |
| `valve_open` | — | Maintenance: open the valve |
| `valve_close` | — | Maintenance: close the valve (reject if the pump is running) |

The duration is always capped by `config.pumpMaxS`. Unknown fields are ignored.

**The device rejects the command in these cases** (written as `state.reason`):

| `reason` | When |
|---|---|
| `tank_empty` | The tank is below `config.levelMinPct` |
| `water_quality` | pH outside `config.phMin`–`phMax`, or turbidity above `config.turbidityMaxNtu` |
| `valve_closed` | `pump_on` while the valve is closed |
| `pump_running` | `valve_close` while the pump is running |
| `busy` | Irrigation or the pump is already running |
| `invalid` | Missing/invalid duration, unknown `action`, no sensor reading yet |

## `state` (device → backend, QoS 1, **retain**)

Published on every change and after every connection. The device is the source of truth for pump and valve state.

```json
{"pumpOn": true, "valveOpen": true, "irrigating": true,
 "lastCommandId": "0193a0b4-…", "lastCommandResult": "accepted", "reason": null}
```

| Field | Description |
|---|---|
| `pumpOn`, `valveOpen`, `irrigating` | Current state (required) |
| `lastCommandId` | The command this change responds to (optional) |
| `lastCommandResult` | `accepted` (started), `rejected`, `completed` (finished or stopped) |
| `reason` | For `rejected`, from the table above; for `completed`, `tank_empty` if it stopped early because the tank ran empty |

**Flow example** (`irrigate`): command arrives → `accepted` with `{pumpOn: true, valveOpen: true, irrigating: true}` → time is up → `completed` with everything `false`. If a `stop` arrives, first `completed` is published for the interrupted command, then `completed` for the `stop` itself.

The backend only moves a command's status forward (`Sent → Accepted → Completed`), so a re-delivered retained message causes no problems. A command with no response within 30 seconds is marked `Expired`; a late response corrects it.

## `config` (backend → device, QoS 1, **retain**)

```json
{"phMin": 6.0, "phMax": 8.5, "turbidityMaxNtu": 25, "levelMinPct": 15, "pumpMaxS": 300}
```

- These are the device's own safety limits. It must enforce them even when the backend is unreachable.
- The backend republishes this message whenever the settings change and every time the device comes `online`.
- Before receiving a config, the device must use the values above as firmware defaults.
- The `DeviceController` class in the simulator is a working example of these rules; its unit tests (`DeviceControllerTests`) show the expected behavior step by step.
