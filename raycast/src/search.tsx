import { Action, ActionPanel, Color, Form, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { useEffect, useState } from "react";
import { cachedIcons, findIcons } from "./favicons";
import { letterIcon } from "./letter-icon";
import { HostStatus, Login, SAMPLE, SAMPLE_SITE, search } from "./logins";

const NOTICE = {
  unpaired: { title: "Not paired with Apple Passwords", text: "Press Enter to pair with a PIN", icon: Icon.Key, color: Color.Orange },
  busy: { title: "Apple Passwords is busy", text: "Usually back within 15 seconds", icon: Icon.Clock, color: Color.Yellow },
  down: { title: "The password host is not running", text: "Press Enter to start it", icon: Icon.ExclamationMark, color: Color.Red },
};

const SITES = SAMPLE.map((l) => l.site);
const sample = (title: string) => showToast({ style: Toast.Style.Success, title, message: "Sample only" });

export default function Command() {
  const [text, setText] = useState("");
  const [status, setStatus] = useState<HostStatus>("ready");
  const [icons, setIcons] = useState(() => cachedIcons(SITES));
  useEffect(() => {
    // The list is already on screen with letters; icons fill in when found.
    findIcons(SITES)
      .then((more) => setIcons((old) => ({ ...old, ...more })))
      .catch(console.error);
  }, []);
  const found = search(SAMPLE, text);
  const here = found.filter((l) => l.site === SAMPLE_SITE);
  const rest = found.filter((l) => l.site !== SAMPLE_SITE);

  return (
    <List
      filtering={false}
      onSearchTextChange={setText}
      searchBarPlaceholder="Search by name, site or username"
      searchBarAccessory={
        // Only for looking at each state. It goes away with the sample data.
        <List.Dropdown tooltip="Preview a state" defaultValue="ready" onChange={(v) => setStatus(v in NOTICE ? (v as HostStatus) : "ready")}>
          <List.Dropdown.Item title="Preview: Ready" value="ready" />
          <List.Dropdown.Item title="Preview: Not paired" value="unpaired" />
          <List.Dropdown.Item title="Preview: Busy" value="busy" />
          <List.Dropdown.Item title="Preview: Host down" value="down" />
        </List.Dropdown>
      }
    >
      <List.EmptyView icon={Icon.MagnifyingGlass} title="No login found" description={`Nothing matches “${text}”`} />
      {status !== "ready" && <Notice status={status} />}
      <List.Section title="This Site" subtitle={SAMPLE_SITE}>
        {here.map((l) => <Row key={`${l.site}/${l.username}`} login={l} icon={icons[l.site]} />)}
      </List.Section>
      <List.Section title="All Logins" subtitle={String(rest.length)}>
        {rest.map((l) => <Row key={`${l.site}/${l.username}`} login={l} icon={icons[l.site]} />)}
      </List.Section>
    </List>
  );
}

function Notice({ status }: { status: Exclude<HostStatus, "ready"> }) {
  const { title, text, icon, color } = NOTICE[status];
  return (
    <List.Item
      icon={{ source: icon, tintColor: color }}
      title={title}
      subtitle={text}
      actions={
        <ActionPanel>
          {status === "unpaired" && <Action.Push title="Pair with a Pin" icon={Icon.Key} target={<Pair />} />}
          {status === "busy" && <Action title="Check Again" icon={Icon.ArrowClockwise} onAction={() => sample("Checked")} />}
          {status === "down" && <Action title="Start the Host" icon={Icon.Play} onAction={() => sample("Host started")} />}
        </ActionPanel>
      }
    />
  );
}

function Row({ login, icon }: { login: Login; icon?: string }) {
  return (
    <List.Item
      icon={icon ?? letterIcon(login.title)}
      title={login.title}
      subtitle={login.username}
      accessories={[...(login.code ? [{ icon: Icon.Clock, tooltip: "Has a one-time code" }] : []), { text: login.site }]}
      actions={
        <ActionPanel>
          <Action title="Paste Password" icon={Icon.Key} onAction={() => sample("Password pasted")} />
          <Action title="Copy Password" icon={Icon.Clipboard} onAction={() => sample("Password copied")} />
          <Action
            title="Copy Username"
            icon={Icon.Person}
            shortcut={{ modifiers: ["cmd"], key: "u" }}
            onAction={() => sample("Username copied")}
          />
          {login.code && (
            <Action
              title="Copy One-Time Code"
              icon={Icon.Clock}
              shortcut={{ modifiers: ["cmd"], key: "t" }}
              onAction={() => sample("Code copied")}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

function Pair() {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  return (
    <Form
      navigationTitle="Pair with Apple Passwords"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Pair"
            icon={Icon.Key}
            onSubmit={({ pin }: { pin: string }) => {
              if (!/^\d{6}$/.test(pin.trim())) return setError("The PIN is 6 digits");
              sample("Paired");
              pop();
            }}
          />
          <Action title="Get a New Pin" icon={Icon.ArrowClockwise} onAction={() => sample("New PIN requested")} />
        </ActionPanel>
      }
    >
      <Form.Description text="macOS is showing a 6-digit PIN. Type it here. You need a new one after a restart or logout." />
      <Form.TextField id="pin" title="PIN" placeholder="123456" error={error} onChange={() => setError(undefined)} autoFocus />
    </Form>
  );
}
