"use client";

import { failureLine } from "@repo/hooks/error-copy";
import Link from "next/link";
import {
  createContext,
  useContext,
  useId,
  useState,
  type ComponentPropsWithRef,
  type ReactNode,
  type Ref,
} from "react";
import { useFetchBackworkResource, useMinutesMeetings } from "@repo/hooks";
import {
  ASK_COPY,
  ASK_SOURCE_NUMBERS_SHOWN,
  ASK_SOURCE_OPEN_FAILED,
  askSourceBackworkId,
  askSourceChip,
  askSourceOpenTarget,
  type AskSource,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { errorToast } from "../ui/toast";
import { saveBackworkFile } from "../resources/backwork/backwork-file";
import { askSourceHref } from "./source-href";
import { usePointWords } from "@repo/hooks/use-point-words";
import { S } from "../ui/symbol";

/**
 * An answer's sources (R11Answer): the numbered marker after each cited
 * sentence and the chip under the words, each opening its source the one
 * way (`SourceOpener`). Shared by an answer in Ask and an answer posted to
 * a channel (`AskPostedBody`).
 */

/** Called when a source under this answer is opened, to count it. */
export const SourceOpened = createContext<(() => void) | null>(null);

/** A marker's look: a small squared number after the sentence it backs. */
const MARKER_CLASS =
  "fr:mx-0.5 fr:inline-flex fr:h-4.5 fr:min-w-4.5 fr:items-center fr:justify-center fr:rounded-mark fr:border-0 fr:bg-fill-active fr:px-1 fr:align-text-top fr:text-small fr:font-semibold fr:text-text-muted fr:no-underline";

/** A source chip's look. */
const SOURCE_CHIP_CLASS =
  "fr:inline-flex fr:h-chip fr:max-w-full fr:items-center fr:gap-1.5 fr:rounded-chip fr:border fr:border-line-strong fr:bg-transparent fr:pr-2.5 fr:pl-1.5 fr:text-meta fr:text-text fr:no-underline";

/** A source's look as a row of the folded list (`AskSourceList`). */
const SOURCE_ROW_CLASS =
  "fr:inline-flex fr:min-h-6 fr:max-w-full fr:items-center fr:gap-2 fr:rounded-mark fr:bg-transparent fr:pr-1.5 fr:text-meta fr:text-text fr:no-underline";

/** A source's number, on its chip, its row and the folded button. */
const NUMBER_CLASS =
  "fr:shrink-0 fr:rounded-bar fr:bg-fill-active fr:px-1 fr:text-small fr:font-semibold fr:text-text-muted fr:tabular-nums";

/**
 * How one source opens, the one rule its marker and its chip both follow: a
 * backwork file downloads, a source with a page opens it as a link that
 * counts `source_opened`, and any other is plain text. `children` is drawn
 * with whether a download is being fetched. Any other props (a `HoverWord`'s
 * ref and handlers) go on the element itself.
 */
function SourceOpener({
  source,
  label,
  className,
  pressClassName,
  children,
  ...rest
}: Omit<ComponentPropsWithRef<"button">, "children" | "className"> & {
  source: AskSource;
  /** Its accessible name: "Source 2: Chapter, Minutes, November 15". */
  label: string;
  className: string;
  /** Added when it opens something. */
  pressClassName: string;
  children: (pending: boolean) => ReactNode;
}) {
  const opened = useContext(SourceOpened);
  const fetchResource = useFetchBackworkResource();
  const [pending, setPending] = useState(false);
  // Minutes open on their meeting's page (3B12, #7290), found in the
  // minutes list, which is read only for a minutes source.
  const minutes = useMinutesMeetings({
    enabled: askSourceOpenTarget(source)?.type === "meeting",
  });
  const href = askSourceHref(source, minutes.byId);
  const backworkId = askSourceBackworkId(source);
  const pressableClass = cn(className, pressClassName, FOCUS_CLASS);
  if (backworkId) {
    // The answer never carries a link: a press asks for a fresh signed one,
    // so the member's access is checked again at that moment. The tab is
    // opened inside the press, before the fetch, so a popup blocker lets it
    // through; it is closed again if the file can't be had.
    return (
      <button
        type="button"
        {...rest}
        className={cn(pressableClass, "fr:cursor-pointer")}
        aria-label={`${label}. Download`}
        aria-busy={pending}
        onClick={() => {
          if (pending) return;
          opened?.();
          setPending(true);
          void saveBackworkFile(fetchResource, backworkId)
            .catch((error: unknown) =>
              errorToast({
                line: failureLine(error, ASK_SOURCE_OPEN_FAILED),
                track: "ask-sources: ask source open failed",
              }),
            )
            .finally(() => setPending(false));
        }}
      >
        {children(pending)}
      </button>
    );
  }
  const { ref, ...props } = rest;
  if (href) {
    return (
      <Link
        {...(props as ComponentPropsWithRef<"a">)}
        ref={ref as unknown as Ref<HTMLAnchorElement>}
        href={href}
        className={pressableClass}
        aria-label={label}
        onClick={() => opened?.()}
      >
        {children(false)}
      </Link>
    );
  }
  return (
    <span
      {...(props as ComponentPropsWithRef<"span">)}
      ref={ref as unknown as Ref<HTMLSpanElement>}
      className={className}
      aria-label={label}
    >
      {children(false)}
    </span>
  );
}

export function CitationMarker({
  number,
  source,
  quotes,
}: {
  number: number;
  source: AskSource | undefined;
  /** The words each citation it stands for found, in reading order. */
  quotes: readonly string[];
}) {
  if (!source) return null;
  const { name } = askSourceChip(source);
  const found = quotes.filter(Boolean).map((quote) => `"${quote}"`);
  // The words found in the source, on hover, so the claim can be checked.
  return (
    <HoverWord
      word={found.length > 0 ? `${name}: ${found.join(" ")}` : name}
      verbatim
    >
      <SourceOpener
        source={source}
        label={`Source ${number}: ${name}`}
        className={MARKER_CLASS}
        pressClassName="fr:hover:text-text"
      >
        {() => number}
      </SourceOpener>
    </HoverWord>
  );
}

/**
 * One source as a chip (R11Answer): the number its markers carry, its name
 * and when it is from. What kind of source it is goes in its accessible
 * name, so a long thread stays short.
 */
export function SourceChip({
  number,
  source,
  row = false,
}: {
  number: number;
  source: AskSource;
  /** Drawn as a row of the folded list rather than a chip. */
  row?: boolean;
}) {
  const pointWords = usePointWords();
  const { name: words, when, meta } = askSourceChip(source, pointWords);
  const backwork = askSourceBackworkId(source) !== null;
  return (
    <li className="fr:max-w-full fr:min-w-0">
      <SourceOpener
        source={source}
        label={[`Source ${number}: ${words}`, meta].filter(Boolean).join(", ")}
        className={row ? SOURCE_ROW_CLASS : SOURCE_CHIP_CLASS}
        pressClassName={
          row
            ? "fr:hover:underline"
            : "fr:transition-colors fr:hover:bg-fill-hover"
        }
      >
        {(pending) => (
          <>
            <span aria-hidden="true" className={NUMBER_CLASS}>
              {number}
            </span>
            <span className="fr:min-w-0 fr:truncate fr:font-semibold">
              {words}
            </span>
            {when ? (
              <span className="fr:shrink-0 fr:text-text-muted">{when}</span>
            ) : null}
            {backwork ? (
              // Dimmed in place while its link is fetched: no spinner (P4.2).
              <S.download
                aria-hidden="true"
                className={cn(
                  "fr:size-icon-small fr:shrink-0",
                  pending ? "fr:text-text-off" : "fr:text-text-muted",
                )}
              />
            ) : null}
          </>
        )}
      </SourceOpener>
    </li>
  );
}

/**
 * The button an answer's sources fold into (Paul, 2026-12-15), at the end
 * of the row under the answer, as ChatGPT's "Sources" and Perplexity's
 * "10 sources" sit: the first few numbers, then the count. It opens the
 * list in place (`AskSourceList`).
 */
export function AskSourcesButton({
  sources,
  open,
  onToggle,
  listId,
}: {
  sources: readonly AskSource[];
  open: boolean;
  onToggle: () => void;
  /** The list it opens, for `aria-controls`. */
  listId: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={listId}
      onClick={onToggle}
      className={cn(
        "fr:inline-flex fr:h-chip fr:cursor-pointer fr:items-center fr:gap-1.5 fr:rounded-full fr:border fr:border-line-strong fr:bg-transparent fr:pr-2.5 fr:pl-1.5 fr:text-meta fr:text-text fr:transition-colors fr:hover:bg-fill-hover",
        open && "fr:bg-fill-active",
        FOCUS_CLASS,
      )}
    >
      <span aria-hidden="true" className="fr:inline-flex fr:gap-0.5">
        {sources.slice(0, ASK_SOURCE_NUMBERS_SHOWN).map((source, index) => (
          <span key={source.id} className={NUMBER_CLASS}>
            {index + 1}
          </span>
        ))}
      </span>
      {ASK_COPY.sources_count(sources.length)}
    </button>
  );
}

/** The folded sources, open: one row each, its number, name and date. */
export function AskSourceList({
  sources,
  id,
}: {
  sources: readonly AskSource[];
  id: string;
}) {
  return (
    <ol
      id={id}
      aria-label={ASK_COPY.sources}
      className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:items-start fr:gap-1 fr:p-0"
    >
      {sources.map((source, index) => (
        <SourceChip key={source.id} number={index + 1} source={source} row />
      ))}
    </ol>
  );
}

/**
 * The button and its list together, for an answer drawn without the row of
 * actions (one posted to a channel).
 */
export function AskSourcesFold({ sources }: { sources: readonly AskSource[] }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (sources.length === 0) return null;
  return (
    <div className="fr:flex fr:flex-col fr:items-start fr:gap-2">
      <AskSourcesButton
        sources={sources}
        open={open}
        onToggle={() => setOpen((was) => !was)}
        listId={listId}
      />
      {open ? <AskSourceList sources={sources} id={listId} /> : null}
    </div>
  );
}
