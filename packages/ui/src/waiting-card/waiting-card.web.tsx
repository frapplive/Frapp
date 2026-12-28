"use client";

import { composerAnatomy } from "@repo/theme/tokens";
import { Button } from "../button/button.web";
import {
  CardLine,
  CardTitle,
  CardType,
  ChatCardStripe,
} from "../chat-card/chat-card.web";
import { ChoiceMark } from "../choice-mark/choice-mark.web";
import { EmojiText } from "../emoji/emoji.web";
import { IconButton } from "../icon-button/icon-button.web";
import { LandingRing, useLanding } from "../landing/landing.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { WaitingCardLook } from "./waiting-card.look";
import { waitingCardDrawn, type WaitingCardProps } from "./waiting-card.model";

const uiClass = webLook<WaitingCardLook>("waiting-card");

const FRAME_CLASS =
  "fr:relative fr:origin-bottom-left fr:transition fr:duration-micro fr:motion-reduce:transition-none";
/** It lifts under the pointer while a press on it would do something. */
const LIFTS_CLASS = `${FRAME_CLASS} fr:hover:-translate-y-0.5`;

/**
 * The card waiting inside the message box, over the words, until Send (#8187;
 * Paul, 2026-12-17): the card as it will be posted. It pops in as it lands
 * (`useLanding`). A GIF is a picture and not a card: it waits as a photo does
 * (`WaitingGif`).
 *
 * A press on the card is the pencil's: the same form, filled in, for a card
 * the plus made; Open for an item sent here, which already exists.
 */
export function WaitingCard({
  card,
  popKey,
  editing = false,
  sending,
  warn = null,
  onEdit,
  onRemove,
}: WaitingCardProps & {
  /** Its form is open again, beside the conversation. */
  editing?: boolean;
}) {
  const { body, ring } = useLanding({ card, popKey });
  const drawn = waitingCardDrawn(card);
  const now = sending ? "sending" : editing ? "editing" : undefined;
  return (
    <div
      ref={body}
      data-editing={editing || undefined}
      aria-busy={sending || undefined}
      className={uiClass("frame", { now }, now ? FRAME_CLASS : LIFTS_CLASS)}
    >
      <LandingRing ringRef={ring} around="card" />
      {/* A press anywhere on the card is the pencil's, which the keyboard and
          a screen reader have beside it. */}
      <button
        {...pressAttributes("composer-card: open")}
        type="button"
        aria-hidden
        tabIndex={-1}
        disabled={sending}
        onClick={onEdit}
        className="fr:absolute fr:inset-0 fr:cursor-pointer fr:rounded-group fr:disabled:cursor-default"
      />
      <div className={uiClass("top")}>
        {/* Drawing only: a press on it reaches the card's own button. */}
        <div
          className={uiClass(
            "says",
            { holds: drawn.holds },
            "fr:pointer-events-none fr:relative",
          )}
        >
          {drawn.stripe ? <ChatCardStripe stripe={drawn.stripe} /> : null}
          {drawn.mark ? (
            <Symbol
              name={drawn.mark}
              size="regular"
              className="fr:text-text-muted"
            />
          ) : null}
          <div className={uiClass("words")}>
            {drawn.type ? <CardType>{drawn.type}</CardType> : null}
            <CardTitle text={drawn.title} />
            {drawn.options.length > 0 ? (
              <ul className={uiClass("options", {}, "fr:list-none fr:p-0")}>
                {drawn.options.map((option, index) => (
                  // Options may repeat while the form is still being filled.
                  <li key={index} className={uiClass("option")}>
                    <ChoiceMark shape={drawn.choice} checked={false} />
                    <span className={uiClass("optionWords", {}, "fr:truncate")}>
                      <EmojiText text={option} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {drawn.meta ? <CardLine over="near">{drawn.meta}</CardLine> : null}
          </div>
        </div>
        <div className={uiClass("buttons", {}, "fr:relative")}>
          <IconButton
            symbol={drawn.editSymbol}
            track="composer-card: edit label"
            label={drawn.editSays}
            size="small"
            aria-disabled={sending || undefined}
            onClick={sending ? undefined : onEdit}
          />
          <IconButton
            symbol={composerAnatomy.glyph.remove}
            track="composer-card: remove"
            label={drawn.removeSays}
            size="small"
            aria-disabled={sending || undefined}
            onClick={sending ? undefined : onRemove}
          />
        </div>
      </div>
      {warn ? (
        // Over the card's own press, so Invite is Invite and not the pencil.
        <div className={uiClass("foot", {}, "fr:relative")}>
          <div className={uiClass("warn")}>
            <Symbol name="lock" size="regular" className="fr:text-warn" />
            <p className={uiClass("warnWords")}>{warn.line}</p>
            {warn.action ? (
              <Button
                label={warn.action.label}
                track="composer-card: action label"
                size="small"
                disabled={sending}
                onClick={warn.action.onPress}
              />
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
