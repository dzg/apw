// Proof of the new background host. It drives Apple's own iCloud Passwords extension, with its code unmodified,
// in a private headless Chrome over the DevTools pipe. No network port, nothing patched.
//   node host/host.mjs            run the host
//   node host/host.mjs status     down | starting | unpaired | pairing | ready
//   node host/host.mjs pair       show Apple's PIN window, ask for the PIN, check it really worked
//   node host/host.mjs fill [n]   build the index from the sites in Brave, or only its n most visited
//   node host/host.mjs install    copy the host to ~/.apw-next and start that copy at every login
import { spawn, execFile, execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA = path.join(os.homedir(), ".apw-next");
const SOCK = path.join(DATA, "host.sock");
const EXT = path.join(DATA, "extension");
const PROFILE = path.join(DATA, "profile");
const CHROME = "/Applications/Google Chrome.app";
const CLONE = path.join(DATA, "Google Chrome.app");
const EXT_ID = "pejdijmoenmkgeppbflobdenhhabjlaj";
const NATIVE_HOST = "/Library/Google/Chrome/NativeMessagingHosts/com.apple.passwordmanager.json";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString(), ...a);

// ---------- Chrome + DevTools pipe ----------
class Browser {
  #id = 0;
  #waiting = new Map();
  #session = null;
  #dead = false;

  async start() {
    this.extVersion = syncExtension();
    syncChrome();
    fs.rmSync(PROFILE, { recursive: true, force: true });
    fs.mkdirSync(path.join(PROFILE, "NativeMessagingHosts"), { recursive: true });
    fs.copyFileSync(NATIVE_HOST, path.join(PROFILE, "NativeMessagingHosts", path.basename(NATIVE_HOST)));
    this.child = spawn(path.join(CLONE, "Contents/MacOS/Google Chrome"), [
      `--user-data-dir=${PROFILE}`,
      "--remote-debugging-pipe",
      "--enable-unsafe-extension-debugging",
      "--headless=new",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-timer-throttling",
      // Without this, Chrome installs GoogleUpdater for this user after about 19 s and registers this private copy
      // with it as the user's Chrome. It gates SchedulePeriodicTasks in Chromium's chrome_browser_main.cc.
      "--disable-updater-scheduler",
    ], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
    this.exited = new Promise((resolve) => {
      const end = (why) => {
        this.#dead = true;
        for (const w of this.#waiting.values()) w.reject(new Error("browser exited"));
        this.#waiting.clear();
        resolve(why);
      };
      this.child.once("exit", (code, signal) => end(signal ?? `code ${code}`));
      this.child.once("error", (e) => end(e.message));
    });
    this.child.stdio[3].on("error", () => {});
    let chunks = [];
    this.child.stdio[4].on("error", () => {}).on("data", (d) => {
      for (let i; (i = d.indexOf(0)) !== -1; d = d.subarray(i + 1)) {
        this.#receive(JSON.parse(Buffer.concat([...chunks, d.subarray(0, i)]).toString()));
        chunks = [];
      }
      if (d.length) chunks.push(d);
    });
    // A fresh Chrome copy is slow on its first launch while macOS checks it.
    const { id } = await this.#send("Extensions.loadUnpacked", { path: EXT }, undefined, 60_000);
    if (id !== EXT_ID) throw new Error(`extension loaded with unexpected id ${id}`);
    await this.#attach();
  }

  #receive(m) {
    if (m.method === "Target.detachedFromTarget" && m.params.sessionId === this.#session) {
      this.#session = null;
      log("service worker detached");
    }
    const w = this.#waiting.get(m.id);
    if (!w) return;
    this.#waiting.delete(m.id);
    m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result);
  }

  #send(method, params = {}, sessionId, timeout = 15_000) {
    if (this.#dead) return Promise.reject(new Error("browser exited"));
    return new Promise((resolve, reject) => {
      const id = ++this.#id;
      const timer = setTimeout(() => {
        this.#waiting.delete(id);
        reject(new Error(`${method} timed out`));
      }, timeout);
      const done = (f) => (v) => (clearTimeout(timer), f(v));
      this.#waiting.set(id, { resolve: done(resolve), reject: done(reject) });
      this.child.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    });
  }

