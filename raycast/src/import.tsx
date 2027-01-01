import { Action, ActionPanel, Alert, confirmAlert, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { readFileSync, rmSync } from "fs";
import { useState } from "react";
import { parseExport } from "./csv";
import { Login, saveLogins } from "./logins";

export function Import({ onImported }: { onImported: (logins: Login[]) => void }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();

  async function submit({ files }: { files: string[] }) {
    const [file] = files;
    if (!file) return setError("Choose the exported file");
    let logins: Login[];
    let skipped: number;
    try {
      ({ logins, skipped } = parseExport(readFileSync(file, "utf8")));
      if (!logins.length) throw new Error("No logins found in this file");
      logins = saveLogins(logins);
    } catch (e) {
      return setError((e as Error).message);
    }
    onImported(logins);
    const remove = await confirmAlert({
      title: `${logins.length} logins added. Delete the export?`,
      message: `The exported file holds every password in plain text. It is deleted for good, not moved to the Trash.${
        skipped ? `\n\n${skipped} entries without a website were left out.` : ""
      }`,
      icon: Icon.Trash,
      primaryAction: { title: "Delete File", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Keep It" },
    });
    try {
      if (remove) rmSync(file);
      await showToast({
        style: remove ? Toast.Style.Success : Toast.Style.Failure,
        title: remove ? "Export deleted" : "Delete the export yourself",
        message: remove ? undefined : "It holds your passwords in plain text",
      });
    } catch {
      await showToast({ style: Toast.Style.Failure, title: "The export could not be deleted", message: "Delete it in Finder" });
    }
    pop();
  }

  return (
    <Form
      navigationTitle="Import Logins"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Import Logins" icon={Icon.Download} onSubmit={submit} />
          <Action.Open title="Open Passwords" icon={Icon.Key} target="/System/Applications/Passwords.app" />
        </ActionPanel>
      }
    >
      <Form.Description text="In Apple's Passwords app, choose File > Export All Passwords to File and save it in Downloads. Then choose that file here." />
      <Form.FilePicker
        id="files"
        title="Exported File"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Description text="Only the site, name and username are kept, and whether there is a one-time code. Passwords stay in Apple Passwords." />
    </Form>
  );
}
