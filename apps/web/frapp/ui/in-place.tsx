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
import { FIELD_BOX_CLASS } from "./filled-field";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { growField } from "./grow-field";
import { HoverWord } from "./hover-word";
import { S } from "./symbol";

/** One of the tree's symbols (`S.time`, `S.place`). */
type LucideIcon = (typeof S)[keyof typeof S];

/**
 * The box a part of a record sits in while it can be changed where it is
 * drawn: the same inset and edges whether it reads or is being typed in, so
 * starting to type moves no word (Paul, 2026-12-16: "I don't want to watch
 * my app redraw the whole screen just to edit the title"). It is a filled
 * field, as every field here is (`filled-field.ts`): a fill, and the
 * chapter's colour on its edge while it is typed in. A box rather than a
 * pill, since a name or a description wraps. It hangs out past the page's
 * edge by its inset and its own edge, so its words stay in line with the rest.
 */
const BOX_CLASS = cn(
  "fr:relative fr:-left-px fr:-mx-2.5 fr:flex fr:items-start fr:gap-2 fr:px-2.5 fr:py-0.5 fr:text-left fr:font-sans",
  FIELD_BOX_CLASS,
);

/**
 * While it reads: a hover fills it and shows the pencil, and the cursor is the text cursor, so a person can see it can
 * be changed before pressing it (Paul, 2026-12-16: hovering over it should
 * "indicate that it's editable in place"). It is as wide as its words, so
 * the tint and its hover word sit on what is pointed at. While its popover
 * is open (the event's when) it reads as being typed in. With no hover
 * (touch), the pencil always shows.
 */
const READ_CLASS = cn(
  BOX_CLASS,
  "fr:group fr:w-fit fr:max-w-full fr:cursor-text fr:border-transparent fr:bg-transparent fr:transition-colors fr:hover:bg-fill-control fr:data-[state=open]:border-accent-text fr:data-[state=open]:bg-fill-control",
  FOCUS_CLASS,
  REACH_CLASS,
);

/** While it is typed in: the fill, and the chapter's colour on its edge. */
const EDIT_CLASS = cn(
  BOX_CLASS,
  "fr:cursor-text fr:bg-fill-control fr:text-text",
);

/** The field inside the edit box: the box draws everything. */
const FIELD_CLASS =
  "fr:m-0 fr:min-w-0 fr:flex-1 fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-text fr:caret-accent-primary fr:outline-none fr:placeholder:text-text-faint";

/**
 * A symbol at the line's start (the when's clock, the where's pin), kept to
 * the first line's height by a zero-width space so it sits on the words.
 */
function Lead({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span aria-hidden="true" className="fr:flex fr:shrink-0 fr:items-center">
      {"\u200b"}
      <Icon className="fr:size-icon fr:text-text-muted" />
    </span>
  );
}

/**
 * The same line for someone who can't change it: its symbol and words in the
 * same place, so a member's page and an officer's read alike.
 */
export function InPlaceLine({
  icon,
  textClassName,
  children,
  soon = false,
}: {
  icon?: LucideIcon;
  textClassName: string;
  children: ReactNode;
  /**
   * For someone who may change it once its reads land: the pencil's room is
   * held, so the words break where they will then.
   */
  soon?: boolean;
}) {
  return (
    <p
      className={cn(
        BOX_CLASS,
        "fr:m-0 fr:w-fit fr:max-w-full fr:border-transparent",
        textClassName,
      )}
    >
      {icon ? <Lead icon={icon} /> : null}
      <span className="fr:min-w-0">{children}</span>
      {soon ? (
        <span aria-hidden="true" className="fr:size-icon fr:shrink-0" />
      ) : null}
    </p>
  );
}

/**
 * A part of a record that can be changed where it is read, as it reads: its
 * symbol, its words, the pencil at the end, and its hover word saying what a
 * press does ("Rename"). It takes a ref and spreads its props, so a popover
 * can open from it (the event page's when).
 *
 * The hover word shows for a hover and for focus a person moved there. Focus
 * put back by the page (a save, a popover closing) shows none, so a word
 * never stays up over a line the pointer has left.
 */
