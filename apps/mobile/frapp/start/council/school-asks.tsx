import type { CouncilFlow } from "@repo/hooks/use-council-flow";
import { START_WORDS } from "@repo/validation";
import { openMessageLink } from "@/lib/chat/open-link";
import { Button } from "@repo/ui/phone/button";
import { Field, TextField } from "@repo/ui/phone/field";
import { FindCard, FindRow, FindWords, Opens } from "@repo/ui/phone/find-card";
import { Later } from "@repo/ui/phone/start-later";

/** An address at the school, which finds it and is sent the code. */
export function SchoolEmail({ flow }: { flow: CouncilFlow }) {
  const { form } = flow;
  return (
    <>
      <Field label={START_WORDS.schoolEmail} wrong={form.error}>
        <TextField
          value={form.email}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          placeholder={START_WORDS.schoolEmailHint}
          returnKeyType="send"
          // The keyboard stays up through the send, for the code.
          submitBehavior="submit"
          onChangeText={flow.typeEmail}
          onSubmitEditing={flow.send}
        />
      </Field>
      <Button
        wide
        variant="main"
        label={START_WORDS.sendCode}
        pending={flow.busy}
        // Greyed only for the wait between codes: an address that isn't one
        // yet is answered at the field, as at sign-in.
        unmet={form.email.trim() ? form.main.unmet : null}
        onPress={flow.send}
      />
      <SchoolMissing />
    </>
  );
}

/** Writes to the Frapp team, from their own mail. */
export function SchoolMissing() {
  return (
    <Later
      label={START_WORDS.schoolMissing}
      onPress={() => void openMessageLink(START_WORDS.schoolMissingMail)}
    />
  );
}

/** Several schools it could be. A press is the answer, and goes on. */
export function Campuses({ flow }: { flow: CouncilFlow }) {
  return (
    <FindCard>
      {flow.campuses.map(({ id, name }, index) => (
        <FindRow
          key={id}
          track="start-council: pick a school"
          label={name}
          ruled={index > 0}
          onPress={() => flow.pickCampus(id)}
        >
          <FindWords title={name} />
          <Opens />
        </FindRow>
      ))}
    </FindCard>
  );
}
