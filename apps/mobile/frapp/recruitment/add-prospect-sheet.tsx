import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  RUSH_ADD_PROSPECT,
  RUSH_PROSPECT_NAME_MAX,
  rushAddProspectProblem,
  useAddRushProspect,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { RUSH_ADD_FAILED } from "@repo/hooks/rush-work";
import { useFieldFailure } from "@repo/hooks/use-failure-line";
import { space } from "@repo/theme/phone";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Field, TextField } from "@repo/ui/phone/field";
import { Sheet } from "@repo/ui/phone/sheet";

/**
 * New prospect on the phone, web's `AddProspectDialog` in a sheet: one
 * name, with the same words. A name the chapter already has (409) is said
 * under the field, so the member can change it without starting over, and
 * closing keeps what was typed for the next open. The
 * paid-write hold greys the header's button that opens this, as on web.
 */
export function AddProspectSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const add = useAddRushProspect();
  const [name, setName] = useState("");
  const { error: problem, failure, say, clear } = useFieldFailure();
  const trimmed = name.trim();

  async function submit() {
    if (!trimmed || add.isPending) return;
    clear();
    try {
      await add.mutateAsync(trimmed);
      setName("");
      onClose();
    } catch (error) {
      say(
        error,
        rushAddProspectProblem(error, trimmed) ??
          errorCopy(error, RUSH_ADD_FAILED),
        RUSH_ADD_FAILED,
      );
    }
  }

  useFailureToast(failure, {
    track: "add-prospect-sheet: add failed",
    retry: () => void submit(),
  });

  return (
    <Sheet
      open={open}
      onClose={() => {
        if (add.isPending) return;
        clear();
        onClose();
      }}
      title={RUSH_ADD_PROSPECT.title}
      // What was typed stays for the next open, so closing loses nothing.
      changed={false}
      commit={{
        label: RUSH_ADD_PROSPECT.commit,
        pending: add.isPending,
        unmet: trimmed ? null : RUSH_ADD_PROSPECT.missing,
        onPress: () => void submit(),
      }}
    >
      <View style={styles.body}>
        <Field label={RUSH_ADD_PROSPECT.field} error={problem}>
          <TextField
            value={name}
            autoFocus
            maxLength={RUSH_PROSPECT_NAME_MAX}
            autoComplete="off"
            autoCorrect={false}
            autoCapitalize="words"
            submitBehavior="submit"
            onSubmitEditing={() => void submit()}
            onChangeText={(next) => {
              setName(next);
              clear();
            }}
          />
        </Field>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3] },
});
