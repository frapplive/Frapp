import { useRouter } from "expo-router";
import { useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useWhoChoices } from "@repo/hooks/event-who-choices";
import { usePostingMoves } from "@repo/hooks/posting-moves";
import { TASK_WHO_FINDER_WORDS } from "@repo/hooks/task-who-finder";
import {
  POSTING_PAGE_WORDS,
  usePostingPage,
  usePostingWhoChoices,
  usePostingWhoDraft,
  type PostingPage as PostingPageData,
} from "@repo/hooks/posting-page";
import type { TaskWho } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { PickRow } from "../calendar/form-rows";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import {
  CALENDAR_TASKS_PATH,
  postingEditPath,
  taskPath,
} from "../shell/places";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { toast } from "../ui/toast";
import { ConfirmStep } from "./task-sheets";
import { TaskHeadView } from "./task-head";

type Ready = Extract<PostingPageData, { status: "ready" }>;

/**
 * A task up for grabs on its own screen (#7840), `/posting?posting=<id>`,
 * pushed from Calendar's Tasks' Up for grabs row: web's
 * `tasks/posting-page.tsx` with its words in its order. Its head is a task's
 * head; Claim for whoever may take it; for a manager (`tasks:manage`), Who
 * can claim (saved once its bubble is put away), Assign (one pick hands it
 * over), Edit (the task form's `posting` mode) and Take it down under the
 * ⋯, asked first. What it says is `usePostingPage`.
 */
export function PostingScreen({ postingId }: { postingId: string }) {
  const router = useRouter();
  const page = usePostingPage(postingId);
  const hold = usePaidWriteHold();
  const ready = page.status === "ready" ? page : null;
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace(asRoute(CALENDAR_TASKS_PATH));
  };
  // A posting that became a task opens that task in the posting's place.
  const moves = usePostingMoves({
    say: (line) => toast({ line, track: "posting-screen: line" }),
    openTask: (taskId) => {
      if (taskId) router.replace(asRoute(taskPath(taskId)));
      else leave();
    },
    leave,
  });

  const more: MenuEntry[] = ready?.canManage
    ? [
        {
          label: POSTING_PAGE_WORDS.takeDown,
          icon: "delete",
          danger: true,
          disabled: hold.hold !== null,
          onSelect: moves.askTakeDown,
        },
      ]
    : [];

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={POSTING_PAGE_WORDS.back}
          thing={ready ? ready.posting.title : undefined}
          action={
            ready && (ready.canClaim || ready.canManage) ? (
              <View style={styles.actions}>
                {ready.canClaim ? (
                  <Button
                    size="base"
                    variant={ready.canManage ? "quiet" : "main"}
                    label={POSTING_PAGE_WORDS.claim}
                    unmet={hold.hold}
                    pending={moves.claiming}
                    onPress={() => moves.claim(ready.posting)}
                  />
                ) : null}
                {ready.canManage ? (
                  <Button
                    size="base"
                    label={POSTING_PAGE_WORDS.edit}
                    unmet={hold.hold}
                    onPress={() =>
                      router.push(asRoute(postingEditPath(ready.posting.id)))
                    }
                  />
                ) : null}
              </View>
            ) : undefined
          }
          more={more.length > 0 ? more : undefined}
        />
      }
    >
      <View style={styles.body}>
        <PostingScreenBody
          page={page}
          onBack={leave}
          onWho={moves.changeWho}
          onAssign={moves.assign}
          hold={hold.hold}
          busy={moves.busy}
        />
      </View>
      {ready ? (
        <ConfirmStep
          open={moves.askingTakeDown}
          onClose={moves.cancelTakeDown}
          title={POSTING_PAGE_WORDS.takeDownTitle(ready.posting.title)}
          line={POSTING_PAGE_WORDS.takeDownBody}
          commit={POSTING_PAGE_WORDS.takeDown}
          pending={moves.takingDown}
          onConfirm={() => moves.takeDown(ready.posting)}
        />
      ) : null}
    </Screen>
  );
}

