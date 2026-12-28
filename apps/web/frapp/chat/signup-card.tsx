"use client";

import { useId, useRef, useState } from "react";
import { isCardClosed } from "@repo/chat-core/card-closing";
import { cardExportFilenamePrefix } from "@repo/chat-core/form-responses";
import type { PendingPollPicks } from "@repo/chat-core/polls";
import {
  canExportSignup,
  castSignupClaim,
  headcountAnswerPayload,
  headcountNotePayload,
  isHeadcountSignup,
  SIGNUP_CLAIM_ACTION_TYPE,
  signupCardEyebrow,
  signupCardFooter,
  signupDeadlineLine,
  signupExportRows,
  signupHoldersLine,
  signupSlotAction,
  signupSlotPercent,
  signupSlotSpoken,
  signupSlotStatus,
  tallySignups,
  type PendingHeadcount,
  type SignupPayload,
} from "@repo/chat-core/signups";
import type { ChatMessage } from "@repo/chat-core/types";
import { useMyPermissions, useNow } from "@repo/hooks";
import { cardFacts } from "@repo/chat-core/card-lines";
import {
  can,
  SIGNUP_ANSWER_NOTE_MAX_LENGTH,
  MORE_CARD_WORDS,
} from "@repo/validation";
import { ChatChoice, ChatChoices } from "@repo/ui/web/chat-choice";
import {
  CardFoot,
  CardLine,
  CardTitle,
  CardType,
  ChatCard,
} from "@repo/ui/web/chat-card";
import { Button } from "@repo/ui/web/button";
import { EmojiText } from "@repo/ui/web/emoji";
import { TextField } from "@repo/ui/web/field";
import { Menu } from "@repo/ui/web/menu";
import { LinkButton } from "@repo/ui/web/link-button";
import { exportEntries } from "./export-entries";
import type { RowKit } from "./row-kit";

/**
 * A sign-up sheet in a conversation (#3926, #7590): its type line (how full,
 * or Closed), its title and note, one row per slot with its count, a meter
 * for a slot with a limit and who holds it named under it, and what the
 * viewer holds with when it ends. A press on a row takes the slot or gives
 * it up; a full slot can't be taken and says Full, and the API refuses a
 * press that lost the last spot (409), which the channel's card-action
 * error shows. A headcount draws Going and Can't make it as the same rows,
 * and the viewer may add a short note to theirs.
 *
 * Reading, counting and the words are `@repo/chat-core/signups`, shared
 * with today's cards and the phone. Nothing is taken on a closed card, a
 * message still sending, or where nothing may be answered (the audit log).
 *
 * Export (#3926 step 4, #7590) is its creator's or a `channels:manage`
 * holder's once anyone has signed up (`canExportSignup`), as on the phone:
 * today's file types, as Stripe's and Notion's exports offer them, each
 * built from the rows today's card exports (`signupExportRows`) through
 * Reports' own writer (`exportReportRows`). Closing it early is its
 * message menu's Close sign-ups (`closableCardKind`).
 */
