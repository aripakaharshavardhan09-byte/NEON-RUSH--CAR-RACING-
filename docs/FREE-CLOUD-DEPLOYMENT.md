# NEON RUSH ARENA 2.0 — 100% Free Cloud Deployment Guide

Zero paid plans are required. Never activate paid tiers without explicit approval.

## Option A — Oracle Cloud Infrastructure (Always Free Tier, India Low Latency)

Recommended regions for Indian players: **Mumbai (`ap-mumbai-1`)** or **Hyderabad (`ap-hyderabad-1`)**.

1. Create an **Always Free** VM (`VM.Standard.A1.Flex` up to 4 OCPU / 24 GB RAM ARM, or `VM.Standard.E2.1.Micro` 1 OCPU / 1 GB RAM) running **Ubuntu 24.04 LTS** using SSH key auth.
2. Open inbound **TCP 22 (SSH)**, **80 (HTTP)**, and **443 (HTTPS)** in both the OCI Security List and `ufw`.
3. Install Docker & Docker Compose plugin:
   ```sh
   curl -fsSL https://get.docker.com | sh
   sudo usermod -aG docker "$USER"
   ```
4. Point a free DNS hostname (DuckDNS / Cloudflare Free) to the VM public IP.
5. Clone the repo and create `.env` (never commit it):
   ```sh
   echo "ARENA_DOMAIN=your-free-domain.duckdns.org" > .env
   echo "ADMIN_EMAIL=you@example.com" >> .env
   echo "ADMIN_PASSWORD=your-strong-password" >> .env
   docker compose up -d --build
   ```
6. Optional free self-hosted Postgres 16 & Redis 7:
   ```sh
   docker compose --profile postgres --profile redis up -d
   ```
7. Caddy automatically obtains and renews a **free Let's Encrypt HTTPS certificate** and proxies WebSockets.
8. Add daily free backup cron: `0 3 * * * cd /home/ubuntu/neon-rush && ./scripts/backup.sh`.

## Option B — Render Free Web Service (Fastest Zero-VM Testing)

1. Connect the GitHub repo in Render — `render.yaml` is already pinned to `plan: free` in `singapore`.
2. Set `PUBLIC_ORIGIN` to the generated `https://<app>.onrender.com` URL.
3. Note: Render Free sleeps after inactivity and uses ephemeral local disk. Pair with free external Postgres (Supabase/Neon Free) if long-term persistence across redeploys is needed.

## Verification

- `curl https://<your-domain>/healthz` -> `{"status":"ok",...}`
- `curl https://<your-domain>/readyz` -> `{"status":"ready",...}`
- Open `/race`, `/spectator`, `/garage`, `/admin` from both Wi-Fi and 4G/5G mobile data.
