"use client";

import {
  useDecideEventExcuse,
  useMemberDisplayNames,
  useEditEventExcuse,
  useSendEventExcuse,
  useWithdrawEventExcuse,
} from "@repo/hooks";
import {
  eventExcusesCount,
  useAskExcuse,
  useEventExcuseDecisions,
  withdrawMyExcuse,
} from "@repo/hooks/event-excuses-view";
import {
  EVENT_PAGE_WORDS,
  type EventPageExcuse,
  type EventPageMyExcuse,
} from "@repo/hooks/event-page";
import { CONTROL_WORDS, EVENT_EXCUSE_REASON_MAX } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { Face } from "@repo/ui/web/face";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextArea } from "@repo/ui/web/field";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { SectionHeader } from "@repo/ui/web/section-header";
import { tellAs } from "@repo/ui/web/toast";
import { DraftRestored } from "@repo/ui/web/unsaved-guard";

const tell = tellAs("event-excuses: line");

/**
 * The organizer's excuses (R3Event): "Excuses · 1 to decide", each with its
 * reason and when it was sent or decided, and Decline and Approve on one
 * waiting for them. A decision can't be undone here (no route does); the
 * person's mark in Take attendance changes the outcome.
 */
export function EventExcuses({
  eventId,
  excuses,
}: {
  eventId: string;
  excuses: { rows: EventPageExcuse[]; toDecide: number };
}) {
  const { busy, pending, decide } = useEventExcuseDecisions(
    useDecideEventExcuse(),
    eventId,
    tell,
  );
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();

  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={EVENT_PAGE_WORDS.excuses}
        count={eventExcusesCount(excuses.toDecide)}
      />
      <Group>
        {excuses.rows.map((row) => (
          <Row
            key={row.userId}
            lead={
              <Face
                name={row.name}
                src={avatarFor(row.userId)}
                tint={avatarTintFor(row.userId)}
              />
            }
            title={row.name}
            meta={row.meta}
            trailing={
              row.decidable ? (
                <div className="fr:flex fr:gap-2">
                  <Button
                    label={EVENT_PAGE_WORDS.decline}
                    size="small"
                    variant="quiet"
                    pending={pending(row, "DECLINED")}
                    disabled={busy}
                    onClick={() => decide(row, "DECLINED")}
                  />
                  <Button
                    label={EVENT_PAGE_WORDS.approve}
                    size="small"
                    variant="quiet"
                    pending={pending(row, "APPROVED")}
                    disabled={busy}
                    onClick={() => decide(row, "APPROVED")}
                  />
                </div>
              ) : row.mark ? (
                <StatusSymbol
                  status={row.mark.status}
                  word={row.mark.word}
                  detail={row.mark.detail || undefined}
                />
              ) : undefined
            }
          />
        ))}
      </Group>
    </section>
  );
}

/**
 * The member's own excuse (R3Phones, the first phone): Ask to be excused
 * while it can be asked, else the excuse with where it stands, and Edit and
 * Withdraw while they are allowed (`myExcuseView`). Nothing for an event
 * that doesn't require them.
 */
export function MyExcuse({
  eventId,
  mine,
  onAsk,
}: {
  eventId: string;
  mine: EventPageMyExcuse;
  onAsk: () => void;
}) {
  const withdraw = withdrawMyExcuse(useWithdrawEventExcuse(), eventId, tell);
  if (mine.kind === "none") return null;
  if (mine.kind === "offer") {
    return (
      <div>
        <Button label={EVENT_PAGE_WORDS.ask} onClick={onAsk} />
      </div>
    );
  }
  return (
    <section
      aria-label={mine.title}
      className="fr:flex fr:flex-col fr:gap-1 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3"
    >
      <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
        {mine.title}
      </p>
      {mine.reason ? (
        <p className="fr:m-0 fr:text-label fr:text-text">“{mine.reason}”</p>
      ) : null}
      {mine.meta ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{mine.meta}</p>
      ) : null}
      {mine.detail ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{mine.detail}</p>
      ) : null}
      {mine.canEdit || mine.canWithdraw ? (
        <div className="fr:mt-2 fr:flex fr:gap-2">
          {mine.canEdit ? (
            <Button
              label={EVENT_PAGE_WORDS.editExcuse}
              size="small"
              variant="quiet"
              onClick={onAsk}
            />
          ) : null}
          {mine.canWithdraw ? (
            <Button
              label={EVENT_PAGE_WORDS.withdraw}
              size="small"
              variant="quiet"
              pending={withdraw.pending}
              onClick={withdraw.withdraw}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/**
 * Ask to be excused (R15Calendar): the event and its time under the title,
 * the reason, and Cancel and Send, Send grey until there is a reason. The
 * same dialog changes a sent excuse (`editing`, its reason), with Save.
 * What was typed is kept while it is closed, so a slip doesn't lose it.
 */
export function AskExcuseDialog({
  eventId,
  subtitle,
  editing,
  open,
  onOpenChange,
}: {
  eventId: string;
  subtitle: string;
  /** The sent excuse's reason, when this changes it. */
  editing: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const ask = useAskExcuse(
    useSendEventExcuse(),
    useEditEventExcuse(),
    editing,
    open,
  );
  const { write, trimmed } = ask;

  async function submit() {
    if (!trimmed || write.isPending) return;
    ask.clearFailure();
    try {
      await write.mutateAsync({ eventId, reason: trimmed });
      ask.sent();
      onOpenChange(false);
    } catch (error) {
      ask.failed(error);
    }
  }
  useFailureToast(ask.failure, {
    track: "event-excuses: send failed",
    retry: () => void submit(),
  });

  return (
    <Dialog
      track="event-excuses: ask title"
      open={open}
      busy={write.isPending}
      onOpenChange={(next) => {
        if (!next && write.isPending) return;
        ask.clearFailure();
        onOpenChange(next);
      }}
      title={ask.title}
      line={subtitle}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            variant="quiet"
            disabled={write.isPending}
            onClick={() => {
              ask.clearFailure();
              onOpenChange(false);
            }}
          />
          <Button
            label={ask.submitLabel}
            track="event-excuses: submit label"
            type="submit"
            form="event-ask-excuse"
            variant="main"
            pending={write.isPending}
            unmet={trimmed ? null : EVENT_PAGE_WORDS.askUnmet}
          />
        </>
      }
    >
      <form
        id="event-ask-excuse"
        className="fr:flex fr:flex-col fr:gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {ask.restored ? <DraftRestored onDiscard={ask.discard} /> : null}
        <Field label={EVENT_PAGE_WORDS.askPlaceholder}>
          <TextArea
            value={ask.reason}
            autoFocus
            maxLength={EVENT_EXCUSE_REASON_MAX}
            onChange={(event) => ask.type(event.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
