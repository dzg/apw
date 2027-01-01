import { getFrontmostApplication } from "@raycast/api";
import { execFile } from "child_process";

const CHROMIUM = /^(com\.brave\.Browser|com\.google\.Chrome|com\.microsoft\.edgemac|com\.vivaldi\.Vivaldi|company\.thebrowser\.Browser|org\.chromium\.Chromium)/;

/** The site in the front window, if the app in front is a browser. macOS asks once before Raycast may read it. */
export async function currentSite(): Promise<string | undefined> {
  try {
    const { bundleId = "", path } = await getFrontmostApplication();
    const what =
      bundleId === "com.apple.Safari" ? "URL of front document" : CHROMIUM.test(bundleId) ? "URL of active tab of front window" : "";
    if (!what) return undefined;
    // By path: Brave's per-profile apps all share one bundle identifier.
    const script = `tell application "${path.replace(/[\\"]/g, "\\$&")}" to get ${what}`;
    const url = await new Promise<string>((resolve, reject) =>
      execFile("/usr/bin/osascript", ["-e", script], { timeout: 30_000 }, (e, out) => (e ? reject(e) : resolve(out.trim()))),
    );
    const { protocol, hostname } = new URL(url);
    return /^https?:$/.test(protocol) ? hostname : undefined;
  } catch {
    return undefined;
  }
}
