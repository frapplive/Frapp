import { StyleSheet, Text, View } from "react-native";
import type { MeetingMinutes } from "@repo/hooks";
import { useMinutesDetailsForm } from "@repo/hooks/minutes-details";
import {
  MEETING_TYPE_OPTIONS,
  type MinutesTypeValue,
} from "@repo/hooks/minutes-menu";
import {
  MEETING_OTHER_LABEL_MAX_LENGTH,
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
  eventFields = true,
  onClose,
}: {
  meeting: MeetingMinutes;
  saveType?: (next: MinutesTypeValue) => Promise<boolean>;
  /** False on the event page, whose own Edit owns the name and time. */
  eventFields?: boolean;
  onClose: () => void;
}) {
  const details = useMinutesDetailsForm(meeting, {
    saveType,
    eventFields,
    tell: (line) => toast({ line }),
    onSaved: onClose,
  });
  const { draft, problem } = details;

  return (
    <Sheet
      open
      onClose={() => (details.saving ? undefined : onClose())}
      label={details.eventFields ? WORDS.title : WORDS.typeTitle}
    >
      <View style={styles.sheet}>
        <Text accessibilityRole="header" style={styles.title}>
          {details.eventFields ? WORDS.title : WORDS.typeTitle}
        </Text>
        <Text style={styles.label}>
          {!details.eventFields
            ? WORDS.typeOnly
            : details.canEditEvent
              ? WORDS.eventNote
              : WORDS.eventOnly}
        </Text>
        {details.canEditEvent ? (
          <View style={styles.field}>
            <Text style={styles.label}>{WORDS.name}</Text>
            <TextField
              value={draft.name}
              accessibilityLabel={WORDS.name}
              onChangeText={details.setName}
            />
          </View>
        ) : null}
        {details.timesShown ? (
          <View style={styles.values}>
            <DateField
              label={WORDS.when}
              value={draft.day}
              onChange={details.setDay}
            />
            <TimeField
              label={WORDS.starts}
              value={draft.start}
              onChange={details.setStart}
            />
            <Text style={styles.label}>–</Text>
            <TimeField
              label={WORDS.ends}
              value={draft.end || null}
              anchor={draft.start}
              onChange={details.setEnd}
            />
          </View>
        ) : null}
        <View style={styles.field}>
          <Text style={styles.label}>{WORDS.type}</Text>
          <Choice
            label={WORDS.type}
            value={draft.type.meeting_type}
            onChange={(meeting_type) => details.setType({ meeting_type })}
            options={MEETING_TYPE_OPTIONS}
          />
          {draft.type.meeting_type === "other" ? (
            <TextField
              value={draft.type.other_label}
              placeholder={WORDS.otherLabel}
              accessibilityLabel={WORDS.otherLabel}
              maxLength={MEETING_OTHER_LABEL_MAX_LENGTH}
              onChangeText={(other_label) => details.setType({ other_label })}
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
            onPress={() => void details.submit()}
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
