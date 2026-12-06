# Deploy

The product has two independent parts:

1. **The static app** (`public/`). Any static host works. GitHub Pages serves it from this repository.
2. **The capture service** (`server/`). One stateless endpoint, needed only for "paste a page address". Everything else works without it.

## Static app on GitHub Pages

Pages serves the `gh-pages` branch, which holds a copy of `public/` (plus an empty `.nojekyll`). To publish a change: copy `public/` to the root of `gh-pages` and push it. The import routes need no server: `public/` alone is the whole app apart from "paste a page address".

Two GitHub Actions workflows are ready in `deploy/github-actions/` (`ci.yml`: check, tests and a server smoke test; `pages.yml`: deploys `public/` on every push). They sit outside `.github/workflows/` because the token used to publish this repo had no `workflow` scope. To turn them on: `git mv deploy/github-actions/*.yml .github/workflows/`, push with a token that has the `workflow` scope, and switch Pages to "GitHub Actions" as its source.

The app finds the capture service like this (`public/js/api.js`):
- on `*.github.io` it uses `window.CLEARDAY_ENDPOINT` from `public/js/config.js`;
- on any other host it calls `/api/...` on the same origin;
- a user can override the address in Settings > Capture service (kept in localStorage).

To point Pages at a new capture address, change the one line in `public/js/config.js` and push.

## Capture service on a Linux server

Tested on Ubuntu 24.04 aarch64 with Node 24.

1. Create a system user: `useradd --system --home /var/cache/ig-profile --shell /usr/sbin/nologin ig-profile`.
2. Copy `server/`, `public/`, `deploy/`, `package.json` and `package-lock.json` to `/opt/ig-profile`, then `npm ci --omit=dev` there.
3. Put a headless Chromium at `/opt/ig-profile/chromium/chrome-headless-shell` (for example `npx playwright-core install chromium-headless-shell` and copy the folder). On Ubuntu 24.04, load `deploy/ig-profile-browser.apparmor` (`apparmor_parser -r`) so the browser sandbox can start.
4. Install `deploy/ig-profile.service` into `/etc/systemd/system/`, then `systemctl enable --now ig-profile`.
   - It binds to `127.0.0.1:8810` only and runs at `Nice=19`, batch CPU scheduling, idle IO priority, `CPUQuota=120%`, `MemoryMax=1400M`, one capture at a time.
   - Host-specific settings go in `/etc/default/ig-profile`, never in the repo. Set `DENY_ADDRESSES=<the server's public IPv4>` so pages cannot loop back to the server.
   - `ALLOWED_ORIGINS` lists the origins allowed to call the API cross-origin (the Pages origin). The service's own origin is always allowed.
5. HTTPS, one of:
   - **Cloudflare quick tunnel (current):** install `cloudflared`, then `deploy/ig-profile-tunnel.service` and `deploy/tunnel-url.sh`. The address is written to `/run/ig-profile-tunnel/url`. It is free and needs no account, but **the address changes whenever the tunnel restarts** (reboot, crash, cloudflared update). After a change, update `public/js/config.js`.
   - **Tailscale Funnel (stable, recommended):** needs two switches in the Tailscale admin console (HTTPS certificates, and the Funnel node attribute for this machine). Then `tailscale funnel --bg --https=8443 http://127.0.0.1:8810` gives a fixed `https://<machine>.<tailnet>.ts.net:8443` address. Stop the quick tunnel unit afterwards.
   - **Named Cloudflare tunnel:** needs a Cloudflare account and a domain; gives a stable address on that domain.

Check it: `curl https://<address>/api/health` should return `{"ok":true,...}`.

## Updating

Copy the new files over `/opt/ig-profile/server` and `/opt/ig-profile/public` and `systemctl restart ig-profile`. Restarting only `ig-profile` keeps the tunnel, so the public address stays the same.
