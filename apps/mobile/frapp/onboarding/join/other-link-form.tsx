import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import type { RecordStartStep } from "@repo/hooks";
import { extractInviteToken, JOIN_WORDS } from "@repo/validation";
import { space } from "../../theme";
import { Button } from "../../ui/button";
import { Field, TextField } from "../../ui/field";
import { joinFlowPath } from "./join-paths";

/**
 * Paste a link: another invite opened right here (web's
 * `other-link-form.tsx`). It only opens the link, so it works signed out
 * too; the invite does the rest. A raw token or a whole join link both work
 * (`extractInviteToken`).
 *
 * With `record` it is a way in on the start funnel (#8874), which hears that
 * a link was opened, or refused as not an invite, and never the link.
 */
export function OtherLinkForm({
  autoFocus = false,
  record,
  hasChapter,
}: {
  autoFocus?: boolean;
  record?: RecordStartStep;
  hasChapter?: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const open = () => {
    const token = extractInviteToken(value);
    if (!token) {
      setError(JOIN_WORDS.pasteWrong);
      record?.({
        step: "choose-way-in",
        outcome: "failed",
        reason: "wrong_link",
        has_chapter: hasChapter,
      });
      return;
    }
    record?.({
      step: "choose-way-in",
      outcome: "finished",
      way: "paste-link",
      has_chapter: hasChapter,
    });
    router.replace(joinFlowPath(token));
  };
  return (
    <View style={styles.form}>
      <Field label={JOIN_WORDS.pasteLabel} error={error}>
        <TextField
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
