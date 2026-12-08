"use client";

import { useState } from "react";
import {
  useDecideEventExcuse,
  useMemberDisplayNames,
  useEditEventExcuse,
  useSendEventExcuse,
  useWithdrawEventExcuse,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  EVENT_PAGE_WORDS,
  type EventPageExcuse,
  type EventPageMyExcuse,
} from "@repo/hooks/event-page";
import { CONTROL_WORDS, EVENT_EXCUSE_REASON_MAX } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { Field, TextArea } from "../ui/field";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { toast } from "../ui/toast";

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
  const decide = useDecideEventExcuse();
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const [deciding, setDeciding] = useState<string | null>(null);

  function onDecide(row: EventPageExcuse, decision: "APPROVED" | "DECLINED") {
    setDeciding(`${row.userId}:${decision}`);
    decide.mutate(
      { eventId, userId: row.userId, decision },
      {
        onError: (error) =>
          toast({
            line: `${EVENT_PAGE_WORDS.decideFailed} ${errorCopy(error)}`,
          }),
        onSettled: () => setDeciding(null),
      },
    );
  }

  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={EVENT_PAGE_WORDS.excuses}
        count={
          excuses.toDecide > 0
            ? EVENT_PAGE_WORDS.toDecide(excuses.toDecide)
            : undefined
        }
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
                    size="small"
                    variant="quiet"
                    pending={deciding === `${row.userId}:DECLINED`}
                    disabled={deciding !== null}
                    onClick={() => onDecide(row, "DECLINED")}
                  >
                    {EVENT_PAGE_WORDS.decline}
                  </Button>
                  <Button
                    size="small"
                    variant="quiet"
                    pending={deciding === `${row.userId}:APPROVED`}
                    disabled={deciding !== null}
                    onClick={() => onDecide(row, "APPROVED")}
                  >
                    {EVENT_PAGE_WORDS.approve}
                  </Button>
                </div>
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
  const withdraw = useWithdrawEventExcuse();
  if (mine.kind === "none") return null;
  if (mine.kind === "offer") {
    return (
      <div>
        <Button onClick={onAsk}>{EVENT_PAGE_WORDS.ask}</Button>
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
            <Button size="small" variant="quiet" onClick={onAsk}>
              {EVENT_PAGE_WORDS.editExcuse}
            </Button>
          ) : null}
          {mine.canWithdraw ? (
            <Button
              size="small"
              variant="quiet"
              pending={withdraw.isPending}
              onClick={() =>
                withdraw.mutate(
                  { eventId },
                  {
                    onError: (error) =>
                      toast({
                        line: `${EVENT_PAGE_WORDS.withdrawFailed} ${errorCopy(error)}`,
                      }),
                  },
                )
              }
            >
              {EVENT_PAGE_WORDS.withdraw}
            </Button>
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
  const send = useSendEventExcuse();
  const edit = useEditEventExcuse();
  const write = editing === null ? send : edit;
  const [typed, setTyped] = useState<string | null>(null);
  const reason = typed ?? editing ?? "";
  const trimmed = reason.trim();
  const [problem, setProblem] = useState<string | null>(null);

  async function submit() {
    if (!trimmed || write.isPending) return;
    setProblem(null);
    try {
      await write.mutateAsync({ eventId, reason: trimmed });
      setTyped(null);
      onOpenChange(false);
    } catch (error) {
      setProblem(`${EVENT_PAGE_WORDS.sendFailed} ${errorCopy(error)}`);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && write.isPending) return;
        setProblem(null);
        onOpenChange(next);
      }}
      title={editing === null ? EVENT_PAGE_WORDS.ask : EVENT_PAGE_WORDS.askEdit}
      line={subtitle}
      actions={
        <>
          <Button
            variant="quiet"
            disabled={write.isPending}
            onClick={() => {
              setProblem(null);
              onOpenChange(false);
            }}
          >
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            type="submit"
            form="event-ask-excuse"
            variant="main"
            pending={write.isPending}
            unmet={trimmed ? null : EVENT_PAGE_WORDS.askUnmet}
          >
            {editing === null ? EVENT_PAGE_WORDS.send : EVENT_PAGE_WORDS.save}
          </Button>
        </>
      }
    >
      <form
        id="event-ask-excuse"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field label={EVENT_PAGE_WORDS.askPlaceholder} error={problem}>
          <TextArea
            value={reason}
            autoFocus
            maxLength={EVENT_EXCUSE_REASON_MAX}
            onChange={(event) => {
              setTyped(event.target.value);
              if (problem) setProblem(null);
            }}
          />
        </Field>
      </form>
    </Dialog>
  );
}
