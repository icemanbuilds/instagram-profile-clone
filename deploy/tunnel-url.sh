#!/bin/sh
set -eu
dir=/run/ig-profile-tunnel
for i in $(seq 1 70); do
  url=$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$dir/cloudflared.log" 2>/dev/null | head -1)
  if [ -n "$url" ]; then
    printf '%s\n' "$url" > "$dir/url"
    exit 0
  fi
  sleep 1
done
exit 1
