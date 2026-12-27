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
import {
  FOCUS_INSIDE_CLASS,
  FOCUS_ON_PAPER_CLASS,
  REACH_CLASS,
} from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { PaperField } from "@repo/ui/web/paper-field";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * The box a part of a record sits in while it can be changed where it is
 * drawn, on its paper: the same inset and edges whether it reads or is being
 * typed in, so starting to type moves no word (Paul, 2026-12-16: "I don't
 * want to watch my app redraw the whole screen just to edit the title").
 */
const BOX_CLASS =
  "fr:relative fr:flex fr:items-start fr:gap-1.5 fr:rounded-control fr:ring-1 fr:ring-inset fr:px-2 fr:py-1 fr:text-left fr:font-sans";

/**
 * While it reads: a hover fills it and shows the pencil, so a person can see
 * it can be changed before pressing it (Paul, 2026-12-16: hovering over it
 * should "indicate that it's editable in place"). It is as wide as its words,
 * so the tint and its hover word sit on what is pointed at. While its popover
 * is open (the event's when) it reads as being typed in. With no hover
 * (touch), the pencil always shows.
 */
const READ_CLASS = cn(
  BOX_CLASS,
  "fr:group fr:w-fit fr:max-w-full fr:cursor-text fr:border-0 fr:bg-transparent fr:ring-transparent fr:text-inherit fr:transition-colors",
  REACH_CLASS,
);

/** While it is typed in: the fill, and a line round it in the ticket's ink. */
const EDIT_CLASS = cn(BOX_CLASS, "fr:cursor-text");

/** The two parts of a ticket: its bright end, and the rest in the dark. */
type InPlaceOn = "end" | "ticket";

const READ_ON_CLASSES = {
  end: cn(
    "fr:hover:bg-paper-label fr:data-[state=open]:ring-paper-ink-muted fr:data-[state=open]:bg-paper-label",
    FOCUS_ON_PAPER_CLASS,
  ),
  ticket: cn(
    "fr:hover:bg-paper-label-night fr:data-[state=open]:ring-paper-ink-light fr:data-[state=open]:bg-paper-label-night",
    FOCUS_INSIDE_CLASS,
  ),
} as const satisfies Record<InPlaceOn, string>;
const EDIT_ON_CLASSES = {
  end: "fr:bg-paper-label",
  ticket: "fr:bg-paper-label-night",
} as const satisfies Record<InPlaceOn, string>;
/** For words that are always a field: the fill for a hover, and both while typing. */
const FIELD_ON_CLASSES = {
  end: "fr:hover:bg-paper-label fr:focus-within:bg-paper-label fr:focus-within:ring-paper-ink-muted",
  ticket:
    "fr:hover:bg-paper-label-night fr:focus-within:bg-paper-label-night fr:focus-within:ring-paper-ink-light",
} as const satisfies Record<InPlaceOn, string>;
const RING_CLASSES = {
  end: "fr:ring-paper-ink-muted",
  ticket: "fr:ring-paper-ink-light",
} as const satisfies Record<InPlaceOn, string>;
const WRONG_RING_CLASSES = {
  end: "fr:ring-paper-ink-rust",
  ticket: "fr:ring-paper-ink-late",
} as const satisfies Record<InPlaceOn, string>;
const QUIET_CLASSES = {
  end: "fr:text-paper-ink-muted",
  ticket: "fr:text-paper-ink-light",
} as const satisfies Record<InPlaceOn, string>;
const INK_CLASSES = {
  end: "fr:text-paper-ink",
  ticket: "fr:text-paper-ink-light",
} as const satisfies Record<InPlaceOn, string>;

const PENCIL_CLASS =
  "fr:flex fr:shrink-0 fr:items-center fr:opacity-hidden fr:transition-opacity fr:duration-micro fr:group-hover:opacity-shown fr:group-focus-visible:opacity-shown fr:pointer-coarse:opacity-shown";

/** Words give way to the pencil: the paper's own never shrink. */
const WORDS_CLASS = "fr:min-w-0 fr:shrink";

/** The box hangs out past its words, so they stay in line with the ticket's. */
function Hung({ children }: { children: ReactNode }) {
  return <div className="fr:-mx-2 fr:-my-1">{children}</div>;
}

/**
 * The same box round words that are always a field, as a settings page's
 * are: they read as themselves until pointed at or typed in.
 */
export function InPlaceField({
  on,
  children,
}: {
  on: InPlaceOn;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        BOX_CLASS,
        "fr:-mx-2 fr:-my-1 fr:min-w-0 fr:flex-1 fr:cursor-text fr:ring-transparent fr:transition-colors",
        FIELD_ON_CLASSES[on],
      )}
    >
      {children}
    </span>
  );
}

/** The pencil at a line's end, on the first of its words by a zero-width space. */
function Pencil({ on }: { on: InPlaceOn }) {
  return (
    <span aria-hidden="true" className={cn(PENCIL_CLASS, QUIET_CLASSES[on])}>
      {"\u200b"}
      <Symbol name="edit" size="small" />
    </span>
  );
}

