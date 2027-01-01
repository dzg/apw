# Handoff: from-scratch replacement for apw + its Raycast extension

Newest first. This repo is a PUBLIC fork: nothing personal in here.

## 2027-01-01: Raycast Store, go or no-go: NO-GO as a separate extension (nothing packaged, no PR, no fork)

Ze'ev's words: "start an agent to publish this to raycast, do the pr, give it a good name, follow up on greptile etc. handle it!"
Stopped at the rules check. **Decided by Ze'ev the same day: "Skip the store".** No PR, no fork, no message to Ben Dews.

- Blocker, duplicates. https://manual.raycast.com/extensions-guidelines lists under "Reasons to be rejected": "There is an extension
  on our Store providing very similar value." The store has https://www.raycast.com/bendews/apple-passwords (working, last changed
  2026-11-04, built on apw) and https://www.raycast.com/alec-harmon/apple-passwords (reported broken).
  Precedent: https://github.com/raycast/extensions/pull/29876. The reviewer told Ben Dews to replace the older extension instead of
  adding a second one, although the older one did not work.
- The way round it: the developer docs allow a new extension when the changes "would be significant and might break other people's
  workflows", after checking with the author. They also say: "We cannot merge significant contributions without the author's sign-off."
  https://developers.raycast.com/basics/prepare-an-extension-for-store
- Keychain: "Extensions requesting Keychain Access will be rejected due to security concerns." Probably not a blocker: both extensions
  above read Apple Passwords through Apple's browser helper and were approved. No reviewer discussed this rule in those PRs.
- Host: no rule found against a background job. The docs say to avoid asking users for extra downloads and to automate setup, and
  bundled binaries need traceable sources. apw was accepted as a separate Homebrew install. Ours has no installer for other people yet,
  and cloning Chrome and reading browser history would be new to the reviewers. Apple's and Google's terms were not checked.
