import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  REPEAT_PANEL_WORDS,
  repeatDayChips,
  repeatEndChoices,
  repeatMonthly,
  repeatPanel,
  repeatPanelCaption,
  repeatPanelSummary,
  repeatUnitChoices,
  type RepeatOwner,
} from "@repo/chat-core/repeat-panel";
import type { RepeatDraft, RepeatEditSeries } from "@repo/validation";
import { color, size, space, text } from "../theme";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { TextField } from "../ui/field";
import { Picker } from "../ui/picker";
import { LinkButton } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { Sheet } from "../ui/sheet";
import { ValueRow } from "./form-rows";

/**
 * Repeats on the phone (R15Calendar, "Repeats, opened"): the row says how
 * it repeats ("Does not repeat", "Every week on Sunday") and opens the
 * repeats panel as a sheet: Every N week or month, the days written out,
 * and how it ends. Web's `calendar/repeat-picker.tsx` opens the same panel
 * under its pill; what each press does is `@repo/chat-core/repeat-panel`,
 * so the two can't drift. Each change is the form's at once; Done closes.
 */
export function RepeatSheet({
  owner,
  draft,
  start,
  series,
  onChange,
  label,
}: {
  owner: RepeatOwner;
  draft: RepeatDraft;
  /** The first event or the task's due, for the weekday and day of month. */
  start: Date;
  /** On an edit, the series a change applies to. */
  series?: RepeatEditSeries;
  onChange: (draft: RepeatDraft) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const repeats = draft.preset !== "NONE";
  return (
    <>
      <ValueRow
        title={label}
        value={repeatPanelSummary(owner, draft, start, series)}
        accent={repeats}
        onOpen={() => setOpen(true)}
      />
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <RepeatPanel
          owner={owner}
          draft={draft}
          start={start}
          series={series}
          onChange={onChange}
          onStop={() => {
            onChange(repeatPanel.unit(draft, "NONE"));
            setOpen(false);
          }}
        />
      </Sheet>
    </>
  );
}

/** The panel inside the sheet, in web's order. */
export function RepeatPanel({
  owner,
  draft,
  start,
  series,
  onChange,
  onStop,
}: {
  owner: RepeatOwner;
  draft: RepeatDraft;
  start: Date;
  series?: RepeatEditSeries;
  onChange: (draft: RepeatDraft) => void;
  onStop: () => void;
}) {
  const repeats = draft.preset !== "NONE";
  const caption = repeats
    ? repeatPanelCaption(owner, draft, start, series)
    : null;
  const monthly =
    draft.preset === "MONTHLY" ? repeatMonthly(draft, start) : null;
  return (
    <View style={styles.panel}>
      <View style={styles.line}>
        {repeats ? (
          <>
            <Text style={styles.words}>{REPEAT_PANEL_WORDS.every}</Text>
            <View style={styles.small}>
              <TextField
                size="base"
                keyboardType="number-pad"
                accessibilityLabel={REPEAT_PANEL_WORDS.everyLabel}
                value={draft.intervalInput}
                maxLength={3}
                onChangeText={(value) =>
                  onChange(repeatPanel.interval(draft, value))
                }
              />
            </View>
          </>
        ) : null}
        <Picker
          size="chip"
          label={REPEAT_PANEL_WORDS.unit}
          value={draft.preset}
          options={repeatUnitChoices(draft.intervalInput)}
          onChange={(preset) => onChange(repeatPanel.unit(draft, preset))}
        />
      </View>
      {draft.preset === "WEEKLY" ? (
        <View
          accessibilityRole="list"
          accessibilityLabel={REPEAT_PANEL_WORDS.on}
          style={styles.chips}
        >
          {repeatDayChips(draft, start).map((chip) => (
            <Chip
              key={chip.day}
              label={chip.label}
              pressed={chip.on}
              onPress={() => onChange(repeatPanel.day(draft, chip.day, start))}
            />
          ))}
        </View>
      ) : null}
      {monthly && monthly.choices.length > 1 ? (
        <Choice
          label={REPEAT_PANEL_WORDS.on}
          value={monthly.picked}
          options={monthly.choices.map((choice) => ({
            value: choice.by,
            label: choice.label,
          }))}
          onChange={(by) => onChange(repeatPanel.monthly(draft, by))}
        />
      ) : null}
      {repeats ? (
        <View style={styles.line}>
          <Text style={styles.words}>{REPEAT_PANEL_WORDS.ends}</Text>
          <Picker
            size="chip"
            label={REPEAT_PANEL_WORDS.ends}
            value={draft.endKind}
            options={repeatEndChoices(owner)}
            onChange={(endKind) =>
              onChange(repeatPanel.end(draft, endKind, start))
            }
          />
          {draft.endKind === "until" ? (
            <DateField
              size="chip"
              label={REPEAT_PANEL_WORDS.endsOn}
              value={draft.until || null}
              onChange={(until) => onChange(repeatPanel.until(draft, until))}
            />
          ) : null}
          {draft.endKind === "count" ? (
            <>
              <View style={styles.small}>
                <TextField
                  size="base"
                  keyboardType="number-pad"
                  accessibilityLabel={REPEAT_PANEL_WORDS.endsAfter}
                  value={draft.countInput}
                  maxLength={3}
                  onChangeText={(value) =>
                    onChange(repeatPanel.count(draft, value))
                  }
                />
              </View>
              <Text style={styles.words}>
                {REPEAT_PANEL_WORDS.times(owner)}
              </Text>
            </>
          ) : null}
        </View>
      ) : null}
      {caption ? (
        <Text
          accessibilityRole={caption.problem ? "alert" : undefined}
          style={[styles.caption, caption.problem && styles.captionProblem]}
        >
          {caption.text}
        </Text>
      ) : null}
      {repeats ? (
        <View style={styles.stop}>
          <LinkButton label={REPEAT_PANEL_WORDS.stop} onPress={onStop} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  words: { ...text("label"), color: color.textMuted },
  small: { width: space[16] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  caption: { ...text("meta"), color: color.textMuted },
  captionProblem: { color: color.bad },
  stop: { alignSelf: "flex-start" },
});
