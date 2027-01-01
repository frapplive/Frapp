import { StyleSheet, Text, View } from "react-native";
import { dndChoices } from "@repo/hooks/member-status";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import {
  CLEAR_AFTER_CHOICES,
  NEVER,
  useCustomStatusForm,
} from "@repo/hooks/use-custom-status-form";
import { color, space, text } from "@repo/theme/phone";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Field, TextField } from "@repo/ui/phone/field";
import { Picker } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Sheet } from "@repo/ui/phone/sheet";
import { errorToast } from "@repo/ui/phone/toast";
import { useOwnStatus } from "./own-status";
import { StatusChoices } from "./status-choices";

/** When Do Not Disturb ends already, which is one of its choices. */
const UNTIL = "until";

/**
 * Setting your status on the phone (R9bPhones, "Setting your status"):
 * pressing the status under your name opens the four to pick from
 * (`StatusChoices`) and your own line, with when it clears, as web's status
 * menu and its custom status dialog hold them
 * (`frapp/profile/status-dialog.tsx`). A choice takes at once; the line saves
 * on Done, the sheet's commit, and a blank one clears it. With Do Not Disturb
 * on, How long picks its length (R15Profile), as web's submenu lists them
 * (`ownStatusEntries`).
 */
export function StatusSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  // The form's state starts afresh on each open.
  return open ? <StatusBody onClose={onClose} /> : null;
}

function StatusBody({ onClose }: { onClose: () => void }) {
  const own = useOwnStatus();
  const form = useCustomStatusForm({ own, onClose, errorToast });
  useFailureToast(form.failure, {
    track: "custom status: not saved",
    retry: form.retry,
  });

  return (
    <Sheet
      open
      onClose={onClose}
      title={WORDS.status}
      changed={form.changed}
      busy={form.pending}
      commit={{
        label: WORDS.done,
        pending: form.pending,
        unmet: form.problem,
        onPress: form.save,
      }}
    >
      <View style={styles.body}>
        <StatusChoices
          label={WORDS.status}
          value={own.status}
          onPick={(next) => own.setStatus(next)}
        />
        {own.status === "dnd" ? (
          <Group>
            <Row
              size="compact"
              title={WORDS.howLong}
              trailing={
                <Picker
                  size="small"
                  label={WORDS.howLong}
                  value={own.statusUntil ? UNTIL : NEVER}
                  options={[
                    ...(own.statusUntil
                      ? [{ value: UNTIL, label: own.statusUntil }]
                      : []),
                    ...dndChoices(new Date()).map((choice) => ({
                      value: choice.duration ?? NEVER,
                      label: choice.label,
                      detail: choice.detail ?? undefined,
                    })),
                  ]}
                  onChange={(picked) => {
                    const choice = dndChoices(new Date()).find(
                      (each) => (each.duration ?? NEVER) === picked,
                    );
                    if (choice) own.setStatus("dnd", choice.endsAt());
                  }}
                />
              }
            />
          </Group>
        ) : null}
        <View style={styles.line}>
          <Field label={WORDS.customStatus} error={form.problem}>
            <TextField
              value={form.text}
              placeholder={WORDS.customStatusPlaceholder}
              autoComplete="off"
              onChangeText={form.setText}
            />
          </Field>
          <View style={styles.foot}>
            <Text style={styles.count}>{form.count}</Text>
            <Text style={styles.label}>{WORDS.clearAfter}</Text>
            <Picker
              size="small"
              label={WORDS.clearAfter}
              value={form.clearAfter}
              options={CLEAR_AFTER_CHOICES}
              onChange={form.setClearAfter}
            />
          </View>
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4], paddingBottom: space[2] },
  line: { gap: space[2] },
  foot: { flexDirection: "row", alignItems: "center", gap: space[2] },
  count: { flex: 1, ...text("meta"), color: color.textFaint },
  label: { ...text("meta"), color: color.textMuted },
});
