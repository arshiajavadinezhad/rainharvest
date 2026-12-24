# ESP32 offline telemetry recovery

The repository currently contains the MQTT contract and simulator, rather than a complete production ESP32 sketch. This folder adds a persistent LittleFS FIFO building block for the hardware firmware integration.

## Recovery sequence

1. Synchronize the ESP32 clock with NTP and capture measurement time as ts (Unix seconds).
2. Generate one stable messageId for every sensor sample using nextMessageId(deviceId). Reuse the same ID if the sample is retransmitted.
3. When the broker is unreachable, append the serialized sample to OfflineTelemetryBuffer (LittleFS).
4. After reconnecting, read queued samples in FIFO order with peek(), set replayed to true, and publish each using MQTT QoS 1.
5. Call acknowledge() only after PUBACK for that exact message. Then move to the next queue item.

The buffer uses LittleFS for JSON-lines and Preferences for the read offset, monotonic ID counter, and compaction state. It is bounded to 64 KiB by default. Old unsent records are never overwritten when storage is full.

## Power-loss behavior

The queue head is not removed until acknowledged by the broker. If power fails before PUBACK, the same record is retransmitted after reboot. Compaction uses a temporary file, a backup rename, and a persistent marker. On ambiguous recovery it may resend an already acknowledged sample from the compacted prefix; the backend's deviceId + messageId receipt key makes that safe.

LittleFS.begin(false) deliberately avoids automatic formatting. If the filesystem cannot be mounted, the caller should surface a local diagnostic and avoid silently formatting away queued readings.

## MQTT client requirement

The current project's minimal example mentions PubSubClient. Its standard publish API does not expose the outgoing QoS 1 PUBACK needed to safely acknowledge a persistent queue. Use an ESP32 MQTT client that supports QoS 1 publish acknowledgements; do not remove a queue record merely because bytes were handed to a local client library.

## Payload format

A saved sample must retain its original measurement timestamp and stable ID:

    {
      "messageId": "node3-00000042",
      "ts": 1798132800,
      "replayed": true,
      "levelPct": 64.2,
      "levelCm": 38.5,
      "turbidityNtu": 12.0,
      "ph": 6.9,
      "raining": false,
      "soilPct": 31.0,
      "flowLpm": 0.0,
      "flowTotalL": 142.7,
      "rssi": -61
    }

For a newly sampled message use replayed=false; when draining the offline queue use replayed=true, without changing messageId or ts.

Sensor acquisition and the MQTT acknowledgement callback remain hardware integration work because a complete ESP32 application sketch is not yet in this repository.
