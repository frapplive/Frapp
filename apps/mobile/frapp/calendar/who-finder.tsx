import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import {
  WHO_FINDER_WORDS,
  whoChoicesMatching,
  type WhoChoice,
} from "@repo/hooks/event-who-choices";
import { color, space, text } from "../theme";
import { Checkbox } from "../ui/checkbox";
import { SearchField } from "../ui/field";
import { EmptyLine } from "../ui/states";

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
 */
export function WhoFinder({
  label,
  choices,
  loading,
  picked,
  onToggle,
  peopleOnly = false,
  words,
  everyone,
}: {
  /** What the list is: "People", "Who". */
  label: string;
  choices: readonly WhoChoice[];
  loading: boolean;
  /** Whether a line is on the form now. */
  picked: (choice: WhoChoice) => boolean;
  onToggle: (choice: WhoChoice, on: boolean) => void;
  peopleOnly?: boolean;
  /**
   * The search's and the empty line's words, where the lines are more than
   * names and roles: a task's finder says "Find a name, role or tier".
   */
  words?: { search: string; none: string };
  /** A line above the search: "Everyone 47", "Everyone invited". */
  everyone?: { label: string; on: boolean; onToggle: (on: boolean) => void };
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
        <Checkbox checked={everyone.on} onCheckedChange={everyone.onToggle}>
          {everyone.label}
        </Checkbox>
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
              <Checkbox
                checked={picked(choice)}
                onCheckedChange={(on) => onToggle(choice, on)}
              >
                {choice.name}
              </Checkbox>
              {choice.kind === "role" && choice.detail ? (
                <Text style={styles.detail}>{choice.detail}</Text>
              ) : null}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[2], padding: space[1.5] },
  scroll: { maxHeight: LIST_HEIGHT },
  list: { gap: space[1] },
  heading: {
    ...text("meta"),
    color: color.textMuted,
    paddingBottom: space[1],
  },
  headingAfter: { paddingTop: space[2] },
  detail: {
    ...text("meta"),
    color: color.textMuted,
    paddingLeft: space[8],
  },
});
