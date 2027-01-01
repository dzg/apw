import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { Login } from "./logins";

export function Rename({ login, onRename }: { login: Login; onRename: (name: string) => void }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle={`Rename ${login.name ?? login.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Name"
            icon={Icon.Check}
            onSubmit={({ name }: { name: string }) => {
              onRename(name.trim());
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Name" defaultValue={login.name ?? login.title} placeholder={login.title} autoFocus />
      <Form.Description text={`Only for this list. Apple Passwords keeps "${login.title}", and you can still search for that. Leave it empty to go back.`} />
    </Form>
  );
}