export function InPlaceReader({
  word,
  textClassName,
  icon,
  children,
  className,
  ref,
  ...props
}: ComponentPropsWithRef<"button"> & {
  /** What pressing it does, in two to four words. `null` while it is open. */
  word: string | null;
  /** The words' own type. */
  textClassName: string;
  /** The line's symbol: the when's clock, the where's pin. */
  icon?: LucideIcon;
}) {
  const own = useRef<HTMLButtonElement | null>(null);
  const [tip, setTip] = useState(false);
  return (
    <HoverWord
      word={word}
      steady
      open={tip}
      onOpenChange={(next) => {
        const node = own.current;
        if (
          next &&
          node &&
          !node.matches(":hover") &&
          !node.matches(":focus-visible")
        ) {
          return;
        }
        setTip(next);
      }}
    >
      <button
        type="button"
        {...props}
        ref={(node) => {
          own.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) ref.current = node;
        }}
        className={cn(READ_CLASS, textClassName, className)}
      >
        {icon ? <Lead icon={icon} /> : null}
        <span className="fr:min-w-0">{children}</span>
        <span
          aria-hidden="true"
          className="fr:flex fr:shrink-0 fr:items-center fr:text-text-muted fr:opacity-hidden fr:transition-opacity fr:duration-micro fr:group-hover:opacity-shown fr:group-focus-visible:opacity-shown fr:pointer-coarse:opacity-shown"
        >
          {"\u200b"}
          <S.edit className="fr:size-icon" />
        </span>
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
  icon,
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
  onCommit: (next: string) => Promise<boolean>;
  /** As the field opens: a page takes an earlier problem away. */
  onOpen?: () => void;
  /** The line's symbol, kept in the same place while it is typed in. */
  icon?: LucideIcon;
  /** How it reads, when that is more than the words (a "Now ·" before them). */
  children?: ReactNode;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  // While a save is on its way: Escape can't take back what is already sent.
  const [sending, setSending] = useState(false);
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
    // Back on the line, with no ring and no hover word: the person is done
    // with it, not moving to it.
    if (focusBack) {
      requestAnimationFrame(() =>
        reader.current?.focus({ focusVisible: false } as FocusOptions),
      );
    }
  };

  const commit = async (focusBack: boolean) => {
    if (typing === null || settled.current) return;
    if (typing.trim() === value.trim()) {
      close(focusBack);
      return;
    }
    settled.current = true;
    setSending(true);
    const ok = await onCommit(typing).finally(() => setSending(false));
    if (ok) {
      close(focusBack);
    } else {
      // Refused: the field stays open on what was typed. Focus comes back
      // only to a field left by Enter; one left for somewhere else stays
      // open with its reason, and the person comes back to it.
      settled.current = false;
      if (focusBack) field.current?.focus();
    }
  };

  const onKeyDown = (
    event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (!sending) close(true);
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
      "aria-busy": sending || undefined,
      readOnly: sending,
      onKeyDown,
      onBlur: () => void commit(false),
    };
    return (
      <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-1">
        <div
          className={cn(
            EDIT_CLASS,
            problem ? "fr:border-bad-edge" : "fr:border-accent-text",
            textClassName,
          )}
          onPointerDown={(event) => {
            // A press on the tint, past the words, still types in them.
            if (event.target === event.currentTarget) {
              event.preventDefault();
              field.current?.focus();
            }
          }}
        >
          {icon ? <Lead icon={icon} /> : null}
          {multiline ? (
            <textarea
              {...shared}
              rows={1}
              onChange={(event) => {
                setTyping(event.target.value);
                growField(event.target);
              }}
              className={cn(
                FIELD_CLASS,
                "fr:max-h-field-area-tall fr:resize-none",
                textClassName,
              )}
            />
          ) : (
            <input
              {...shared}
              type="text"
              onChange={(event) => setTyping(event.target.value)}
              className={cn(FIELD_CLASS, textClassName)}
            />
          )}
        </div>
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
        icon={icon}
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