  async #attach() {
    for (let i = 0; i < 40; i++) {
      const { targetInfos } = await this.#send("Target.getTargets");
      const sw = targetInfos.find((t) => t.type === "service_worker" && t.url.includes(EXT_ID));
      if (sw) {
        this.#session = (await this.#send("Target.attachToTarget", { targetId: sw.targetId, flatten: true })).sessionId;
        const fresh = await this.eval(WATCH, 30_000);
        log(`attached to Apple's service worker (${fresh ? "new" : "same"} worker)`);
        return;
      }
      await sleep(250);
    }
    throw new Error("Apple's service worker did not start");
  }

  async eval(expression, timeout) {
    if (!this.#session) await this.#attach();
    const r = await this.#send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true },
      this.#session, timeout);
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description?.split("\n")[0].replace(/^Error: /, "") ?? r.exceptionDetails.text);
    }
    return r.result.value;
  }

  stop() {
    this.child?.kill("SIGTERM");
  }
}

// Newest installed copy of Apple's extension. Only Chrome's _metadata (store signature) folder is left out.
function syncExtension() {
  const root = path.join(os.homedir(), "Library/Application Support");
  const ls = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
  const found = ["BraveSoftware/Brave-Browser", "Google/Chrome", "Microsoft Edge", "Chromium"].flatMap((b) =>
    ls(path.join(root, b)).flatMap((p) => {
      const base = path.join(root, b, p, "Extensions", EXT_ID);
      return ls(base).filter((v) => /^\d/.test(v)).map((v) => ({ v, dir: path.join(base, v) }));
    })).sort((a, b) => a.v.localeCompare(b.v, undefined, { numeric: true }));
  const src = found.at(-1);
  if (!src) throw new Error("iCloud Passwords extension not found in any browser");
  fs.rmSync(EXT, { recursive: true, force: true });
  fs.cpSync(src.dir, EXT, { recursive: true, filter: (f) => path.basename(f) !== "_metadata" });
  return src.v;
}

// APFS clone (no extra disk space), so the real Chrome still opens normally. Google's system updater only knows the copy
// in /Applications; the clone stays out of its reach only because start() passes --disable-updater-scheduler.
// A clone that no longer matches the installed Chrome is replaced here.
function syncChrome() {
  const plist = (app) => { try { return fs.readFileSync(path.join(app, "Contents/Info.plist")); } catch { return null; } };
  const want = plist(CHROME);
  const have = plist(CLONE);
  if (have && (!want || want.equals(have))) return;
  fs.rmSync(CLONE, { recursive: true, force: true });
  execFileSync("/bin/cp", ["-c", "-R", CHROME, CLONE]);
  log("cloned Chrome");
}

// ---------- Apple's extension ----------
// Marks this worker, so a silent restart (which loses the pairing) shows, and notices when Apple's helper goes away.
const WATCH = `(() => {
  if (self.hostWatch) return false;
  self.hostWatch = { port: g_nativeAppPort, helperGone: !g_nativeAppPort };
  g_nativeAppPort?.onDisconnect.addListener(() => { self.hostWatch.helperGone = true; });
  return true;
})()`;
const STATE = `({ state: g_theState, watched: !!self.hostWatch, helperGone: !!self.hostWatch?.helperGone })`;

// Sends one encrypted query through Apple's session and waits for the matching reply.
// The reply must be for the same site: a late answer to an earlier question is never taken for this one.
const query = (cmd, qid, body, extra = {}, timeout = 10_000) => `(async () => {
  if (g_theState !== ContextState.SessionKeySet) throw new Error("unpaired");
  const port = g_nativeAppPort;
  return await new Promise((resolve, reject) => {
    const finish = (f, v) => { clearTimeout(t); port.onMessage.removeListener(on); f(v); };
    const t = setTimeout(() => finish(reject, new Error("no reply from Apple's helper")), ${timeout});
    const on = (m) => {
      if (m.cmd !== ${cmd}) return;
      if (m.url && ${JSON.stringify(extra.url ?? null)} && m.url !== ${JSON.stringify(extra.url ?? null)}) return;
      try { finish(resolve, JSON.parse(g_secretSession.parseSMSG(m.payload.SMSG))); } catch { finish(reject, new Error("unreadable reply")); }
    };
    port.onMessage.addListener(on);
    port.postMessage({ cmd: ${cmd}, tabId: 1, frameId: 1, ...${JSON.stringify(extra)},
      payload: JSON.stringify({ QID: ${JSON.stringify(qid)},
        SMSG: g_secretSession.createSMSG(${JSON.stringify(JSON.stringify(body))}) }) });
  });
})()`;
// macOS may ask for Touch ID before it hands over a secret, so those two wait longer.
const SECRET_WAIT = 60_000;
const listQuery = (url) => query(4, "CmdGetLoginNames4URL", { ACT: 5, URL: url }, { url });
const passwordQuery = (url, username) =>
  query(5, "CmdGetPassword4LoginName", { ACT: 2, URL: url, USR: username }, { url }, SECRET_WAIT);
