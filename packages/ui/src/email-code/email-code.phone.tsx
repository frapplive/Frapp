import { Text, View } from "react-native";
import { EMAIL_CODE_WORDS as WORDS } from "@repo/hooks/email-code-form";
import { Button } from "../button/button.phone";
import { CodeBoxes } from "../code-boxes/code-boxes.phone";
import { Field, TextField } from "../field/field.phone";
import { phoneLook } from "../look/phone";
import { useSays } from "../says/says.phone";
import { Sheet } from "../sheet/sheet.phone";
import { emailCodeLook } from "./email-code.look";
import { emailCodeDrawn, type EmailCodeProps } from "./email-code.model";

const ui = phoneLook(emailCodeLook);

/** An email address, then the code sent to it (`useEmailCodeForm`). */
export function EmailCode({
  open,
  onClose,
  title,
  line,
  field,
  form,
  track,
}: EmailCodeProps) {
  const { step, says, wait } = emailCodeDrawn({ line, form });
  // The address's own error is its field's to say.
  useSays(step === "code" ? form.error : null);
  const waits = wait ? <Text {...ui("wait", { step })}>{wait}</Text> : null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      track={track}
      changed={form.changed}
      onStepBack={step === "address" ? undefined : form.useAnother}
      commit={{
        label: form.main.label,
        track: `${track}: main`,
        unmet: form.main.unmet,
        pending: form.pending,
        onPress: form.main.press,
      }}
    >
      <View {...ui("frame", { step })}>
        {says ? <Text {...ui("says", { step })}>{says}</Text> : null}
        {step === "address" ? (
          <>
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
            {waits}
          </>
        ) : (
          <>
            <View {...ui("boxes")}>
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
            {form.error ? <Text {...ui("wrong")}>{form.error}</Text> : null}
            {waits ?? (
              <Button
                variant="plain"
                size="small"
                label={WORDS.resend}
                pending={form.pending}
                onPress={form.resend}
              />
            )}
          </>
        )}
      </View>
    </Sheet>
  );
}
