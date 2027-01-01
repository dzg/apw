import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";

/** `code`: true or false from the import, undefined when nobody has checked. Passwords are never stored. */
export type Login = { site: string; title: string; username: string; code?: boolean };

const FOLDER = join(homedir(), ".apw-next");
const INDEX = join(FOLDER, "index.json");

export const plain = (site: string) => site.toLowerCase().replace(/^www\./, "");
export const keyOf = (login: Login) => `${plain(login.site)}/${login.username}`;

export function loadLogins(): Login[] {
  try {
    return JSON.parse(readFileSync(INDEX, "utf8")).logins;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new Error("The list of logins can't be read");
  }
}

export function saveLogins(logins: Login[]): Login[] {
  // Only these four fields, whatever the caller passes.
  const clean = [...new Map(logins.map((l) => [keyOf(l), l])).values()]
    .map(({ site, title, username, code }) => ({ site, title, username, code }))
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }) || a.username.localeCompare(b.username));
  mkdirSync(FOLDER, { recursive: true, mode: 0o700 });
  const draft = `${INDEX}.${process.pid}`;
  writeFileSync(draft, JSON.stringify({ version: 1, logins: clean }), { mode: 0o600 });
  chmodSync(draft, 0o600);
  renameSync(draft, INDEX);
  return clean;
}

/** Every typed word must appear somewhere. Names that start with the first word come first. */
export function search(logins: Login[], text: string): Login[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return logins;
  const rank = ({ title, site }: Login) => {
    const starts = [title, site].some((s) => s.toLowerCase().split(/[\s.]+/).some((part) => part.startsWith(words[0])));
    return starts ? 0 : 1;
  };
  return logins
    .filter((l) => words.every((w) => `${l.title} ${l.site} ${l.username}`.toLowerCase().includes(w)))
    .sort((a, b) => rank(a) - rank(b));
}
