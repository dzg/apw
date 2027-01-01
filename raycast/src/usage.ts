import { keyOf, Login } from "./logins";
import { load, save } from "./store";

/** Per login: how often it was used, and when last. */
export type Usage = Record<string, { count: number; last: number }>;
/** `all`: every use. `picks`: per search text, what was chosen for it. */
export type Memory = { all: Usage; picks: Record<string, Usage> };

const tidy = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");
const add = (usage: Usage = {}, key: string): Usage => ({ ...usage, [key]: { count: (usage[key]?.count ?? 0) + 1, last: Date.now() } });

export const loadMemory = (): Memory => ({ all: load("usage.json", {}), picks: load("picks.json", {}) });

export function recordUse(login: Login, text: string): Memory {
  const { all, picks } = loadMemory();
  const [key, search] = [keyOf(login), tidy(text)];
  return {
    all: save("usage.json", add(all, key)),
    picks: search ? save("picks.json", { ...picks, [search]: add(Object.hasOwn(picks, search) ? picks[search] : {}, key) }) : picks,
  };
}

/** The last used on top, then the most used. The rest stays as it was. */
function byUse(logins: Login[], usage: Usage): Login[] {
  const used = logins.filter((l) => usage[keyOf(l)]).map((l) => ({ l, ...usage[keyOf(l)] }));
  if (!used.length) return logins;
  const latest = used.reduce((a, b) => (b.last > a.last ? b : a));
  const others = used.filter((u) => u !== latest).sort((a, b) => b.count - a.count || b.last - a.last);
  return [latest.l, ...others.map((u) => u.l), ...logins.filter((l) => !usage[keyOf(l)])];
}

/** What was chosen for this very search goes first, then what is used in general. */
export function sortByUse(logins: Login[], text: string, { all, picks }: Memory): Login[] {
  const search = tidy(text);
  return byUse(byUse(logins, all), Object.hasOwn(picks, search) ? picks[search] : {});
}