/**
 * What is wrong with it, under its red edge. The words are the ticket's own
 * ink: a red is too faint to read on some of the colors it has.
 */
function Problem({ on, children }: { on: InPlaceOn; children: ReactNode }) {
  return (
    <p
      role="alert"
      className={cn(
        "fr:m-0 fr:px-2 fr:pt-1 fr:text-meta fr:font-semibold",
        INK_CLASSES[on],
      )}
    >
      {children}
    </p>
  );
}

/**
 * The same line for someone who may change it once its reads land: the
 * pencil's room is held, so the words break where they will then.
 */
export function InPlaceSoon({
  at: atClass,
  on = "ticket",
  children,
}: {
  at?: string;
  on?: InPlaceOn;
  children: ReactNode;
}) {
  return (
    <Hung>
      <div
        className={cn(
          READ_CLASS,
          READ_ON_CLASSES[on],
          "fr:pointer-events-none",
        )}
      >
        <div className={cn(atClass, WORDS_CLASS)}>{children}</div>
        <span aria-hidden="true" className="fr:size-icon-small fr:shrink-0" />
      </div>
    </Hung>
  );
}

/**
 * A part of a record that can be changed where it is read, as it reads: its
 * words, the pencil at the end, and its hover word saying what a press does
 * ("Rename"). It takes a ref and spreads its props, so a popover can open
 * from it (the event page's when).
 *
 * The hover word shows for a hover and for focus a person moved there. Focus
 * put back by the page (a save, a popover closing) shows none, so a word
 * never stays up over a line the pointer has left.
 */
export function InPlaceReader({
  word,
  at: atClass,
  on = "ticket",
  problem,
  children,
  ref,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "className"> & {
  /** What pressing it does, in two to four words. `null` while it is open. */
  word: string | null;
  /** What the words wear. */
  at?: string;
  on?: InPlaceOn;
  problem?: string | null;
}) {
  const own = useRef<HTMLButtonElement | null>(null);
  const [tip, setTip] = useState(false);
  return (
    <Hung>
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
          className={cn(READ_CLASS, READ_ON_CLASSES[on])}
        >
          <span className={cn(atClass, WORDS_CLASS)}>{children}</span>
          <Pencil on={on} />
        </button>
      </HoverWord>
      {problem ? <Problem on={on}>{problem}</Problem> : null}
    </Hung>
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
  at,
  on = "ticket",
  value,
  label,
  placeholder,
  multiline = false,
  maxLength,
  problem,
  onCommit,
  onOpen,
}: {
  /** What the words wear, kept while they are typed in. */
  at: string;
  on?: InPlaceOn;
  /** What is stored. */
  value: string;
  /** What pressing it does, for its hover word and a screen reader: "Rename". */
  label: string;
  /** What an empty one says, for whoever may fill it: "Add where". */
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
  problem?: string | null;
  onCommit: (next: string) => Promise<boolean>;
  /** As the field opens: a page takes an earlier problem away. */
  onOpen?: () => void;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  // While a save is on its way: Escape can't take back what is already sent.
  const [sending, setSending] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const reader = useRef<HTMLButtonElement>(null);
  // Leaving by Escape, or by a save, must not save again on the blur.
  const settled = useRef(false);

  useLayoutEffect(() => {
    if (typing === null) return;
    const node = field.current;
    if (!node || document.activeElement === node) return;
    node.focus();
    node.setSelectionRange(node.value.length, node.value.length);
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

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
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
    return (
      <Hung>
        <div
          className={cn(
            EDIT_CLASS,
            EDIT_ON_CLASSES[on],
            problem ? WRONG_RING_CLASSES[on] : RING_CLASSES[on],
          )}
          onPointerDown={(event) => {
            // A press on the tint, past the words, still types in them.
            if (event.target === event.currentTarget) {
              event.preventDefault();
              field.current?.focus();
            }
          }}
        >
          <PaperField
            ref={field}
            at={at}
            on={on}
            breaks={multiline}
            value={typing}
            onChange={setTyping}
            label={label}
            placeholder={placeholder}
            maxLength={maxLength}
            aria-invalid={problem ? true : undefined}
            aria-busy={sending || undefined}
            readOnly={sending}
            onKeyDown={onKeyDown}
            onBlur={() => void commit(false)}
          />
        </div>
        {problem ? <Problem on={on}>{problem}</Problem> : null}
      </Hung>
    );
  }

  const empty = value.trim() === "";
  return (
    <InPlaceReader
      ref={reader}
      // An empty one already says what a press does ("Add where").
      word={empty ? null : label}
      at={at}
      on={on}
      problem={problem}
      // The words are its name, so a screen reader hears what it is and
      // what pressing it does.
      aria-label={empty ? (placeholder ?? label) : `${label}: ${value}`}
      onClick={() => {
        settled.current = false;
        onOpen?.();
        setTyping(value);
      }}
    >
      {empty ? <span className={QUIET_CLASSES[on]}>{placeholder}</span> : value}
    </InPlaceReader>
  );
}