const codeQuery = (url, username) => query(17, "CmdDidFillOneTimeCode",
  { ACT: 2, TYPE: "oneTimeCodes", frameURLs: [`https://${url}`], ...(username && { username }) }, {}, SECRET_WAIT);
// Which logins have a one-time code. This form of the question returns no codes.
const hasCodeQuery = (url) => query(16, "CmdGetOneTimeCodes", { ACT: 5, TYPE: "oneTimeCodes", frameURLs: [`https://${url}`] });

// Apple's replies carry no request number, so only one question is open at a time.
let queue = Promise.resolve();
function askApple(expression, timeout) {
  const turn = queue.then(async () => entries(await browser.eval(expression, timeout)));
  queue = turn.catch(() => {});
  return turn;
}

function entries(reply) {
  if (reply?.STATUS === 3) return [];
  if (reply?.STATUS !== 0) throw new Error(`Apple's helper answered with status ${reply?.STATUS}`);
  return reply.Entries ?? Object.keys(reply).filter((k) => k.startsWith("Entry_")).map((k) => reply[k]);
}

// ---------- Index of logins: site, title, username, has a one-time code. Never a password. Only the host writes it. ----------
const INDEX = path.join(DATA, "index.json");
const plain = (site) => site.toLowerCase().replace(/^www\./, "");
const keyOf = (l) => `${plain(l.site)}/${l.username}`;

function loadIndex() {
  try {
    return JSON.parse(fs.readFileSync(INDEX, "utf8")).logins;
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw new Error("the list of logins can't be read");
  }
}

function saveIndex(logins) {
  const order = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }) || a.username.localeCompare(b.username);
  fs.writeFileSync(`${INDEX}.new`, JSON.stringify({ version: 1, logins: logins.sort(order) }), { mode: 0o600 });
  fs.renameSync(`${INDEX}.new`, INDEX);
}

// Asks Apple which logins a site has, adds the ones the index lacks and drops the ones Apple no longer has. Names only.
// An error is thrown before anything is dropped. Only logins of exactly this site can go: Apple was not asked about others.
async function learn(url) {
  const answer = await askApple(listQuery(url), 15_000);
  const found = answer.filter((e) => typeof e.USR === "string" && e.sites?.length);
  const gone = (l) => l.site === url && !answer.some((e) => e.USR === l.username);
  const has = (l, e) => l.username === e.USR && e.sites.some((s) => plain(s) === plain(l.site));
  let codes = null;
  if (found.some((e) => !loadIndex().some((l) => has(l, e)))) codes = await askApple(hasCodeQuery(url), 15_000).catch(() => null);
  const old = loadIndex();
  const dropped = old.filter(gone).map(keyOf);
  const index = old.filter((l) => !gone(l));
  const before = index.length;
  const keys = found.flatMap((e) => {
    const mine = index.filter((l) => has(l, e));
    if (mine.length) return mine.map(keyOf);
    const site = e.sites[0];
    const login = { site, title: e.customTitle || plain(site), username: e.USR, code: codes ? codes.some((c) => c.username === e.USR) : undefined };
    index.push(login);
    return [keyOf(login)];
  });
  if (index.length > before || dropped.length) saveIndex(index);
  return { keys, added: index.length - before, dropped };
}

