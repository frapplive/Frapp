import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { selectionHaptic } from "@/lib/haptics";
import {
  WHO_FINDER_WORDS,
  whoChoiceDetail,
  whoChoiceSymbol,
  whoChoicesMatching,
  type WhoChoice,
  type WhoSubmit,
} from "@repo/hooks/event-who-choices";
import { color, opacity, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { EmptyLine } from "../ui/states";
import { Symbol } from "../ui/symbol";

/** How tall the list stands before it scrolls, so the bubble stays small. */
const LIST_HEIGHT = space[16] * 4;

/**
 * The people and roles finder on the phone, web's `calendar/who-finder.tsx`:
 * a search over the chapter's tiers, roles and members, and one list where
 * each line is ticked or not. It opens right under the row or chip tapped,
 * in that control's bubble (`PickRow`, `ActionItemWhoChip`), never as a sheet over the
 * screen (Paul, 2026-12-14: "make the search like on screen below the row,
 * similar to how the time option looks"). What it lists is `useWhoChoices`,
 * which web reads too, with the same words. Each tick changes the form at
 * once; a tap outside puts it away.
 *
 * New event's Who puts Everyone first (`everyone`), since the row is where
 * the chapter is invited or left out on the phone.
 *
 * A line reads as web's does (2026-12-17, Paul: "adding photos or role
 * colors or name colors might add to the experience"): a person's photo or
 * initials, their name in their role's colour and their title; a set's
 * mark in its role's colour. The whole line is the press, with a check at
 * its end once picked, as iOS's own pick lists read.
 */
export function WhoFinder({
  label,
  choices,
  loading,
  picked,
  held,
  onToggle,
  peopleOnly = false,
  words,
  everyone,
  disabled = false,
  submit,
}: {
  /** What the list is: "People", "Who". */
  label: string;
  choices: readonly WhoChoice[];
  loading: boolean;
  /** Whether a line is on the form now. */
  picked: (choice: WhoChoice) => boolean;
  /** Lines that can't change: someone already on the task (#8303). */
  held?: (choice: WhoChoice) => boolean;
  onToggle: (choice: WhoChoice, on: boolean) => void;
  peopleOnly?: boolean;
  /**
   * The search's and the empty line's words, where the lines are more than
   * names and roles: a task's finder says "Find a name, role or tier".
   */
  words?: { search: string; none: string };
  /** A line above the search: "Everyone 47", "Everyone invited". */
  everyone?: { label: string; on: boolean; onToggle: (on: boolean) => void };
  /** Hold ticks while a save is in flight (draws lines as waiting). */
  disabled?: boolean;
  /**
   * Sends the picks together, at the foot ("Add 2"). Whoever opened the
   * bubble closes it once `onPress` has gone through.
   */
  submit?: WhoSubmit;
}) {
  const [query, setQuery] = useState("");
  const found = whoChoicesMatching(choices, query);
  const search =
    words?.search ??
    (peopleOnly ? WHO_FINDER_WORDS.searchPeople : WHO_FINDER_WORDS.search);
  const none =
    words?.none ??
    (peopleOnly ? WHO_FINDER_WORDS.nonePeople : WHO_FINDER_WORDS.none);
  return (
    <View style={styles.body}>
      <SearchField
        size="base"
        autoFocus
        label={search}
        placeholder={search}
        value={query}
        onChange={setQuery}
      />
      {everyone && !query.trim() ? (
        <WhoLine
          choice={{
            kind: "role",
            id: "everyone",
            name: everyone.label,
            mark: "chapter",
          }}
          on={everyone.on}
          disabled={disabled}
          onPress={everyone.onToggle}
        />
      ) : null}
      {loading && choices.length === 0 ? (
        <EmptyLine line={WHO_FINDER_WORDS.loading} />
      ) : found.length === 0 ? (
        <EmptyLine line={none} />
      ) : (
        <ScrollView
          accessibilityRole="list"
          accessibilityLabel={label}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          style={styles.scroll}
          contentContainerStyle={styles.list}
        >
          {found.map((choice, index) => (
            <View key={`${choice.kind}:${choice.id}`}>
              {/* A heading where the lines change kind: Roles and tiers, People. */}
              {choice.section &&
              choice.section !== found[index - 1]?.section ? (
                <Text
                  accessibilityRole="header"
                  style={[styles.heading, index > 0 && styles.headingAfter]}
                >
                  {choice.section}
                </Text>
              ) : null}
              <WhoLine
                choice={choice}
                on={picked(choice)}
                disabled={disabled}
                held={held?.(choice)}
                onPress={(on) => onToggle(choice, on)}
              />
            </View>
          ))}
        </ScrollView>
      )}
      {submit ? (
        <View style={styles.foot}>
          {submit.problem ? (
            <Text accessibilityRole="alert" style={styles.problem}>
              {submit.problem}
            </Text>
          ) : null}
          <Button
            variant="main"
            size="base"
            label={submit.label}
            track={submit.track}
            unmet={submit.unmet}
            pending={submit.pending}
            onPress={() => void submit.onPress()}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * One line: a face or a set's mark, the name and what it reaches or who
 * they are, and a check once picked. The whole line is the press.
 */
function WhoLine({
  choice,
  on,
  disabled = false,
  held = false,
  onPress,
}: {
  choice: WhoChoice;
  on: boolean;
  disabled?: boolean;
  /** Ticked for good: greyed, and a press does nothing. */
  held?: boolean;
  onPress: (on: boolean) => void;
}) {
  const look = choice.kind === "person" ? choice.look : undefined;
  const detail = whoChoiceDetail(choice);
  const fixed = disabled || held;
  return (
    <Pressable
      disabled={fixed}
      accessibilityRole="checkbox"
      accessibilityLabel={choice.name}
      accessibilityHint={detail ?? undefined}
      accessibilityState={
        fixed ? { checked: on, disabled: true } : { checked: on }
      }
      onPress={() => {
        if (fixed) return;
        selectionHaptic();
        onPress(!on);
      }}
      style={({ pressed }) => [
        styles.line,
        on && !held && styles.lineOn,
        fixed && styles.disabled,
        !fixed && pressed && styles.pressed,
      ]}
    >
      {choice.kind === "person" ? (
        <Face
          name={choice.name}
          src={look?.src ?? null}
          tint={look?.tint ?? null}
          size="base"
        />
      ) : (
        <Face
          name={choice.name}
          shape="thing"
          size="base"
          symbol={whoChoiceSymbol(choice)}
          // A role's own colour, as its chip and the `@` list wear it.
          symbolTint={choice.color ?? null}
        />
      )}
      <View style={styles.words}>
        <Text
          numberOfLines={1}
          style={[styles.name, look?.color ? { color: look.color } : null]}
        >
          {choice.name}
        </Text>
        {detail ? (
          <Text numberOfLines={1} style={styles.detail}>
            {detail}
          </Text>
        ) : null}
      </View>
      <View style={styles.check}>
        {on ? <Symbol name="check" size="small" /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[2], padding: space[1.5] },
  scroll: { maxHeight: LIST_HEIGHT },
  list: { gap: space[0.5] },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.touch,
    paddingHorizontal: space[2],
    borderRadius: radius.tile,
  },
  lineOn: { backgroundColor: color.fillActive },
  disabled: { opacity: opacity.disabled },
  pressed: { opacity: opacity.pressed },
  words: { flex: 1, minWidth: 0 },
  name: { ...text("body"), color: color.text },
  check: { width: size.icon, alignItems: "center" },
  heading: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[2],
    paddingBottom: space[1],
  },
  headingAfter: { paddingTop: space[2] },
  detail: { ...text("meta"), color: color.textMuted },
  foot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space[3],
  },
  problem: { ...text("meta"), color: color.bad, flex: 1 },
});
