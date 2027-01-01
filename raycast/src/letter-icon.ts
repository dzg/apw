const COLORS = ["#D64854", "#D47600", "#A8860A", "#43A03A", "#1FA083", "#3E97D1", "#5385D9", "#7871E8", "#A067DC", "#D85A9B"];

/**
 * The first letter of a name on a coloured tile, drawn on this Mac. Fetching site icons would tell an icon service which
 * sites you have logins for. `getAvatarIcon` from @raycast/utils comes out blank in Raycast 2: its SVG has no xmlns and
 * is not URL-encoded.
 */
export function letterIcon(name: string): string {
  const letter = (name.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase();
  const color = COLORS[[...name].reduce((sum, c) => sum + c.codePointAt(0)!, 0) % COLORS.length];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">` +
    `<rect width="100" height="100" rx="24" fill="${color}"/>` +
    `<text x="50" y="71" font-size="60" font-weight="600" font-family="Inter, Helvetica Neue, sans-serif" text-anchor="middle" fill="white">${letter}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
