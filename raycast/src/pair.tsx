import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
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
    if (!/^\d{6}$/.test(pin.trim())) return setError("The PIN is 6 digits");
    setStage("checking");
    try {
      // The host answers only after Apple's own session says it is paired.
      await sendPin(pin.trim());
      await paired();
    } catch (e) {
      setPin("");
      setError((e as Error).message === "wrong PIN" ? "Wrong PIN. Press Enter for a new one" : explain(e));
      setStage("failed");
    }
  }

  const fresh = <Action key="new" title="Get a New Pin" icon={Icon.ArrowClockwise} onAction={newPin} />;
  const send = <Action.SubmitForm key="send" title="Pair" icon={Icon.Key} onSubmit={submit} />;
  const text = {
    asking: "Asking macOS for a PIN…",
    waiting: "macOS is showing a 6-digit PIN. Type it here. You need a new one after a restart or logout.",
    checking: "Checking the PIN with Apple…",
    failed: "Not paired. Get a new PIN and try again.",
  }[stage];
  return (
    <Form
      navigationTitle="Pair with Apple Passwords"
      isLoading={stage === "asking" || stage === "checking"}
      actions={<ActionPanel>{stage === "failed" ? [fresh] : [send, fresh]}</ActionPanel>}
    >
      <Form.Description text={text} />
      <Form.TextField
        id="pin"
        title="PIN"
        placeholder="6 digits"
        value={pin}
        error={error}
        onChange={(value) => {
          setPin(value);
          if (value) setError(undefined);
        }}
        autoFocus
      />
    </Form>
  );
}
