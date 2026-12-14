# RaspSMS Web Console (`rasp-sms-frontend`)

[![Build & Test](https://img.shields.io/github/actions/workflow/status/antonatosn/rasp-sms-frontend/ci.yml?branch=main&label=build%20%26%20test&logo=githubactions&logoColor=white)](https://github.com/antonatosn/rasp-sms-frontend/actions/workflows/ci.yml)
[![Release Build](https://img.shields.io/github/actions/workflow/status/antonatosn/rasp-sms-frontend/release.yml?label=release%20build&logo=githubactions&logoColor=white)](https://github.com/antonatosn/rasp-sms-frontend/actions/workflows/release.yml)
[![Angular](https://img.shields.io/badge/Angular-22%20(zoneless)-DD0031?logo=angular&logoColor=white)](https://github.com/antonatosn/rasp-sms-frontend/blob/main/package.json)
[![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)](https://github.com/antonatosn/rasp-sms-frontend)
[![SLSA Attested](https://img.shields.io/badge/SLSA-attested%20builds-brightgreen?logo=github&logoColor=white)](https://github.com/antonatosn/rasp-sms-frontend/attestations)

[![CodeQL](https://img.shields.io/github/actions/workflow/status/antonatosn/rasp-sms-frontend/codeql.yml?branch=main&label=CodeQL&logo=github&logoColor=white)](https://github.com/antonatosn/rasp-sms-frontend/actions/workflows/codeql.yml)
[![Security Scan](https://img.shields.io/github/actions/workflow/status/antonatosn/rasp-sms-frontend/security.yml?branch=main&label=security%20scan&logo=githubactions&logoColor=white)](https://github.com/antonatosn/rasp-sms-frontend/actions/workflows/security.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/antonatosn/rasp-sms-frontend/badge)](https://scorecard.dev/viewer/?uri=github.com/antonatosn/rasp-sms-frontend)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/18173/badge)](https://www.bestpractices.dev/projects/18173)
[![Coverage](https://img.shields.io/badge/coverage-%3E80%25%20enforced-brightgreen?logo=vitest&logoColor=white)](https://github.com/antonatosn/rasp-sms-frontend/actions/workflows/ci.yml)

[![Latest Release](https://img.shields.io/github/v/release/antonatosn/rasp-sms-frontend?sort=semver&logo=github)](https://github.com/antonatosn/rasp-sms-frontend/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/antonatosn/rasp-sms-frontend/total?logo=github)](https://github.com/antonatosn/rasp-sms-frontend/releases)
[![Stars](https://img.shields.io/github/stars/antonatosn/rasp-sms-frontend?logo=github)](https://github.com/antonatosn/rasp-sms-frontend/stargazers)
[![Issues](https://img.shields.io/github/issues/antonatosn/rasp-sms-frontend?logo=github)](https://github.com/antonatosn/rasp-sms-frontend/issues)
[![Last Commit](https://img.shields.io/github/last-commit/antonatosn/rasp-sms-frontend?logo=github)](https://github.com/antonatosn/rasp-sms-frontend/commits/main)
[![License: MIT](https://img.shields.io/github/license/antonatosn/rasp-sms-frontend)](LICENSE)

Standalone **Angular v22** (zoneless signals + installable PWA) Web Console for the open-source **RaspSMS** Multi-SIM SMS Gateway. Connects to [`rasp-sms-backend`](https://github.com/antonatosn/rasp-sms-backend) over REST (`/api/*`) and Server-Sent Events (`/api/events`).

---

## Architecture

```mermaid
flowchart LR
    Browser["Browser / Installed PWA (Angular v22 Zoneless Signals)"]
    Nginx["Nginx Static Host & Reverse Proxy"]
    API["rasp-sms-backend (FastAPI REST & SSE)"]

    Browser <-->|"Static Assets (/)"| Nginx
    Browser -->|"REST Commands (Send SMS, USSD, AT, Agents, ESP32)"| API
    API -->|"Live SSE Stream (/api/events) & Web Push (VAPID)"| Browser
```

---

## Features

- **Conversations & Optimistic SMS Composer**: Real-time SSE updates, GSM-7 vs UCS-2 segment calculator with 1-click GSM-7 transliteration, quick carrier templates, bulk delete, and message PDU/SHA-256 inspector.
- **Hardware-Empathy Telemetry & Console**: Live RSSI/dBm/CSQ bars, operator & registration state, SIM storage health (`AT+CPMS`), 1-click SIM flush / ATZ / hard reset, interactive USSD & raw AT console, and live serial stream.
- **System Administration**:
  - **Go Agents**: Generate/revoke enrollment tokens (`agt_enroll_*`), inspect registered hosts & exported modems (`IMSI`/`IMEI`/`MSISDN`), trigger USB rescans, discover SIM phone numbers, and rotate API keys.
  - **ESP32 Nodes**: Provision LILYGO T-Call nodes (`config.h` generator), live NVS configuration, Wi-Fi scanner, network diagnostics, and OTA firmware updates.
  - **Phone Profiles**: Create, rename, and attach/detach Go Agent modems or ESP32 nodes without losing SMS history.
  - **Notifications & Webhooks**: Configure and test HTTP Webhooks (Generic/Slack/Discord/Teams + HMAC signing), Email (SMTP, Gmail API OAuth2, Outlook / M365 Graph API), Telegram Bots, and Jira (Cloud & Server/DC) with event/SIM/keyword filters and a filterable delivery retry log.
  - **Compliance Audit Logs & Web Push (VAPID)**: Filterable outbound delivery timeline + installable PWA push alerts.

---

## Quick Start

### Deploy a Prebuilt Release Bundle

Download `rasp-sms-frontend_<tag>_dist.tar.gz` from **[GitHub Releases](https://github.com/antonatosn/rasp-sms-frontend/releases/latest)**, verify checksum & SLSA provenance, and extract into your Nginx web root (`/var/www/sms-app`):

```bash
sha256sum --ignore-missing -c SHA256SUMS.txt
gh attestation verify rasp-sms-frontend_v1.0.0_dist.tar.gz -R antonatosn/rasp-sms-frontend
sudo mkdir -p /var/www/sms-app
sudo tar -xzf rasp-sms-frontend_v1.0.0_dist.tar.gz --strip-components=1 -C /var/www/sms-app
```

### Local Development

Start [`rasp-sms-backend`](https://github.com/antonatosn/rasp-sms-backend) on `http://127.0.0.1:8000`, then run:

```bash
npm ci
npm start
```

`npm start` launches `ng serve --proxy-config proxy.conf.json` on `http://localhost:4200` and proxies `/api/*` (including SSE & WebSockets) to `http://127.0.0.1:8000`.

### Build, Test & Deploy from Source

```bash
npx tsc --noEmit          # Strict TypeScript check
npm run test:coverage     # Vitest unit tests (>80% coverage gate)
npm run build             # Production bundle (dist/frontend/browser/)
sudo ./deploy/deploy-web.sh
```

---

## Security

- Automated **CodeQL** (`javascript-typescript` + `actions`), **npm audit**, **Dependency Review**, **OpenSSF Scorecard**, **Dependabot**, and **Secret Scanning** run continuously.
- See [SECURITY.md](SECURITY.md) for private vulnerability reporting and release attestation verification, and [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines and test requirements.

---

## RaspSMS Ecosystem

| Repository | Description |
|---|---|
| [`rasp-sms-backend`](https://github.com/antonatosn/rasp-sms-backend) | Central FastAPI + PostgreSQL server managing agents, modems, inbox/outbox, and APIs |
| **[`rasp-sms-frontend`](https://github.com/antonatosn/rasp-sms-frontend)** *(this repo)* | Angular v22 zoneless signals Web Console SPA |
| [`rasp-sms-agent`](https://github.com/antonatosn/rasp-sms-agent) | Standalone Go 1.27 serial/AT/PDU modem agent for Raspberry Pi, Linux & Windows |
| [`rasp-sms-esp32`](https://github.com/antonatosn/rasp-sms-esp32) | Firmware for LILYGO TTGO T-Call ESP32 + SIM800L/C remote Wi-Fi relay nodes |

---

## License

MIT — see [LICENSE](LICENSE).
