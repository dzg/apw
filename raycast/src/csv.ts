import type { Login } from "./logins";

function rows(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      out.push([...row, cell.replace(/\r$/, "")]);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) out.push([...row, cell]);
  return out;
}

function hostname(url: string): string | undefined {
  try {
    const { protocol, hostname } = new URL(url.includes("://") ? url : `https://${url}`);
    return /^https?:$/.test(protocol) && /^[a-z0-9][a-z0-9.-]*$/.test(hostname) ? hostname : undefined;
  } catch {
    return undefined;
  }
}

/** Reads an export from Apple's Passwords app. Passwords, notes and code secrets are left behind here. */
export function parseExport(text: string): { logins: Login[]; skipped: number } {
  const [head = [], ...body] = rows(text.replace(/^\uFEFF/, ""));
  const column = (name: string) => head.findIndex((h) => h.trim().toLowerCase() === name);
  const [title, url, username, otp] = ["title", "url", "username", "otpauth"].map(column);
  if (url < 0 || username < 0) throw new Error("This isn't an export from Apple's Passwords app");
  const filled = body.filter((r) => r.some(Boolean));
  const logins = filled.flatMap((r) => {
    const site = hostname((r[url] ?? "").trim());
    if (!site) return [];
    const user = r[username] ?? "";
    // Apple names an entry "site (username)" when it has no title of its own.
    const suffix = ` (${user})`;
    const name = (r[title] ?? "").trim();
    const short = user && name.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
    return [{ site, title: short || site, username: user, code: otp < 0 ? undefined : !!r[otp] }];
  });
  return { logins, skipped: filled.length - logins.length };
}
