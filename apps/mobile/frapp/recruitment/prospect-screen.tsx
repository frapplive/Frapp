import { type ReactNode, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  RUSH_BOARD_WORDS,
  useCurrentChapter,
  useRushPipeline,
  type RushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
  type RushTag,
} from "@repo/hooks";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { useRushEntry } from "@repo/hooks/rush-entry";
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
import { rushTodayKey } from "@repo/hooks/rush-dates";
import { rushLastContactSince } from "@repo/hooks/rush-people";
import { isRushQuiet } from "@repo/hooks/rush-work";
import { moreLabel } from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { color, opacity, space, text, useNarrowPhone } from "@repo/theme/phone";
import { OpenedProspect, StageDot } from "@repo/ui/phone/prospect";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { InviteSheet } from "../directory/invite-sheet";
import { AtInset } from "@repo/ui/phone/edge";
import { HeaderMenu } from "../ui/header-menu";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { PickOne } from "@repo/ui/phone/picker";
import { usePickerList } from "@repo/ui/phone/picker-opens";
import { pressTag } from "@repo/ui/phone/press-name";
import { RecordBars } from "../ui/record-bars";
import { Group } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { TASK_NAME_AWAY, useTopName } from "@repo/ui/phone/way-back";
import { DuplicateCard } from "./duplicate";
import { RUSH_SAYS } from "./failed";
import { LogContact } from "./log-contact-sheet";
import { MoveQuestion, useRecruitmentMover } from "./move-sheet";
import { ProspectDetails } from "./prospect-details";
import { FollowUp } from "./prospect-follow-up";
import { ProspectHistory } from "./prospect-history";
import { NoteField, Notes } from "./prospect-notes";

/** Each of the page's actions, in the "..." menu. */
const ACTION_SYMBOLS: Record<RushProspectActionKind, SymbolName> = {
  bidGiven: "recruitment",
  bidNotGiven: "undo",
  saidNo: "close",
  joined: "done",
  notJoined: "undo",
  invite: "invite",
  close: "done",
  reopen: "restart",
  move: "goTo",
};

/**
 * One prospect on the phone (#6457 step 3G8, #7501), web's
 * `apps/web/frapp/recruitment/prospect-pane.tsx` as a pushed screen at
 * `/prospect?prospect=<id>`. A prospect the pipeline in hand doesn't hold
 * is read again once before the screen says they're gone (#4084's rule,
 * `useGoneAfterRecheck`), as web's page does.
 *
 * The screen needs what web's page needs: the `rush` module on, and
 * `members:view` and `rush:view` (`useRushEntry`); without them it says why
 * in one line.
 */
export function ProspectScreen({ candidateId }: { candidateId: string }) {
  const entry = useRushEntry();
  const pipeline = useRushPipeline({ enabled: entry.show });
  const mover = useRecruitmentMover();
  const gone = useGoneAfterRecheck(candidateId, pipeline, (read, id) =>
    read.candidates.some((c) => c.id === id),
  );
  const data = pipeline.data;
  const candidate = data?.candidates.find((c) => c.id === candidateId) ?? null;

  if (!candidate || !data || !entry.show) {
    const loading = <RecordBars label={RUSH_BOARD_WORDS.loading} />;
    let body: ReactNode;
    if (!entry.settled) {
      body = loading;
    } else if (!entry.show) {
      body = (
        <EmptyLine
          line={
            entry.access.view
              ? RUSH_BOARD_WORDS.off(entry.term)
              : RUSH_BOARD_WORDS.cantSee(entry.term)
          }
        />
      );
    } else if (!data) {
      body = pipeline.isError ? (
        <ErrorCard
          title={RUSH_BOARD_WORDS.cantLoad}
          error={pipeline.error}
          retrying={pipeline.isFetching}
          onRetry={() => void pipeline.refetch()}
        />
      ) : (
        loading
      );
    } else {
      body = gone ? <EmptyLine line={RUSH_BOARD_WORDS.gone} /> : loading;
    }
    return <Screen bar={{ backTo: entry.term }}>{body}</Screen>;
  }

  return (
    <>
      <ProspectBody
        key={candidate.id}
        candidate={candidate}
        stages={data.stages}
        tags={data.tags}
        access={entry.access}
        backTo={entry.term}
        staleDays={data.stale_days}
        onMove={mover.request}
      />
      <MoveQuestion mover={mover} />
    </>
  );
}

/**
 * The prospect as their card, opened, in their stage's color: whose they are,
 * what the chapter rates them for a role that sees results, and how far they
 * have come. Under it, whoever else may be them (`duplicate.tsx`), their
 * follow-up, what members say, how the chapter has been in touch, and their
 * details. The step to take next is in the bar (`useRushProspectPage`), and
 * everything else is in the card's ⋯.
 *
 * Every write keeps today's gates: the role's key (`access`), and a paid
 * write that is open (`usePaidWriteHold`). Under a hold the bar's button greys
 * with the reason, and the rest of the writes give way to that one line.
 */
