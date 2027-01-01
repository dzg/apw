import { Action, ActionPanel, Clipboard, Color, Icon, List, showHUD, showToast, Toast, useNavigation } from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { currentSite } from "./current-site";
import { cachedIcons, findIcons } from "./favicons";
import { explain, Fill, fillFromBrave, getCode, getPassword, HostStatus, hostState, learn, startHost } from "./host";
import { letterIcon } from "./letter-icon";
import { keyOf, loadLogins, Login, plain, search } from "./logins";
import { Pair } from "./pair";
import { loadUsage, recordUse, sortByUse } from "./usage";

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
  const [usage, setUsage] = useState(loadUsage);
  const [text, setText] = useState("");
  const [status, setStatus] = useState<HostStatus>();
  const [fill, setFill] = useState<Fill>();
  const added = useRef(0);
  const [site, setSite] = useState<string>();
  const [appleKeys, setAppleKeys] = useState<string[]>([]);
  const [looking, setLooking] = useState(false);

  const refresh = useCallback(async () => {
    const state = await hostState();
    setStatus(state.status);
    setFill(state.fill);
    if (state.fill && state.fill.added !== added.current) {
      added.current = state.fill.added;
      setLogins(loadLogins());
    }
  }, []);
  const ask = useCallback(async (url: string) => {
    const keys = await learn(url);
    setLogins(loadLogins());
    return keys;
  }, []);
  useEffect(() => {
    refresh();
    currentSite().then(setSite);
  }, []);
  useEffect(() => {
    const timer = setInterval(refresh, status === "ready" && !fill?.running ? 15_000 : 3000);
    return () => clearInterval(timer);
  }, [status, fill?.running]);

  const ready = status === "ready";
  useEffect(() => {
    if (ready && site) ask(site).then(setAppleKeys, () => undefined);
  }, [ready, site]);

  const found = useMemo(() => sortByUse(search(logins, text), usage), [logins, text, usage]);
  const typed = text.trim();
  useEffect(() => {
    if (!ready || found.length || !DOMAIN.test(typed)) return;
    const timer = setTimeout(() => {
      setLooking(true);
      ask(typed)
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

  const startFill = async () => {
    try {
      await fillFromBrave();
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, title: explain(e) });
    }
    await refresh();
  };
  const fillAction = <Action title="Add Logins for Sites in Brave" icon={Icon.Download} onAction={startFill} />;
  const row = (l: Login) => (
    <Row key={keyOf(l)} login={l} icon={icons[plain(l.site)]} onPaired={refresh} onUsed={() => setUsage(recordUse(l))} fillAction={fillAction} />
  );
  const notice = status && status !== "ready" ? status : undefined;

  return (
    <List
      filtering={false}
      isLoading={looking}
      onSearchTextChange={setText}
      searchBarPlaceholder="Search by name, site or username"
      // The site's logins arrive a moment after the list, so Enter must move up to them.
      selectedItemId={typed ? undefined : notice ? "notice" : here.length ? keyOf(here[0]) : undefined}
    >
      {logins.length || !ready ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={looking ? "Asking Apple Passwords…" : "No login found"}
          description={DOMAIN.test(typed) ? undefined : "To look up a login that isn't in the list, type its full address, like example.com"}
          actions={<ActionPanel>{fillAction}</ActionPanel>}
        />
      ) : (
        <List.EmptyView
          icon={Icon.Download}
          title={fill?.running ? "Filling the list…" : "Fill the list"}
          description={
            fill?.running
              ? `Asked Apple about ${fill.done} of ${fill.total} sites`
              : "Press Enter to ask Apple Passwords about the sites in Brave. Only names are read, never passwords."
          }
          actions={<ActionPanel>{fillAction}</ActionPanel>}
        />
      )}
      {notice && <Notice status={notice} onChange={refresh} fillAction={fillAction} />}
      <List.Section title="This Site" subtitle={site && plain(site)}>
        {here.map(row)}
      </List.Section>
      <List.Section
        title="All Logins"
        subtitle={fill?.running ? `${rest.length}, asked about ${fill.done} of ${fill.total} sites` : String(rest.length)}
      >
        {rest.slice(0, ROWS).map(row)}
      </List.Section>
    </List>
  );
}

type NoticeProps = { status: Exclude<HostStatus, "ready">; onChange: () => void; fillAction: ActionPanel.Props["children"] };

function Notice({ status, onChange, fillAction }: NoticeProps) {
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
          {fillAction}
        </ActionPanel>
      }
    />
  );
}

type RowProps = { login: Login; icon?: string; onPaired: () => void; onUsed: () => void; fillAction: ActionPanel.Props["children"] };

function Row({ login, icon, onPaired, onUsed, fillAction }: RowProps) {
  const { push } = useNavigation();
  const name = login.username ? `${login.title} (${login.username})` : login.title;

  async function run(what: string, action: () => Promise<string>) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Getting the ${what}…` });
    try {
      const done = await action();
      onUsed();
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
          {fillAction}
        </ActionPanel>
      }
    />
  );
}
