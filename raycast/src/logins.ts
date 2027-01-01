export type Login = { site: string; title: string; username: string; code?: boolean };
export type HostStatus = "ready" | "unpaired" | "busy" | "down";

// Invented logins, for agreeing on the look only.
export const SAMPLE_SITE = "github.com";
export const SAMPLE: Login[] = [
  { site: "github.com", title: "GitHub", username: "sam.rivers", code: true },
  { site: "github.com", title: "GitHub (work)", username: "sam@example.com", code: true },
  { site: "amazon.com", title: "Amazon", username: "sam@example.com", code: true },
  { site: "americanairlines.com", title: "American Airlines", username: "SRIVERS88" },
  { site: "apple.com", title: "Apple", username: "sam@example.com" },
  { site: "bankofexample.com", title: "Bank of Example", username: "samrivers", code: true },
  { site: "dropbox.com", title: "Dropbox", username: "sam@example.com" },
  { site: "accounts.google.com", title: "Google", username: "sam.rivers@example.com", code: true },
  { site: "accounts.google.com", title: "Google", username: "family@example.com" },
  { site: "netflix.com", title: "Netflix", username: "family@example.com" },
  { site: "nytimes.com", title: "The New York Times", username: "sam@example.com" },
  { site: "192.168.1.1", title: "Router", username: "admin" },
  { site: "spotify.com", title: "Spotify", username: "samrivers" },
];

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
