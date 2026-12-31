# Handoff: from-scratch replacement for apw + its Raycast extension

Newest first. This repo is a PUBLIC fork: nothing personal in here.

## 2026-12-31: proof of the background host (branch `rewrite/host-proof`, `host/host.mjs`)

Scope agreed: prove the host only. No search screen yet, no import of logins yet. The old apw stays as it is until
the new one works. `src/*.ts` and `deno.json` have older uncommitted local edits that are not part of this work.

Proven
- Apple's iCloud Passwords extension 3.4.1 runs unedited (only the store's `_metadata` folder is left out), driven
  over Chrome's DevTools pipe. No open ports.
- Recovers by itself when Chrome is killed or quits, when the host is killed (launchd), when Apple's helper is killed.
- A second copy of the host exits and leaves the first alone.

Learned
- A fresh Chrome clone can take over 15 s on its first launch.
- Chrome freezes the worker once, about 7 s, shortly after start. Same worker afterwards, so the session survives.
- Apple's own reconnect after its helper dies ends in NativeSupportNotInstalled, so the host restarts Chrome instead.
- Apple's helper has no "list everything" query: one-step search needs a local index (site, title, username only).

Not proven yet
- Pairing with a PIN plus a lookup; staying paired through sleep.

Running it: temporary launchd job `com.zeev.apw-next`, plist and log in `~/.apw-next`, gone after logout.
Stop it: `launchctl bootout gui/$(id -u)/com.zeev.apw-next`

Open choice: private Chrome copy (recommended) or Brave.
