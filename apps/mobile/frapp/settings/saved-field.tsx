import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  View,
  type TextStyle,
} from "react-native";
import { CHAPTER_PROFILE_WORDS } from "@repo/hooks/settings-chapter-profile";
import {
  useSavedText,
  type SavedTextOptions,
} from "@repo/hooks/use-saved-text";
import { LOCKED_WORDS } from "@repo/validation";
import { color, opacity, size, space } from "@repo/theme/phone";
import { useOwnInset } from "@repo/ui/phone/edge";
import { Field, TextField, type TextFieldProps } from "@repo/ui/phone/field";
import { LockedValue, useLock } from "@repo/ui/phone/locked";
import { LockMark } from "@repo/ui/phone/word-mark";
import { NumberField } from "@repo/ui/phone/number-field";
import { PLATE_INK, useOnPlate } from "@repo/ui/phone/stands-on";
import { PaperField } from "@repo/ui/phone/paper-field";
import { Row, type RowSize } from "@repo/ui/phone/row";
import { Symbol } from "@repo/ui/phone/symbol";
import { dismissToast, errorToast } from "@repo/ui/phone/toast";

const TOASTS = { errorToast, dismissToast };

/** The quiet check a control shows once its save landed. */
function SavedMark() {
  const plate = useOnPlate();
  return (
    <View accessible accessibilityLabel={SAVED}>
      <Symbol name="done" tint={plate ? PLATE_INK[plate].good : color.ok} />
    </View>
  );
}

/**
 * The one field on the phone's Settings pages whose typed text saves on its
 * own (#6033): Chapter profile's fields, a role's or a tier's
 * name, a member field's name, a pledge class's name. A number is a
 * `SavedNumberRow` (below), which saves the same way (#7573).
 * Web's is `apps/web/frapp/settings/saved-field.tsx`.
 *
 * - Done on the keyboard or leaving the field saves it, by the rules of
 *   `useSavedText`; once it is stored, a quiet check says Saved beside it.
 * - With `locked`, the viewer can't change it: it is a fact, the value in
 *   words with a lock whose word says why, never a greyed field (Paul,
 *   2026-12-14).
 */
export function SavedField({
  label,
  value,
  onSave,
  check,
  required = false,
  disabled = false,
  locked,
  placeholder,
  maxLength,
  keyboardType,
  accept,
}: SavedTextOptions & {
  label: string;
  /** A moment it can't be typed in (offline, a save out). */
  disabled?: boolean;
  /**
   * The viewer can't change it: the reason, or `true` for the plain one.
   * It is then a fact, the value in words with a lock, never a greyed field.
   */
  locked?: string | boolean | null;
  placeholder?: string;
  maxLength?: number;
  keyboardType?: TextFieldProps["keyboardType"];
  /** Whether a keystroke's text may stand. */
  accept?: (next: string) => boolean;
}) {
  const saving = useSavedText(TOASTS, { value, onSave, check, required });
  const edge = { paddingHorizontal: useOwnInset(size.screenInset) };
  const lock = useLock(locked);
  if (lock) {
    return (
      <View style={edge}>
        <Field label={label}>
          <LockedValue why={typeof lock === "string" ? lock : null} tone="body">
            {value.trim() || LOCKED_WORDS.notSet}
          </LockedValue>
        </Field>
      </View>
    );
  }
  return (
    <View style={edge}>
      <Field label={label} error={saving.problem}>
        <View style={styles.line}>
          <View style={styles.entry}>
            <TextField
              value={saving.shown}
              placeholder={placeholder}
              maxLength={maxLength}
              keyboardType={keyboardType}
              autoCapitalize={keyboardType === "url" ? "none" : undefined}
              returnKeyType="done"
              disabled={disabled}
              onChangeText={(next) => {
                if (accept && !accept(next)) return;
                saving.change(next);
              }}
              onBlur={saving.commit}
              onSubmitEditing={saving.commit}
            />
          </View>
          {saving.saved ? <SavedMark /> : null}
        </View>
      </Field>
    </View>
  );
}

/**
 * `SavedField` on a plate: the words are typed over where they stand, in
 * their own dress (`at`). `role` is the text they are set in. The check's
 * room is held at the end `checkAt` names, so the words never move for it.
 */
