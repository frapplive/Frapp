"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";
import { growField } from "./grow-field";
import { HoverWord } from "./hover-word";
import { S } from "./symbol";

/**
 * The box a part of a record sits in while it can be changed where it is
 * drawn: the same inset and edge whether it reads or is being typed in, so
 * starting to type moves no word (Paul, 2026-12-16: "I don't want to watch
 * my app redraw the whole screen just to edit the title").
 */
const BOX_CLASS =
  "fr:-mx-2 fr:block fr:rounded-control fr:border fr:px-2 fr:py-0.5 fr:text-left fr:font-sans";

/**
 * While it reads: a hover fills it and shows the pencil, and the cursor is
 * the text cursor, so a person can see it can be changed before pressing it
 * (Paul, 2026-12-16: hovering over it should "indicate that it's editable in
 * place"). With no hover (touch), the pencil always shows.
 */
const READ_CLASS = cn(
  BOX_CLASS,
  "fr:group fr:flex fr:cursor-text fr:items-baseline fr:gap-2 fr:border-transparent fr:bg-transparent fr:transition-colors fr:hover:bg-fill-hover",
  FOCUS_CLASS,
);

const EDIT_CLASS = cn(
  BOX_CLASS,
  "fr:border-accent-text fr:bg-fill-field fr:text-text fr:outline-none fr:ring-3 fr:ring-accent-subtle-bg fr:placeholder:text-text-faint",
);

/**
 * A part of a record that can be changed where it is read, as it reads: its
 * words, the pencil at the end, and its hover word saying what a press does
 * ("Rename"). It takes a ref and spreads its props, so a popover can open
 * from it (the event page's when).
 */
export function InPlaceReader({
  word,
  textClassName,
  children,
  className,
  ...props
}: ComponentPropsWithRef<"button"> & {
  /** What pressing it does, in two to four words. `null` while it is open. */
  word: string | null;
  /** The words' own type. */
  textClassName: string;
}) {
  return (
    <HoverWord word={word}>
      <button
        type="button"
        {...props}
        className={cn(READ_CLASS, textClassName, className)}
      >
        <span className="fr:min-w-0">{children}</span>
        <S.edit
          aria-hidden="true"
          className="fr:size-icon fr:shrink-0 fr:self-center fr:text-text-muted fr:opacity-hidden fr:transition-opacity fr:duration-micro fr:group-hover:opacity-shown fr:group-focus-visible:opacity-shown fr:pointer-coarse:opacity-shown"
        />
      </button>
    </HoverWord>
  );
}

/**
 * Text changed where it is read: a record's name, where, its details. It
 * reads as itself until pressed, then the same words become a field in the
 * same place. Enter (or Cmd/Ctrl+Enter in several lines) or leaving the
 * field saves; Escape puts the words back. Nothing else on the page moves
 * or draws again.
 *
 * `onCommit` saves; while it says no (`false`), the field stays open on
 * what was typed, and `problem` says why under it.
 */
export function InPlaceText({
  value,
  label,
  placeholder,
  multiline = false,
  maxLength,
  textClassName,
  problem,
  onCommit,
  onOpen,
  children,
}: {
  /** What is stored. */
  value: string;
  /** What pressing it does, for its hover word and a screen reader: "Rename". */
  label: string;
  /** What an empty one says, for whoever may fill it: "Add where". */
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
  /** The words' own type, kept while it is typed in. */
  textClassName: string;
  problem?: string | null;
  onCommit: (next: string) => Promise<boolean> | boolean;
  /** As the field opens: a page takes an earlier problem away. */
  onOpen?: () => void;
  /** How it reads, when that is more than the words (a "Now ·" before them). */
  children?: ReactNode;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const reader = useRef<HTMLButtonElement>(null);
  // Leaving by Escape, or by a save, must not save again on the blur.
  const settled = useRef(false);

  useLayoutEffect(() => {
    if (typing === null) return;
    const node = field.current;
    if (!node || document.activeElement === node) return;
    node.focus();
    node.setSelectionRange(node.value.length, node.value.length);
    if (multiline) growField(node);
    // Only as the field opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typing === null]);

  const close = (focusBack: boolean) => {
    settled.current = true;
    setTyping(null);
    if (focusBack) requestAnimationFrame(() => reader.current?.focus());
  };

  const commit = async (focusBack: boolean) => {
    if (typing === null || settled.current) return;
    if (typing.trim() === value.trim()) {
      close(focusBack);
      return;
    }
    settled.current = true;
    const ok = await onCommit(typing);
    if (ok) {
      close(focusBack);
    } else {
      // Refused: the field stays open on what was typed.
      settled.current = false;
      field.current?.focus();
    }
  };

  const onKeyDown = (
    event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (
      event.key === "Enter" &&
      !event.nativeEvent.isComposing &&
      (!multiline || event.metaKey || event.ctrlKey)
    ) {
      event.preventDefault();
      void commit(true);
    }
  };

  if (typing !== null) {
    const shared = {
      ref: field,
      value: typing,
      maxLength,
      placeholder,
      "aria-label": label,
      "aria-invalid": problem ? true : undefined,
      onKeyDown,
      onBlur: () => void commit(false),
    };
    return (
      <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-1">
        {multiline ? (
          <textarea
            {...shared}
            rows={1}
            onChange={(event) => {
              setTyping(event.target.value);
              growField(event.target);
            }}
            className={cn(
              EDIT_CLASS,
              "fr:max-h-field-area-tall fr:resize-none",
              textClassName,
            )}
          />
        ) : (
          <input
            {...shared}
            type="text"
            onChange={(event) => setTyping(event.target.value)}
            className={cn(EDIT_CLASS, textClassName)}
          />
        )}
        {problem ? (
          <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
            {problem}
          </p>
        ) : null}
      </div>
    );
  }

  const empty = value.trim() === "";
  return (
    <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-1">
      <InPlaceReader
        ref={reader}
        // An empty one already says what a press does ("Add where").
        word={empty ? null : label}
        textClassName={textClassName}
        // The words are its name, so a screen reader hears what it is and
        // what pressing it does.
        aria-label={empty ? (placeholder ?? label) : `${label}: ${value}`}
        onClick={() => {
          settled.current = false;
          onOpen?.();
          setTyping(value);
        }}
      >
        <span
          className={cn(
            multiline && "fr:whitespace-pre-wrap",
            empty && "fr:text-text-faint",
          )}
        >
          {empty ? placeholder : (children ?? value)}
        </span>
      </InPlaceReader>
      {problem ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
