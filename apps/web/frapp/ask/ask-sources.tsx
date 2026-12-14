"use client";

import Link from "next/link";
import { Download } from "lucide-react";
import {
  createContext,
  useContext,
  useState,
  type ComponentPropsWithRef,
  type ReactNode,
  type Ref,
} from "react";
import { useFetchBackworkResource, useMinutesMeetings } from "@repo/hooks";
import {
  ASK_SOURCE_OPEN_FAILED,
  askSourceBackworkId,
  askSourceChip,
  askSourceOpenTarget,
  type AskSource,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { toast } from "../ui/toast";
import { saveBackworkFile } from "../resources/backwork/backwork-file";
import { askSourceHref } from "./source-href";
import { usePointWords } from "@repo/hooks/use-point-words";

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
            .catch(() => toast({ line: ASK_SOURCE_OPEN_FAILED }))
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
  quote,
}: {
  number: number;
  source: AskSource | undefined;
  quote: string;
}) {
  if (!source) return null;
  const { name } = askSourceChip(source);
  // The words found in the source, on hover, so the claim can be checked.
  return (
    <HoverWord word={quote ? `${name}: "${quote}"` : name} verbatim>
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
}: {
  number: number;
  source: AskSource;
}) {
  const pointWords = usePointWords();
  const { name: words, when, meta } = askSourceChip(source, pointWords);
  const backwork = askSourceBackworkId(source) !== null;
  return (
    <li className="fr:max-w-full fr:min-w-0">
      <SourceOpener
        source={source}
        label={[`Source ${number}: ${words}`, meta].filter(Boolean).join(", ")}
        className={SOURCE_CHIP_CLASS}
        pressClassName="fr:transition-colors fr:hover:bg-fill-hover"
      >
        {(pending) => (
          <>
            <span
              aria-hidden="true"
              className="fr:shrink-0 fr:rounded-bar fr:bg-fill-active fr:px-1 fr:text-small fr:font-semibold fr:text-text-muted fr:tabular-nums"
            >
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
              <Download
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
