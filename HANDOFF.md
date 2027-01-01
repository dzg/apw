# Handoff: from-scratch replacement for apw + its Raycast extension

Newest first. This repo is a PUBLIC fork: nothing personal in here.

## 2027-01-01: old apw daemon stopped

- macOS asked to let "apw" administer the computer. That was the old daemon (`com.zeev.apw`), which ran the normal Chrome
  headless. Likely trigger, not proven: Google's system-wide updater, which ran at 07:57 that morning.
- At Ze'ev's word the job was booted out and disabled, so it does not start at login. Its plist, binary and data are kept.
  Undo: `launchctl enable gui/$(id -u)/com.zeev.apw`, then `launchctl bootstrap` with the plist in `~/Library/LaunchAgents`.
- The new host (`com.zeev.apw-next`) was not touched.
- Decided by Ze'ev: the host keeps its private Chrome copy, not Brave.
- Search screen: the crash on opening is fixed and it has its own icon (three keys). The look still waits for an OK.
- Site icons (`raycast/src/favicons.ts`): copied from the icon stores Brave keeps on disk, read-only, only for the sites in the
  list, cached in `~/.apw-next/icons` (0600). No network. Sites without one get a letter tile (`letter-icon.ts`).
- Before publishing, asked by Ze'ev: people without Brave. Plan: also read Chrome and other Chromium browsers (expected to be the
  same format, not tested), with a setting to choose. Firefox needs its own reader. Safari would need Full Disk Access.

## 2026-12-31, evening: updater fix, and what Brave allows

Google's updater (fixed)
- The first starts of the private Chrome ran its bundled GoogleUpdater, which installed itself for the user and registered the
  copy as `com.google.chrome`. macOS blocked its first update attempt ("node was prevented from modifying apps"). A later hourly
  run got through and changed the copy on disk from 158 to 159.
- Fix: `--disable-updater-scheduler`. In Chromium's `chrome_browser_main.cc` it skips `SchedulePeriodicTasks`, whose first run
  (about 19 s after start) installs and registers the updater. Checked on Chrome 158: no new updater log lines and no updater
  51 s after a fresh start with none installed. The app bundle is not edited.
- Cleanup: the log showed no per-user updater existed before the test. `ksadmin --delete` exits 0 but does nothing. What works:
  re-register the product with an existence path that is missing, then start the wake job. The updater drops the app and
  uninstalls itself with its LaunchAgents. `updater.log`, a small `prefs.json` and a dangling `Current` link remain, harmless.
- The system-wide updater in `/Library` was not touched. Its hourly job is not loaded and it last ran on 2026-12-11, before this
  work, so the normal Chrome may not be updating by itself. Not investigated. The private copy follows the normal Chrome's version.
- Not yet checked: pairing with the new switch (needs a PIN).

Search screen (`raycast/`, sample data only, waiting for an OK on the look)
- One command, Search Passwords. Invented logins, actions only show a toast, and a dropdown previews each host state.
- Load it with `npx ray develop` in `raycast/`. It type-checks and Raycast loads it.
- Letter icons are drawn locally: fetching site icons would tell an icon service which sites have logins.

Brave as the host browser
- Brave has Chromium's block on remote debugging of the normal profile, and Apple's extension has no external message listener.
  Left: Brave's own remote-debugging setting (the host could then control the whole browser; not tried), or an edited copy of
  Apple's extension. Neither Passwords.app nor Safari offers scripting access to logins.
- The private Chrome uses about 250 MB (sum of process footprints).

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

Open choice: private Chrome copy (recommended) or Brave. Asked on 2026-12-31, not decided yet.
