import type { ReactNode } from "react";
import { StyleSheet, Text } from "react-native";
import { roleChipsFor } from "@repo/hooks/mention-chips";
import { foldMentionName, type PickedMentionSpan } from "@repo/validation";
import { font } from "@repo/theme/phone";
import { useAccent } from "@repo/ui/phone/around";
import type { ComposerMentions } from "@repo/hooks/composer-mentions";

/**
 * A field's words with each picked `@` in them drawn as the chip its
 * message will draw (`Mention` in message-body.tsx): semibold, in the role's
 * colour where it paints one, else the chapter's. The composer's field and a
 * scheduled message's edit take it (Paul, 2026-12-19).
 *
 * React Native takes a field's words from its runs or from `value`, and
 * refuses both, so this answers one or the other: the runs while a chip
 * stands in the words, `value` otherwise. Spread it on the field.
 */
export function useFieldChips(
  words: string,
  chips: readonly PickedMentionSpan[],
  mentions: ComposerMentions | null | undefined,
): { value: string } | { children: ReactNode } {
  const accent = useAccent();
  if (chips.length === 0) return { value: words };
  // A role's colour by the rule its message's chip follows (`roleChipsFor`).
  const roleChips = roleChipsFor(
    chips.flatMap((chip) =>
      chip.pick === "role"
        ? [{ kind: "role" as const, id: chip.id, label: chip.token }]
        : [],
    ),
    mentions?.roles ?? [],
  );
  const tint = (chip: PickedMentionSpan) =>
    (chip.pick === "role"
      ? roleChips.get(foldMentionName(chip.token))?.color
      : null) ?? accent.text;
  const runs: ReactNode[] = [];
  let at = 0;
  for (const chip of chips) {
    if (chip.start > at) {
      runs.push(<Text key={`w${at}`}>{words.slice(at, chip.start)}</Text>);
    }
    runs.push(
      <Text
        key={`m${chip.start}`}
        testID="composer-chip"
        style={[styles.chip, { color: tint(chip) }]}
      >
        {words.slice(chip.start, chip.end)}
      </Text>,
    );
    at = chip.end;
  }
  if (at < words.length) {
    runs.push(<Text key={`w${at}`}>{words.slice(at)}</Text>);
  }
  return { children: runs };
}

const styles = StyleSheet.create({
  chip: { fontFamily: font.semibold },
});
