"use client";

import type { ReactNode } from "react";
import { useFrappLinks } from "@repo/hooks/use-frapp-links";
import {
  FRAPP_LINK_COPY,
  frappLinkKey,
  frappLinkRow,
  frappLinkWebHref,
  type FrappLink,
  type FrappLinkKind,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { FactSymbol } from "../ui/fact-symbol";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { S } from "../ui/symbol";

/** Each kind's symbol; the phone's `event-attachments.tsx` draws the same. */
const KIND_ICONS: Record<FrappLinkKind, ReactNode> = {
  link: <S.link aria-hidden="true" />,
  document: <S.document aria-hidden="true" />,
  minutes: <S.minutes aria-hidden="true" />,
  event: <S.event aria-hidden="true" />,
  message: <S.message aria-hidden="true" />,
};

/**
 * What is attached to an event (#7924), under its head as today's event
 * page has them (`components/events/event-agenda.tsx`'s Attachments): a
 * row each, its kind's symbol, its live name and what it is
 * (`frappLinkRow`, the same words on the phone). A web link opens in a new
 * tab, a record opens its page; one the reader can't open, or that is
 * gone, is drawn with nothing to press, a lock on what isn't theirs. Adding
 * and removing come with #7974.
 */
export function EventAttachments({ links }: { links: readonly FrappLink[] }) {
  // Nothing attached, nothing drawn and nothing read.
  return links.length === 0 ? null : <AttachmentList links={links} />;
}

function AttachmentList({ links }: { links: readonly FrappLink[] }) {
  const { resolved, isLoading } = useFrappLinks(links);
  return (
    <section
      aria-label={FRAPP_LINK_COPY.attachments}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      <SectionHeader
        title={FRAPP_LINK_COPY.attachments}
        count={String(links.length)}
      />
      <Group>
        {links.map((link) => {
          const answer =
            link.kind === "link" ? undefined : resolved.get(frappLinkKey(link));
          const row = frappLinkRow(link, answer);
          const locked = link.kind !== "link" && answer?.state === "hidden";
          const lead = (
            <span className="fr:grid fr:size-face fr:place-items-center fr:rounded-tile fr:bg-fill-hover fr:text-text-muted">
              {KIND_ICONS[link.kind]}
            </span>
          );
          // Not pressable while its name is still on its way, so a record
          // the reader can't open is never a live link before it says so.
          // One the answer never came for opens, and its page decides.
          const opens = row.opens && !(row.pending && isLoading);
          const muted = row.pending || !row.opens;
          const title = (
            <span className={cn(muted ? "fr:text-text-muted" : undefined)}>
              {row.name}
            </span>
          );
          return (
            <Row
              key={link.id}
              lead={lead}
              title={title}
              meta={row.detail ?? undefined}
              href={
                opens && link.kind !== "link"
                  ? frappLinkWebHref(link)
                  : undefined
              }
              onOpen={
                opens && link.kind === "link"
                  ? () => window.open(link.url, "_blank", "noopener,noreferrer")
                  : undefined
              }
              trailing={
                locked ? (
                  <FactSymbol
                    icon={<S.lock />}
                    word={FRAPP_LINK_COPY.locked(link.kind)}
                  />
                ) : undefined
              }
            />
          );
        })}
      </Group>
    </section>
  );
}
