import { Action, ActionPanel, Clipboard, closeMainWindow, Color, getPreferenceValues, Icon, List, open, showHUD, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { currentSite } from "./current-site";
import { cachedIcons, findIcons } from "./favicons";
import { Hidden } from "./hidden";
import { explain, Fill, fillFromBrave, getCode, getPassword, HostStatus, hostState, learn, openInPasswords, startHost } from "./host";
import { letterIcon } from "./letter-icon";
import { guesses, keyOf, loadLogins, Login, personal, plain, search } from "./logins";
import { usePairing } from "./pair";
import { Rename } from "./rename";
import { loadHidden, loadNames, saveHidden, saveNames } from "./store";
import { loadMemory, recordUse, sortByUse } from "./usage";

const ROWS = 200;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const { endings = "" } = getPreferenceValues<{ endings?: string }>();
const PAIR = { title: "Not paired with Apple Passwords", text: "Press Enter to pair with a PIN", icon: Icon.Key, color: Color.Orange };
const NOTICE = {
  unpaired: PAIR,
  // Apple does not say when its PIN popup is closed, so this never claims that a PIN is still on screen.
  pairing: PAIR,
  busy: { title: "Apple Passwords is busy", text: "Usually back within 15 seconds", icon: Icon.Clock, color: Color.Yellow },
  starting: { title: "The password host is starting", text: "Usually ready within 15 seconds", icon: Icon.Clock, color: Color.Yellow },
  down: { title: "The password host is not running", text: "Press Enter to start it", icon: Icon.ExclamationMark, color: Color.Red },
  error: { title: "The password host has a problem", text: "Press Enter to check again", icon: Icon.ExclamationMark, color: Color.Red },
};

export default function Command() {
  const [all, setLogins] = useState(loadLogins);
  const [hiddenKeys, setHiddenKeys] = useState(loadHidden);
  const [names, setNames] = useState(loadNames);
  const { shown: logins, hidden } = useMemo(() => personal(all, hiddenKeys, names), [all, hiddenKeys, names]);
  const [memory, setMemory] = useState(loadMemory);
  const [text, setText] = useState("");
  const [status, setStatus] = useState<HostStatus>();
  const [fill, setFill] = useState<Fill>();
  const changes = useRef(0);
  const [site, setSite] = useState<string>();
  const [appleKeys, setAppleKeys] = useState<string[]>([]);
  const [looking, setLooking] = useState(false);

  const refresh = useCallback(async () => {
    const state = await hostState();
    setStatus(state.status);
    setFill(state.fill);
    const count = state.fill ? state.fill.added + state.fill.dropped : 0;
    if (count !== changes.current) {
      changes.current = count;
      setLogins(loadLogins());
    }
  }, []);
  const [problem, setProblem] = useState<string>();
  const pair = usePairing({
    onPaired: () => {
      setProblem(undefined);
      refresh();
    },
    onFailed: (message) => {
      setProblem(message);
      refresh();
    },
  });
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

  const found = useMemo(() => sortByUse(search(logins, text), text, memory), [logins, text, memory]);
  const typed = text.trim();
  const asked = useRef(new Set<string>());
  const nothing = !found.length;
  useEffect(() => {
    if (!ready) return;
    const full = DOMAIN.test(typed);
    // Words are looked up even when the list has matches, so that those can't hide a login it lacks.
    const urls = (full ? (nothing ? [typed] : []) : guesses(typed, endings)).filter((url) => !asked.current.has(url));
    if (!urls.length) return;
    let stop = false;
    const timer = setTimeout(async () => {
      if (nothing) setLooking(true);
      for (const url of urls) {
        if (stop) break;
        // Not remembered after an error, so the next search asks again.
        await learn(url).then(() => asked.current.add(url), () => undefined);
      }
      setLogins(loadLogins());
      setLooking(false);
    }, 400);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [ready, nothing, typed]);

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
  const show = (keys: string[]) => setHiddenKeys(saveHidden(loadHidden().filter((k) => !keys.includes(k))));
  const hide = async (login: Login) => {
    setHiddenKeys(saveHidden([...loadHidden(), keyOf(login)]));
    await showToast({
      style: Toast.Style.Success,
      title: "Hidden from this list",
      message: "Still in Apple Passwords",
      primaryAction: {
        title: "Undo",
        onAction: (toast) => {
          show([keyOf(login)]);
          toast.hide();
        },
      },
    });
  };
  const rename = (login: Login, name: string) => {
    const { [keyOf(login)]: _, ...others } = loadNames();
    setNames(saveNames(name && name !== login.title ? { ...others, [keyOf(login)]: name } : others));
  };
  const fillAction = (
    <ActionPanel.Section>
      <Action title="Add Logins for Sites in Brave" icon={Icon.Download} onAction={startFill} />
      {hidden.length > 0 && (
        <Action.Push
          title={`Show Hidden Logins (${hidden.length})`}
          icon={Icon.Eye}
          target={<Hidden logins={hidden} icons={icons} onShow={show} />}
        />
      )}
    </ActionPanel.Section>
  );
  const row = (l: Login) => (
    <Row key={keyOf(l)} login={l} icon={icons[plain(l.site)]} onPair={pair} onUsed={() => setMemory(recordUse(l, text))} onGone={() => setLogins(loadLogins())} onHide={() => hide(l)} onRename={(name) => rename(l, name)} fillAction={fillAction} />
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
      {notice && <Notice status={notice} problem={problem} onPair={pair} onChange={refresh} fillAction={fillAction} />}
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

type NoticeProps = { status: Exclude<HostStatus, "ready">; problem?: string; onPair: () => void; onChange: () => void; fillAction: ActionPanel.Props["children"] };

function Notice({ status, problem, onPair, onChange, fillAction }: NoticeProps) {
  const failed = problem && (status === "unpaired" || status === "pairing") ? { title: problem, text: "Press Enter to get a new PIN" } : undefined;
  const { title, text, icon, color } = { ...(NOTICE[status] ?? NOTICE.error), ...failed };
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
            <Action title={failed ? "Get a New PIN" : "Pair with a PIN"} icon={Icon.Key} onAction={onPair} />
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

type RowProps = { login: Login; icon?: string; onPair: () => void; onUsed: () => void; onGone: () => void; onHide: () => void; onRename: (name: string) => void; fillAction: ActionPanel.Props["children"] };

function Row({ login, icon, onPair, onUsed, onGone, onHide, onRename, fillAction }: RowProps) {
  const title = login.name ?? login.title;
  const name = login.username ? `${title} (${login.username})` : title;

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
      if ((e as Error).message === "gone") onGone();
      if ((e as Error).message === "unpaired") {
        toast.primaryAction = { title: "Pair", onAction: onPair };
      }
    }
  }
  const concealed = { concealed: true };
  const openPasswords = async () => {
    // Without the host, at least open the app.
    await openInPasswords(login.site).catch(() => open("/System/Applications/Passwords.app"));
    await closeMainWindow();
  };

  return (
    <List.Item
      id={keyOf(login)}
      icon={icon ?? letterIcon(title)}
      title={title}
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
          <ActionPanel.Section>
            <Action.Push title="Rename" icon={Icon.Pencil} shortcut={{ modifiers: ["cmd"], key: "r" }} target={<Rename login={login} onRename={onRename} />} />
            <Action title="Open in Passwords" icon={Icon.AppWindow} shortcut={{ modifiers: ["cmd"], key: "o" }} onAction={openPasswords} />
            <Action title="Hide" icon={Icon.EyeDisabled} shortcut={{ modifiers: ["ctrl"], key: "x" }} onAction={onHide} />
          </ActionPanel.Section>
          {fillAction}
        </ActionPanel>
      }
    />
  );
}
