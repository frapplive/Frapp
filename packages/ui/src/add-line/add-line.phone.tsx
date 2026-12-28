import { settingTestId } from "@repo/hooks/settings-search";
import { useAddLine } from "@repo/hooks/use-add-line";
import { color } from "@repo/theme/phone";
import { TextInput, View } from "react-native";
import { useAccent } from "../around/around.phone";
import { entryPaint } from "../entry-paint/entry-paint.phone";
import { groupLook } from "../group/group.look";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { addLineLook } from "./add-line.look";
import type { AddLineProps } from "./add-line.model";

const ui = phoneLook(addLineLook);
const rule = phoneLook(groupLook)("rule");

/**
 * Return adds, and keeps the keyboard up for the next one. A line that isn't
 * taken stays in the field.
 */
export function AddLine({
  label,
  placeholder,
  maxLength,
  disabled = false,
  autoFocus = false,
  ruled = true,
  setting,
  onAdd,
}: AddLineProps & {
  /** A line above it, when rows are above it in the group. */
  ruled?: boolean;
}) {
  const { value, setValue, submit } = useAddLine(onAdd);
  const accent = useAccent();
  const frame = ui("frame");
  const symbol = ui("symbol");
  const field = ui("field", {
    by: "touch",
    now: disabled ? "held" : undefined,
  });
  return (
    <View
      testID={setting ? settingTestId(setting) : frame.testID}
      style={[frame.style, ruled && rule.style]}
    >
      <View {...symbol}>
        <Symbol name="plus" size="small" tint={colorsOf(symbol).color} />
      </View>
      <TextInput
        {...field}
        accessibilityLabel={label}
        autoFocus={autoFocus}
        value={value}
        onChangeText={setValue}
        editable={!disabled}
        placeholder={placeholder}
        {...entryPaint(accent)}
        // The row's words, not a field's hint: muted, as its plus is.
        placeholderTextColor={color.textMuted}
        maxLength={maxLength}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={submit}
      />
    </View>
  );
}
