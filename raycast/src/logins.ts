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

/** Leaves out removed logins and puts in the person's own names, in alphabetical order. */
export function personal(logins: Login[], removed: string[], names: Record<string, string>): Login[] {
  const gone = new Set(removed);
  return logins
    .filter((l) => !gone.has(keyOf(l)))
    .map((l) => ({ ...l, name: names[keyOf(l)] }))
    .sort((a, b) => (a.name ?? a.title).localeCompare(b.name ?? b.title, undefined, { sensitivity: "base" }));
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
