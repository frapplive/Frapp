import { type ComponentProps, useRef } from "react";
import { View } from "react-native";
import { color } from "@repo/theme/phone";
import { PICKER_SEARCH_PAST, PickOne, type PickerOption } from "./picker";
import { usePickerList } from "./picker-opens";
import { Row } from "./row";
import { Symbol } from "@repo/ui/phone/symbol";

type PickerRowProps<T extends string> = Pick<
  ComponentProps<typeof Row>,
  "title" | "meta" | "size" | "setting" | "trailing"
> & {
  value: T | null;
  options: readonly PickerOption<T>[];
  onChange: (value: T) => void;
  /** The pick, in a word at the row's end. A long one goes in `meta`. */
  shown?: string;
  /** What is being picked, when the row's title doesn't say it. */
  label?: string;
  /** Records each pick by its value, where the values are written in code. */
  track?: string;
  /** Its choices aren't known yet, or its last pick is still being saved. */
  disabled?: boolean;
};

/**
 * A row that is one setting: a press opens its choices right beside it, with
 * a check on the one it is, and a pick is the commit. More than a few open
 * from the bar with a search (`Picker`'s own rule).
 */
export function PickerRow<T extends string>({
  title,
  value,
  options,
  onChange,
  label = title,
  track,
  disabled = false,
  shown,
  trailing = shown === undefined ? (
    <Symbol name="open" size="small" tint={color.textFaint} />
  ) : undefined,
  ...row
}: PickerRowProps<T>) {
  const box = useRef<View>(null);
  const picker = usePickerList({
    label,
    anchor: box,
    short: options.length <= PICKER_SEARCH_PAST,
    // Choices with a line each are about as wide as the row already.
    wide: options.some((option) => option.detail),
    list: (beside, close) => (
      <PickOne
        value={value}
        options={options}
        onChange={onChange}
        beside={beside}
        close={close}
        label={label}
        track={track}
      />
    ),
  });
  return (
    <View ref={box} collapsable={false}>
      <Row
        title={title}
        value={shown}
        picks={shown !== undefined}
        trailing={trailing}
        {...row}
        onOpen={disabled ? undefined : picker.open}
      />
      {picker.node}
    </View>
  );
}
