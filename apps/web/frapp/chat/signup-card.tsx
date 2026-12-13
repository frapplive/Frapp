"use client";

import { useId, useRef, useState } from "react";
import { Check, ClipboardCopy, FileSpreadsheet, FileText } from "lucide-react";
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
import { REPORTS_PAGE_WORDS } from "@repo/hooks/reports-settings";
import { cardFacts } from "@repo/chat-core/card-lines";
import {
  can,
  SIGNUP_ANSWER_NOTE_MAX_LENGTH,
  MORE_CARD_WORDS,
} from "@repo/validation";
import {
  exportReportRows,
  type ReportExportFormat,
} from "../settings/reports-export";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { TextField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { Menu, type MenuEntry } from "../ui/menu";
import { LinkButton } from "../ui/section-header";
import { CardLine, CardShell, CardTitle, CardType } from "../ui/message-card";
import { toast } from "../ui/toast";
import type { RowKit } from "./row-kit";

/** A slot row, drawn as the poll card draws an option (`poll-card.tsx`). */
const SLOT_CLASS =
  "fr:-mx-2 fr:flex fr:flex-col fr:self-stretch fr:gap-1 fr:rounded-chip fr:border-0 fr:bg-transparent fr:px-2 fr:py-1 fr:text-left fr:font-sans fr:text-label fr:text-text";
const SLOT_OPEN_CLASS =
  "fr:cursor-pointer fr:hover:bg-fill-hover fr:active:bg-fill-active";
const SLOT_SHUT_CLASS = "fr:cursor-default";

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
  const countId = useId();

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
    <CardShell>
      <CardType>{signupCardEyebrow(payload, tally, now)}</CardType>
      <CardTitle id={titleId} text={payload.title} />
      {payload.note ? (
        <CardLine className="fr:mt-1 fr:whitespace-pre-wrap fr:break-words">
          <EmojiText text={payload.note} />
        </CardLine>
      ) : null}
      <div
        role="group"
        aria-labelledby={titleId}
        className="fr:my-1.5 fr:flex fr:flex-col"
      >
        {payload.slots.map((slot) => {
          const action = signupSlotAction(slot, tally);
          const percent = signupSlotPercent(slot, tally);
          const names = signupHoldersLine(
            tally.bySlot[slot.id] ?? [],
            viewerId,
            kit.nameOf,
            3,
            tally.notes,
          );
          const open = canClaim && !action.full;
          return (
            <div key={slot.id} className="fr:flex fr:flex-col">
              <button
                type="button"
                aria-pressed={action.held}
                aria-label={MORE_CARD_WORDS.slotSpoken(
                  action.label,
                  slot.label,
                )}
                aria-describedby={`${countId}-${slot.id}`}
                disabled={!open}
                onClick={() => claim(slot.id)}
                className={cn(
                  SLOT_CLASS,
                  open ? SLOT_OPEN_CLASS : SLOT_SHUT_CLASS,
                  FOCUS_CLASS,
                )}
              >
                <span className="fr:flex fr:items-center fr:gap-2.5">
                  <span
                    className={cn(
                      "fr:flex fr:min-w-0 fr:flex-1 fr:items-center fr:gap-1.5 fr:break-words",
                      action.held && "fr:font-semibold",
                    )}
                  >
                    <EmojiText text={slot.label} />
                    {action.held ? (
                      <Check
                        aria-hidden="true"
                        className="fr:size-icon-small fr:shrink-0"
                      />
                    ) : null}
                  </span>
                  <span className="fr:shrink-0 fr:text-text-muted fr:tabular-nums">
                    {signupSlotStatus(slot, tally)}
                  </span>
                </span>
                {percent !== null ? (
                  <span className="fr:block fr:h-1 fr:overflow-hidden fr:rounded-bar fr:bg-fill-active">
                    <span
                      className={cn(
                        "fr:block fr:h-full fr:rounded-bar",
                        action.held ? "fr:bg-text" : "fr:bg-control-mark",
                      )}
                      style={{ width: `${percent}%` }}
                    />
                  </span>
                ) : null}
              </button>
              <span id={`${countId}-${slot.id}`} className="fr:sr-only">
                {signupSlotSpoken(slot, tally)}
              </span>
              {names ? (
                <CardLine className="fr:line-clamp-2">
                  <EmojiText text={names} />
                </CardLine>
              ) : null}
            </div>
          );
        })}
      </div>
      {headcount && canClaim && tally.mine.length > 0 ? (
        noteDraft === null ? (
          <LinkButton
            size="meta"
            className="fr:mb-1"
            onClick={() => setNoteDraft(myNote)}
          >
            {myNote ? MORE_CARD_WORDS.editNote : MORE_CARD_WORDS.addNote}
          </LinkButton>
        ) : (
          <form
            className="fr:mb-1.5 fr:flex fr:items-center fr:gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              saveNote();
            }}
          >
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
              className="fr:min-w-0 fr:flex-1"
            />
            <Button type="submit" size="small" variant="main">
              {MORE_CARD_WORDS.saveNote}
            </Button>
            <Button size="small" onClick={() => setNoteDraft(null)}>
              {MORE_CARD_WORDS.cancel}
            </Button>
          </form>
        )
      ) : null}
      <div className="fr:flex fr:items-center fr:gap-3">
        <CardLine className="fr:min-w-0 fr:flex-1">
          {cardFacts(
            signupCardFooter(payload, tally),
            signupDeadlineLine(payload, now),
          )}
        </CardLine>
        {showExport ? (
          <Menu
            label={MORE_CARD_WORDS.exportTitle}
            entries={signupExportEntries(payload.title, () =>
              signupExportRows(
                message,
                payload,
                (userId) => kit.nameOf(userId) || MORE_CARD_WORDS.aMember,
              ),
            )}
            trigger={
              <LinkButton className="fr:shrink-0">
                {MORE_CARD_WORDS.exportList}
              </LinkButton>
            }
          />
        ) : null}
      </div>
    </CardShell>
  );
}

/**
 * Export's file types (#7590), today's: a `.csv`, an `.xlsx`, or the rows
 * on the clipboard for a Google Sheet, under today's file names
 * (`frapp-signup-<title>-<date>`). The rows are built when a type is
 * picked, so the file holds the card as it is then.
 */
export function signupExportEntries(
  title: string,
  rowsOf: () => Record<string, string>[],
): MenuEntry[] {
  const run = (format: ReportExportFormat) => {
    const rows = rowsOf();
    if (rows.length === 0) return;
    exportReportRows(rows, cardExportFilenamePrefix("signup", title), format)
      .then(() => {
        if (format === "sheets") {
          toast({ line: REPORTS_PAGE_WORDS.copied(rows.length) });
        }
      })
      .catch(() =>
        toast({
          line:
            format === "sheets"
              ? REPORTS_PAGE_WORDS.copyFailed
              : REPORTS_PAGE_WORDS.exportFailed,
        }),
      );
  };
  return [
    {
      label: REPORTS_PAGE_WORDS.csv,
      icon: <FileText />,
      onSelect: () => run("csv"),
    },
    {
      label: REPORTS_PAGE_WORDS.xlsx,
      icon: <FileSpreadsheet />,
      onSelect: () => run("xlsx"),
    },
    {
      label: REPORTS_PAGE_WORDS.sheets,
      icon: <ClipboardCopy />,
      onSelect: () => run("sheets"),
    },
  ];
}