- License: the store wants MIT; raycast/package.json says GPL-3.0, like apw.
- `author: zeev` is a real Raycast account (profile name matches).
- Overlap with Ben's extension: search, paste, one-time codes, current site, local index of logins seen so far, PIN screen. He also has
  saving passwords. Only ours: filling the list from browser history and bookmarks, word search with site endings, memory per search,
  hide, rename, and a private Chrome copy so the normal browser stays usable (https://github.com/bendews/apw/pull/83 proposes that too).
- Options: (1) ask Ben whether he wants this in his extension or agrees to a separate one; (2) small PRs to his extension;
  (3) no store, install from GitHub.
- Not checked, as it was not needed yet: whether `npm run publish` clones raycast/extensions behind the scenes.

## 2027-01-01: old apw daemon stopped

- macOS asked to let "apw" administer the computer. That was the old daemon (`com.zeev.apw`), which ran the normal Chrome
  headless. Likely trigger, not proven: Google's system-wide updater, which ran at 07:57 that morning.
- At Ze'ev's word the job was booted out and disabled, so it does not start at login. Its plist, binary and data are kept.
  Undo: `launchctl enable gui/$(id -u)/com.zeev.apw`, then `launchctl bootstrap` with the plist in `~/Library/LaunchAgents`.
- The new host (`com.zeev.apw-next`) was not touched.
- Decided by Ze'ev: the host keeps its private Chrome copy, not Brave.
- Search screen: the crash on opening is fixed and it has its own icon (three keys). The look is approved.
- Site icons (`raycast/src/favicons.ts`): copied from the icon stores Brave keeps on disk, read-only, only for the sites in the
  list, cached in `~/.apw-next/icons` (0600). No network. Sites without one get a letter tile (`letter-icon.ts`).
- Built the same day:
  - Host: `password` (helper command 5), `code` (17), `learn` (4, names only). One question at a time, replies matched to the site,
    and only the exact username is accepted; two different matching passwords is an error, never a guess. Secrets wait up to 60 s in
    case macOS asks for Touch ID.
  - Index `~/.apw-next/index.json` (0600), written only by the host: site, title, username, and whether there is a one-time code.
  - No CSV export: Ze'ev rejected it ("that defeats the whole purpose") and it is removed. Instead `fill` reads the site names in
    Brave's history and icon stores (1,620 sites, 0.4 s) and asks Apple about each, names only. It stops if the session ends or after
    three failures in a row. Logins for sites Brave never saw are added by typing the full address, or by visiting the site.
  - Proven with a real pairing from the Raycast form (host running with the updater switch): the full fill asked about all 1,620
    sites in 10 s with no failure, and the session stayed paired. 628 logins on 406 sites, 27 with a one-time code, no duplicates.
  - Proven by Ze'ev: a real password pasted, and it does not show in Raycast's Clipboard History.
  - Order, as Ze'ev asked ("any given search should 'remember' what was chosen for it, just like raycast in general"): what was
    chosen for this very search first (`~/.apw-next/picks.json`), then the last used, then the most used (`usage.json`). Both 0600.
  - Proven by Ze'ev: one wrong PIN is refused and not reported as paired.
  - Pairing is a list, not a form, so the PIN goes in the top bar and plain Enter sends it; no PIN field without a PIN waiting.
  - Proven by Ze'ev: the PIN flow, Rename and Hide.
  - Deleted logins leave the index when Apple answers for exactly their site without that username: on use, on a visit, on a fill (which
    also asks about the index's own sites). An error never drops anything. Checked on the real list: 630 to 628, and the 2 that went
    were really deleted.
  - Sites with a port (11 logins) were refused by the host and could not paste; now allowed, and Apple answers for all 11.
  - The fill also reads Brave's bookmarks (2027-01-01: 83 more, now 711 logins). The Passwords app counts 2,081 items, of which 331
    Wi-Fi and 100 passkeys, so many are still missing. Measured: asking the main domain finds every login on its subdomains (361 of
    361), at about 3 ms a site. So a public list of popular sites (Tranco, a million, about an hour) would find more; Ze'ev was
    offered it and chose "Only bookmarks". Browsers' saved-password files were not opened.
  - A search word is also asked about with common endings (extension setting "Site Endings to Try", default `com edu net org gov`, as
    Ze'ev asked; empty turns it off). Found logins join the index. Checked: 100 of 100 words from the list, 22 ms a search.
  - The running host is older than the installed copy; the copy takes over at the next start.
  - Still to try: a one-time code, This Site.
  - Hide (Ctrl+X, with Undo) only hides a login here; keys in `~/.apw-next/hidden.json`. Show Hidden Logins lists them, to bring
    back one by one or all.
    Rename (Cmd+R) gives a login a name of one's own in this list, in `names.json`; search still finds the original name.
    Open in Passwords (Cmd+O) uses the extension's own `startPasswordsApp`, which searches for the site. Not tried yet: it needs a
    host restart, which ends the pairing, so do it together with the wrong-PIN test. Until then it only opens the app.
  - This Site: the address in the front browser window, read with AppleScript (macOS asks once), plus whatever Apple matches to it.
    Matching other apps by name was discussed; Ze'ev said leave it for now.
  - Raycast caches the app icon by file name: rename the file when the picture changes.
- Before sharing it with others (the store is off, see above), asked by Ze'ev: people without Brave. Plan: also read Chrome and other Chromium browsers (expected to be the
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

Running it: launchd job `com.zeev.apw-next`, starting at login (`~/Library/LaunchAgents`), from the copy `~/.apw-next/host.mjs`. After a
change to `host/host.mjs`: `node host/host.mjs install`, then a restart of the job (ends the pairing). Installed 2027-01-01 while a host
from the repository was running; the first start at a real login is still to be seen.
Stop it: `launchctl bootout gui/$(id -u)/com.zeev.apw-next`

Open choice: private Chrome copy (recommended) or Brave. Asked on 2026-12-31, not decided yet.