// Apple gave no password or code. If that is because the login was deleted, it leaves the index too.
async function notFound(url, username) {
  const { dropped } = await learn(url).catch(() => ({ dropped: [] }));
  throw new Error(dropped.includes(keyOf({ site: url, username })) ? "gone" : "not found");
}

// The sites Brave has in its history, icon store or bookmarks, most visited first. Read on this Mac, only to ask Apple about each.
async function braveSites() {
  const brave = path.join(os.homedir(), "Library/Application Support/BraveSoftware");
  const dirs = (d) => fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(d, e.name));
  // Everything up to the third slash: https://host/
  const host = (c) => `substr(${c}, 1, instr(${c}, '://') + 2 + instr(substr(${c}, instr(${c}, '://') + 3) || '/', '/'))`;
  const read = (file, sql) => new Promise((resolve) => execFile("/usr/bin/sqlite3",
    // Brave keeps its files locked; `immutable` reads them anyway and can't write.
    ["-readonly", `file:${encodeURI(file)}?immutable=1`, sql], { maxBuffer: 64 << 20 }, (_, out) => resolve(out ?? "")));
  const bookmarks = (profile) => {
    const found = [];
    try {
      JSON.parse(fs.readFileSync(path.join(profile, "Bookmarks"), "utf8"), (key, value) => (key === "url" && found.push(`0|${value}`), value));
    } catch { /* this profile has none */ }
    return found.join("\n");
  };
  const lines = (await Promise.all(dirs(brave).flatMap(dirs).flatMap((profile) => [
    read(path.join(profile, "History"), `SELECT sum(visit_count), ${host("url")} h FROM urls WHERE url LIKE 'http%' GROUP BY h`),
    read(path.join(profile, "Favicons"), `SELECT 0, ${host("page_url")} h FROM icon_mapping WHERE page_url LIKE 'http%' GROUP BY h`),
    bookmarks(profile),
  ]))).join("\n").split("\n");
  const visits = new Map();
  for (const line of lines) {
    const bar = line.indexOf("|");
    let site;
    try { site = plain(new URL(line.slice(bar + 1)).hostname); } catch { continue; }
    if (SITE.test(site)) visits.set(site, (visits.get(site) ?? 0) + Number(line.slice(0, bar)));
  }
  return [...visits].sort((a, b) => b[1] - a[1]).map(([site]) => site);
}

let fill = null;
async function runFill(limit) {
  const began = Date.now();
  try {
    // The index's own sites too, so that deleted logins are noticed.
    const own = loadIndex().map((l) => l.site).filter((s) => SITE.test(s));
    const sites = [...new Set([...(await braveSites()).slice(0, limit), ...own])];
    fill.total = sites.length;
    let failed = 0;
    for (const site of sites) {
      try {
        const { added, dropped } = await learn(site);
        fill.added += added;
        fill.dropped += dropped.length;
        failed = 0;
      } catch (e) {
        // Never push on against a session that is gone or a helper that stopped answering.
        if (e.message === "unpaired" || phase !== "up" || ++failed === 3) throw e;
      }
      fill.done++;
    }
  } catch (e) {
    fill.error = e.message;
  }
  fill.running = false;
  log(`fill: asked ${fill.done} of ${fill.total} sites in ${Math.round((Date.now() - began) / 1000)} s, added ${fill.added}, dropped ${fill.dropped}`,
    fill.error ? `- stopped: ${fill.error}` : "");
}

const SITE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i;
const checkSite = (url) => {
  if (typeof url !== "string" || !SITE.test(url)) throw new Error("not a site");
  return url;
};
const checkName = (name) => {
  if (typeof name !== "string") throw new Error("no username given");
  return name;
};

let browser = null;
let phase = "starting";

async function status() {
  if (phase !== "up") return { status: phase };
  let now;
  try {
    now = await browser.eval(STATE, 5000);
  } catch (e) {
    // Chrome freezes the worker once for a few seconds just after it starts. The session survives that.
    if (e.message.endsWith("timed out")) return { status: "busy" };
    throw e;
  }
  const { state, watched, helperGone } = now;
  if (!watched || helperGone) {
    // Either way the pairing is gone, and Apple's own reconnect is unreliable, so start clean.
    log(watched ? "Apple's helper exited" : "Apple's worker restarted", "- restarting Chrome");
    phase = "starting";
    browser.stop();
    return { status: phase };
  }
  const map = { SessionKeySet: "ready", ChallengeSent: "pairing", MSG1Set: "pairing", NotInSession: "unpaired" };
  return { status: map[state] ?? "error", state, extension: browser.extVersion, ...(fill && { fill }) };
}

