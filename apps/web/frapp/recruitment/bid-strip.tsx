"use client";

import type { ReactNode } from "react";
import {
  RUSH_BID_STRIP_WORDS as STRIP,
  RUSH_BID_WORDS,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import {
  rushBidMenus,
  rushProspectStrip,
  useRushAcceptanceForm,
  useRushBidStrip,
  useRushRescindReason,
  type RushBidRowKind,
  type RushProspectBid,
  type RushProspectBidInput,
} from "@repo/hooks/rush-bid-strip";
import { CONTROL_WORDS, RUSH_BID_RESCIND_REASON_MAX } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextArea, TextField } from "../ui/field";
import { Menu, type MenuEntry } from "../ui/menu";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { failed } from "./failed";

const say = (line: string) => toast({ line, track: "bid-strip: line" });

/** Each bid row's symbol on the web. */
const ICONS: Record<RushBidRowKind, ReactNode> = {
  accepted: <S.check />,
  declined: <S.close />,
  rescind: <S.block />,
  extend: <S.messages />,
  close: <S.done />,
  reopen: <S.retry />,
};

/**
 * The strip under a prospect's header (R15Recruit): where their bid stands,
 * or why they were closed, in one line with its symbol, where the follow-up
 * strip sits. A bid's strip leads, since an open bid outranks a follow-up.
 * Nothing before a bid on an open prospect.
 */
export function ProspectStrip({
  candidate,
  stages,
  today,
}: {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
  today: string;
}) {
  const view = rushProspectStrip(candidate, stages, today);
  if (!view) return null;
  const strip = (
    <div
      data-strip="bid"
      className="fr:flex fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-2.5"
    >
      <StatusSymbol
        status={view.status}
        word={view.word}
        className="fr:shrink-0"
      />
      <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label fr:text-text">
        <span className="fr:font-semibold">{view.lead}</span>
        {view.detail ? (
          <span className="fr:text-text-muted">{` · ${view.detail}`}</span>
        ) : null}
      </p>
    </div>
  );
  if (!view.aside) return strip;
  // The chair's quiet line under it (#6561): a disowned yes, or the note
  // left with a no.
  return (
    <div className="fr:flex fr:flex-col fr:gap-1.5">
      {strip}
      <p
        data-strip-aside=""
        className="fr:m-0 fr:px-control-inset fr:text-meta fr:text-text-muted"
      >
        {view.aside}
      </p>
    </div>
  );
}

/**
 * The prospect's bid and closing, as the header draws them (R15Recruit): the
 * one main button when the bid or a closed prospect has one, the rest behind
 * "...", and the dialogs they open. Which ones, and the writes behind them,
 * are `@repo/hooks/rush-bid-strip`'s `useRushBidStrip`, shared with the
 * phone.
 */
