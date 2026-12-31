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

- Lookups need the full domain: `google.com` works, `google` returns 0. Typed words must be matched against our own index.
- About 7 s after a full wake the worker stopped answering once ("busy", up to 15 s), then recovered with the session intact.
  The search screen must show its list from the local index and not wait for the host.

Proven by hand
- PIN pairing, confirmed against Apple's session, then a lookup.
- Sleep: about 5 hours and 41 sleep gaps (longest 22 min) with no worker, helper or Chrome restart. Still paired, and the
  same lookup returned the same number of logins after waking.

Not tested
- A wrong PIN. A reboot or logout always needs a new PIN (the key lives only in memory).

Running it: temporary launchd job `com.zeev.apw-next`, plist and log in `~/.apw-next`, gone after logout.
Stop it: `launchctl bootout gui/$(id -u)/com.zeev.apw-next`

Open choice: private Chrome copy (recommended) or Brave.
