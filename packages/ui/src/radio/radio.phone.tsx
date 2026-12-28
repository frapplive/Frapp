import { codeWordName } from "@repo/observability";
import { settingTestId } from "@repo/hooks/settings-search";
import { size, space } from "@repo/theme/phone";
import { createContext, type ReactNode, useContext } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useOwnInset } from "../edge/edge.phone";
import { Group } from "../group/group.phone";
import { selectionHaptic } from "../haptics/haptics.phone";
import { chapterLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { type RowSize, RowView } from "../row/row.phone";
import { Symbol } from "../symbol/symbol.phone";
import { radioLook } from "./radio.look";

const useLook = chapterLook(radioLook);

type RadioGroupState = {
  value: string | null;
  onChange: (value: string) => void;
  disabled: boolean;
};

const RadioGroupContext = createContext<RadioGroupState | null>(null);

/**
 * A set of `RadioRow`s: pick one of a few, each with its line (Appearance's
 * density; "This event" or "All upcoming events"), web's
 * `RadioGroup` on the phone. The rows sit in one `Group`, and a screen
 * reader hears one radio group, named by `label`, of radios checked or not.
 *
 * `value` is one of its rows' values, or `null` while nothing is picked
 * yet (a form's question not answered). `disabled` shows the pick without
 * letting it change: a closed form's answers, as web's does.
 */
export function RadioGroup<T extends string>({
  label,
  value,
  onChange,
  disabled = false,
  pictures = false,
  children,
  setting,
}: {
  /** What is being picked, for a screen reader: "Density". */
  label: string;
  value: T | null;
  disabled?: boolean;
  /**
   * Called with the row pressed, the checked one too: a screen that must
   * act on a pick it already holds (Appearance draws a pick made on another
   * device) can, and any other ignores it.
   */
  onChange: (value: T) => void;
  /** `RadioPicture`s side by side, in place of rows. */
  pictures?: boolean;
  /** `RadioRow`s, or `RadioPicture`s. */
  children: ReactNode;
  /** The Settings entry the group draws (`Group`'s `setting`, #7900). */
  setting?: string;
}) {
  const paddingHorizontal = useOwnInset(size.screenInset);
  return (
    <RadioGroupContext
      value={{
        value,
        onChange: onChange as (value: string) => void,
        disabled,
      }}
    >
      <View accessibilityRole="radiogroup" accessibilityLabel={label}>
        {pictures ? (
          <View
            testID={setting ? settingTestId(setting) : undefined}
            style={[styles.pictures, { paddingHorizontal }]}
          >
            {children}
          </View>
        ) : (
          <Group setting={setting}>{children}</Group>
        )}
      </View>
    </RadioGroupContext>
  );
}

/**
 * One choice in a `RadioGroup`: a row on the held grey with a check at its
 * trailing edge while it is the picked one. A press on a row not yet picked
 * gives the selection tick, as a picker's row does.
 */
export function RadioRow({
  value,
  title,
  meta,
  lead,
  size: step = "large",
}: {
  value: string;
  title: string;
  /** One line under the title: a date, a note. A screen reader hears it with the title. */
  meta?: string;
  /** A drawing, a symbol: for the eye; the title and meta say it. */
  lead?: ReactNode;
  size?: RowSize;
}) {
  const group = useContext(RadioGroupContext);
  if (!group) throw new Error("A RadioRow sits inside a RadioGroup.");
  const checked = group.value === value;
  return (
    <RowView
      radio
      // Named by its value only where that is a word written in code: some
      // groups hold record ids, and a title may be a member's words.
      track={codeWordName(value) ?? "Radio option"}
      lead={lead}
      title={title}
      meta={meta}
      size={step}
      current={checked}
      trailing={
        checked ? (
          <View testID="radio-checked">
            <Symbol name="check" />
          </View>
        ) : null
      }
      onOpen={
        group.disabled
          ? undefined
          : () => {
              if (!checked) selectionHaptic();
              group.onChange(value);
            }
      }
    />
  );
}

/**
 * One choice in a `RadioGroup` of `pictures`: what it looks like, and its name
 * under it. The picked one has a ring in the chapter's color.
 */
export function RadioPicture({
  value,
  title,
  picture,
}: {
  value: string;
  title: string;
  /** For the eye: the name says it. */
  picture: ReactNode;
}) {
  const group = useContext(RadioGroupContext);
  const ui = useLook();
  if (!group) throw new Error("A RadioPicture sits inside a RadioGroup.");
  const checked = group.value === value;
  return (
    <Pressable
      {...pressTag(codeWordName(value) ?? "Radio option")}
      accessibilityRole="radio"
      accessibilityLabel={title}
      accessibilityState={{ checked, disabled: group.disabled }}
      {...ui("picture")}
      onPress={
        group.disabled
          ? undefined
          : () => {
              if (!checked) selectionHaptic();
              group.onChange(value);
            }
      }
    >
      <View {...ui("ring", { picked: checked ? "ring" : undefined })}>
        {picture}
      </View>
      <Text {...ui("name", { picked: checked ? "name" : undefined })}>
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pictures: { flexDirection: "row", gap: space[2] },
});
