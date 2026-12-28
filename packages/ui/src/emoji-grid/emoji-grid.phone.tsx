import { SKIN_TONES, withSkinTone } from "@repo/chat-core/emoji-skin";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Emoji } from "../emoji/emoji.phone";
import { IconButton } from "../icon-button/icon-button.phone";
import { phoneLook } from "../look/phone";
import { emojiGridLook } from "./emoji-grid.look";
import {
  EMOJI_NAME_HEIGHT,
  type EmojiLineProps,
  type EmojiSectionsProps,
  HAND,
  sectionSymbol,
  type SkinToneButtonProps,
  type SkinTonesProps,
} from "./emoji-grid.model";

export { EMOJI_LINE_ON_PHONE, EMOJI_NAME_HEIGHT } from "./emoji-grid.model";

const look = phoneLook(emojiGridLook);
type Picks = Parameters<typeof look>[1];
const ui = (part: Parameters<typeof look>[0], picks?: Picks) =>
  look(part, { ...picks, by: "touch" });

const Drawn = ({ emoji }: { emoji: string }) => (
  <Text {...ui("emoji")}>
    <Emoji emoji={emoji} role="title" />
  </Text>
);

/** A section's name, which stays over the list while its lines scroll. */
export function EmojiSectionName({ children }: { children: string }) {
  const { testID, style } = ui("name");
  return (
    <Text
      testID={testID}
      accessibilityRole="header"
      style={[style, styles.name]}
      numberOfLines={1}
    >
      {children}
    </Text>
  );
}

/** One line of the grid. */
export function EmojiLine({ emojis, columns, nameOf, onPick }: EmojiLineProps) {
  const cell = ui("cell");
  return (
    <View {...ui("line")}>
      {emojis.map((emoji) => (
        <Pressable
          key={emoji}
          testID={cell.testID}
          accessibilityRole="button"
          accessibilityLabel={nameOf(emoji)}
          onPress={() => onPick(emoji)}
          style={({ pressed }) =>
            ui("cell", { press: pressed ? "fill" : undefined }).style
          }
        >
          <Drawn emoji={emoji} />
        </Pressable>
      ))}
      {Array.from({ length: columns - emojis.length }, (_, index) => (
        <View key={index} {...ui("gap")} />
      ))}
    </View>
  );
}

/** Opens the tones, wearing the one that is theirs. */
export const SkinToneButton = ({
  tone,
  open,
  onPress,
}: SkinToneButtonProps) => (
  <IconButton
    label={CHAT_PICKER_WORDS.skinToneNamed(CHAT_PICKER_WORDS.skinTones[tone])}
    track="emoji-picker: skin tone"
    surface="filled"
    held={open}
    onPress={onPress}
  >
    <Drawn emoji={withSkinTone(HAND, tone)} />
  </IconButton>
);

/** The six tones in a row, while one is chosen. */
export const SkinTones = ({ tone, onPick }: SkinTonesProps) => (
  <View
    {...ui("tones")}
    accessibilityRole="radiogroup"
    accessibilityLabel={CHAT_PICKER_WORDS.skinTone}
  >
    {SKIN_TONES.map((option) => (
      <Pressable
        key={option}
        testID={ui("cell").testID}
        accessibilityRole="radio"
        accessibilityLabel={CHAT_PICKER_WORDS.skinTones[option]}
        accessibilityState={{ checked: option === tone }}
        onPress={() => onPick(option)}
        style={({ pressed }) =>
          ui("cell", {
            picked: option === tone ? "yes" : undefined,
            press: pressed ? "fill" : undefined,
          }).style
        }
      >
        <Drawn emoji={withSkinTone(HAND, option)} />
      </Pressable>
    ))}
  </View>
);

/** Where the list would be, when nothing matches what was typed. */
export const NoEmoji = () => (
  <View {...ui("none")}>
    <Text {...ui("noneSays")}>{CHAT_PICKER_WORDS.noEmoji}</Text>
  </View>
);

/** A symbol for each section, which goes to it. */
export const EmojiSections = ({ sections, at, onJump }: EmojiSectionsProps) => (
  <View
    {...ui("sections")}
    accessibilityRole="toolbar"
    accessibilityLabel={CHAT_PICKER_WORDS.sections}
  >
    {sections.map(({ key, name }, index) => (
      <View key={key} {...ui("section")}>
        <IconButton
          track="emoji-picker: section"
          size="small"
          symbol={sectionSymbol(name)}
          label={name}
          tone={index === at ? "on" : "plain"}
          onPress={() => onJump(index)}
        />
      </View>
    ))}
  </View>
);

const styles = StyleSheet.create({ name: { height: EMOJI_NAME_HEIGHT } });
