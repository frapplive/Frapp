import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { MEMBERS_PAGE_WORDS } from "@repo/hooks";
import { useConnection } from "@/lib/connection/use-connection";
import { color, size, space, text } from "../theme";
import { Field, TextField } from "../ui/field";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";

/**
 * The pieces Members and invites' screens share on the phone (3F6, #7448):
 * a row's chevron, a list row's name that opens it, a name field that saves
 * as it is left, and the muted line under a group. Web's are
 * `apps/web/frapp/settings/members-parts.tsx`.
 */

/** A row that opens a screen or a list draws this at its trailing edge. */
export const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

/**
 * A reorderable row's name, which opens its thing (web's `OpenName`): the
 * name takes the press while the grip beside it drags.
 */
export function OpenName({
  name,
  onOpen,
}: {
  name: string;
  onOpen: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={onOpen}
    >
      <Text style={styles.name}>{name}</Text>
    </Pressable>
  );
}

/** Says a change can't be made offline, and is true when it can't. */
export function useRefuseOffline(): () => boolean {
  const { isOffline } = useConnection();
  return () => {
    if (isOffline) toast({ line: MEMBERS_PAGE_WORDS.offline });
    return isOffline;
  };
}

/**
 * A name that saves as it is left (rulebook § 9): Done on the keyboard or
 * leaving the field saves it, and a blank name puts the saved one back. A
 * change saved elsewhere shows while the field isn't being edited.
 */
export function SavedNameField({
  label,
  value,
  maxLength,
  disabled = false,
  onSave,
}: {
  label: string;
  value: string;
  maxLength?: number;
  disabled?: boolean;
  onSave: (next: string) => void;
}) {
  const [typed, setTyped] = useState(value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setTyped(value);
  }, [value]);
  const commit = () => {
    const next = typed.trim();
    if (!next) {
      setTyped(value);
      return;
    }
    if (next !== value) onSave(next);
  };
  return (
    <Field label={label}>
      <TextField
        value={typed}
        maxLength={maxLength}
        disabled={disabled}
        returnKeyType="done"
        onChangeText={setTyped}
        onFocus={() => {
          focused.current = true;
        }}
        onBlur={() => {
          focused.current = false;
          commit();
        }}
        onSubmitEditing={commit}
      />
    </Field>
  );
}

/** A class member's number, before their name; it follows the row's place. */
export function OrderNumber({ children }: { children: string }) {
  return <Text style={styles.number}>{children}</Text>;
}

/** A screen's muted line under its group. */
export function Footnote({ children }: { children: ReactNode }) {
  return <Text style={styles.footnote}>{children}</Text>;
}

export const membersStyles = StyleSheet.create({
  groups: { gap: space[4] },
  section: { gap: space[1] },
});

const styles = StyleSheet.create({
  name: { ...text("body"), color: color.text },
  number: {
    ...text("label"),
    color: color.textMuted,
    minWidth: size.iconLarge,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  footnote: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
    marginTop: space[1],
  },
});
