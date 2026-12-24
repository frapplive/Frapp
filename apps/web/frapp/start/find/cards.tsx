"use client";

import type { ReactNode } from "react";
import type { FindFlow } from "@repo/hooks/use-find-flow";
import { START_WORDS } from "@repo/validation";
import { cn } from "../../ui/cn";
import { FOCUS_CLASS, FOCUS_INSIDE_CLASS, REACH_CLASS } from "../../ui/focus";
import { pressAttributes } from "../../ui/press-name";
import { S } from "../../ui/symbol";
import type { Leaving } from "../leaving";
import { useAround } from "../stage";

/**
 * A card over the house, or over the words beside it. What is in it scrolls
 * when there is more than there is room for; `foot` stays.
 */
export function Card({
  children,
  foot,
}: {
  children: ReactNode;
  foot?: ReactNode;
}) {
  const { beside } = useAround();
  return (
    <div
      className={cn(
        "fr:flex fr:min-h-0 fr:flex-col fr:overflow-hidden fr:rounded-bubble fr:border fr:border-line-strong fr:bg-raised",
        // Over a phone's field it would fall on what is typed.
        beside && "fr:shadow-float",
      )}
    >
      <div className="fr:min-h-0 fr:overflow-y-auto fr:overscroll-contain">
        {children}
      </div>
      {foot}
    </div>
  );
}

/** A line of a card, and what it opens. */
export function CardRow({
  id,
  track,
  label,
  lit = false,
  ruled = false,
  onClick,
  children,
}: {
  id?: string;
  track: string;
  /** All of it, for a screen reader. */
  label: string;
  /** The one Enter takes, while a field drives the card. */
  lit?: boolean;
  /** A hairline over it. */
  ruled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      {...pressAttributes(track)}
      id={id}
      type="button"
      aria-label={label}
      // A press leaves the cursor where it is, and a phone's keyboard up.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "fr:flex fr:min-h-composer fr:w-full fr:cursor-pointer fr:items-center fr:gap-3 fr:border-0 fr:px-3.5 fr:py-2.5 fr:text-left fr:font-sans fr:text-text fr:hover:bg-fill-hover fr:active:bg-fill-active",
        lit ? "fr:bg-fill-active" : "fr:bg-transparent",
        ruled && RULED_CLASS,
        FOCUS_INSIDE_CLASS,
      )}
    >
      {children}
    </button>
  );
}

const RULED_CLASS = "fr:border-t fr:border-line";

/** What a row is called, and what tells it from the next. */
export function RowWords({
  title,
  detail,
  status,
}: {
  title: string;
  detail?: string | null;
  status?: string;
}) {
  return (
    <span className="fr:min-w-0 fr:flex-1">
      <span className="fr:line-clamp-2 fr:text-body fr:font-semibold fr:wrap-anywhere">
        {title}
      </span>
      {detail ? (
        <span className="fr:line-clamp-2 fr:text-meta fr:text-text-muted">
          {detail}
        </span>
      ) : null}
      {status ? (
        <span className="fr:block fr:text-meta fr:text-text-faint">
          {status}
        </span>
      ) : null}
    </span>
  );
}

/** The mark at the end of a row that opens something. */
export function Opens() {
  return (
    <S.open
      aria-hidden="true"
      className="fr:size-icon fr:shrink-0 fr:text-text-muted"
    />
  );
}

/** The invites sent to this account's own address. */
export function Invites({ flow }: { flow: FindFlow }) {
  return (
    <Card>
      {flow.invites.map(({ token, chapter_name: name, invited_by }, index) => {
        const from = START_WORDS.inviteFrom(invited_by ?? null);
        return (
          <CardRow
            key={token}
            track="find-chapter: open an invite"
            label={`${name}, ${from}`}
            ruled={index > 0}
            onClick={() => flow.openInvite(token)}
          >
            <RowWords title={name} detail={from} />
            <Opens />
          </CardRow>
        );
      })}
    </Card>
  );
}

/**
 * Signed in with an address Apple made up (#5775): why their chapter may not
 * find them, and the way to come in as themselves.
 */
export function RelayCard({ leaving }: { leaving: Leaving }) {
  return (
    <Card>
      <div className="fr:flex fr:flex-col fr:items-start fr:gap-2 fr:p-3.5">
        <div className="fr:flex fr:flex-col fr:gap-0.5">
          <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
            {START_WORDS.relayTitle}
          </p>
          <p className="fr:m-0 fr:text-label fr:text-text-muted">
            {START_WORDS.relayLine}
          </p>
        </div>
        <LinkWords held={leaving.busy} onClick={leaving.out}>
          {START_WORDS.otherSignIn}
        </LinkWords>
      </div>
    </Card>
  );
}

/** Words that are pressed, in a line of others or in a card. */
export function LinkWords({
  quiet = false,
  held = false,
  track,
  onClick,
  children,
}: {
  /** In the line's own size. */
  quiet?: boolean;
  held?: boolean;
  track?: string;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      {...pressAttributes(track ?? children, held ? "busy" : undefined)}
      type="button"
      disabled={held}
      onClick={onClick}
      className={cn(
        "fr:shrink-0 fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:font-semibold fr:text-text fr:underline fr:underline-offset-2 fr:hover:text-text-muted fr:disabled:cursor-default fr:disabled:text-text-faint",
        quiet ? "fr:text-meta" : "fr:text-label",
        FOCUS_CLASS,
        REACH_CLASS,
      )}
    >
      {children}
    </button>
  );
}
