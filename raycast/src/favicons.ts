import { execFile } from "child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";

// Icons Brave already saved on this Mac. Nothing goes over the network, and only the sites asked for are looked up.
const BRAVE = join(homedir(), "Library/Application Support/BraveSoftware");
const CACHE = join(homedir(), ".apw-next/icons");
const PNG = "89504E470D0A1A0A";

export type Icons = Record<string, string>;

const isSite = (site: string) => /^[a-z0-9][a-z0-9.-]*$/.test(site);
const cacheFile = (site: string) => join(CACHE, `${site}.png`);

/** The logo on a white tile: many are black on transparent and would vanish on a dark list. */
function tile(png: Buffer): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">` +
    `<rect width="100" height="100" rx="24" fill="white"/>` +
    `<image x="16" y="16" width="68" height="68" href="data:image/png;base64,${png.toString("base64")}"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function cachedIcons(sites: string[]): Icons {
  const icons: Icons = {};
  for (const site of new Set(sites)) {
    if (isSite(site) && existsSync(cacheFile(site))) icons[site] = tile(readFileSync(cacheFile(site)));
  }
  return icons;
}

/** accounts.google.com, then google.com. */
function hosts(site: string): string[] {
  if (/^[\d.]+$/.test(site)) return [site];
  const parts = site.split(".");
  return parts.slice(0, Math.max(1, parts.length - 1)).map((_, i) => parts.slice(i).join("."));
}

function databases(): string[] {
  const dirs = (path: string) => readdirSync(path, { withFileTypes: true }).filter((d) => d.isDirectory());
  try {
    return dirs(BRAVE)
      .flatMap((app) => dirs(join(BRAVE, app.name)).map((profile) => join(BRAVE, app.name, profile.name, "Favicons")))
      .filter((file) => existsSync(file));
  } catch {
    return [];
  }
}

function query(file: string, sql: string): Promise<string> {
  return new Promise((resolve) => {
    // Brave keeps the file locked while it runs; `immutable` reads it anyway and can't write to it.
    const uri = `file:${encodeURI(file)}?immutable=1`;
    const child = execFile("/usr/bin/sqlite3", ["-readonly", uri], { maxBuffer: 64 << 20 }, (_, out) => resolve(out ?? ""));
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(sql);
  });
}

/** Looks up the sites that have no cached icon yet, and caches what it finds. */
export async function findIcons(sites: string[]): Promise<Icons> {
  const missing = [...new Set(sites)].filter((site) => isSite(site) && !existsSync(cacheFile(site)));
  if (!missing.length) return {};
  // For each host: the sharpest icon, then the one used by most of its pages.
  const sql = missing
    .flatMap((site, s) =>
      hosts(site).map((host, h) => {
        const pages = ["https://", "https://www.", "http://"]
          .map((p) => `(m.page_url >= '${p}${host}/' AND m.page_url < '${p}${host}0')`)
          .join(" OR ");
        return (
          `SELECT ${s}, ${h}, max(b.width), count(*) n, hex(b.image_data) FROM icon_mapping m ` +
          `JOIN favicon_bitmaps b ON b.icon_id = m.icon_id WHERE (${pages}) AND b.width > 0 ` +
          `AND hex(substr(b.image_data, 1, 8)) = '${PNG}' GROUP BY b.icon_id ORDER BY 3 DESC, n DESC LIMIT 1;`
        );
      }),
    )
    .join("\n");

  const best: Record<number, { rank: number[]; hex: string }> = {};
  const outputs = await Promise.all(databases().map((file) => query(file, sql)));
  for (const line of outputs.join("\n").split("\n").filter(Boolean)) {
    const [s, h, width, pages, hex] = line.split("|");
    const rank = [-Number(h), Number(width), Number(pages)];
    const old = best[Number(s)];
    const diff = old ? rank.map((r, i) => r - old.rank[i]).find((d) => d !== 0) ?? 0 : 1;
    if (diff > 0) best[Number(s)] = { rank, hex };
  }

  mkdirSync(CACHE, { recursive: true, mode: 0o700 });
  chmodSync(CACHE, 0o700);
  const icons: Icons = {};
  for (const [s, { hex }] of Object.entries(best)) {
    const png = Buffer.from(hex, "hex");
    writeFileSync(cacheFile(missing[Number(s)]), png, { mode: 0o600 });
    icons[missing[Number(s)]] = tile(png);
  }
  return icons;
}
