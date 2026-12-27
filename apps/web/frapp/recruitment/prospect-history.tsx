"use client";

import { useState } from "react";
import type { RushContactKind } from "@repo/hooks";
import { RUSH_BID_VOTE_WORDS } from "@repo/hooks/rush-bid-vote-words";
import type {
  RushBidEvent,
  RushHistoryItem,
  RushHistoryMark,
} from "@repo/hooks/rush-prospect";
import { rushNewest } from "@repo/hooks/rush-prospect-pane";
import { History } from "@repo/ui/web/history";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { PAPER_CLASS } from "../ui/paper";
import { pressAttributes } from "../ui/press-name";
import { LinkButton } from "../ui/section-header";
import { S, type SymbolIcon } from "../ui/symbol";
import { BidVoteNamesPopover } from "./bid-vote-names";

export const KIND_SYMBOLS: Record<RushContactKind, SymbolIcon> = {
  text: S.thread,
  call: S.phone,
  in_person: S.people,
  social_dm: S.mention,
  email: S.email,
  event: S.remindAt,
};

const BID_SYMBOLS: Record<RushBidEvent, SymbolIcon> = {
  given: S.recruitment,
  joined: S.done,
  saidNo: S.close,
  invited: S.invite,
  voted: S.thumbsUp,
  votedAgainst: S.thumbsDown,
};

const symbolOf = (mark: RushHistoryMark): SymbolIcon => {
  switch (mark.kind) {
    case "signedUp":
      return S.qrCode;
    case "added":
      return S.invite;
    case "contact":
      return KIND_SYMBOLS[mark.contact];
    default:
      return BID_SYMBOLS[mark.event];
  }
};

/**
 * What has happened with them, the newest first. A vote's count has a lock
 * unless every member may read it, and where its names may be read too, the
 * line has people at its end and opens who gave each answer beside it.
 */
export function ProspectHistory({
  items,
}: {
  items: readonly RushHistoryItem[];
}) {
  const [all, setAll] = useState(false);
  const shown = rushNewest(items, all, "first");
  return (
    <>
      <History
        items={shown.items.map(({ id, mark, title, line, vote }) => {
          const Mark = symbolOf(mark);
          return {
            id,
            symbol: <Mark aria-hidden="true" className={QUIET_CLASS} />,
            title,
            line,
            end:
              vote && (vote.locked || vote.opensNames) ? (
                <span className="fr:flex fr:gap-1.5">
                  {vote.locked ? (
                    <S.lock aria-hidden="true" className={END_CLASS} />
                  ) : null}
                  {vote.opensNames ? (
                    <S.people aria-hidden="true" className={END_CLASS} />
                  ) : null}
                </span>
              ) : null,
            around: vote?.opensNames
              ? (drawn) => (
                  <BidVoteNamesPopover
                    nameId={vote.nameId}
                    trigger={
                      <button
                        type="button"
                        {...pressAttributes("Bid vote: who voted")}
                        className={cn(
                          PAPER_CLASS,
                          "fr:rounded-tile fr:hover:bg-fill-hover",
                          FOCUS_CLASS,
                        )}
                      >
                        {drawn}
                        <span className="fr:sr-only">
                          {RUSH_BID_VOTE_WORDS.showWhoVoted}
                        </span>
                      </button>
                    }
                  />
                )
              : undefined,
          };
        })}
      />
      {shown.showAll ? (
        <LinkButton
          track="prospect: all history"
          className="fr:self-start"
          onClick={() => setAll(true)}
        >
          {shown.showAll}
        </LinkButton>
      ) : null}
    </>
  );
}

const QUIET_CLASS = "fr:size-icon fr:text-text-muted";
const END_CLASS = "fr:size-icon-small fr:text-text-muted";
