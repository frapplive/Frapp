"use client";

import { useState, type ReactNode } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import type { RushBidVoteNamesTab } from "@repo/hooks/rush-bid-vote";
import { RUSH_BID_VOTE_WORDS as WORDS } from "@repo/hooks/rush-bid-vote-words";
import { useRushBidVoteNames } from "@repo/hooks/use-rush-bid-vote";
import { space } from "@repo/theme/tokens";
import type { RushBidVoteAnswer } from "@repo/validation";
import { bidVoteAddress } from "../shell/pages";
import { cn } from "../ui/cn";
import { Face } from "@repo/ui/web/face";
import { LinkButton } from "@repo/ui/web/link-button";
import { useRouter } from "@repo/ui/web/page-move";
import { Popover } from "@repo/ui/web/popover";
import { Tabs } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";

/** As many people as the panel shows before it scrolls. */
const PEOPLE_SHOWN = 6;

/**
 * Who gave each answer on a name the chapter has voted on (#7674): Yes, No
 * and Abstained, each with its count. On the vote's page, and in a popover
 * from a row or from a prospect's history. Only somebody the vote shows its
 * names to has a way in (`opensNames`), and the API answers nobody else.
 *
 * It is as tall as its longest list, so nothing around it moves between tabs.
 */
export function BidVoteNames({
  nameId,
  className,
}: {
  nameId: string;
  /** The card it is drawn on, where it isn't in a popover. */
  className?: string;
}) {
  const names = useRushBidVoteNames(nameId);
  const [answer, setAnswer] = useState<RushBidVoteAnswer>("yes");
  if (names.failed) {
    return (
      <div className="fr:w-full">
        <ErrorCard title={WORDS.namesFailed} onRetry={names.tryAgain} />
      </div>
    );
  }
  const { tabs } = names;
  const longest = Math.max(1, ...(tabs ?? []).map((tab) => tab.people.length));
  return (
    <div className={cn("fr:pt-3.5 fr:text-left", className)}>
      {tabs ? (
        <Tabs
          stretch={false}
          label={WORDS.whoVoted}
          value={answer}
          onChange={setAnswer}
          tabs={tabs.map((tab) => ({
            value: tab.answer,
            label: tab.label,
            content: <People people={tab.people} longest={longest} />,
          }))}
        />
      ) : (
        // As tall as a full list under its tabs, so a popover opens on the
        // side of its button that has the room.
        <Skeleton label={WORDS.whoVoted}>
          <SkeletonRow size="compact" />
          <div className="fr:min-h-picker-list">
            {Array.from({ length: PEOPLE_SHOWN }, (_, at) => (
              <SkeletonRow key={at} size="compact" />
            ))}
          </div>
        </Skeleton>
      )}
    </div>
  );
}

function People({
  people,
  longest,
}: {
  people: RushBidVoteNamesTab["people"];
  longest: number;
}) {
  const faces = useMemberDisplayNames();
  return (
    <div
      style={{ minHeight: Math.min(longest, PEOPLE_SHOWN) * space[12] }}
      className={cn(
        "fr:max-h-picker-list fr:overflow-y-auto fr:overscroll-contain",
        // More under the edge, and room to scroll the last one clear of it.
        people.length > PEOPLE_SHOWN &&
          "fr:mask-b-from-85% fr:mask-b-to-100% fr:pb-6",
      )}
    >
      {people.length === 0 ? (
        <EmptyLine line={WORDS.nobody} />
      ) : (
        <ul className="fr:m-0 fr:list-none fr:p-0">
          {people.map(({ user_id: id, display_name: name }) => (
            <li
              key={id}
              className="fr:flex fr:h-12 fr:items-center fr:gap-3.5 fr:px-4"
            >
              <Face
                size="medium"
                name={name}
                src={faces.avatarFor(id)}
                tint={faces.avatarTintFor(id)}
              />
              <span className="fr:min-w-0 fr:truncate fr:text-body fr:text-text">
                {name}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The same, from the button that asks for it. */
export function BidVoteNamesPopover({
  nameId,
  linksToVote = false,
  trigger,
  align,
}: {
  nameId: string;
  /** Away from the vote: the way to it, for a reader who may open it. */
  linksToVote?: boolean;
  trigger: ReactNode;
  align?: "start" | "center" | "end";
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      label={WORDS.whoVoted}
      align={align}
      width="wide"
      padded={false}
    >
      <BidVoteNames nameId={nameId} />
      {linksToVote ? (
        <VoteLink nameId={nameId} onLeave={() => setOpen(false)} />
      ) : null}
    </Popover>
  );
}

function VoteLink({
  nameId,
  onLeave,
}: {
  nameId: string;
  onLeave: () => void;
}) {
  const { voteId } = useRushBidVoteNames(nameId);
  const router = useRouter();
  return voteId ? (
    <div className="fr:flex fr:border-t fr:border-line fr:px-4 fr:py-3">
      <LinkButton
        label={WORDS.openVote}
        opens
        onClick={() => {
          onLeave();
          router.push(bidVoteAddress(voteId));
        }}
      />
    </div>
  ) : null;
}
