import { readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";

/** `code`: has a one-time code; undefined when Apple did not say. Passwords are never stored. */
export type Login = { site: string; title: string; username: string; code?: boolean };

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
