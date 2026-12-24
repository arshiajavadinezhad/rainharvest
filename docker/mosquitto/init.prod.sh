#!/bin/sh
# Prepares the password, ACL and certificate files, then starts the broker.
# Everything is copied because the broker reads them as the "mosquitto" user.
set -eu
umask 077
cd /mosquitto/data

rm -f passwd
mosquitto_passwd -c -b passwd api "$MQTT_API_PASSWORD"
mosquitto_passwd -b passwd device "$MQTT_DEVICE_PASSWORD"

# All devices share one account (see backend/docs/mqtt.md). It may report data
# and receive orders, but not send commands or settings to other devices.
cat > acl <<'ACL'
user api
topic readwrite rainwater/#
topic read $SYS/#

user device
topic write rainwater/+/telemetry
topic write rainwater/+/status
topic write rainwater/+/state
topic read rainwater/+/cmd
topic read rainwater/+/config
ACL

cp /mosquitto/certs/server.crt /mosquitto/certs/server.key .
chown mosquitto:mosquitto passwd acl server.crt server.key

exec mosquitto -c /mosquitto/config/mosquitto.conf