export function SignupCard({
  message,
  payload,
  kit,
}: {
  message: ChatMessage;
  payload: SignupPayload;
  kit: RowKit;
}) {
  const now = useNow();
  const viewerId = kit.viewerId;
  const canManage = can(
    "channels:manage",
    useMyPermissions().data?.permissions,
  );
  const tally = tallySignups(message, payload, viewerId);
  // Two quick presses, before the first is answered (`castSignupClaim`).
  const pending = useRef<PendingPollPicks | null>(null);
  const pendingAnswer = useRef<PendingHeadcount | null>(null);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const titleId = useId();

  const act = kit.act;
  const closed = isCardClosed(payload, now);
  const headcount = isHeadcountSignup(payload);
  const canClaim =
    act !== null && message._status === "confirmed" && !!viewerId && !closed;
  const myNote = viewerId ? (tally.notes[viewerId] ?? "") : "";
  const showExport =
    tally.people > 0 && canExportSignup(message, viewerId, canManage);

  const claim = (slotId: string) => {
    if (!canClaim || !viewerId) return;
    act(
      message,
      SIGNUP_CLAIM_ACTION_TYPE,
      headcount
        ? headcountAnswerPayload(tally, viewerId, pendingAnswer, slotId)
        : castSignupClaim(payload, tally, pending, slotId),
    );
  };
  const saveNote = () => {
    if (noteDraft === null || !viewerId) return;
    const next = headcountNotePayload(
      tally,
      viewerId,
      pendingAnswer,
      noteDraft,
    );
    setNoteDraft(null);
    if (canClaim && next) act(message, SIGNUP_CLAIM_ACTION_TYPE, next);
  };

  return (
    <ChatCard>
      <CardType>{signupCardEyebrow(payload, tally, now)}</CardType>
      <CardTitle id={titleId} text={payload.title} />
      {payload.note ? (
        <CardLine over="near">
          <EmojiText text={payload.note} />
        </CardLine>
      ) : null}
      <ChatChoices pick="take" titledBy={titleId}>
        {payload.slots.map((slot) => {
          const action = signupSlotAction(slot, tally);
          const percent = signupSlotPercent(slot, tally);
          return (
            <ChatChoice
              key={slot.id}
              pick="take"
              label={slot.label}
              count={signupSlotStatus(slot, tally)}
              share={percent === null ? null : percent / 100}
              held={action.held}
              gone={action.full || closed}
              off={!canClaim || action.full}
              says={MORE_CARD_WORDS.slotSpoken(action.label, slot.label)}
              spoken={signupSlotSpoken(slot, tally)}
              names={signupHoldersLine(
                tally.bySlot[slot.id] ?? [],
                viewerId,
                kit.nameOf,
                3,
                tally.notes,
              )}
              onClick={() => claim(slot.id)}
            />
          );
        })}
      </ChatChoices>
      {headcount && canClaim && tally.mine.length > 0 ? (
        noteDraft === null ? (
          <div className="fr:mb-1 fr:flex">
            <LinkButton
              label={
                myNote ? MORE_CARD_WORDS.editNote : MORE_CARD_WORDS.addNote
              }
              size="meta"
              onClick={() => setNoteDraft(myNote)}
            />
          </div>
        ) : (
          <form
            className="fr:mb-1.5 fr:flex fr:items-center fr:gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              saveNote();
            }}
          >
            <div className="fr:min-w-0 fr:flex-1">
              <TextField
                size="base"
                autoFocus
                value={noteDraft}
                onChange={(event) => setNoteDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setNoteDraft(null);
                }}
                maxLength={SIGNUP_ANSWER_NOTE_MAX_LENGTH}
                placeholder={MORE_CARD_WORDS.notePlaceholder}
                aria-label={MORE_CARD_WORDS.noteLabel}
              />
            </div>
            <Button
              label={MORE_CARD_WORDS.saveNote}
              type="submit"
              variant="main"
            />
            <Button
              label={MORE_CARD_WORDS.cancel}
              onClick={() => setNoteDraft(null)}
            />
          </form>
        )
      ) : null}
      <CardFoot
        end={
          showExport ? (
            <Menu
              label={MORE_CARD_WORDS.exportTitle}
              entries={exportEntries(
                cardExportFilenamePrefix("signup", payload.title),
                () =>
                  signupExportRows(
                    message,
                    payload,
                    (userId) => kit.nameOf(userId) || MORE_CARD_WORDS.aMember,
                  ),
              )}
              trigger={<LinkButton label={MORE_CARD_WORDS.exportList} />}
            />
          ) : null
        }
      >
        {cardFacts(
          signupCardFooter(payload, tally),
          signupDeadlineLine(payload, now),
        )}
      </CardFoot>
    </ChatCard>
  );
}
