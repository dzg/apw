import { mkdirSync, readFileSync, renameSync, writeFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";

const FOLDER = join(homedir(), ".apw-next");

export function load<T>(file: string, empty: T): T {
  try {
    return JSON.parse(readFileSync(join(FOLDER, file), "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return empty;
    // Going on with an empty value would overwrite the file at the next save.
    throw new Error(`${file} can't be read`);
  }
}

export function save<T>(file: string, value: T): T {
  mkdirSync(FOLDER, { recursive: true, mode: 0o700 });
  const path = join(FOLDER, file);
  writeFileSync(`${path}.new`, JSON.stringify(value), { mode: 0o600 });
  renameSync(`${path}.new`, path);
  return value;
}

// Both are kept apart from the host's index, so filling it again doesn't undo them.
/** Keys of logins taken out of this list. */
export const loadRemoved = () => load<string[]>("removed.json", []);
export const saveRemoved = (keys: string[]) => save("removed.json", [...new Set(keys)]);
/** The person's own names, by login key. */
export const loadNames = () => load<Record<string, string>>("names.json", {});
export const saveNames = (names: Record<string, string>) => save("names.json", names);
