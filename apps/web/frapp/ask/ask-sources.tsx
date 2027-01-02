"use client";

import { failureLine } from "@repo/hooks/error-copy";
import {
  createContext,
  useContext,
  useId,
  useState,
  type ComponentPropsWithRef,
  type ReactNode,
  type Ref,
} from "react";
import { askSourceSymbol } from "@repo/hooks/ask-symbols";
import { useFetchBackworkResource, useMinutesMeetings } from "@repo/hooks";
import {
  ASK_COPY,
  ASK_SOURCE_OPEN_FAILED,
  askSourceBackworkId,
  type AskAnswer,
  askSourceChip,
  askSourceSaid,
  askSourceOpenTarget,
  type AskSource,
} from "@repo/validation";
import { MessageMention } from "@repo/ui/web/message-words";
import { Source } from "@repo/ui/web/turn";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { errorToast } from "@repo/ui/web/toast";
import { saveBackworkFile } from "../resources/backwork/backwork-file";
import { askSourceHref } from "./source-href";
import { usePointWords } from "@repo/hooks/use-point-words";
import { Symbol } from "@repo/ui/web/symbol";
import { Link, useOpen } from "@repo/ui/web/page-move";
import { PaneKeyContext } from "../shell/use-address";
/**
 * An answer's sources: the numbered marker after each cited sentence, and the
 * sources folded into a count under the words (Paul, 2026-12-15), each opening
 * its source the one way (`SourceOpener`). Shared by an answer in Ask and an answer posted to
 * a channel (`AskPostedBody`).
 */

/** Called when a source under this answer is opened, to count it. */
export const SourceOpened = createContext<(() => void) | null>(null);

/** A marker's look: a small round number after the sentence it backs. */
const MARKER_CLASS =
  "fr:mx-0.5 fr:inline-flex fr:h-4.5 fr:min-w-4.5 fr:items-center fr:justify-center fr:rounded-full fr:border-0 fr:bg-house-gold-wash fr:px-1 fr:align-text-top fr:text-small fr:font-semibold fr:text-house-gold fr:no-underline";

/** The press round a row of the list, or an event to pick (`ask-card.tsx`). */
export const SOURCE_PRESS_CLASS = cn(
  "fr:flex fr:w-full fr:cursor-pointer fr:flex-col fr:rounded-tile fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-inherit fr:no-underline fr:transition-opacity fr:hover:opacity-over fr:active:opacity-pressed fr:disabled:cursor-default fr:disabled:opacity-disabled fr:aria-busy:opacity-pressed",
  FOCUS_CLASS,
);

/**
 * From an answer in a conversation, a message is read in the middle with that
 * conversation at its side. Every other source opens where its address does.
 */
function useReadBeside(source: AskSource, href: string | null) {
  const inPage = useContext(PaneKeyContext) !== null;
  const open = useOpen();
  if (!href || !inPage || askSourceOpenTarget(source)?.type !== "message") {
    return undefined;
  }
  return (event: { preventDefault: () => void }) => {
    event.preventDefault();
    open(href, "middle");
  };
}

/**
 * How one source opens, the one rule its marker and its row both follow: a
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
  const onNavigate = useReadBeside(source, href);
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
        onNavigate={onNavigate}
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
        pressClassName="fr:hover:bg-house-gold-line"
      >
        {() => number}
      </SourceOpener>
    </HoverWord>
  );
}

/** A channel the answer names, opening at the message cited from it. */
export function SourceMention({
  source,
  children,
}: {
  source: AskSource;
  children: ReactNode;
}) {
  const opened = useContext(SourceOpened);
  const href = askSourceHref(source);
  return (
    <MessageMention
      href={href ?? undefined}
      onOpen={opened}
      onNavigate={useReadBeside(source, href)}
    >
      {children}
    </MessageMention>
  );
}

/**
 * One source in the list: what kind it is by its sign, its name and the part
 * of it, and its day. The number its markers carry is in its accessible name.
 * A file is dimmed in place while its link is fetched: no spinner.
 */
function SourceRow({
  number,
  source,
  said,
}: {
  number: number;
  source: AskSource;
  said: string | null;
}) {
  const { name, part, when, meta } = askSourceChip(source, usePointWords());
  const symbol =
    askSourceBackworkId(source) === null ? askSourceSymbol(source) : "download";
  return (
    <li>
      <SourceOpener
        source={source}
        label={[`Source ${number}: ${name}`, said, meta]
          .filter(Boolean)
          .join(", ")}
        className="fr:block"
        pressClassName={SOURCE_PRESS_CLASS}
      >
        {() => (
          <Source
            icon={
              <Symbol
                name={symbol}
                size="regular"
                className="fr:text-text-muted"
              />
            }
            name={name}
            kind={part ?? said}
            day={when}
          />
        )}
      </SourceOpener>
    </li>
  );
}

/**
 * The button an answer's sources fold into (Paul, 2026-12-15), at the end
 * of the row under the answer, as ChatGPT's "Sources" and Perplexity's
 * "10 sources" sit. It opens the list in place (`AskSourceList`).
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
    <Button
      label={ASK_COPY.sources_count(sources.length)}
      size="small"
      track="Ask sources"
      aria-expanded={open}
      aria-controls={listId}
      data-state={open ? "open" : "closed"}
      onClick={onToggle}
    />
  );
}

/** The folded sources, open. */
export function AskSourceList({
  sources,
  citations = [],
  id,
}: Partial<Pick<AskAnswer, "citations">> & {
  sources: readonly AskSource[];
  id: string;
}) {
  return (
    <ol
      id={id}
      aria-label={ASK_COPY.sources}
      className="fr:m-0 fr:flex fr:w-full fr:list-none fr:flex-col fr:gap-2 fr:p-0"
    >
      {sources.map((source, index) => (
        <SourceRow
          key={source.id}
          number={index + 1}
          source={source}
          said={askSourceSaid(source, index, citations)}
        />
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
