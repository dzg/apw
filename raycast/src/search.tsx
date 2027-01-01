import { Action, ActionPanel, Clipboard, Color, Icon, List, showHUD, showToast, Toast, useNavigation } from "@raycast/api";
import { useCallback, useEffect, useMemo, useState } from "react";
import { currentSite } from "./current-site";
import { cachedIcons, findIcons } from "./favicons";
import { explain, getCode, getPassword, HostStatus, hostStatus, listSite, startHost } from "./host";
import { Import } from "./import";
import { letterIcon } from "./letter-icon";
import { keyOf, loadLogins, Login, plain, saveLogins, search } from "./logins";
import { Pair } from "./pair";

const ROWS = 200;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const PAIR = { title: "Not paired with Apple Passwords", text: "Press Enter to pair with a PIN", icon: Icon.Key, color: Color.Orange };
const NOTICE = {
  unpaired: PAIR,
  pairing: { ...PAIR, title: "A PIN is waiting", text: "Press Enter to type it" },
  busy: { title: "Apple Passwords is busy", text: "Usually back within 15 seconds", icon: Icon.Clock, color: Color.Yellow },
  starting: { title: "The password host is starting", text: "Usually ready within 15 seconds", icon: Icon.Clock, color: Color.Yellow },
  down: { title: "The password host is not running", text: "Press Enter to start it", icon: Icon.ExclamationMark, color: Color.Red },
  error: { title: "The password host has a problem", text: "Press Enter to check again", icon: Icon.ExclamationMark, color: Color.Red },
};

export default function Command() {
  const [logins, setLogins] = useState(loadLogins);
  const [text, setText] = useState("");
  const [status, setStatus] = useState<HostStatus>();
  const [site, setSite] = useState<string>();
  const [appleKeys, setAppleKeys] = useState<string[]>([]);
  const [looking, setLooking] = useState(false);

  const refresh = useCallback(() => hostStatus().then(setStatus), []);
  useEffect(() => {
    refresh();
    currentSite().then(setSite);
  }, []);
  useEffect(() => {
    const timer = setInterval(refresh, status === "ready" ? 15_000 : 3000);
    return () => clearInterval(timer);
  }, [status]);

  /** Asks Apple about one site, adds logins the list doesn't have, and returns all keys it matched. */
  const learn = useCallback(async (url: string) => {
    const known = loadLogins();
    const added: Login[] = [];
    const keys = (await listSite(url)).flatMap(({ username, sites, title }) => {
      if (!sites.length) return [];
      const mine = known.filter((l) => l.username === username && sites.some((s) => plain(s) === plain(l.site)));
      if (mine.length) return mine.map(keyOf);
      const login = { site: sites[0], title: title ?? plain(sites[0]), username };
      added.push(login);
      return [keyOf(login)];
    });
    if (added.length) setLogins(saveLogins([...known, ...added]));
    return keys;
  }, []);

  const ready = status === "ready";
  useEffect(() => {
    if (ready && site) learn(site).then(setAppleKeys, () => undefined);
  }, [ready, site]);

  const found = useMemo(() => search(logins, text), [logins, text]);
  const typed = text.trim();
  useEffect(() => {
    if (!ready || found.length || !DOMAIN.test(typed)) return;
    const timer = setTimeout(() => {
      setLooking(true);
      learn(typed)
        .catch(() => undefined)
        .finally(() => setLooking(false));
    }, 500);
    return () => clearTimeout(timer);
  }, [ready, found.length, typed]);

  const [here, rest] = useMemo(() => {
    const isHere = (l: Login) => {
      if (!site) return false;
      const [page, own] = [plain(site), plain(l.site)];
      return page === own || page.endsWith(`.${own}`) || appleKeys.includes(keyOf(l));
    };
    return [found.filter(isHere), found.filter((l) => !isHere(l))];
  }, [found, site, appleKeys]);

  const sites = useMemo(() => [...new Set(logins.map((l) => plain(l.site)))], [logins]);
  const [icons, setIcons] = useState(() => cachedIcons(sites));
  useEffect(() => {
    // The list is already on screen with letters; icons fill in when found.
    findIcons(sites)
      .then((more) => setIcons((old) => ({ ...old, ...more })))
      .catch(() => undefined);
  }, [sites]);

  const imported = (list: Login[]) => setLogins(list);
  const row = (l: Login) => (
    <Row key={keyOf(l)} login={l} icon={icons[plain(l.site)]} onPaired={refresh} onImported={imported} />
  );
  const importAction = <Action.Push title="Import Logins" icon={Icon.Download} target={<Import onImported={imported} />} />;
  // With an empty list, importing comes first; it needs no pairing.
  const notice = logins.length && status && status !== "ready" ? status : undefined;

  return (
    <List
      filtering={false}
      isLoading={looking}
      onSearchTextChange={setText}
      searchBarPlaceholder="Search by name, site or username"
      // The site's logins arrive a moment after the list, so Enter must move up to them.
      selectedItemId={typed ? undefined : notice ? "notice" : here.length ? keyOf(here[0]) : undefined}
    >
      {logins.length ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={looking ? "Asking Apple Passwords…" : "No login found"}
          description={DOMAIN.test(typed) ? undefined : "To look up a login that isn't in the list, type its full address, like example.com"}
          actions={<ActionPanel>{importAction}</ActionPanel>}
        />
      ) : (
        <List.EmptyView
          icon={Icon.Download}
          title="Import your logins"
          description="Press Enter to fill the list from Apple's Passwords app"
          actions={<ActionPanel>{importAction}</ActionPanel>}
        />
      )}
      {notice && <Notice status={notice} onChange={refresh} importAction={importAction} />}
      <List.Section title="This Site" subtitle={site && plain(site)}>
        {here.map(row)}
      </List.Section>
      <List.Section title="All Logins" subtitle={String(rest.length)}>
        {rest.slice(0, ROWS).map(row)}
      </List.Section>
    </List>
  );
}

