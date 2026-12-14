import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { MeetingMinutes } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useMinutesDetails } from "@repo/hooks/minutes-details";
import {
  MINUTES_DETAILS_PROBLEM_WORDS,
  moveMinutesStart,
  setMinutesEnd,
  type MinutesDetailsDraft,
  type MinutesTypeValue,
} from "@repo/hooks/minutes-menu";
import {
  MEETING_OTHER_LABEL_MAX_LENGTH,
  MEETING_TYPE_LABELS,
  MEETING_TYPES,
  MINUTES_PAGE_EDITOR_COPY,
  MINUTES_READ_COPY,
  STANDARDS_MEETING_NOTE,
} from "@repo/validation";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { DateField, TimeField } from "../ui/date-field";
import { TextField } from "../ui/field";
import { Choice } from "../ui/segments";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";

const WORDS = MINUTES_READ_COPY.details;

/**
 * Edit details from the minutes' ⋯ on the phone (#7897 row 11), web's
 * `apps/web/frapp/minutes/minutes-details.tsx` as a sheet, in its order and
 * words: the meeting's name and time, which belong to its event, and its
 * kind. What it may change and what Save sends is `useMinutesDetails`
 * (`@repo/hooks/minutes-details`).
 */
export function MinutesDetailsSheet({
  meeting,
  saveType,
  onClose,
}: {
  meeting: MeetingMinutes;
  saveType?: (next: MinutesTypeValue) => Promise<boolean>;
  onClose: () => void;
}) {
  const details = useMinutesDetails(meeting, saveType);
  const [draft, setDraft] = useState<MinutesDetailsDraft>(details.stored);
  const [problem, setProblem] = useState<string | null>(null);
  const edit = (next: MinutesDetailsDraft) => {
    setProblem(null);
    setDraft(next);
  };
  const setType = (patch: Partial<MinutesTypeValue>) =>
    edit({ ...draft, type: { ...draft.type, ...patch } });

  const save = async () => {
    const result = await details.save(draft);
    if (result.ok) {
      toast({ line: WORDS.saved });
      onClose();
    } else if ("problem" in result) {
      setProblem(MINUTES_DETAILS_PROBLEM_WORDS[result.problem]);
    } else {
      setProblem(`${WORDS.saveFailed}. ${errorCopy(result.error)}`);
    }
  };

  return (
    <Sheet
      open
      onClose={() => (details.saving ? undefined : onClose())}
      label={WORDS.title}
    >
      <View style={styles.sheet}>
        <Text accessibilityRole="header" style={styles.title}>
          {WORDS.title}
        </Text>
        <Text style={styles.label}>
          {details.canEditEvent ? WORDS.eventNote : WORDS.eventOnly}
        </Text>
        {details.canEditEvent ? (
          <View style={styles.field}>
            <Text style={styles.label}>{WORDS.name}</Text>
            <TextField
              value={draft.name}
              accessibilityLabel={WORDS.name}
              onChangeText={(name) => edit({ ...draft, name })}
            />
          </View>
        ) : null}
        {details.timesShown ? (
          <View style={styles.values}>
            <DateField
              label={WORDS.when}
              value={draft.day}
              onChange={(day) => edit(moveMinutesStart(draft, { day }))}
            />
            <TimeField
              label={WORDS.starts}
              value={draft.start}
              onChange={(start) => edit(moveMinutesStart(draft, { start }))}
            />
            <Text style={styles.label}>–</Text>
            <TimeField
              label={WORDS.ends}
              value={draft.end || null}
              anchor={draft.start}
              onChange={(end) => edit(setMinutesEnd(draft, end))}
            />
          </View>
        ) : null}
        <View style={styles.field}>
          <Text style={styles.label}>{WORDS.type}</Text>
          <Choice
            label={WORDS.type}
            value={draft.type.meeting_type}
            onChange={(meeting_type) => setType({ meeting_type })}
            options={MEETING_TYPES.map((value) => ({
              value,
              label: MEETING_TYPE_LABELS[value],
            }))}
          />
          {draft.type.meeting_type === "other" ? (
            <TextField
              value={draft.type.other_label}
              placeholder={WORDS.otherLabel}
              accessibilityLabel={WORDS.otherLabel}
              maxLength={MEETING_OTHER_LABEL_MAX_LENGTH}
              onChangeText={(other_label) => setType({ other_label })}
            />
          ) : null}
          <Text style={styles.label}>{STANDARDS_MEETING_NOTE}</Text>
        </View>
        {problem ? (
          <Text accessibilityLiveRegion="polite" style={styles.problem}>
            {problem}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button
            variant="quiet"
            label={MINUTES_PAGE_EDITOR_COPY.cancel}
            onPress={() => (details.saving ? undefined : onClose())}
          />
          <Button
            variant="main"
            label={WORDS.save}
            pending={details.saving}
            onPress={() => void save()}
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  title: { ...text("title"), color: color.text },
  field: { gap: space[2] },
  label: { ...text("meta"), color: color.textMuted },
  values: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  problem: { ...text("meta"), color: color.bad },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space[2],
  },
});
