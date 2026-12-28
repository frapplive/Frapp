"use client";

import type { ComponentProps } from "react";
import type { FindFlow } from "@repo/hooks/use-find-flow";
import { START_WORDS } from "@repo/validation";
import { FindCard, FindRow, FindWords, Opens } from "@repo/ui/web/find-card";
import { LinkButton } from "@repo/ui/web/link-button";
import type { Leaving } from "../leaving";
import { useAround } from "../stage";

/** A card over the house, or over the words beside it, which it stands off. */
export const Card = (card: ComponentProps<typeof FindCard>) => (
  <FindCard {...card} lifted={useAround().beside} />
);

/** The invites sent to this account's own address. */
export function Invites({ flow }: { flow: FindFlow }) {
  return (
    <Card>
      {flow.invites.map(({ id, name, from, open }, index) => (
        <FindRow
          key={id}
          track="find-chapter: open an invite"
          label={`${name}, ${from}`}
          ruled={index > 0}
          onClick={open}
        >
          <FindWords title={name} detail={from} />
          <Opens />
        </FindRow>
      ))}
    </Card>
  );
}

/**
 * Signed in with an address Apple made up (#5775): a chapter that has them by
 * their own can't find them, so the way to come in as themselves is beside it.
 */
export function RelayCard({ leaving }: { leaving: Leaving }) {
  return (
    <Card>
      <div className="fr:flex fr:flex-col fr:items-start fr:gap-2 fr:p-3.5">
        <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
          {START_WORDS.relay}
        </p>
        <LinkButton
          tone="words"
          underlined
          label={START_WORDS.otherSignIn}
          pending={leaving.busy}
          onClick={leaving.out}
        />
      </div>
    </Card>
  );
}
