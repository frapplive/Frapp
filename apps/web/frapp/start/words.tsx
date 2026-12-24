"use client";

import type { ReactNode } from "react";
import { START_WORDS } from "@repo/validation";
import { PRIVACY_URL, TERMS_URL } from "../legal-links";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { pressAttributes } from "../ui/press-name";
import { Aside, useAround } from "./stage";

const TITLE_CLASS = "fr:m-0 fr:font-semibold fr:text-balance fr:text-text";

/**
 * What a step says: its title and the line under it, the web's twin of the
 * phone's `frapp/start/words.tsx`. They step aside for a phone's keyboard,
 * which leaves the house and the field, unless they are what the field is
 * about (`stays`: where a code went), and there a narrow phone drops the title
 * too.
 */
export function Says({
  title,
  line,
  stays = false,
}: {
  title: ReactNode;
  line?: string | null;
  stays?: boolean;
}) {
  const { beside, narrow } = useAround();
  const small = stays || narrow;
  const heading = (
    <h1
      className={cn(
        TITLE_CLASS,
        beside
          ? "fr:text-display"
          : small
            ? "fr:text-center fr:text-heading"
            : "fr:text-center fr:text-display-small",
      )}
    >
      {title}
    </h1>
  );
  const under = line ? (
    <p
      className={cn(
        "fr:m-0 fr:text-body fr:wrap-anywhere fr:text-text-muted",
        !beside && "fr:text-center",
      )}
    >
      {line}
    </p>
  ) : null;
  if (!stays) {
    return (
      <Aside>
        <div className="fr:flex fr:flex-col fr:gap-1">
          {heading}
          {under}
        </div>
      </Aside>
    );
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      {narrow ? <Aside>{heading}</Aside> : heading}
      {under}
    </div>
  );
}

/**
 * The quiet way on: words under the main button, never a second full button
 * (Paul, 2026-12-23: "Make the "later" options in onboarding a subtle option
 * below. Not another full button").
 */
export function Later({
  label,
  onClick,
  href,
  lead,
  held = false,
  track,
  strong = false,
}: {
  label: string;
  onClick?: () => void;
  /** Somewhere outside Frapp instead of a press: a tab of its own, or mail. */
  href?: string;
  /** Before its words: what it changes, as it is now. */
  lead?: ReactNode;
  /** It can't be done yet, and its words say when. */
  held?: boolean;
  /** Its recorded name, where the label is built at runtime. */
  track?: string;
  /** One of a pair with nothing over them (Find your chapter's). */
  strong?: boolean;
}) {
  const { beside } = useAround();
  const className = cn(
    // Its press is taller than its words, which sit close under the button.
    "fr:-mt-1 fr:-mb-1.5 fr:inline-flex fr:min-h-touch fr:max-w-full fr:items-center fr:gap-2 fr:rounded-control fr:border-0 fr:bg-transparent fr:font-sans fr:text-label fr:font-medium fr:wrap-anywhere fr:tabular-nums",
    beside ? "fr:self-start fr:px-0" : "fr:self-center fr:px-4",
    held
      ? "fr:cursor-default fr:text-text-faint"
      : cn(
          "fr:cursor-pointer fr:hover:text-text fr:active:text-text",
          strong ? "fr:text-text" : "fr:text-text-muted",
        ),
    FOCUS_CLASS,
  );
  if (href) {
    return (
      <a
        {...pressAttributes(track ?? label)}
        href={href}
        {...(href.startsWith("mailto:")
          ? null
          : { target: "_blank", rel: "noopener noreferrer" })}
        className={cn("fr:no-underline", className)}
      >
        {lead}
        {label}
      </a>
    );
  }
  return (
    <button
      {...pressAttributes(track ?? label, held ? "greyed" : undefined)}
      type="button"
      disabled={held}
      onClick={onClick}
      className={className}
    >
      {lead}
      {label}
    </button>
  );
}

/** Two quiet ways on, side by side with a hairline between them. */
export function LaterPair({ children }: { children: [ReactNode, ReactNode] }) {
  const { beside } = useAround();
  return (
    <Aside>
      <div
        className={cn(
          "fr:flex",
          beside ? "fr:gap-4" : "fr:justify-center fr:gap-1",
        )}
      >
        {children[0]}
        <span
          aria-hidden="true"
          className="fr:my-2.5 fr:w-px fr:bg-line-strong"
        />
        {children[1]}
      </div>
    </Aside>
  );
}

/**
 * What was refused, under the field it was typed in. Its line is there before
 * it says anything, in the space a button keeps from its field, so nothing
 * moves as it comes and goes (#8311).
 */
export function Refused({
  id,
  apart = false,
  children,
}: {
  /** What the field it is about points at (`Field`'s `wrong`). */
  id?: string;
  /** Quiet words come next and not a button, whose space it would be in. */
  apart?: boolean;
  children: string | null;
}) {
  const { beside } = useAround();
  return (
    <p
      // On the page before what it says is, which is what gets it read out.
      role="alert"
      id={id}
      className={cn(
        "fr:m-0 fr:min-h-lh fr:text-meta fr:text-bad",
        !beside && "fr:text-center",
        apart
          ? !beside && "fr:-my-1"
          : beside
            ? "fr:-mt-3.5 fr:-mb-4"
            : "fr:-mt-3 fr:-mb-3.5",
      )}
    >
      {children}
    </p>
  );
}

/**
 * The Terms line, with the two documents a press away: a press on the button
 * beside it agrees to them, so it is there whenever that can be pressed, over
 * the keyboard too.
 */
export function TermsLine() {
  const { beside } = useAround();
  const { lead, terms, middle, privacy, tail } = START_WORDS.terms;
  return (
    <p
      className={cn(
        "fr:m-0 fr:max-w-picker-list fr:pt-0.5 fr:text-small fr:text-text-faint",
        !beside && "fr:mx-auto fr:text-center",
      )}
    >
      {lead}
      <Document href={TERMS_URL}>{terms}</Document>
      {middle}
      <Document href={PRIVACY_URL}>{privacy}</Document>
      {tail}
    </p>
  );
}

function Document({ href, children }: { href: string; children: string }) {
  return (
    <a
      {...pressAttributes(children)}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "fr:rounded-chip fr:text-text-muted fr:underline fr:underline-offset-2 fr:hover:text-text",
        FOCUS_CLASS,
      )}
    >
      {children}
    </a>
  );
}