async function waitFor(test, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) {
    const s = await status();
    if (test(s)) return s;
  }
  return null;
}

const commands = {
  status,
  async pairStart() {
    if ((await status()).status === "ready") return { ok: true, already: true };
    // A dismissed PIN leaves Apple's extension waiting forever, so always start from a clean session.
    await browser.eval(`resetTheSession(ContextState.NotInSession); ChallengePIN();`);
    if (!await waitFor((s) => s.state === "MSG1Set", 8000)) throw new Error("macOS did not offer a PIN");
    return { ok: true };
  },
  async pairPin({ pin }) {
    if (!/^\d{6}$/.test(pin ?? "")) throw new Error("the PIN is 6 digits");
    if ((await status()).state !== "MSG1Set") throw new Error("no PIN is waiting; start pairing again");
    await browser.eval(`PINSet(${JSON.stringify(pin)})`);
    const s = await waitFor((s) => s.state === "SessionKeySet" || s.state === "NotInSession", 8000);
    if (!s) throw new Error("no answer about the PIN");
    if (s.status !== "ready") throw new Error("wrong PIN");
    return { ok: true };
  },
  // Brings the index up to date for this site, and returns the index keys it matched.
  learn: ({ url }) => learn(checkSite(url)),
  // Starts asking Apple about Brave's sites, and returns at once. `status` shows how far it is.
  async fill({ limit }) {
    if (fill?.running) return fill;
    const { status: now } = await status();
    if (now !== "ready") throw new Error(now);
    fill = { running: true, done: 0, total: 0, added: 0, dropped: 0 };
    runFill(Number.isInteger(limit) && limit > 0 ? limit : Infinity);
    return fill;
  },
  // Opens Apple's Passwords app, searching for this site. Works unpaired too.
  async open({ url }) {
    await browser.eval(`startPasswordsApp(${JSON.stringify(`https://${checkSite(url)}`)})`);
    return { ok: true };
  },
  // The password or code of exactly this username, or an error. Never another login's.
  async password({ url, username }) {
    const found = await askApple(passwordQuery(checkSite(url), checkName(username)), SECRET_WAIT + 5000);
    const match = found.filter((e) => e.USR === username && typeof e.PWD === "string" && e.PWD && e.PWD !== "Not Included");
    const same = (site) => site.replace(/^www\./, "") === url.replace(/^www\./, "");
    const exact = match.filter((e) => e.sites?.some(same));
    const [login, ...others] = exact.length ? exact : match;
    if (!login) return notFound(url, username);
    if (others.some((e) => e.PWD !== login.PWD)) throw new Error("more than one password matches");
    return { password: login.PWD };
  },
  async code({ url, username }) {
    const found = await askApple(codeQuery(checkSite(url), checkName(username)), SECRET_WAIT + 5000);
    const login = found.find((e) => e.username === username && e.code);
    if (!login) return notFound(url, username);
    return { code: String(login.code) };
  },
};

// ---------- Host ----------
const isAlive = () => new Promise((resolve) => {
  const c = net.connect(SOCK, () => (c.destroy(), resolve(true)));
  c.on("error", () => resolve(false));
});

function serve() {
  const server = net.createServer((c) => {
    let text = "";
    c.on("error", () => {});
    c.setEncoding("utf8").on("data", async (d) => {
      text += d;
      const nl = text.indexOf("\n");
      if (nl === -1) return;
      const line = text.slice(0, nl);
      text = "";
      let reply;
      try {
        const m = JSON.parse(line);
        if (!Object.hasOwn(commands, m.cmd)) throw new Error("unknown command");
        if (m.cmd !== "status" && phase !== "up") throw new Error(phase);
        reply = { result: await commands[m.cmd](m) };
      } catch (e) {
        reply = { error: e.message };
      }
      c.end(`${JSON.stringify(reply)}\n`);
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(SOCK, () => (fs.chmodSync(SOCK, 0o600), resolve()));
  });
}

async function watch() {
  let last = "", tick = Date.now();
  for (;;) {
    await sleep(5000);
    const gap = Date.now() - tick - 5000;
    tick = Date.now();
    if (gap > 15_000) log(`woke up: the Mac slept or stalled for ${Math.round(gap / 1000)}s`);
    const s = await status().catch((e) => ({ status: `error: ${e.message}` }));
    if (s.status !== last || gap > 15_000) log("state:", s.status);
    last = s.status;
  }
}

async function run() {
  process.umask(0o077);
  fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
  if (await isAlive()) {
    log("another host is already running; leaving it alone");
    process.exit(0);
  }
  fs.rmSync(SOCK, { force: true });
  await serve();
  log(`host ${process.pid} listening`);
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => (browser?.stop(), fs.rmSync(SOCK, { force: true }), process.exit(0)));
  watch();
  for (let delay = 1000;;) {
    phase = "starting";
    browser = new Browser();
    const began = Date.now();
    try {
      await browser.start();
      phase = "up";
      log(`Chrome ${browser.child.pid} up in ${Date.now() - began} ms, Apple extension ${browser.extVersion}`);
      log("Chrome exited:", await browser.exited);
    } catch (e) {
      log("start failed:", e.message);
      browser.stop();
    }
    phase = "starting";
    delay = Date.now() - began > 60_000 ? 1000 : Math.min(delay * 2, 60_000);
    await sleep(delay);
  }
}

// ---------- Client ----------
const ask = (message) => new Promise((resolve, reject) => {
  let text = "";
  const c = net.connect(SOCK, () => c.write(`${JSON.stringify(message)}\n`));
  c.on("error", () => reject(new Error("down")));
  c.setEncoding("utf8").on("data", (d) => (text += d)).on("end", () => {
    const r = JSON.parse(text);
    r.error ? reject(new Error(r.error)) : resolve(r.result);
  });
});

async function pair() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const start = await ask({ cmd: "pairStart" });
    if (!start.already) await ask({ cmd: "pairPin", pin: (await rl.question("PIN shown by macOS: ")).trim() });
    console.log(start.already ? "Already paired." : "Paired, and Apple's session confirms it.");
  } finally {
    rl.close();
  }
}

