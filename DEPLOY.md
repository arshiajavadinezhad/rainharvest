# Deployment

Runs the whole system on one VPS with [`docker-compose.prod.yml`](docker-compose.prod.yml). Unlike the development stack it has no demo data, no simulator and no default passwords.

| Port | What |
|---|---|
| 80, 443 | Panel and API over HTTPS (Caddy, automatic Let's Encrypt certificate) |
| 8883 | MQTT over TLS, for the ESP32 devices |

The database and plain MQTT (1883) are reachable only inside the Docker network.

## What you need

- A VPS with a current Ubuntu or Debian, 2 GB of RAM (the images are built on the server) and 20 GB of disk.
- A domain or subdomain (a free one works). HTTPS needs it.

## First setup

**1. DNS.** Add an `A` record pointing the domain to the server's IPv4 address. Leave out the `AAAA` record: without IPv6 enabled in Docker, all IPv6 visitors share one address and therefore one login limit.

**2. Firewall.** Allow 22, 80, 443 and 8883 (TCP) in the provider's firewall, and optionally 443 UDP for HTTP/3. Docker's published ports bypass `ufw`, so `ufw` alone does not protect them.

**3. Docker.** Install Docker Engine with the Compose plugin: https://docs.docker.com/engine/install/

**4. Code, secrets and certificates.** On the server:

```bash
git clone https://github.com/fkarabacakli/rainharvest.git
cd rainharvest
scripts/create-prod-env.sh panel.example.com
scripts/generate-mqtt-certs.sh panel.example.com
```

If the repository is private, clone it with a read-only deploy key.

The first script writes random passwords to `.env`; the second creates our own CA and the broker's certificate. Use the name or IP the ESP32 will connect to. Several can be given.

**5. Start.**

```bash
docker compose up -d --build
```

`.env` sets `COMPOSE_FILE`, so plain `docker compose` commands use the production stack on this server.

**6. Check.** `https://<domain>/health` must say `Healthy`. Sign in to `https://<domain>` as `admin` with `ADMIN_PASSWORD` from `.env`. Then create a site, users and devices.

**7. Secure the CA key.** Move `docker/mosquitto/certs/ca.key` off the server to a safe place. Whoever has it can impersonate the broker. It is needed again only to renew the certificate. Keep a copy of `.env` as well.

## Connecting devices

| Setting | Value |
|---|---|
| Host, port | the domain, `8883` |
| Username | `device` |
| Password | `MQTT_DEVICE_PASSWORD` from `.env` |
| CA certificate | contents of `docker/mosquitto/certs/ca.crt`, embedded in the firmware |

The firmware side is described in [backend/docs/mqtt.md](backend/docs/mqtt.md#production-connection-tls). To try the connection without an ESP32, copy `ca.crt` to your computer (.NET 10 SDK needed) and run in `backend/`:

```bash
dotnet run --project tools/RainHarvest.DeviceSimulator -- --host panel.example.com --port 8883 --ca /path/to/ca.crt --user device --password '<MQTT_DEVICE_PASSWORD>' --devices test1
```

The device then appears in the panel for the admin.

## Updating

```bash
scripts/backup.sh
git pull
docker compose up -d --build
```

Database migrations run when the API starts. Free the disk space of old images with `docker image prune`.

## Backups

`scripts/backup.sh` writes a dump to `backups/` and deletes dumps older than 14 days. Run it every night with `crontab -e`, with the real path:

```
0 3 * * * /home/<user>/rainharvest/scripts/backup.sh >> /home/<user>/backup.log 2>&1
```

A dump on the same disk does not survive losing the server. Copy them away regularly, for example from your computer:

```bash
rsync -av <user>@panel.example.com:rainharvest/backups/ ./rainharvest-backups/
```

**Restoring** replaces all current data and asks for confirmation:

```bash
scripts/restore.sh backups/rainharvest-20270101-030000.dump
```

The TimescaleDB version must be the one the dump was made with. When changing the `db` image version, restore old dumps with the old version first.

## Settings and maintenance

- **API documentation:** set `OPENAPI_ENABLED=true` in `.env`, then `docker compose up -d`. It opens at `https://<domain>/scalar/`.
- **Admin password:** `ADMIN_PASSWORD` is used only while no admin exists. Changing it later has no effect.
- **Database password:** `POSTGRES_PASSWORD` is applied only when the database is first created. To change it, also run `ALTER USER` in the database.
- **Login limit:** 10 attempts per minute and IP address, then `429`.
- **MQTT certificate:** valid for 3 years. To renew it, copy `ca.key` back, run `scripts/generate-mqtt-certs.sh` with the same names, then `docker compose restart mosquitto`. The firmware does not change.
- **Logs:** `docker compose logs -f api`. Each service keeps at most 30 MB.
