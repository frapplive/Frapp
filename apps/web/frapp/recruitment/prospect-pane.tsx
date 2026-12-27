"use client";

import type { JSX, ReactNode } from "react";
import {
  useCurrentChapter,
  type RushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
  type RushTag,
} from "@repo/hooks";
import {
  RUSH_PROSPECT_WORDS as WORDS,
  type RushProspectHead,
} from "@repo/hooks/rush-prospect";
import type { RushProspectActionKind } from "@repo/hooks/rush-prospect-actions";
import {
  rushProspectGates,
  useRushProspectPage,
  useRushProspectRecord,
  type RushProspectBodyProps,
} from "@repo/hooks/rush-prospect-pane";
import {
  rushProspectPickStage,
  rushProspectSideView,
  type RushProspectSideProps,
} from "@repo/hooks/rush-prospect-side";
import { rushLastContactSince } from "@repo/hooks/rush-people";
import { isRushQuiet } from "@repo/hooks/rush-work";
import { OpenedProspect, StageDot } from "@repo/ui/web/prospect";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { InviteDialog } from "../directory/invite-dialog";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Menu } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { PAPER_CLASS } from "../ui/paper";
import { pressAttributes } from "@repo/ui/web/press-name";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Symbol, type SymbolName } from "@repo/ui/web/symbol";
import { DuplicateCard } from "./duplicate";
import { RUSH_SAYS } from "./failed";
import { LogContact } from "./prospect-contact";
import { ProspectDetails } from "./prospect-details";
import { FollowUp } from "./prospect-follow-up";
import { ProspectHistory } from "./prospect-history";
import { NoteField, Notes } from "./prospect-notes";

const ACTION_SYMBOLS: Record<RushProspectActionKind, SymbolName> = {
  bidGiven: "recruitment",
  bidNotGiven: "undo",
  saidNo: "close",
  joined: "check",
  notJoined: "undo",
  invite: "invite",
  close: "done",
  reopen: "retry",
  move: "goTo",
};

/** The main actions whose symbol alone doesn't say what they do. */
const WORDED_KINDS: ReadonlySet<RushProspectActionKind> = new Set([
  "bidGiven",
  "joined",
  "reopen",
]);

/**
 * One prospect opened beside Recruitment's list (R14Prospect, #6457 steps
 * 3G3 to 3G5), the phone's `recruitment/prospect-screen.tsx` on web: their
 * card in their stage's color, whoever else may be them (`duplicate.tsx`),
 * their follow-up, what members say, how the chapter has been in touch, and
 * their details, in one column. The header holds the step to take next, with
 * the rest behind "..." (`rushProspectActions`). A mark is one press and asks
 * nothing, since its toast's Undo or another press takes it back
 * (`useRushMarks`). Invite to Frapp opens the app's own invite
 * (`InviteDialog`).
 *
 * Every write keeps today's gates: the role's key (`access`), and a paid
 * write that is open (`usePaidWriteHold`). Under a hold the main move greys
 * with the reason, and the rest of the writes give way to that one line.
 */
export function ProspectPane({
  candidate,
  stages,
  tags,
  access,
  staleDays,
  today,
  onMove,
  onClose,
  back,
}: {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
  tags: readonly RushTag[];
  access: RushPipelineAccess;
  staleDays: number;
  /** YYYY-MM-DD on this device. */
  today: string;
  /** The page's move request (it owns the closed-reason dialog). */
  onMove: RushProspectSideProps["onMove"];
  onClose: () => void;
  /** In a narrow window the pane takes the page, with the way back. */
  back?: { to: string; onBack: () => void };
}): JSX.Element {
  const hold = usePaidWriteHold();
  const page = useRushProspectPage({
    candidate,
    stages,
    tags,
    access,
    today,
    hold: hold.hold,
    onMove,
    says: RUSH_SAYS,
    icons: ACTION_SYMBOLS,
  });
  const { name, main, invite, bodyProps } = page;
  const gates = rushProspectGates(bodyProps);
  const chapter = useCurrentChapter();

  return (
    <Pane
      width="fill"
      className={back ? undefined : PROSPECT_WIDTH_CLASS}
      aria-label={name}
    >
      <PaneHeader
        compact={!back}
        // Their card under it says the name large.
        titleHidden={!back}
        title={name}
        back={back}
        action={
          main ? (
            <Button
              label={main.label}
              track={main.track}
              variant="main"
              unmet={main.unmet}
              pending={main.pending}
              // Beside the board there is room for its words. In a phone's
              // window there is none.
              foldsTo={
                !back && WORDED_KINDS.has(main.kind) ? undefined : main.icon
              }
              onClick={main.onSelect}
            />
          ) : undefined
        }
        more={
          page.more.length > 0
            ? page.more.map(({ icon, ...entry }) => ({
                ...entry,
                icon: <Symbol name={icon} />,
              }))
            : undefined
        }
        onClose={back ? undefined : onClose}
      />
      <PaneBody className="fr:gap-6">
        <div className="fr:flex fr:flex-col fr:gap-2.5">
          <ProspectOnTop name={name} head={page.head} {...page.sideProps} />
          <DuplicateCard {...bodyProps} />
          <FollowUp
            candidate={candidate}
            canEdit={gates.followUp}
            viewerId={bodyProps.viewerId}
            today={today}
          />
          {gates.holdLine !== null ? <Quiet>{gates.holdLine}</Quiet> : null}
        </div>
        <ProspectRecord {...bodyProps} gates={gates} staleDays={staleDays} />
        <ProspectDetails {...page.sideProps} />
      </PaneBody>
      {invite.open ? (
        <InviteDialog
          open
          onOpenChange={(open) => !open && invite.close()}
          chapterName={chapter.data?.name ?? null}
          prospect={invite.prospect}
        />
      ) : null}
    </Pane>
  );
}

