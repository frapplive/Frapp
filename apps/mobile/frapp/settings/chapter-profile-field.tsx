import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  type ChapterProfileSettings,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { color, space, text } from "../theme";
import { Field, TextField, type TextFieldProps } from "../ui/field";
import { Group, RadioGroup, RadioRow, Row } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";

/**
 * Chapter profile's own parts on the phone, shared by its screens: the
 * field that saves on its own, the config read's states, a pick of one and
 * the read-only line. Web's are `apps/web/frapp/settings/chapter-profile-field.tsx`.
 *
 * A field saves when it is left or its return key is pressed (#6033;
 * rulebook § 9), with a quiet check beside it once it is stored and no Save
 * button. A save that fails says why under the field and keeps what was
 * typed; so does a problem `check` finds, before anything is sent.
 */
export function SavedField({
  label,
  value,
  onSave,
  check,
  disabled = false,
  placeholder,
  maxLength,
  keyboardType,
}: {
  label: string;
  /** What is stored. The field follows it until something is typed. */
  value: string;
  /** Resolves `true` once stored, or the words of the failure. */
  onSave: (next: string) => Promise<true | string>;
  /** What is wrong with what was typed, or `null` when it can be sent. */
  check?: (next: string) => string | null;
  disabled?: boolean;
  placeholder?: string;
  maxLength?: number;
  keyboardType?: TextFieldProps["keyboardType"];
}) {
  // `null` follows what is stored; a string is what was typed.
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const commit = async () => {
    if (draft === null || saving.current) return;
    if (draft === value) {
      setDraft(null);
      setProblem(null);
      return;
    }
    const found = check?.(draft) ?? null;
    if (found) {
      setProblem(found);
      return;
    }
    saving.current = true;
    const result = await onSave(draft);
    saving.current = false;
    if (result === true) {
      setDraft(null);
      setProblem(null);
      setSaved(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaved(false), 2000);
    } else {
      setProblem(result);
    }
  };

  return (
    <Field label={label} error={problem}>
      <View style={styles.line}>
        <View style={styles.entry}>
          <TextField
            value={draft ?? value}
            placeholder={placeholder}
            maxLength={maxLength}
            keyboardType={keyboardType}
            autoCapitalize={keyboardType === "url" ? "none" : undefined}
            disabled={disabled}
            onChangeText={(next) => {
              setSaved(false);
              setDraft(next);
            }}
            onBlur={() => void commit()}
            onSubmitEditing={() => void commit()}
          />
        </View>
        {saved ? (
          <View accessible accessibilityLabel={WORDS.saved}>
            <Symbol name="done" tint={color.ok} />
          </View>
        ) : null}
      </View>
    </Field>
  );
}

/**
 * What a save on its own resolves to: `true` once it lands, or the failure
 * in plain words, its own reason when it has one, else the page's.
 */
export async function savedOrSaid(
  send: () => Promise<unknown>,
  failed: string = WORDS.saveFailed,
): Promise<true | string> {
  try {
    await send();
    return true;
  } catch (error) {
    return errorCopy(error, failed);
  }
}

/**
 * The part of a screen that reads the chapter's config: its rows in their
 * loaded shape while the read is out, the failure with Try again in their
 * place.
 */
export function ConfigGate({
  settings,
  rows = 3,
  children,
}: {
  settings: ChapterProfileSettings;
  rows?: number;
  children: ReactNode;
}) {
  const config = settings.configQuery;
  if (config.data) return <>{children}</>;
  if (config.isError) {
    return (
      <ErrorCard
        title={WORDS.configLoadFailed}
        error={config.error}
        onRetry={() => void config.refetch()}
        retrying={config.isFetching}
      />
    );
  }
  return (
    <Skeleton label={WORDS.configLoadFailed}>
      <Group>
        {Array.from({ length: rows }, (_, index) => (
          <SkeletonRow key={index} lead="none" size="compact" />
        ))}
      </Group>
    </Skeleton>
  );
}

/** Over a screen the viewer's role can only read. */
export function ReadOnlyLine() {
  return <Text style={styles.footnote}>{WORDS.readOnly}</Text>;
}

/** A line under a group, muted. */
export function Footnote({ children }: { children: string }) {
  return <Text style={styles.footnote}>{children}</Text>;
}

/**
 * Pick one of a few, saved the moment it is picked: a radio group for who
 * may change it, the same rows with the current one checked for who may
 * only read it.
 */
export function Choices<T extends string>({
  label,
  value,
  options,
  editable,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; title: string; meta?: string }[];
  editable: boolean;
  onChange: (value: T) => void;
}) {
  if (!editable) {
    return (
      <Group>
        {options.map((option) => (
          <Row
            key={option.value}
            title={option.title}
            meta={option.meta}
            current={option.value === value}
            trailing={
              option.value === value ? (
                <Symbol name="check" tint={color.text} />
              ) : null
            }
          />
        ))}
      </Group>
    );
  }
  return (
    <RadioGroup
      label={label}
      value={value}
      onChange={(next: T) => {
        if (next !== value) onChange(next);
      }}
    >
      {options.map((option) => (
        <RadioRow
          key={option.value}
          value={option.value}
          title={option.title}
          meta={option.meta}
        />
      ))}
    </RadioGroup>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: space[2] },
  entry: { flex: 1 },
  footnote: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
  },
});