// A copy, so that changing branches or moving the repository can't stop it. Run it again after changing this file.
// It does not touch a host that is running, because a restart ends the pairing.
function install() {
  const label = "com.zeev.apw-next";
  const own = path.join(DATA, "host.mjs");
  const logFile = path.join(DATA, "host.log");
  const agents = path.join(os.homedir(), "Library/LaunchAgents");
  // Homebrew's link, not process.execPath: that names one version and is gone after an upgrade.
  const node = ["/opt/homebrew/bin/node", "/usr/local/bin/node"].find((f) => fs.existsSync(f)) ?? process.execPath;
  fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
  fs.mkdirSync(agents, { recursive: true });
  const self = fileURLToPath(import.meta.url);
  if (self !== own) {
    fs.copyFileSync(self, `${own}.new`);
    fs.renameSync(`${own}.new`, own);
  }
  const text = (s) => `<string>${s.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</string>`;
  fs.writeFileSync(path.join(agents, `${label}.plist`), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key>${text(label)}
<key>ProgramArguments</key><array>${text(node)}${text(own)}</array>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>5</integer>
<key>StandardOutPath</key>${text(logFile)}
<key>StandardErrorPath</key>${text(logFile)}
</dict></plist>
`, { mode: 0o644 });
  console.log("Installed. It starts at the next login; a host that is running now was left alone.");
}

const mode = process.argv[2] ?? "run";
try {
  if (mode === "run") await run();
  else if (mode === "status") console.log(JSON.stringify(await ask({ cmd: "status" })));
  else if (mode === "pair") await pair();
  else if (mode === "fill") console.log(JSON.stringify(await ask({ cmd: "fill", limit: Number(process.argv[3]) || undefined })));
  else if (mode === "install") install();
  else throw new Error(`unknown command ${mode}`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