/** As wide as its one column reads well: the board beside it takes the rest. */
export const PROSPECT_WIDTH_CLASS = "fr:max-w-pane-narrow";

function Quiet({ children }: { children: ReactNode }) {
  return <p className="fr:m-0 fr:text-body fr:text-text-muted">{children}</p>;
}

/** Their card. A press on how far they have come opens the stages. */
function ProspectOnTop({
  name,
  head: { track, ...head },
  ...side
}: RushProspectSideProps & { name: string; head: RushProspectHead }) {
  const { candidate, stages, onMove } = side;
  const { canMove, stageOptions } = rushProspectSideView(side);
  return (
    <OpenedProspect
      {...head}
      name={name}
      track={
        track && {
          ...track,
          mark: canMove ? <Symbol name="expand" size="small" /> : null,
          around: canMove
            ? (drawn) => (
                <Menu
                  label={WORDS.stageOf(name)}
                  align="start"
                  entries={stageOptions.map(({ value, label, color }) => ({
                    label,
                    icon: <StageDot color={color} />,
                    track: "prospect: move to a stage",
                    checked: value === candidate.stage,
                    onSelect: () =>
                      rushProspectPickStage(candidate, stages, value, onMove),
                  }))}
                  trigger={
                    <button
                      type="button"
                      {...pressAttributes("prospect: stage")}
                      aria-label={`${WORDS.stageOf(name)}, ${track.stage}`}
                      className={cn(
                        PAPER_CLASS,
                        "fr:rounded-chip",
                        FOCUS_CLASS,
                      )}
                    >
                      {drawn}
                    </button>
                  }
                />
              )
            : undefined,
        }
      }
    />
  );
}

/** What members say about them, and how the chapter has been in touch. */
function ProspectRecord({
  candidate,
  access,
  today,
  viewerId,
  viewerName,
  gates,
  staleDays,
}: RushProspectBodyProps & {
  gates: ReturnType<typeof rushProspectGates>;
  staleDays: number;
}) {
  const record = useRushProspectRecord({
    candidate,
    readNotes: gates.readNotes,
    viewerId,
    today,
  });
  const { notes, history, faces } = record;
  const written = notes?.status === "ready" ? notes.items : null;
  const says = notes !== null && written?.length !== 0;
  const quiet = isRushQuiet(candidate, staleDays, today);
  return (
    <>
      {says || gates.composer ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader
            size="title"
            title={WORDS.members}
            count={written?.length || undefined}
          />
          <div className="fr:flex fr:flex-col fr:gap-4.5">
            {gates.notesHidden ? <Quiet>{WORDS.notesHidden}</Quiet> : null}
            {notes?.status === "error" ? (
              <ErrorCard
                title={WORDS.cantLoadNotes}
                error={notes.error}
                onRetry={notes.retry}
              />
            ) : notes?.status === "pending" ? (
              <Skeleton label={WORDS.loadingNotes}>
                <SkeletonRow />
                <SkeletonRow width="long" />
              </Skeleton>
            ) : null}
            {written ? (
              <Notes
                notes={written}
                faces={faces}
                candidateId={candidate.id}
                canWrite={access.writeNotes}
                canManage={access.manage}
                writable={gates.writable}
                viewerId={viewerId}
                today={today}
              />
            ) : null}
            {gates.composer ? (
              <NoteField candidate={candidate} draftable={access.writeNotes} />
            ) : null}
          </div>
        </section>
      ) : null}
      <section
        aria-label={WORDS.history(candidate.display_name)}
        className="fr:flex fr:flex-col fr:gap-2"
      >
        <SectionHeader
          size="title"
          title={WORDS.contact}
          count={quiet ? rushLastContactSince(candidate, today) : undefined}
          countTone={quiet ? "warn" : undefined}
        />
        {gates.logContact ? (
          <LogContact candidate={candidate} viewerName={viewerName} />
        ) : null}
        <div className="fr:flex fr:flex-col fr:gap-2 fr:pt-2">
          {history.status === "error" ? (
            <ErrorCard
              title={WORDS.cantLoadHistory}
              error={history.error}
              onRetry={history.retry}
            />
          ) : history.status === "ready" ? (
            <ProspectHistory items={history.items} />
          ) : (
            <Skeleton label={WORDS.loading}>
              <SkeletonRow lead="none" />
              <SkeletonRow lead="none" width="short" />
            </Skeleton>
          )}
        </div>
      </section>
    </>
  );
}
