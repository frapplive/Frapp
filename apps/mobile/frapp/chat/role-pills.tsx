import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  CHANNEL_EDIT_WORDS,
  channelAccessChoices,
  withAccessEntry,
  withoutAccessEntry,
  type ChannelAccessPill,
} from "@repo/hooks";
import {
  CHANNEL_ACCESS_MODE_LABELS,
  type ChannelAccessOption,
  type ChannelAccessQuestion,
} from "@repo/hooks/channel-access";
import { roleColorOrNull } from "@repo/validation";
import { color, space, text } from "../theme";
import { IconButton } from "../ui/button";
import { Chip } from "../ui/chip";
import { PickerList, type PickerOption } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { ColorDot } from "../settings/roles-parts";

/** The picker's first row while a list is protected: open it to everyone. */
const EVERYONE = "everyone";

/**
 * Who can see a channel, or post in it, as pills in each role's own colour,
 * on the phone (#7833), as web's `RolePills`: everyone reads them; whoever
 * may manage channels gets an X on each and a + after them, which opens a
 * sheet of every tier, role and pledge class the list doesn't hold, with a
 * search line past eight (a long list is a sheet on the phone, rulebook
 * § 9).
 *
 * The last pill has no X: the API refuses an empty list, so "Open to
 * everyone", the sheet's first row, is how a channel opens up again.
 */
export function RolePills({
  question,
  pills,
  options,
  everyone,
  onChange,
  disabled = false,
}: {
  question: ChannelAccessQuestion;
  pills: readonly ChannelAccessPill[];
  /** What the + offers; unused without `onChange`. */
  options: readonly ChannelAccessOption[];
  /** The list is `null`: everyone (who can see it). */
  everyone: boolean;
  /** Changes the list, `null` for everyone. Without it the pills only read. */
  onChange?: (list: string[] | null) => void;
  disabled?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const list = everyone ? null : pills.map((pill) => pill.entry);
  const choices: PickerOption<string>[] = [
    ...(list !== null
      ? [
          {
            value: EVERYONE,
            label: CHANNEL_EDIT_WORDS.openToEveryone[question],
            lead: <Symbol name="people" size="small" tint={color.textMuted} />,
          },
        ]
      : []),
    ...channelAccessChoices(list, options).map((option) => ({
      value: option.entry,
      label: option.name,
      lead: <ColorDot hex={option.color} />,
    })),
  ];
  return (
    <View style={styles.pills}>
      {everyone ? (
        <Text style={styles.everyone}>
          {CHANNEL_ACCESS_MODE_LABELS[question].everyone}
        </Text>
      ) : (
        pills.map((pill) => (
          <Chip
            key={pill.entry}
            label={pill.name}
            tint={roleColorOrNull(pill.color)}
            lead={<ColorDot hex={pill.color} />}
            onRemove={
              onChange && pills.length > 1 && !disabled
                ? () => onChange(withoutAccessEntry(list ?? [], pill.entry))
                : undefined
            }
            removeLabel={CHANNEL_EDIT_WORDS.remove(pill.name)}
          />
        ))
      )}
      {onChange ? (
        <>
          <IconButton
            track="role-pills: add to"
            symbol="plus"
            size="base"
            label={CHANNEL_EDIT_WORDS.addTo(question)}
            held={adding}
            onPress={() => {
              if (!disabled) setAdding(true);
            }}
          />
          <Sheet
            track="role-pills: add to"
            scrolls={false}
            edge="flush"
            open={adding}
            onClose={() => setAdding(false)}
            title={CHANNEL_EDIT_WORDS.addTo(question)}
          >
            <PickerList<string>
              value={null}
              options={choices}
              onPick={(entry) => {
                setAdding(false);
                onChange(
                  entry === EVERYONE ? null : withAccessEntry(list, entry),
                );
              }}
            />
          </Sheet>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pills: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[1.5],
  },
  everyone: { ...text("label"), color: color.text },
});
