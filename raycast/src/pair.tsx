import { Action, ActionPanel, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { useRef, useState } from "react";
import { explain, hostState, requestPin, sendPin } from "./host";

type Done = { onPaired: () => void; onFailed: (problem: string) => void };

/** Has macOS show a PIN, with only a small toast meanwhile. True once a PIN is on screen. */
async function showPin({ onPaired, onFailed }: Done, reuse: boolean): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Asking macOS for a PIN" });
  try {
    // Raycast may have closed while a PIN was on screen. Asking again would replace it.
    if (!(reuse && (await hostState()).status === "pairing") && (await requestPin()).already) {
      onPaired();
      return false;
    }
    return true;
  } catch (e) {
    onFailed(explain(e));
    return false;
  } finally {
    await toast.hide();
  }
}

/** Starts pairing. The PIN screen opens only when there is a PIN to type. */
export function usePairing(done: Done): () => Promise<void> {
  const { push } = useNavigation();
  const asking = useRef(false);
  return async () => {
    if (asking.current) return;
    asking.current = true;
    if (await showPin(done, true)) push(<Pin {...done} />);
    asking.current = false;
  };
}

// A list, not a form: its top bar takes the PIN and plain Enter sends it. Forms only submit with Cmd+Enter.
function Pin(done: Done) {
  const { pop } = useNavigation();
  const [pin, setPin] = useState("");
  const [checking, setChecking] = useState(false);

  async function submit() {
    if (checking) return;
    if (pin.length !== 6) {
      await showToast({ style: Toast.Style.Failure, title: "The PIN has 6 digits" });
      return;
    }
    setChecking(true);
    try {
      // The host answers only after Apple's own session says it is paired.
      await sendPin(pin);
      await showToast({ style: Toast.Style.Success, title: "Paired with Apple Passwords" });
      done.onPaired();
    } catch (e) {
      done.onFailed((e as Error).message === "wrong PIN" ? "Wrong PIN" : explain(e));
    }
    pop();
  }

  async function newPin() {
    setPin("");
    if (!(await showPin(done, false))) pop();
  }

  return (
    <List
      navigationTitle="Pair with Apple Passwords"
      filtering={false}
      isLoading={checking}
      searchText={pin}
      onSearchTextChange={(value) => setPin(value.replace(/\D/g, "").slice(0, 6))}
      searchBarPlaceholder="6-digit PIN"
    >
      <List.EmptyView
        icon={Icon.Key}
        title="Type the PIN macOS is showing"
        description="Then press Enter"
        actions={
          <ActionPanel>
            <Action title="Pair" icon={Icon.Key} onAction={submit} />
            <Action title="Get a New PIN" icon={Icon.ArrowClockwise} onAction={newPin} />
          </ActionPanel>
        }
      />
    </List>
  );
}
