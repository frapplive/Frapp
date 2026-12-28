"use client";

import { useLayoutEffect, useRef } from "react";
import { useRushSignupsCard } from "@repo/hooks/rush-signups-card";
import { RUSH_SIGNUPS_WORDS as WORDS } from "@repo/hooks/rush-signups";
import {
  WEB_ADDRESS_PARAMS,
  type RushSignupsCardPayload,
} from "@repo/validation";
import { CardFoot, CardHead, CardPart, ChatCard } from "@repo/ui/web/chat-card";
import { PLACE_PATHS } from "../shell/pages";
import { Button } from "@repo/ui/web/button";
import { Face } from "@repo/ui/web/face";
import { Row } from "@repo/ui/web/row";
import { scrollWithin } from "@repo/ui/web/scroll-within";
import { LinkButton } from "@repo/ui/web/link-button";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { errorToast } from "@repo/ui/web/toast";
import { useChapterModules, usePaidWriteHold } from "./chapter-modules";

/** A prospect open in Recruitment, as the page addresses it. */
const prospectHref = (id: string) =>
  `${PLACE_PATHS.recruitment}?${WEB_ADDRESS_PARAMS.rush.prospect}=${encodeURIComponent(id)}`;

/**
 * The day's sign-ups in the recruitment channel (#5985,
 * `spec/behavior/ifc-recruitment.md` § What a submission does, 5): one card a
 * day, however many people sign up. Each row is a prospect with their class
 * and who referred them; it opens them in Recruitment, and its end says who
 * has them, or lets the viewer claim them.
 *
 * The message holds only the day. Who is on it, and what a row offers, is
 * the viewer's own recruitment read (`useRushSignupsCard`, which the phone's
 * card shares), so a viewer who can't see prospects gets the title alone.
 */
export function RushSignupsCard({
  payload,
}: {
  payload: RushSignupsCardPayload;
}) {
  const modules = useChapterModules();
  const { hold, loading } = usePaidWriteHold();
  const card = useRushSignupsCard(payload, {
    recruitmentOff: modules.status === "ready" && !modules.isEnabled("rush"),
    onRefused: (line) =>
      errorToast({ line, track: "rush-signups-card: claim refused" }),
  });
  const more = card.state === "ready" ? card.more : null;
  const head = useRef<HTMLDivElement>(null);
  const open = more?.open ?? false;
  // The conversation follows its newest message, so a list opened there would
  // leave the reader at its last row: the card is shown from its top instead.
  useLayoutEffect(() => {
    if (open) scrollWithin(head.current, { block: "start" });
  }, [open]);

  return (
    <ChatCard flush>
      <CardHead
        atRef={head}
        symbol="qrCode"
        title={card.title}
        count={card.state === "ready" ? card.count : null}
      />
      {card.state === "loading" ? (
        <CardPart rows>
          <Skeleton label={card.title}>
            <SkeletonRow lead="none" />
          </Skeleton>
        </CardPart>
      ) : null}
      {card.state === "failed" ? (
        <CardPart>
          <CardFoot
            over={null}
            end={
              <Button
                label={WORDS.tryAgain}
                size="small"
                pending={card.retrying}
                onClick={card.retry}
              />
            }
          >
            {WORDS.cardFailed}
          </CardFoot>
        </CardPart>
      ) : null}
      {card.state === "ready" && card.rows.length > 0 ? (
        <CardPart rows>
          <div role="list" aria-label={card.title}>
            {card.rows.map((row) => (
              <Row
                key={row.id}
                title={row.name}
                meta={row.line}
                wrap
                href={prospectHref(row.id)}
                track="rush-signups-card: prospect"
                trailing={
                  <>
                    {row.duplicate ? <StatusSymbol status="duplicate" /> : null}
                    {row.owner ? (
                      <Face
                        name={row.owner.name}
                        src={row.owner.src}
                        tint={row.owner.tint}
                      />
                    ) : row.claim ? (
                      <Button
                        label={WORDS.claim}
                        size="small"
                        unmet={hold}
                        pending={loading}
                        says={WORDS.claimFor(row.name)}
                        onClick={row.claim}
                      />
                    ) : null}
                  </>
                }
              />
            ))}
          </div>
        </CardPart>
      ) : null}
      {more ? (
        <CardPart>
          <div className="fr:flex">
            <LinkButton
              label={more.label}
              track="rush-signups-card: show all"
              onClick={more.toggle}
            />
          </div>
        </CardPart>
      ) : null}
    </ChatCard>
  );
}
