import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  RUSH_ADD_PROSPECT,
  RUSH_PROSPECT_NAME_MAX,
  rushAddProspectProblem,
  useAddRushProspect,
} from "@repo/hooks";
import { describeLoadFailure } from "@repo/hooks/error-copy";
import { size, space } from "../theme";
import { Button } from "../ui/button";
import { Field, TextField } from "../ui/field";
import { Sheet } from "../ui/sheet";

/**
 * New prospect on the phone, web's `AddProspectDialog` in a sheet: one
 * name, with the same words. A name the chapter already has (409) is said
 * under the field, so the member can change it without starting over, and
 * closing keeps what was typed for the next open (rulebook § 4). The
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
  const [problem, setProblem] = useState<string | null>(null);
  const trimmed = name.trim();

  async function submit() {
    if (!trimmed || add.isPending) return;
    setProblem(null);
    try {
      await add.mutateAsync(trimmed);
      setName("");
      onClose();
    } catch (error) {
      setProblem(
        rushAddProspectProblem(error, trimmed) ?? describeLoadFailure(error),
      );
    }
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        if (add.isPending) return;
        setProblem(null);
        onClose();
      }}
      title={RUSH_ADD_PROSPECT.title}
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
              if (problem) setProblem(null);
            }}
          />
        </Field>
        <View style={styles.commit}>
          <Button
            variant="main"
            size="base"
            label={RUSH_ADD_PROSPECT.commit}
            pending={add.isPending}
            unmet={trimmed ? null : RUSH_ADD_PROSPECT.missing}
            onPress={() => void submit()}
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  commit: { flexDirection: "row", justifyContent: "flex-end" },
});
