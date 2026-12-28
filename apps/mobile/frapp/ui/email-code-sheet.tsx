import { StyleSheet, Text, View } from "react-native";
import { EMAIL_CODE_WORDS as WORDS, type EmailCodeForm } from "@repo/hooks";
import { schoolCodeSentLine, schoolResendWaitLine } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { CodeBoxes } from "@repo/ui/phone/code-boxes";
import { Field, TextField } from "@repo/ui/phone/field";
import { Sheet } from "@repo/ui/phone/sheet";

/**
 * An email address, then the code sent to it (`useEmailCodeForm`): web's
 * `apps/web/frapp/ui/email-code-dialog.tsx` on the phone.
 */
export function EmailCodeSheet({
  open,
  onClose,
  title,
  line,
  field,
  form,
  track,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Over the field while the address is typed. */
  line?: string;
  field: { label: string; placeholder: string };
  form: EmailCodeForm;
  track: string;
}) {
  const { sentTo } = form;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      track={track}
      changed={form.changed}
      onStepBack={sentTo === null ? undefined : form.useAnother}
      commit={{
        label: form.main.label,
        track: `${track}: main`,
        unmet: form.main.unmet,
        pending: form.pending,
        onPress: form.main.press,
      }}
    >
      {sentTo === null ? (
        <View style={styles.address}>
          {line ? <Text style={styles.intro}>{line}</Text> : null}
          <Field label={field.label} error={form.error}>
            <TextField
              autoFocus
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="send"
              placeholder={field.placeholder}
              value={form.email}
              onChangeText={form.setEmail}
              onSubmitEditing={form.main.press}
            />
          </Field>
          {form.wait > 0 ? (
            <Text style={styles.line}>{schoolResendWaitLine(form.wait)}</Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.code}>
          <Text style={styles.line}>{schoolCodeSentLine(sentTo)}</Text>
          <View style={styles.boxes}>
            <CodeBoxes
              value={form.code}
              length={form.codeLength}
              label={WORDS.code}
              autoFocus
              invalid={form.error !== null}
              checking={form.checking}
              onChange={form.setCode}
              onComplete={form.check}
            />
          </View>
          {form.error ? (
            <Text accessibilityLiveRegion="polite" style={styles.error}>
              {form.error}
            </Text>
          ) : null}
          {form.wait > 0 ? (
            <Text style={styles.line}>{schoolResendWaitLine(form.wait)}</Text>
          ) : (
            <Button
              variant="plain"
              size="small"
              label={WORDS.resend}
              pending={form.pending}
              onPress={form.resend}
            />
          )}
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  address: { gap: space[3] },
  code: { alignItems: "center", gap: space[3] },
  boxes: { alignSelf: "stretch" },
  intro: { ...text("label"), color: color.textMuted },
  line: { ...text("meta"), color: color.textMuted, textAlign: "center" },
  error: { ...text("meta"), color: color.bad, textAlign: "center" },
});
