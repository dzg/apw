import { readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";

/** `code`: has a one-time code; undefined when Apple did not say. Passwords are never stored. */
export type Login = { site: string; title: string; username: string; code?: boolean; /** the person's own name for it */ name?: string };

// Written by the host, only read here.
const INDEX = join(homedir(), ".apw-next/index.json");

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

/** Puts in the person's own names, in alphabetical order, and sets the hidden logins apart. */
export function personal(logins: Login[], hidden: string[], names: Record<string, string>): { shown: Login[]; hidden: Login[] } {
  const keys = new Set(hidden);
  const named = logins
    .map((l) => ({ ...l, name: names[keyOf(l)] }))
    .sort((a, b) => (a.name ?? a.title).localeCompare(b.name ?? b.title, undefined, { sensitivity: "base" }));
  return { shown: named.filter((l) => !keys.has(keyOf(l))), hidden: named.filter((l) => keys.has(keyOf(l))) };
}

/** Every typed word must appear somewhere. Names that start with the first word come first. */
export function search(logins: Login[], text: string): Login[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return logins;
  const rank = ({ name = "", title, site }: Login) => {
    const starts = [name, title, site].some((s) => s.toLowerCase().split(/[\s.]+/).some((part) => part.startsWith(words[0])));
    return starts ? 0 : 1;
  };
  return logins
    .filter((l) => words.every((w) => `${l.name ?? ""} ${l.title} ${l.site} ${l.username}`.toLowerCase().includes(w)))
    .sort((a, b) => rank(a) - rank(b));
}

/** Addresses a search may mean: "bank of america" with "com org" gives bankofamerica.com and bankofamerica.org. */
export function guesses(text: string, endings: string): string[] {
  const word = text.toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "");
  if (word.length < 2 || text.includes("@") || text.includes(".")) return [];
  const valid = endings.toLowerCase().split(/[\s,]+/).map((e) => e.replace(/^\.+/, "")).filter((e) => /^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(e));
  return [...new Set(valid)].map((e) => `${word}.${e}`);
}
