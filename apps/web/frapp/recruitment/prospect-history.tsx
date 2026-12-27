"use client";

import type { RushContactKind } from "@repo/hooks";
import { RUSH_BID_VOTE_WORDS } from "@repo/hooks/rush-bid-vote-words";
import type {
  RushBidEvent,
  RushHistoryItem,
  RushHistoryMark,
} from "@repo/hooks/rush-prospect";
import { useRushNewest } from "@repo/hooks/rush-prospect-pane";
import { History } from "@repo/ui/web/history";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { PAPER_CLASS } from "../ui/paper";
import { pressAttributes } from "@repo/ui/web/press-name";
import { LinkButton } from "@repo/ui/web/link-button";
import { Symbol, type SymbolName } from "@repo/ui/web/symbol";
import { BidVoteNamesPopover } from "./bid-vote-names";

export const KIND_SYMBOLS: Record<RushContactKind, SymbolName> = {
  text: "thread",
  call: "phone",
  in_person: "people",
  social_dm: "mention",
  email: "email",
  event: "remindAt",
};

const BID_SYMBOLS: Record<RushBidEvent, SymbolName> = {
  given: "recruitment",
  joined: "done",
  saidNo: "close",
  invited: "invite",
  voted: "thumbsUp",
  votedAgainst: "thumbsDown",
};

const symbolOf = (mark: RushHistoryMark): SymbolName => {
  switch (mark.kind) {
    case "signedUp":
      return "qrCode";
    case "added":
      return "invite";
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
  const shown = useRushNewest(items, "first");
  return (
    <>
      <History
        items={shown.items.map(({ id, mark, title, line, vote }) => {
          return {
            id,
            symbol: <Symbol name={symbolOf(mark)} className={QUIET_CLASS} />,
            title,
            line,
            end:
              vote && (vote.locked || vote.opensNames) ? (
                <span className="fr:flex fr:gap-1.5">
                  {vote.locked ? (
                    <Symbol
                      name="lock"
                      size="small"
                      className="fr:text-text-muted"
                    />
                  ) : null}
                  {vote.opensNames ? (
                    <Symbol
                      name="people"
                      size="small"
                      className="fr:text-text-muted"
                    />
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
        <div className="fr:flex fr:self-start">
          <LinkButton
            label={shown.showAll.label}
            track="prospect: all history"
            onClick={shown.showAll.show}
          />
        </div>
      ) : null}
    </>
  );
}

const QUIET_CLASS = "fr:size-icon fr:text-text-muted";