export function useProspectBid(
  input: RushProspectBidInput,
): RushProspectBid<ReactNode, MenuEntry> {
  const { candidate, hold } = input;
  const bid = useRushBidStrip({ ...input, onToast: say, onError: failed });
  const { asking, setAsking, name } = bid;
  const menus = rushBidMenus(bid, ICONS);

  let action: ReactNode | null = null;
  if (bid.button === "confirm") {
    action = (
      <Button
        variant="main"
        unmet={hold}
        glyph={<S.check aria-hidden="true" />}
        pending={bid.confirm.pending}
        onClick={bid.confirm.run}
      >
        {STRIP.confirm}
      </Button>
    );
  } else if (bid.button === "answer") {
    action = bid.writable ? (
      <Menu
        label={STRIP.recordAnswer}
        entries={menus.answerMenu}
        trigger={
          <Button
            variant="main"
            glyph={<S.threadReply aria-hidden="true" />}
            glyphWord={STRIP.recordAnswer}
            pending={bid.decline.pending}
          >
            {STRIP.recordAnswer}
            <S.expand aria-hidden="true" className="fr:size-icon-small" />
          </Button>
        }
      />
    ) : (
      <Button
        variant="main"
        unmet={hold}
        glyph={<S.threadReply aria-hidden="true" />}
      >
        {STRIP.recordAnswer}
      </Button>
    );
  } else if (bid.button === "extendAgain") {
    action = (
      <Button
        variant="main"
        unmet={hold}
        glyph={<S.addToCalendar aria-hidden="true" />}
        pending={bid.extend.pending}
        onClick={bid.extend.run}
      >
        {STRIP.extendAgain}
      </Button>
    );
  } else if (bid.button === "reopen") {
    action = (
      <Button
        unmet={hold}
        glyph={<S.retry aria-hidden="true" />}
        onClick={bid.reopen}
      >
        {STRIP.reopen}
      </Button>
    );
  }

  const dialogs = (
    <>
      <RecordAcceptanceDialog
        // Each opening starts empty; the keys differ from the rescind's,
        // which shares this fragment.
        key={asking === "accept" ? "accept-open" : "accept-shut"}
        candidate={candidate}
        open={asking === "accept"}
        onOpenChange={(open) => setAsking(open ? "accept" : null)}
      />
      <Dialog
        track="bid-strip: decline question"
        open={asking === "decline"}
        onOpenChange={(open) => setAsking(open ? "decline" : null)}
        title={RUSH_BID_WORDS.declineQuestion(name)}
        line={RUSH_BID_WORDS.declineLine}
        actions={
          <>
            <Button variant="quiet" onClick={() => setAsking(null)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button variant="main" onClick={bid.decline.run}>
              {RUSH_BID_WORDS.recordDecline}
            </Button>
          </>
        }
      />
      <RescindDialog
        key={asking === "rescind" ? "rescind-open" : "rescind-shut"}
        name={name}
        open={asking === "rescind"}
        onCancel={() => setAsking(null)}
        onRescind={bid.rescind}
      />
    </>
  );

  return { action, entries: menus.entries, danger: menus.danger, dialogs };
}

/**
 * Record an acceptance (R15Recruit, "Recording a yes"): their email for the
 * one-tap confirmation, as `useRushAcceptanceForm` keeps it. A refusal of
 * the bid itself is a toast, with the dialog left open.
 */
function RecordAcceptanceDialog({
  candidate,
  open,
  onOpenChange,
}: {
  candidate: RushPipelineCandidate;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const form = useRushAcceptanceForm({
    candidate,
    onClose: () => onOpenChange(false),
    onToast: say,
    onError: failed,
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : form.close())}
      title={RUSH_BID_WORDS.acceptanceTitle}
      line={RUSH_BID_WORDS.acceptanceLine(candidate.display_name)}
      actions={
        <>
          <Button variant="quiet" onClick={form.close}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            type="submit"
            form="recruitment-record-acceptance"
            variant="main"
            pending={form.pending}
          >
            {RUSH_BID_WORDS.recordAcceptance}
          </Button>
        </>
      }
    >
      <form
        id="recruitment-record-acceptance"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          form.submit();
        }}
      >
        <Field label={RUSH_BID_WORDS.acceptanceEmailLabel} error={form.problem}>
          <TextField
            type="email"
            autoFocus
            autoComplete="off"
            maxLength={320}
            value={form.email}
            onChange={(event) => form.change(event.target.value)}
          />
        </Field>
        <p className="fr:m-0 fr:mt-1 fr:text-meta fr:text-text-muted">
          {form.linked
            ? RUSH_BID_WORDS.acceptanceLinkedHint
            : RUSH_BID_WORDS.acceptanceEmailHint}
        </p>
      </form>
    </Dialog>
  );
}

/**
 * Rescind (R15Recruit, "Rescinding a bid"): it asks why, up to 200
 * characters, and Rescind stays greyed until a reason is written.
 */
function RescindDialog({
  name,
  open,
  onCancel,
  onRescind,
}: {
  name: string;
  open: boolean;
  onCancel: () => void;
  onRescind: (reason: string) => void;
}) {
  const why = useRushRescindReason();
  return (
    <Dialog
      track="bid-strip: rescind question"
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
      title={RUSH_BID_WORDS.rescindQuestion(name)}
      line={RUSH_BID_WORDS.rescindLine}
      actions={
        <>
          <Button variant="quiet" onClick={onCancel}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="danger"
            unmet={why.unmet}
            onClick={() => {
              if (why.typed) onRescind(why.typed);
            }}
          >
            {RUSH_BID_WORDS.rescindTitle}
          </Button>
        </>
      }
    >
      <Field label={RUSH_BID_WORDS.rescindReasonLabel}>
        <TextArea
          autoFocus
          value={why.reason}
          maxLength={RUSH_BID_RESCIND_REASON_MAX}
          onChange={(event) => why.setReason(event.target.value)}
        />
      </Field>
      <p className="fr:m-0 fr:mt-1 fr:text-right fr:text-meta fr:text-text-muted">
        {why.count}
      </p>
    </Dialog>
  );
}
