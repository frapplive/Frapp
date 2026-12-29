"use client";

import type { ComponentProps, ReactNode } from "react";
import { START_WORDS } from "@repo/validation";
import { PRIVACY_URL, TERMS_URL } from "../legal-links";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { MadeRows as Made } from "@repo/ui/web/made-rows";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Refused as RefusedLine } from "@repo/ui/web/refused";
import { Later as StartLater } from "@repo/ui/web/start-later";
import { Aside, useAround } from "./stage";

const TITLE_CLASS = "fr:m-0 fr:font-semibold fr:text-balance fr:text-text";

/**
 * What a step says: its title and the line under it, the web's twin of the
 * phone's `frapp/start/words.tsx`. They step aside for a phone's keyboard,
 * which leaves the house and the field, unless they are what the field is
 * about (`stays`: where a code went), and there a narrow phone drops the title
 * too. `said` takes them away and keeps their place: they were true until the
 * reader did their part.
 */
export function Says({
  title,
  line,
  stays = false,
  said = false,
}: {
  title: ReactNode;
  line?: string | null;
  stays?: boolean;
  said?: boolean;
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
        <div
          className={cn("fr:flex fr:flex-col fr:gap-1", said && "fr:invisible")}
        >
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

/** The quiet way on, where the step's words stand. */
export const Later = (way: ComponentProps<typeof StartLater>) => (
  <StartLater {...way} beside={useAround().beside} />
);

/** What was refused, where the step's words stand. */
export const Refused = (what: ComponentProps<typeof RefusedLine>) => (
  <RefusedLine {...what} beside={useAround().beside} />
);

/** What is being made, where the step's words stand. */
export const MadeRows = (made: ComponentProps<typeof Made>) => (
  <Made {...made} beside={useAround().beside} />
);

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
 * The Terms line, with the two documents a press away: a press on the button
 * beside it agrees to them, so it is there whenever that can be pressed, over
 * the keyboard too.
 */
export function TermsLine() {
  const { lead, terms, middle, privacy, tail } = START_WORDS.terms;
  return (
    <SmallPrint>
      {lead}
      <Document href={TERMS_URL}>{terms}</Document>
      {middle}
      <Document href={PRIVACY_URL}>{privacy}</Document>
      {tail}
    </SmallPrint>
  );
}

/** What is true of a press on the button over it. */
export function SmallPrint({ children }: { children: ReactNode }) {
  const { beside } = useAround();
  return (
    <p
      className={cn(
        "fr:m-0 fr:max-w-picker-list fr:pt-0.5 fr:text-small fr:text-text-faint",
        !beside && "fr:mx-auto fr:text-center",
      )}
    >
      {children}
    </p>
  );
}

export function Document({
  href,
  children,
}: {
  href: string;
  children: string;
}) {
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
