import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import {
  WHO_FINDER_WORDS,
  whoChoicesMatching,
  type WhoChoice,
} from "@repo/hooks/event-who-choices";
import { color, size, space, text } from "../theme";
import { Checkbox } from "../ui/checkbox";
import { SearchField } from "../ui/field";
import { Sheet } from "../ui/sheet";
import { EmptyLine } from "../ui/states";

/**
 * The people and roles finder on the phone (R15Calendar, "Finding a name"),
 * web's `calendar/who-finder.tsx` as a sheet: a search over the chapter's
 * tiers, roles and members, one list where each line is ticked or not, and
 * Done. What it lists is `useWhoChoices` (`@repo/hooks/event-who-choices`),
 * which web's popover reads too, with the same words. Each tick changes the
 * form at once; Done only closes it.
 *
 * New event's Who puts Everyone first (`everyone`), since the row is where
 * the chapter is invited or left out on the phone, where web draws it as a
 * chip and a link beside the finder.
 */
export function WhoSheet({
  open,
  onClose,
  label,
  choices,
  loading,
  picked,
  onToggle,
  peopleOnly = false,
  everyone,
}: {
  open: boolean;
  onClose: () => void;
  /** The sheet's title: "Add people or roles", "People". */
  label: string;
  choices: readonly WhoChoice[];
  loading: boolean;
  /** Whether a line is on the form now. */
  picked: (choice: WhoChoice) => boolean;
  onToggle: (choice: WhoChoice, on: boolean) => void;
  peopleOnly?: boolean;
  /** The chapter as a whole, above the search: "Everyone 47". */
  everyone?: { label: string; on: boolean; onToggle: (on: boolean) => void };
}) {
  const [query, setQuery] = useState("");
  const found = whoChoicesMatching(choices, query);
  const close = () => {
    setQuery("");
    onClose();
  };
  const search = peopleOnly
    ? WHO_FINDER_WORDS.searchPeople
    : WHO_FINDER_WORDS.search;
  return (
    <Sheet
      scrolls={false}
      open={open}
      onClose={close}
      title={label}
      height="tall"
    >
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
          <EmptyLine
            line={
              peopleOnly ? WHO_FINDER_WORDS.nonePeople : WHO_FINDER_WORDS.none
            }
          />
        ) : (
          <ScrollView
            accessibilityRole="list"
            accessibilityLabel={label}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.list}
          >
            {found.map((choice) => (
              <View key={`${choice.kind}:${choice.id}`}>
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
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    gap: space[3],
    paddingHorizontal: size.screenInset,
  },
  list: { gap: space[1], paddingBottom: space[4] },
  detail: {
    ...text("meta"),
    color: color.textMuted,
    paddingLeft: space[8],
  },
});
