import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  codePointLength,
  CUSTOM_STATUS_MAX,
  dndChoices,
  initialLineDuration,
  LINE_DURATIONS,
  lineProblem,
  lineWrite,
  type LineDuration,
} from "@repo/hooks/member-status";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { failureLine } from "@repo/hooks/error-copy";
import { color, space, text } from "@repo/theme/phone";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "@repo/ui/phone/failure-toast";
import { Field, TextField } from "@repo/ui/phone/field";
import { Picker } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Sheet } from "@repo/ui/phone/sheet";
import { useOwnStatus } from "./own-status";
import { StatusChoices } from "./status-choices";

/** "Don't clear" is `null`, which a picker value can't be. */
const NEVER = "never";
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
  const current = own.own?.line ?? null;
  const [line, setLine] = useState(current ?? "");
  const [clearAfter, setClearAfter] = useState<string>(
    () => initialLineDuration(own.own) ?? NEVER,
  );
  // Done writes the pick only once it is touched, as on web: an unchanged
  // Done just closes, and a changed Clear after alone is written.
  const [touchedClearAfter, setTouchedClearAfter] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const problem = lineProblem(line, CUSTOM_STATUS_MAX);
  const trimmed = line.trim();
  const changed = trimmed !== (current ?? "").trim() || touchedClearAfter;

  const done = () => {
    if (problem) return;
    const next = lineWrite({
      current,
      typed: line,
      touchedClearAfter,
      clearAfter: (clearAfter === NEVER ? null : clearAfter) as LineDuration,
      now: new Date(),
    });
    if (!next) {
      onClose();
      return;
    }
    setSaving(true);
    setFailure(null);
    // A failure stays open on what was typed, so nothing is lost.
    own.setLine(next.line, next.endsAt).then(onClose, (error: unknown) => {
      setSaving(false);
      setFailure(actionFailure(error, failureLine(error, WORDS.statusFailed)));
    });
  };
  useFailureToast(failure, { track: "status-sheet: not saved", retry: done });

  return (
    <Sheet
      open
      onClose={onClose}
      title={WORDS.status}
      changed={changed}
      commit={{
        label: WORDS.done,
        pending: saving,
        unmet: problem,
        onPress: done,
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
          <Field label={WORDS.customStatus} error={problem}>
            <TextField
              value={line}
              placeholder={WORDS.customStatusPlaceholder}
              autoComplete="off"
              onChangeText={setLine}
            />
          </Field>
          <View style={styles.foot}>
            <Text style={styles.count}>
              {codePointLength(trimmed)}/{CUSTOM_STATUS_MAX}
            </Text>
            <Text style={styles.label}>{WORDS.clearAfter}</Text>
            <Picker
              size="small"
              label={WORDS.clearAfter}
              value={clearAfter}
              options={LINE_DURATIONS.map(({ duration, label }) => ({
                value: duration ?? NEVER,
                label,
              }))}
              onChange={(next) => {
                setClearAfter(next);
                setTouchedClearAfter(true);
              }}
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
