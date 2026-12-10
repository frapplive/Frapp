"use client";

import { Check, ChevronRight, CircleCheck } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  type ChapterProfileSettings,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { Field, TextField } from "../ui/field";
import { Group, RadioGroup, RadioRow, Row } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

/**
 * Chapter profile's own parts, shared by its pages: the field that saves
 * on its own, the config read's states, a pick of one, the read-only line.
 *
 * One field on Chapter profile that saves on its own (#6033; rulebook § 9,
 * "Settings save on their own"): on Enter or leaving it, with a quiet check
 * at its end once it is stored, and no Save button. Escape puts the stored
 * text back. A save that fails says why under the field and keeps what was
 * typed, so nothing is lost; so does a problem `check` finds, before
 * anything is sent.
 *
 * The phone's is `apps/mobile/frapp/settings/chapter-profile-field.tsx`.
 */
export function SavedField({
  label,
  value,
  onSave,
  check,
  disabled = false,
  placeholder,
  maxLength,
  inputMode,
  type,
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
  inputMode?: "numeric" | "url" | "text";
  type?: "text" | "url";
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

  const shown = draft ?? value;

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

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void commit();
    } else if (event.key === "Escape" && draft !== null) {
      // Kept from the window: Escape here only puts the stored text back.
      event.preventDefault();
      event.stopPropagation();
      setDraft(null);
      setProblem(null);
    }
  };

  return (
    <Field label={label} error={problem}>
      <div className="fr:relative fr:flex fr:items-center">
        <TextField
          value={shown}
          type={type}
          inputMode={inputMode}
          maxLength={maxLength}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setDraft(event.target.value);
          }}
          onBlur={() => void commit()}
          onKeyDown={onKeyDown}
          className="fr:pr-10"
        />
        {saved ? (
          <span
            role="img"
            aria-label={WORDS.saved}
            className="fr:absolute fr:right-3 fr:flex fr:text-ok"
          >
            <CircleCheck aria-hidden="true" className="fr:size-icon" />
          </span>
        ) : null}
      </div>
    </Field>
  );
}

/**
 * What a save on its own resolves to: `true` once it lands, or the failure
 * in plain words: its own reason when it has one (no connection, a refusal
 * the API names), else the page's.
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
 * The part of a page that reads the chapter's config (`GET
 * /v1/chapters/{id}/config`): its rows in their loaded shape while the read
 * is out, and the failure with Try again in their place, so a failed read
 * never reads as empty.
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

/** Under a page the viewer's role can only read: says what, never which key. */
export function ReadOnlyLine() {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
      {WORDS.readOnly}
    </p>
  );
}

/**
 * Pick one of a few, saved the moment it is picked: a radio group for who
 * may change it, and the same rows with the current one checked for who
 * may only read it.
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
      <Group aria-label={label}>
        {options.map((option) => (
          <Row
            key={option.value}
            title={option.title}
            meta={option.meta}
            current={option.value === value}
            trailing={
              option.value === value ? (
                <Check aria-hidden="true" className="fr:size-icon" />
              ) : null
            }
          />
        ))}
      </Group>
    );
  }
  return (
    <RadioGroup label={label} value={value} onChange={onChange}>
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

/** A row's chevron: it opens a page of its own. */
export function Opens() {
  return (
    <ChevronRight
      aria-hidden="true"
      className="fr:size-icon-small fr:text-text-faint"
    />
  );
}
