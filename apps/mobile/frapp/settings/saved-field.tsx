import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { CHAPTER_PROFILE_WORDS } from "@repo/hooks/settings-chapter-profile";
import { errorCopy } from "@repo/hooks/error-copy";
import { color, space } from "../theme";
import { Field, TextField, type TextFieldProps } from "../ui/field";
import { Symbol } from "../ui/symbol";

/**
 * The one field on the phone's Settings pages whose typed text saves on its
 * own (rulebook § 9; #6033): Chapter profile's fields, a role's or a tier's
 * name, a member field's name and longest answer, a pledge class's name.
 * Web's is `apps/web/frapp/settings/saved-field.tsx`.
 *
 * - Done on the keyboard or leaving the field saves it, once: the press of
 *   Done also blurs the field, and the second call finds nothing new.
 * - Once it is stored, a quiet check says Saved beside it.
 * - A save that fails says why under the field and puts the stored text
 *   back. A problem `check` finds is said before anything is sent, and what
 *   was typed stays to be corrected.
 * - What is typed while a save is out is kept, and sent when it lands, so
 *   nothing typed is wiped or lost.
 * - With `required`, a blank puts the stored text back, and what is sent
 *   is trimmed.
 * - A change saved elsewhere shows while nothing is typed.
 */
export function SavedField({
  label,
  value,
  onSave,
  check,
  required = false,
  disabled = false,
  placeholder,
  maxLength,
  keyboardType,
  accept,
}: {
  label: string;
  /** What is stored. The field follows it until something is typed. */
  value: string;
  /** Resolves `true` once stored, or the words of the failure. */
  onSave: (next: string) => Promise<true | string>;
  /** What is wrong with what was typed, or `null` when it can be sent. */
  check?: (next: string) => string | null;
  /** A name: blank puts the stored one back, and what is sent is trimmed. */
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  maxLength?: number;
  keyboardType?: TextFieldProps["keyboardType"];
  /** Whether a keystroke's text may stand (digits only, say). */
  accept?: (next: string) => boolean;
}) {
  // `null` follows what is stored; a string is what was typed.
  const [draft, setDraftState] = useState<string | null>(null);
  // What this field stored, shown until `value` moves on from `over`.
  const [landed, setLanded] = useState<{ text: string; over: string } | null>(
    null,
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const stored = landed && landed.over === value ? landed.text : value;
  // Read after a save's await, when this render's values may be old.
  const draftRef = useRef<string | null>(null);
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  const sending = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const setDraft = (next: string | null) => {
    draftRef.current = next;
    setDraftState(next);
  };

  // `base` is what is stored as far as this call knows.
  const commit = async (base: string = stored): Promise<void> => {
    const typed = draftRef.current;
    if (typed === null) return;
    if (sending.current) {
      // Sent when the save that is out lands.
      again.current = true;
      return;
    }
    const next = required ? typed.trim() : typed;
    if (next === base || (required && !next)) {
      setDraft(null);
      setProblem(null);
      return;
    }
    const found = check?.(next) ?? null;
    if (found) {
      setProblem(found);
      return;
    }
    setProblem(null);
    setSaved(false);
    sending.current = true;
    const result = await onSave(next);
    sending.current = false;
    if (!mounted.current) return;
    const untouched = draftRef.current === typed;
    if (result === true) {
      const over = valueRef.current;
      setLanded(next === over ? null : { text: next, over });
      if (untouched) setDraft(null);
      setSaved(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaved(false), 2000);
    } else {
      setProblem(result);
      if (untouched) setDraft(null);
    }
    if (again.current) {
      again.current = false;
      if (!untouched) void commit(result === true ? next : base);
    }
  };

  return (
    <Field label={label} error={problem}>
      <View style={styles.line}>
        <View style={styles.entry}>
          <TextField
            value={draft ?? stored}
            placeholder={placeholder}
            maxLength={maxLength}
            keyboardType={keyboardType}
            autoCapitalize={keyboardType === "url" ? "none" : undefined}
            returnKeyType="done"
            disabled={disabled}
            onChangeText={(next) => {
              if (accept && !accept(next)) return;
              setSaved(false);
              setDraft(next);
            }}
            onBlur={() => void commit()}
            onSubmitEditing={() => void commit()}
          />
        </View>
        {saved ? (
          <View accessible accessibilityLabel={SAVED}>
            <Symbol name="done" tint={color.ok} />
          </View>
        ) : null}
      </View>
    </Field>
  );
}

/** "Saved": every Settings page says it the same way. */
const SAVED = CHAPTER_PROFILE_WORDS.saved;

/**
 * What a save on its own resolves to: `true` once it lands, or the failure
 * in plain words, its own reason when it has one, else `failed`.
 */
export async function savedOrSaid(
  send: () => Promise<unknown>,
  failed: string = CHAPTER_PROFILE_WORDS.saveFailed,
): Promise<true | string> {
  try {
    await send();
    return true;
  } catch (error) {
    return errorCopy(error, failed);
  }
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: space[2] },
  entry: { flex: 1 },
});