type NoticeProps = { status: Exclude<HostStatus, "ready">; onChange: () => void; importAction: ActionPanel.Props["children"] };

function Notice({ status, onChange, importAction }: NoticeProps) {
  const { title, text, icon, color } = NOTICE[status] ?? NOTICE.error;
  const start = async () => {
    try {
      await startHost();
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, title: explain(e) });
    }
    onChange();
  };
  return (
    <List.Item
      id="notice"
      icon={{ source: icon, tintColor: color }}
      title={title}
      subtitle={text}
      actions={
        <ActionPanel>
          {status === "unpaired" || status === "pairing" ? (
            <Action.Push title="Pair with a Pin" icon={Icon.Key} target={<Pair onPaired={onChange} />} />
          ) : status === "down" ? (
            <Action title="Start the Host" icon={Icon.Play} onAction={start} />
          ) : (
            <Action title="Check Again" icon={Icon.ArrowClockwise} onAction={onChange} />
          )}
          {importAction}
        </ActionPanel>
      }
    />
  );
}

type RowProps = { login: Login; icon?: string; onPaired: () => void; onImported: (logins: Login[]) => void };

function Row({ login, icon, onPaired, onImported }: RowProps) {
  const { push } = useNavigation();
  const name = login.username ? `${login.title} (${login.username})` : login.title;

  async function run(what: string, action: () => Promise<string>) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Getting the ${what}…` });
    try {
      const done = await action();
      await toast.hide();
      await showHUD(done);
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = explain(e);
      if ((e as Error).message === "unpaired") {
        toast.primaryAction = { title: "Pair", onAction: () => push(<Pair onPaired={onPaired} />) };
      }
    }
  }
  const concealed = { concealed: true };

  return (
    <List.Item
      id={keyOf(login)}
      icon={icon ?? letterIcon(login.title)}
      title={login.title}
      subtitle={login.username}
      accessories={[...(login.code ? [{ icon: Icon.Clock, tooltip: "Has a one-time code" }] : []), { text: plain(login.site) }]}
      actions={
        <ActionPanel>
          <Action
            title="Paste Password"
            icon={Icon.Key}
            onAction={() =>
              run("password", async () => {
                await Clipboard.paste(await getPassword(login.site, login.username));
                return `Pasted password for ${name}`;
              })
            }
          />
          <Action
            title="Copy Password"
            icon={Icon.Clipboard}
            onAction={() =>
              run("password", async () => {
                await Clipboard.copy(await getPassword(login.site, login.username), concealed);
                return `Copied password for ${name}`;
              })
            }
          />
          {login.username && (
            <Action.CopyToClipboard title="Copy Username" icon={Icon.Person} content={login.username} shortcut={{ modifiers: ["cmd"], key: "u" }} />
          )}
          {login.code !== false && (
            <Action
              title="Copy One-Time Code"
              icon={Icon.Clock}
              shortcut={{ modifiers: ["cmd"], key: "t" }}
              onAction={() =>
                run("one-time code", async () => {
                  await Clipboard.copy(await getCode(login.site, login.username), concealed);
                  return `Copied one-time code for ${name}`;
                })
              }
            />
          )}
          <Action.Push title="Import Logins" icon={Icon.Download} target={<Import onImported={onImported} />} />
        </ActionPanel>
      }
    />
  );
}