function ProspectBody({
  candidate,
  stages,
  tags,
  access,
  backTo,
  staleDays,
  onMove,
}: {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
  tags: readonly RushTag[];
  access: RushPipelineAccess;
  /** The page Back goes to, by the chapter's own word for it. */
  backTo: string;
  staleDays: number;
  onMove: RushProspectSideProps["onMove"];
}) {
  const hold = usePaidWriteHold();
  const chapterName = useCurrentChapter().data?.name ?? null;
  const today = rushTodayKey();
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
  const { main, invite, bodyProps } = page;
  const gates = rushProspectGates(bodyProps);
  return (
    <Screen
      refreshable
      bar={{
        backTo,
        main: main && {
          label: main.label,
          track: main.track,
          unmet: main.unmet,
          pending: main.pending,
          onPress: main.onSelect,
        },
      }}
    >
      <View style={styles.body}>
        <View style={styles.top}>
          <ProspectOnTop
            name={page.name}
            head={page.head}
            more={page.more}
            {...page.sideProps}
          />
          <DuplicateCard {...bodyProps} />
          <FollowUp
            candidate={candidate}
            canEdit={gates.followUp}
            viewerId={bodyProps.viewerId}
            today={today}
          />
          {gates.holdLine !== null ? (
            <AtInset>
              <Text style={styles.quiet}>{gates.holdLine}</Text>
            </AtInset>
          ) : null}
        </View>
        <ProspectRecord {...bodyProps} gates={gates} staleDays={staleDays} />
        <ProspectDetails {...page.sideProps} />
      </View>
      {access.invite ? (
        <InviteSheet
          open={invite.open}
          onClose={invite.close}
          chapterName={chapterName}
          prospect={invite.prospect}
        />
      ) : null}
    </Screen>
  );
}

/** Their card. A press on how far they have come opens the stages. */
function ProspectOnTop({
  name,
  head: { track, ...head },
  more,
  ...side
}: RushProspectSideProps & {
  name: string;
  head: RushProspectHead;
  more: readonly MenuEntry[];
}) {
  const { candidate, stages, onMove } = side;
  const { canMove, stageOptions } = rushProspectSideView(side);
  const narrow = useNarrowPhone();
  const anchor = useRef<View>(null);
  useTopName(name, TASK_NAME_AWAY);
  const picker = usePickerList({
    label: WORDS.stageOf(name),
    anchor,
    short: true,
    list: (beside, close) => (
      <PickOne
        value={candidate.stage}
        options={stageOptions.map(({ color, ...stage }) => ({
          ...stage,
          lead: <StageDot color={color} />,
        }))}
        onChange={(key) =>
          rushProspectPickStage(candidate, stages, key, onMove)
        }
        beside={beside}
        close={close}
      />
    ),
  });
  return (
    <AtInset>
      <OpenedProspect
        {...head}
        name={name}
        narrow={narrow}
        track={
          track && {
            ...track,
            mark: canMove ? (
              // The stages open beside it.
              <View ref={anchor} collapsable={false}>
                <Symbol name="expand" size="small" tint={paper.inkLight} />
              </View>
            ) : null,
            around: canMove
              ? (drawn) => (
                  <Pressable
                    {...pressTag("Prospect: stage")}
                    accessibilityRole="button"
                    accessibilityLabel={`${WORDS.stageOf(name)}, ${track.stage}`}
                    accessibilityState={{ expanded: picker.isOpen }}
                    hitSlop={space[1.5]}
                    onPress={picker.open}
                    style={({ pressed }) =>
                      (pressed || picker.isOpen) && styles.pressed
                    }
                  >
                    {drawn}
                  </Pressable>
                )
              : undefined,
          }
        }
        menu={
          more.length > 0 ? (
            <HeaderMenu label={moreLabel(name)} entries={more} />
          ) : null
        }
      />
      {picker.node}
    </AtInset>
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
  const name = candidate.display_name;
  const { notes, history, faces } = record;
  const written = notes?.status === "ready" ? notes.items : null;
  const says = notes !== null && written?.length !== 0;
  const quiet = isRushQuiet(candidate, staleDays, today);
  return (
    <>
      {says || gates.composer ? (
        <View style={styles.section}>
          <SectionHeader
            title={WORDS.members}
            count={written?.length || undefined}
          />
          {notes?.status === "error" ? (
            <ErrorCard
              title={WORDS.cantLoadNotes}
              error={notes.error}
              onRetry={notes.retry}
            />
          ) : null}
          <AtInset style={styles.notes}>
            {gates.notesHidden ? (
              <Text style={styles.quiet}>{WORDS.notesHidden}</Text>
            ) : null}
            {notes?.status === "pending" ? (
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
          </AtInset>
        </View>
      ) : null}
      <View style={styles.section}>
        <SectionHeader
          title={WORDS.contact}
          count={quiet ? rushLastContactSince(candidate, today) : undefined}
          countTone={quiet ? "warn" : undefined}
        />
        {gates.logContact ? (
          <LogContact candidate={candidate} viewerName={viewerName} />
        ) : null}
        {history.status === "error" ? (
          <ErrorCard
            title={WORDS.cantLoadHistory}
            error={history.error}
            onRetry={history.retry}
          />
        ) : history.status === "ready" ? (
          <AtInset style={styles.history}>
            <ProspectHistory items={history.items} name={name} />
          </AtInset>
        ) : (
          <Skeleton label={WORDS.loading}>
            <Group>
              <SkeletonRow lead="none" />
              <SkeletonRow lead="none" width="short" />
            </Group>
          </Skeleton>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[6] },
  top: { gap: space[2.5] },
  section: { gap: space[2] },
  notes: { gap: space[4.5] },
  history: { paddingTop: space[2] },
  quiet: { ...text("body"), color: color.textMuted },
  pressed: { opacity: opacity.pressed },
});
