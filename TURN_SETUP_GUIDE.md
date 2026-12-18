# ConnectX WebRTC STUN + TURN Setup Guide

ConnectX uses **WebRTC** with `iceTransportPolicy: "all"`, fetching STUN and TURN server configuration dynamically from the authenticated Supabase Edge Function `get-ice-config` (never hardcoded in the Android APK).

## Option A: Metered.ca Free Open Relay / TURN (Quickest)
1. Create a free account at `https://www.metered.ca/tools/openrelay/`.
2. Copy your TURN credentials:
   - **URLs:** `turn:global.relay.metered.ca:80,turn:global.relay.metered.ca:443?transport=tcp,turns:global.relay.metered.ca:443?transport=tcp`
   - **Username:** `<your-metered-username>`
   - **Credential:** `<your-metered-password>`
3. In your **Supabase Dashboard** (`dmkiyotmllrgunulcggw`) → **Edge Functions** → **Secrets** (or via Supabase CLI), add:
   - `TURN_SERVER_URL`
   - `TURN_USERNAME`
   - `TURN_CREDENTIAL`

## Option B: Self-Hosted Coturn Server (VPS)
1. Install `coturn` on Ubuntu/Debian:
   ```bash
   sudo apt update && sudo apt install -y coturn
   ```
2. Configure `/etc/turnserver.conf`:
   ```ini
   listening-port=3478
   tls-listening-port=5349
   fingerprint
   lt-cred-mech
   user=connectx:YOUR_STRONG_PASSWORD
   realm=turn.yourdomain.com
   ```
3. Set `TURN_SERVER_URL=turn:turn.yourdomain.com:3478,turns:turn.yourdomain.com:5349?transport=tcp`, `TURN_USERNAME=connectx`, `TURN_CREDENTIAL=YOUR_STRONG_PASSWORD` in Supabase Edge Function Secrets.

Once set, `get-ice-config` automatically returns `hasTurnServer: true` and the ConnectX Android app switches to **TURN Relay** verified mode with no APK rebuild required.