function PostingScreenBody({
  page,
  onBack,
  onWho,
  onAssign,
  hold,
  busy,
}: {
  page: PostingPageData;
  onBack: () => void;
  onWho: (posting: Ready["posting"], who: TaskWho | null) => void;
  onAssign: (posting: Ready["posting"], userId: string) => void;
  hold: string | null;
  busy: boolean;
}) {
  switch (page.status) {
    case "loading":
      return (
        <View style={styles.inset}>
          <Skeleton label={POSTING_PAGE_WORDS.loading}>
            <SkeletonLine />
            <SkeletonLine />
            <SkeletonRow />
          </Skeleton>
        </View>
      );
    case "gone":
      return (
        <View style={[styles.inset, styles.gone]}>
          <EmptyLine line={POSTING_PAGE_WORDS.gone} />
          <LinkButton label={POSTING_PAGE_WORDS.backToTasks} onPress={onBack} />
        </View>
      );
    case "error":
      return (
        <ErrorCard
          title={POSTING_PAGE_WORDS.cantLoad}
          error={page.error}
          retrying={page.retrying}
          onRetry={page.retry}
        />
      );
    default:
      return (
        <>
          <PostingHead page={page} />
          {page.canManage ? (
            <WhoCanClaim
              page={page}
              hold={hold}
              busy={busy}
              onWho={(who) => onWho(page.posting, who)}
              onAssign={(userId) => onAssign(page.posting, userId)}
            />
          ) : null}
          {page.posting.subtask_titles.length > 0 ? (
            <View>
              <SectionHeader
                title={POSTING_PAGE_WORDS.steps}
                count={page.posting.subtask_titles.length}
              />
              <Group>
                {page.posting.subtask_titles.map((step, index) => (
                  <Row key={`${index}-${step}`} size="base" title={step} />
                ))}
              </Group>
            </View>
          ) : null}
        </>
      );
  }
}

/** The head, as a task's screen draws it, with Up for grabs for its eyebrow. */
function PostingHead({ page }: { page: Ready }) {
  return (
    <TaskHeadView
      eyebrow={POSTING_PAGE_WORDS.eyebrow}
      facts={page.facts}
      title={page.posting.title}
      due={page.due}
      dueUrgent={page.dueUrgent}
      meta={page.meta}
      description={page.posting.description}
    />
  );
}

/**
 * Who can claim it and Assign, for a manager, web's `WhoCanClaim`: each a
 * row whose finder opens under it. Who can claim is sent whole once its
 * bubble is put away (one person left there hands it to them); Assign's one
 * pick hands it over at once. While the chapter's plan holds writes, either
 * says why instead of sending; while a move is on its way, nothing more is
 * sent.
 */
function WhoCanClaim({
  page,
  hold,
  busy,
  onWho,
  onAssign,
}: {
  page: Ready;
  hold: string | null;
  busy: boolean;
  onWho: (who: TaskWho | null) => void;
  onAssign: (userId: string) => void;
}) {
  const choices = usePostingWhoChoices(page.posting);
  const people = useWhoChoices({ roles: false });
  const who = usePostingWhoDraft(page.posting, onWho);
  // Read once the bubble is put away, which can follow a tick at once.
  const picked = useRef(false);
  const held = () => {
    if (hold) toast({ line: hold, track: "posting-screen: hold" });
    return hold !== null || busy;
  };

  return (
    <View>
      <SectionHeader title={POSTING_PAGE_WORDS.whoCanClaim} />
      <Group>
        <PickRow
          title={POSTING_PAGE_WORDS.whoCanClaim}
          value={page.who}
          onClose={() => {
            // The phone's bubble has no Done: putting it away sends the pick.
            const sent = picked.current;
            picked.current = false;
            if (!sent) return;
            if (held()) who.dismiss();
            else who.done();
          }}
        >
          <WhoFinder
            label={POSTING_PAGE_WORDS.whoCanClaim}
            words={TASK_WHO_FINDER_WORDS}
            choices={choices.choices}
            loading={choices.loading}
            picked={who.picked}
            onToggle={(choice, on) => {
              picked.current = true;
              who.toggle(choice, on);
            }}
          />
        </PickRow>
        <PickRow
          title={POSTING_PAGE_WORDS.assign}
          value={null}
          placeholder={POSTING_PAGE_WORDS.assignPick}
        >
          {(close) => (
            <WhoFinder
              peopleOnly
              label={POSTING_PAGE_WORDS.assignLabel(page.posting.title)}
              choices={people.choices}
              loading={people.loading}
              picked={() => false}
              onToggle={(choice, on) => {
                if (!on || choice.kind !== "person") return;
                close();
                if (held()) return;
                onAssign(choice.id);
              }}
            />
          )}
        </PickRow>
      </Group>
      <Text style={[styles.inset, styles.meta, styles.under]}>
        {POSTING_PAGE_WORDS.canClaim(page.posting.eligible_count)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  inset: { paddingHorizontal: size.screenInset },
  gone: { gap: space[2], alignItems: "flex-start" },
  actions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  meta: { ...text("meta"), color: color.textMuted },
  under: { marginTop: space[2] },
});
