"use client";

import { ChoiceMark } from "../ui/choice-mark";
import {
  composerCardEditLabel,
  composerCardLanded,
  composerCardThing,
  markComposerCardLanded,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import { composerAnatomy, curve, motion } from "@repo/theme/tokens";
import { COMPOSER_CARD_WORDS } from "@repo/validation";
import { useEffect, useRef } from "react";
import { eventColorOf } from "../ui/chip";
import { cn } from "../ui/cn";
import { COMPOSER_GLYPH } from "../ui/composer-glyphs";
import { Button } from "../ui/button";
import { EmojiText } from "../ui/emoji";
import { IconButton } from "../ui/icon-button";
import { EVENT_COLOR_CLASSES } from "../ui/chip";
import { usePrefersReducedMotion } from "../ui/reduced-motion";
import { S } from "../ui/symbol";

const RemoveGlyph = COMPOSER_GLYPH[composerAnatomy.glyph.remove];

/**
 * The line under a waiting card about who here won't see it whole: a
 * document's "2 of 30 here can't open this" (#8187), an event's "Zach isn't
 * invited, so it shows as a private event." (#8279), with the button that
 * fixes it where the sender may (Invite, See who).
 */
export type WaitingCardWarn = {
  line: string;
  action?: { label: string; onPress: () => void } | null;
};

const SETTLE = `cubic-bezier(${curve[motion.signature.curve].join(", ")})`;
const OUT = `cubic-bezier(${curve[motion.micro.curve].join(", ")})`;

/**
 * The card waiting inside the composer's box, over the words, until Send
 * (#8187; the Send in chat design, Paul 2026-12-17, boards F3, F4, K1-K3).
 * It is the card as it will be posted, on the raised surface with a
 * brighter edge and a shadow, so it reads as lifted off the box, never a
 * strip over it.
 *
 * It pops in as it lands: up from 0.9 past 1.03 to rest, over the first
 * half of the signature beat, with a ring in the chapter colour that fades
 * over the whole of it. Under reduced motion it only fades in. Each new card
 * and each Update pops again (`popKey`).
 *
 * The pencil and the X sit on its top corner, always shown. A press on the
 * card is the pencil's: the same form, filled in, for a card the plus made;
 * Open for an item sent here, which already exists. While that form is open
 * the card wears the chapter-colour ring; while it is sending it dims in
 * place.
 */
export function WaitingCard({
  card,
  popKey,
  editing,
  sending,
  warn = null,
  onEdit,
  onRemove,
}: {
  card: ComposerCard;
  /** Changes with each new card or Update: the card pops again. */
  popKey: string;
  /** Its form is open again. */
  editing: boolean;
  /** On its way with Send. */
  sending: boolean;
  /** Who here won't see it whole, under a rule at its foot. */
  warn?: WaitingCardWarn | null;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const body = useRef<HTMLDivElement | null>(null);
  const ring = useRef<HTMLSpanElement | null>(null);
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    const node = body.current;
    if (!node || typeof node.animate !== "function") return;
    // Only its arrival pops: a card already waiting shows as it is.
    if (composerCardLanded(card)) return;
    const landed = window.setTimeout(() => markComposerCardLanded(card), 0);
    if (reduced) {
      const fade = node.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: motion.micro.duration,
        easing: OUT,
      });
      return () => {
        window.clearTimeout(landed);
        fade.cancel();
      };
    }
    const pop = node.animate(
      [
        { transform: "scale(0.9)", opacity: 0 },
        { transform: "scale(1.03)", opacity: 1, offset: 0.29 },
        { transform: "scale(1)", offset: 0.58 },
        { transform: "scale(1)" },
      ],
      { duration: motion.signature.duration, easing: SETTLE },
    );
    const glow = ring.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: motion.signature.duration,
      easing: SETTLE,
      fill: "forwards",
    });
    return () => {
      window.clearTimeout(landed);
      pop.cancel();
      glow?.cancel();
    };
  }, [card, popKey, reduced]);

  const thing = composerCardThing(card);
  const editLabel = composerCardEditLabel(card);
  const { face } = card;
  const colour = face.colour ? eventColorOf(face.colour) : null;
  return (
    <div
      data-part="card"
      data-editing={editing || undefined}
      aria-busy={sending || undefined}
      className="fr:px-1.5 fr:pt-1.5"
    >
      <div
        ref={body}
        className={cn(
          "fr:group fr:relative fr:flex fr:w-full fr:max-w-dialog fr:items-start fr:origin-bottom-left fr:rounded-group fr:border fr:border-card-waiting-edge fr:bg-held fr:shadow-card-waiting",
          "fr:transition fr:duration-micro fr:motion-reduce:transition-none",
          !sending && !editing && "fr:hover:-translate-y-0.5",
          sending && "fr:opacity-in-flight",
          editing && "fr:ring-2 fr:ring-accent-border",
        )}
      >
        {/* The ring it lands with, in the chapter colour, fading out. */}
        <span
          ref={ring}
          aria-hidden="true"
          className="fr:pointer-events-none fr:absolute fr:-inset-px fr:rounded-group fr:opacity-hidden fr:ring-4 fr:ring-accent-subtle-bg fr:outline fr:outline-accent-border"
        />
        {/* A press anywhere on the card is the pencil's. */}
        <button
          type="button"
          aria-label={editLabel}
          tabIndex={-1}
          disabled={sending}
          onClick={onEdit}
          className="fr:absolute fr:inset-0 fr:cursor-pointer fr:rounded-group fr:border-0 fr:bg-transparent fr:p-0 fr:disabled:cursor-default"
        />
        <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
          <div className="fr:flex fr:items-start">
            {/* Drawing only: a press on it reaches the card's own button. */}
            <div className="fr:pointer-events-none fr:min-w-0 fr:flex-1">
              <CardFace card={card} colour={colour} />
            </div>
            <div className="fr:relative fr:flex fr:shrink-0 fr:gap-1 fr:p-1.5">
              <IconButton
                label={editLabel}
                size="small"
                aria-disabled={sending || undefined}
                onClick={sending ? undefined : onEdit}
              >
                {card.made ? (
                  <S.edit aria-hidden="true" />
                ) : (
                  <S.opens aria-hidden="true" />
                )}
              </IconButton>
              <IconButton
                label={COMPOSER_CARD_WORDS.remove(thing)}
                size="small"
                aria-disabled={sending || undefined}
                onClick={sending ? undefined : onRemove}
              >
                <RemoveGlyph aria-hidden="true" />
              </IconButton>
            </div>
          </div>
          {warn ? <WarnRow warn={warn} disabled={sending} /> : null}
        </div>
      </div>
    </div>
  );
}

