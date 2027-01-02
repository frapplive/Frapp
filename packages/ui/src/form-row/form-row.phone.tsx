import { useRef } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import { color, size, text, useEntryPad } from "@repo/theme/phone";
import { useAccent } from "../around/around.phone";
import { phoneLook } from "../look/phone";
import { useSays } from "../says/says.phone";
import { formRowLook } from "./form-row.look";
import type {
  FormRowProps,
  RowProblemProps,
  TypeRowProps,
} from "./form-row.model";

const ui = phoneLook(formRowLook);

/** What each kind of row asks the phone for. */
const KINDS = {
  number: { keyboardType: "number-pad" },
  decimal: { keyboardType: "decimal-pad" },
  phone: { keyboardType: "phone-pad", autoComplete: "tel" },
} as const satisfies Record<NonNullable<TypeRowProps["kind"]>, TextInputProps>;

export function FormRow({ title, error, children }: FormRowProps) {
  return (
    <View>
      <View {...ui("line", { holds: title ? "end" : "whole" })}>
        {title ? (
          <>
            <Text {...ui("title", { by: "touch" })}>{title}</Text>
            <View {...ui("end")}>{children}</View>
          </>
        ) : (
          children
        )}
      </View>
      <RowProblem error={error} />
    </View>
  );
}

export function TypeRow({
  title,
  error,
  kind,
  value,
  onChange,
  long = false,
  ...rest
}: TypeRowProps & {
  /** Several lines, under its name and growing as they are written. */
  long?: boolean;
}) {
  const accent = useAccent();
  const field = useRef<TextInput>(null);
  const pad = useEntryPad("label");
  const end = ui("value", { by: "touch" });
  return (
    <Pressable accessible={false} onPress={() => field.current?.focus()}>
      <View {...ui("line", { holds: long ? "whole" : "end" })}>
        <Text numberOfLines={1} {...ui("title", { by: "touch" })}>
          {title}
        </Text>
        <TextInput
          {...rest}
          {...(kind && KINDS[kind])}
          ref={field}
          value={value}
          onChangeText={onChange}
          // Read with what is wrong: iOS can't tie one to the other.
          accessibilityLabel={error ? `${title}, ${error}` : title}
          placeholderTextColor={color.textFaint}
          selectionColor={accent.text}
          keyboardAppearance="dark"
          returnKeyType={long ? "default" : "done"}
          multiline={long}
          testID={end.testID}
          style={long ? [styles.long, pad] : [end.style, styles.bare]}
        />
      </View>
      <RowProblem error={error} />
    </Pressable>
  );
}

/** What is wrong with what stands over it. */
export function RowProblem({ error = null }: RowProblemProps) {
  useSays(error);
  if (!error) return null;
  return (
    <Text accessibilityRole="alert" {...ui("problem")}>
      {error}
    </Text>
  );
}

const styles = StyleSheet.create({
  // A field comes with room of its own on Android.
  bare: { paddingVertical: 0, paddingHorizontal: 0 },
  long: {
    ...text("label"),
    color: color.text,
    padding: 0,
    minHeight: size.composer,
    textAlignVertical: "top",
  },
});
