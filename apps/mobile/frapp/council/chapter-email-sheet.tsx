import type { ChapterEmailForm } from "@repo/hooks";
import { COUNCIL_CHAPTERS_COPY as COPY } from "@repo/validation";
import { Field, TextField } from "@repo/ui/phone/field";
import { Sheet } from "@repo/ui/phone/sheet";

/**
 * Whose email the invite goes to, for a chapter that isn't on Frapp yet
 * (#9071, `useChapterEmailForm`): web's
 * `apps/web/frapp/council/chapter-email-dialog.tsx` on the phone.
 */
export function ChapterEmailSheet({ form }: { form: ChapterEmailForm }) {
  return (
    <Sheet
      open={form.chapter !== null}
      onClose={form.close}
      title={form.title}
      track="Invite a chapter by email"
      changed={form.changed}
      busy={form.pending}
      commit={{
        label: COPY.sendInvite,
        track: "Invite a chapter by email: main",
        unmet: form.unmet,
        pending: form.pending,
        onPress: form.send,
      }}
    >
      <Field label={COPY.officerEmail}>
        <TextField
          autoFocus
          autoCapitalize="none"
          // Somebody else's address, never the one this phone knows.
          autoComplete="off"
          autoCorrect={false}
          keyboardType="email-address"
          returnKeyType="send"
          value={form.email}
          onChangeText={form.setEmail}
          onSubmitEditing={form.send}
        />
      </Field>
    </Sheet>
  );
}