/**
 * The foot of a waiting card that some here won't see whole: a lock, the
 * line in the warn colour, and its button. Above the card's own press, so
 * Invite is Invite and not the pencil.
 */
function WarnRow({
  warn,
  disabled,
}: {
  warn: WaitingCardWarn;
  disabled: boolean;
}) {
  return (
    <div
      data-part="card-warn"
      className="fr:relative fr:mx-3.5 fr:mb-3 fr:flex fr:items-center fr:gap-2.5 fr:border-t fr:border-line fr:pt-2.5"
    >
      <S.lock
        aria-hidden="true"
        className="fr:size-icon fr:shrink-0 fr:text-warn"
      />
      <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-meta fr:text-warn">
        {warn.line}
      </p>
      {warn.action ? (
        <Button size="small" disabled={disabled} onClick={warn.action.onPress}>
          {warn.action.label}
        </Button>
      ) : null}
    </div>
  );
}

/** What the card shows, kind by kind, as its timeline card shows it. */
function CardFace({
  card,
  colour,
}: {
  card: ComposerCard;
  colour: ReturnType<typeof eventColorOf>;
}) {
  const { face } = card;
  if (card.kind === "gif" && face.picture) {
    return (
      <div className="fr:p-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- the GIF provider's own URL, which Next's image optimiser doesn't load. */}
        <img
          src={face.picture.url}
          alt={face.picture.title}
          width={face.picture.width}
          height={face.picture.height}
          className="fr:block fr:h-auto fr:max-h-photo fr:w-auto fr:max-w-full fr:rounded-tile"
        />
      </div>
    );
  }
  const striped = card.kind === "event";
  // A document's or minutes' own mark stands where a type's colour would.
  const Mark = face.mark === "minutes" ? S.minutes : S.document;
  return (
    <div
      className={cn("fr:relative fr:py-3", striped ? "fr:pl-6" : "fr:pl-3.5")}
    >
      {striped ? (
        <span
          aria-hidden="true"
          className={cn(
            "fr:absolute fr:inset-y-3 fr:left-2 fr:w-1 fr:rounded-bar",
            colour ? EVENT_COLOR_CLASSES[colour] : "fr:bg-line-strong",
          )}
        />
      ) : null}
      <div className="fr:flex fr:items-start fr:gap-2.5">
        {face.mark ? (
          <Mark
            aria-hidden="true"
            className="fr:mt-0.5 fr:size-icon fr:shrink-0 fr:text-text-muted"
          />
        ) : null}
        <div className="fr:min-w-0 fr:flex-1">
          {face.type ? (
            <p className="fr:m-0 fr:text-small fr:font-semibold fr:text-text-muted">
              {face.type}
            </p>
          ) : null}
          <p className="fr:m-0 fr:text-body fr:font-semibold fr:break-words fr:text-text">
            <EmojiText text={face.title} />
          </p>
          {face.options?.length ? (
            <ul className="fr:m-0 fr:mt-1.5 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:p-0">
              {face.options.map((option, index) => (
                <li
                  // Options may repeat while the form is still being filled.
                  key={index}
                  className="fr:flex fr:items-center fr:gap-2 fr:text-meta fr:text-text"
                >
                  <ChoiceMark
                    shape={face.multiple ? "square" : "round"}
                    checked={false}
                  />
                  <span className="fr:min-w-0 fr:truncate">
                    <EmojiText text={option} />
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {face.meta ? (
            <p className="fr:m-0 fr:mt-1 fr:text-meta fr:text-text-muted">
              {face.meta}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