export function SavedOnPlate({
  at,
  checkAt = "start",
  role,
  label,
  value,
  onSave,
  required = false,
  disabled = false,
  locked,
  placeholder,
  maxLength,
  keyboardType,
}: Omit<SavedTextOptions, "check"> & {
  at: ComponentProps<typeof PaperField>["at"];
  /** The side its words don't stand at. */
  checkAt?: "start" | "end";
  role: ComponentProps<typeof PaperField>["role"];
  label: string;
  disabled?: boolean;
  locked?: string | boolean | null;
  /** What to add while there is nothing: "Add a link". */
  placeholder?: string;
  maxLength?: number;
  keyboardType?: TextFieldProps["keyboardType"];
}) {
  const saving = useSavedText(TOASTS, { value, onSave, required });
  const day = useOnPlate() === "day";
  const lock = useLock(locked);
  if (lock) {
    return (
      <View style={[styles.line, styles.entry]}>
        <Text testID={at.testID} style={[at.style as TextStyle, styles.entry]}>
          {value.trim() || LOCKED_WORDS.notSet}
        </Text>
        <LockMark why={typeof lock === "string" ? lock : null} />
      </View>
    );
  }
  const check = (
    <View style={styles.check}>{saving.saved ? <SavedMark /> : null}</View>
  );
  return (
    <View style={[styles.line, styles.entry]}>
      {checkAt === "start" ? check : null}
      <View
        collapsable={false}
        style={[styles.entry, disabled && styles.disabled]}
      >
        <PaperField
          at={at}
          on={day ? "end" : "ticket"}
          role={role}
          label={label}
          placeholder={placeholder}
          value={saving.shown}
          maxLength={maxLength}
          keyboardType={keyboardType}
          autoCapitalize={keyboardType === "url" ? "none" : undefined}
          editable={!disabled}
          onChange={saving.change}
          onBlur={saving.commit}
          onSubmitEditing={saving.commit}
        />
      </View>
      {checkAt === "end" ? check : null}
    </View>
  );
}

/**
 * A number on a phone Settings page, as web's `SavedNumberRow` draws it
 * (#7573): the row's title says what it is, its one muted line what it
 * does, and the number sits at the row's end in a `NumberField` with its
 * unit. It saves on its own as `SavedField` does, and what went wrong takes
 * the muted line's place in the destructive tone, read out once. With
 * `locked` the number is a fact at the row's end, with a lock.
 */
export function SavedNumberRow({
  title,
  meta,
  value,
  unit,
  max,
  placeholder,
  disabled = false,
  locked,
  check,
  required,
  onSave,
  trailing,
  size: step = "base",
  setting,
}: Partial<Pick<SavedTextOptions, "check" | "required">> & {
  title: string;
  meta?: string;
  value: string;
  unit?: string;
  max?: number;
  placeholder?: string;
  /** A moment it can't be typed in (offline, a save out). */
  disabled?: boolean;
  /** The viewer can't change it: the reason, or `true` for the plain one. */
  locked?: string | boolean | null;
  onSave: (next: string) => Promise<true | string>;
  /** One more control after the number (remove this role's goal). */
  trailing?: ReactNode;
  /** `compact` in a group of compact rows, with the dense row's box. */
  size?: Extract<RowSize, "base" | "compact">;
  /** The Settings entry the row draws (`Row`'s `setting`, #7900). */
  setting?: string;
}) {
  const saving = useSavedText(TOASTS, { value, onSave, check, required });
  const announced = useRef<string | null>(null);
  useEffect(() => {
    // iOS has no live region: the error is said once as it appears, as a
    // `Field`'s is (#6682), queued so the row a blur just moved to doesn't
    // cut it off.
    if (saving.problem && saving.problem !== announced.current) {
      AccessibilityInfo.announceForAccessibilityWithOptions(saving.problem, {
        queue: true,
      });
    }
    announced.current = saving.problem;
  }, [saving.problem]);
  const lock = useLock(locked);
  if (lock) {
    const shown = value.trim();
    const words = shown
      ? unit
        ? // "50%", and "7 days".
          `${shown}${unit === "%" ? "" : " "}${unit}`
        : shown
      : (placeholder ?? LOCKED_WORDS.notSet);
    return (
      <Row
        setting={setting}
        size={step}
        wrap="whole"
        title={title}
        meta={meta}
        trailing={
          <LockedValue why={typeof lock === "string" ? lock : null}>
            {words}
          </LockedValue>
        }
      />
    );
  }
  return (
    <Row
      setting={setting}
      size={step}
      wrap="whole"
      title={title}
      meta={saving.problem ?? meta}
      metaTone={saving.problem ? "bad" : "muted"}
      trailing={
        <>
          {saving.saved ? <SavedMark /> : null}
          <NumberField
            label={title}
            value={saving.shown}
            unit={unit}
            max={max}
            placeholder={placeholder}
            disabled={disabled}
            invalid={Boolean(saving.problem)}
            error={saving.problem}
            onChange={saving.change}
            onCommit={saving.commit}
          />
          {trailing}
        </>
      }
    />
  );
}

/** "Saved": every Settings page says it the same way. */
const SAVED = CHAPTER_PROFILE_WORDS.saved;

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: space[2] },
  entry: { flex: 1 },
  check: { width: size.icon },
  disabled: { opacity: opacity.disabled },
});
