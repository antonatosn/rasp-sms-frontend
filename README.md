# RaspSMS Web Console (`rasp-sms-frontend`)

[![Build & Test](https://img.shields.io/github/actions/workflow/status/antonatosn/rasp-sms-frontend/ci.yml?branch=main&label=build%20%26%20test&logo=githubactions&logoColor=white)](https://github.com/antonatosn/rasp-sms-frontend/actions/workflows/ci.yml)
[![CodeQL](https://img.shields.io/github/actions/workflow/status/antonatosn/rasp-sms-frontend/codeql.yml?branch=main&label=CodeQL&logo=github&logoColor=white)](https://github.com/antonatosn/rasp-sms-frontend/actions/workflows/codeql.yml)
[![Security](https://img.shields.io/github/actions/workflow/status/antonatosn/rasp-sms-frontend/security.yml?branch=main&label=security&logo=githubactions&logoColor=white)](https://github.com/antonatosn/rasp-sms-frontend/actions/workflows/security.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/antonatosn/rasp-sms-frontend/badge)](https://scorecard.dev/viewer/?uri=github.com/antonatosn/rasp-sms-frontend)
[![Coverage](https://img.shields.io/badge/coverage-%3E80%25%20enforced-brightgreen?logo=vitest&logoColor=white)](https://github.com/antonatosn/rasp-sms-frontend/actions/workflows/ci.yml)
![Angular](https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white)
[![License: MIT](https://img.shields.io/github/license/antonatosn/rasp-sms-frontend)](LICENSE)

Standalone **Angular v22** (zoneless signals + PWA) Hardware-Empathy Web Console for the RaspSMS Multi-SIM SMS Gateway. Connects to the central FastAPI backend over REST (`/api/*`) and Server-Sent Events (`/api/events`).

## Companion Repositories

| Repository | Role |
|---|---|
| [`rasp-sms-backend`](https://github.com/antonatosn/rasp-sms-backend) | Hardware-free FastAPI + PostgreSQL central server & REST/WS/SSE API |
| **[`rasp-sms-frontend`](https://github.com/antonatosn/rasp-sms-frontend)** *(this repo)* | Angular v22 zoneless signals Web Console SPA |
| [`rasp-sms-agent`](https://github.com/antonatosn/rasp-sms-agent) | Standalone Go serial/AT/PDU modem agent for Raspberry Pi & Linux edge hosts |
| [`rasp-sms-esp32`](https://github.com/antonatosn/rasp-sms-esp32) | LILYGO TTGO T-Call ESP32 + SIM800L/C remote Wi-Fi relay firmware |

---

## Features

- **Conversations & Optimistic SMS Composer**: Real-time SSE updates, GSM-7 vs UCS-2 segment calculator with 1-click GSM-7 transliteration, quick carrier templates, bulk delete, and message PDU/SHA-256 inspector.
- **Hardware-Empathy Telemetry & Console**: Live RSSI/dBm/CSQ bars, operator & registration state, SIM storage health (`AT+CPMS`), 1-click SIM flush / ATZ / hard reset, interactive USSD & raw AT console, and live serial stream.
- **System Administration**:
  - **Go Agents**: Generate/revoke enrollment tokens (`agt_enroll_*`), inspect registered hosts & exported modems (`IMSI`/`IMEI`/`MSISDN`), trigger USB rescans, discover SIM phone numbers, and rotate API keys.
  - **ESP32 Nodes**: Provision LILYGO T-Call nodes (`config.h` generator), live NVS configuration, Wi-Fi scanner, network diagnostics, and OTA firmware updates.
  - **Phone Profiles**: Create, rename, and attach/detach Go Agent modems or ESP32 nodes without losing SMS history.
  - **Compliance Audit Logs & Web Push (VAPID)**: Filterable outbound delivery timeline + installable PWA push alerts.

---

## Local Development

Start the FastAPI backend on `http://127.0.0.1:8000`, then run:
```bash
npm ci
npm start
```
`npm start` launches `ng serve --proxy-config proxy.conf.json` on `http://localhost:4200` and proxies `/api/*` (including SSE & WebSockets) to `http://127.0.0.1:8000`.

---

## Build, Test & Deploy

```bash
# Typecheck
npx tsc --noEmit

# Unit tests with coverage (>80% gate)
npm run test:coverage

# Production bundle (dist/frontend/browser/)
npm run build

# Build & deploy static bundle to /var/www/sms-app (Nginx)
sudo ./deploy/deploy-web.sh
```

---

## License

MIT — see [LICENSE](LICENSE).
