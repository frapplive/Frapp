import { useEffect, useRef, useState } from "react";
import { StyleSheet, type TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { extractInviteToken, JOIN_WORDS } from "@repo/validation";
import { space } from "../../theme";
import { Button } from "../../ui/button";
import { Field, TextField } from "../../ui/field";
import { joinFlowPath } from "./join-paths";

/**
 * Paste a link: another invite opened right here (web's
 * `other-link-form.tsx`). It only opens the link, so it works signed out
 * too; the invite does the rest. A raw token or a whole join link both work
 * (`extractInviteToken`). Each new `focusRequest` puts the cursor back in
 * the field, for a page whose other rows lead here while it's already open.
 * `onOpened` hears that a link that works as one was sent, as it opens, and
 * never the link.
 */
export function OtherLinkForm({
  autoFocus = false,
  focusRequest = 0,
  onOpened,
}: {
  autoFocus?: boolean;
  focusRequest?: number;
  onOpened?: () => void;
}) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const field = useRef<TextInput>(null);
  useEffect(() => {
    if (focusRequest > 0) field.current?.focus();
  }, [focusRequest]);
  const open = () => {
    const token = extractInviteToken(value);
    if (!token) {
      setError(JOIN_WORDS.pasteWrong);
      return;
    }
    onOpened?.();
    router.replace(joinFlowPath(token));
  };
  return (
    <View style={styles.form}>
      <Field label={JOIN_WORDS.pasteLabel} error={error}>
        <TextField
          ref={field}
          value={value}
          autoFocus={autoFocus}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={JOIN_WORDS.pastePlaceholder}
          returnKeyType="go"
          onChangeText={(next) => {
            setValue(next);
            setError(null);
          }}
          onSubmitEditing={open}
        />
      </Field>
      <Button wide variant="main" label={JOIN_WORDS.pasteOpen} onPress={open} />
    </View>
  );
}

const styles = StyleSheet.create({ form: { gap: space[3] } });
