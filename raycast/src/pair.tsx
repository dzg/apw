import { Action, ActionPanel, Detail, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { explain, hostState, requestPin, sendPin } from "./host";

export function Pair({ onPaired }: { onPaired: () => void }) {
  const { pop } = useNavigation();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string>();
  const [stage, setStage] = useState<"asking" | "waiting" | "checking" | "failed">("asking");
  const asked = useRef(false);

  async function paired() {
    await showToast({ style: Toast.Style.Success, title: "Paired with Apple Passwords" });
    onPaired();
    pop();
  }

  async function newPin() {
    setStage("asking");
    setError(undefined);
    setPin("");
    try {
      if ((await requestPin()).already) return paired();
      setStage("waiting");
    } catch (e) {
      setError(explain(e));
      setStage("failed");
    }
  }

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    // Raycast may have closed while the PIN was on screen. Asking again would replace that PIN.
    hostState().then(({ status }) => (status === "pairing" ? setStage("waiting") : newPin()));
  }, []);

  async function submit() {
    if (stage !== "waiting") return;
    if (pin.length !== 6) return setError("The PIN has 6 digits");
    setStage("checking");
    try {
      // The host answers only after Apple's own session says it is paired.
      await sendPin(pin);
      await paired();
    } catch (e) {
      setError((e as Error).message === "wrong PIN" ? "Wrong PIN" : explain(e));
      setStage("failed");
    }
  }

  const fresh = <Action key="new" title="Get a New PIN" icon={Icon.ArrowClockwise} onAction={newPin} />;
  const title = "Pair with Apple Passwords";

  if (stage === "asking") return <Detail navigationTitle={title} isLoading markdown="# Asking macOS for a PIN…" />;
  if (stage === "failed") {
    return (
      <Detail
        navigationTitle={title}
        markdown={`# ${error ?? "Not paired"}\n\nPress **Enter** to get a new PIN.`}
        actions={<ActionPanel>{fresh}</ActionPanel>}
      />
    );
  }
  // A list, not a form: its top bar takes the PIN and plain Enter sends it. Forms only submit with Cmd+Enter.
  return (
    <List
      navigationTitle={title}
      filtering={false}
      isLoading={stage === "checking"}
      searchText={pin}
      onSearchTextChange={(value) => {
        setPin(value.replace(/\D/g, "").slice(0, 6));
        setError(undefined);
      }}
      searchBarPlaceholder="6-digit PIN"
    >
      <List.EmptyView
        icon={Icon.Key}
        title={stage === "checking" ? "Checking the PIN with Apple…" : (error ?? "Type the PIN macOS is showing")}
        description={stage === "checking" ? undefined : "Then press Enter"}
        actions={
          <ActionPanel>
            <Action title="Pair" icon={Icon.Key} onAction={submit} />
            {fresh}
          </ActionPanel>
        }
      />
    </List>
  );
}
