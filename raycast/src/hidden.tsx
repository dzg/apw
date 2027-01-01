import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";
import { letterIcon } from "./letter-icon";
import { keyOf, Login, plain, search } from "./logins";

type Props = { logins: Login[]; icons: Record<string, string>; onShow: (keys: string[]) => void };

/** The hidden logins, to bring back one at a time. It stays open for the next one. */
export function Hidden({ logins, icons, onShow }: Props) {
  const [left, setLeft] = useState(logins);
  const [text, setText] = useState("");
  const show = (some: Login[]) => {
    onShow(some.map(keyOf));
    setLeft((old) => old.filter((l) => !some.includes(l)));
  };
  return (
    <List navigationTitle="Hidden Logins" filtering={false} onSearchTextChange={setText} searchBarPlaceholder="Search hidden logins">
      <List.EmptyView icon={Icon.Eye} title={left.length ? "No hidden login found" : "Nothing is hidden"} />
      <List.Section title="Hidden" subtitle={String(left.length)}>
        {search(left, text).map((l) => (
          <List.Item
            key={keyOf(l)}
            id={keyOf(l)}
            icon={icons[plain(l.site)] ?? letterIcon(l.name ?? l.title)}
            title={l.name ?? l.title}
            subtitle={l.username}
            accessories={[{ text: plain(l.site) }]}
            actions={
              <ActionPanel>
                <Action title="Show Again" icon={Icon.Eye} onAction={() => show([l])} />
                <Action title={`Show All ${left.length} Again`} icon={Icon.Eye} onAction={() => show(left)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
