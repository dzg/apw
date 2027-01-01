import { keyOf, Login, plain } from "./logins";
import { load, save } from "./store";

/** Per login: how often it was used, and when last. */
export type Usage = Record<string, { count: number; last: number }>;

export const loadUsage = () => load<Usage>("usage.json", {});

export function recordUse(login: Login): Usage {
  const usage = loadUsage();
  const key = keyOf(login);
  return save("usage.json", { ...usage, [key]: { count: (usage[key]?.count ?? 0) + 1, last: Date.now() } });
}

/** chase.com for secure01b.chase.com. Close enough for sorting; never used to decide which password to fetch. */
function family(site: string): string {
  const parts = plain(site).split(".");
  if (/^[\d.]+$/.test(site)) return site;
  const wide = parts.length > 2 && parts.at(-1)!.length === 2 && /^(co|com|org|net|gov|ac|edu)$/.test(parts.at(-2)!);
  return parts.slice(wide ? -3 : -2).join(".");
}

/** Keeps a site's logins together, where its first one was: the last used on top, then the most used. */
export function sortByUse(logins: Login[], usage: Usage): Login[] {
  const groups = new Map<string, Login[]>();
  for (const login of logins) {
    const name = family(login.site);
    groups.set(name, [...(groups.get(name) ?? []), login]);
  }
  const count = (l: Login) => usage[keyOf(l)]?.count ?? 0;
  const last = (l: Login) => usage[keyOf(l)]?.last ?? 0;
  return [...groups.values()].flatMap((group) => {
    const latest = group.reduce((a, b) => (last(b) > last(a) ? b : a));
    if (!last(latest)) return group;
    return [latest, ...group.filter((l) => l !== latest).sort((a, b) => count(b) - count(a) || last(b) - last(a))];
  });
}
