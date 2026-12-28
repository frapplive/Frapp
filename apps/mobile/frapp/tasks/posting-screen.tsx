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
import { OpenedTask, TaskStep } from "@repo/ui/phone/task-card";
import { moreLabel, type TaskWho } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { PickRow } from "../calendar/form-rows";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { SHELL_PATHS, postingEditPath, taskPath } from "../shell/places";
import { color, size, space, text } from "@repo/theme/phone";
import { HeaderMenu } from "@repo/ui/phone/header-menu";
import { AtInset } from "@repo/ui/phone/edge";
import { useInFront } from "@repo/ui/phone/in-front";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { tellAs, toast } from "@repo/ui/phone/toast";
import { TASK_NAME_AWAY, useTopName } from "@repo/ui/phone/way-back";
import { ConfirmStep } from "./task-sheets";
import { SkeletonRecord } from "@repo/ui/phone/skeleton";

type Ready = Extract<PostingPageData, { status: "ready" }>;

/**
 * A task up for grabs on its own screen (#7840), `/posting?posting=<id>`,
 * pushed from Calendar's Tasks' Up for grabs row: web's
 * `tasks/posting-page.tsx` with its words in its order. It is a task's
 * card; Claim for whoever may take it; for a manager (`tasks:manage`), Who
 * can claim (saved once its bubble is put away), Assign (one pick hands it
 * over), Edit (the task form's `posting` mode) and Take it down under the
 * ⋯, asked first. What it says is `usePostingPage`.
 */
export function PostingScreen({ postingId }: { postingId: string }) {
  const router = useRouter();
  const read = usePostingPage(postingId);
  const hold = usePaidWriteHold();
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace(asRoute(SHELL_PATHS.tasks));
  };
  // A posting that became a task opens that task in the posting's place.
  const moves = usePostingMoves({
    read,
    here: useInFront(),
    say: tellAs("posting-screen: line"),
    openTask: (taskId) => {
      if (taskId) router.replace(asRoute(taskPath(taskId)));
      else leave();
    },
    leave,
  });
  const { page } = moves;
  const ready = page.status === "ready" ? page : null;

  const edit = (id: string) => ({
    label: POSTING_PAGE_WORDS.edit,
    symbol: "edit" as const,
    onPress: () => router.push(asRoute(postingEditPath(id))),
  });
  const more: MenuEntry[] = ready?.canManage
    ? [
        // Claim has the bar, so Edit is a row here.
        ...(ready.canClaim
          ? [
              {
                label: POSTING_PAGE_WORDS.edit,
                icon: "edit" as const,
                disabled: hold.hold !== null,
                detail: hold.hold ?? undefined,
                onSelect: edit(ready.posting.id).onPress,
              },
            ]
          : []),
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
      bar={{
        backTo: POSTING_PAGE_WORDS.back,
        main: ready?.canClaim
          ? {
              label: POSTING_PAGE_WORDS.claim,
              symbol: "check",
              unmet: hold.hold,
              pending: moves.claiming,
              onPress: () => moves.claim(ready.posting),
            }
          : ready?.canManage
            ? { ...edit(ready.posting.id), unmet: hold.hold }
            : null,
      }}
    >
      <View style={styles.body}>
        <PostingScreenBody
          page={page}
          more={more}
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
  more,
  onBack,
  onWho,
  onAssign,
  hold,
  busy,
}: {
  page: PostingPageData;
  /** The posting's ⋯, on its card. */
  more: readonly MenuEntry[];
  onBack: () => void;
  onWho: (posting: Ready["posting"], who: TaskWho | null) => void;
  onAssign: (posting: Ready["posting"], userId: string) => void;
  hold: string | null;
  busy: boolean;
}) {
  switch (page.status) {
    case "loading":
      return <SkeletonRecord label={POSTING_PAGE_WORDS.loading} />;
    case "gone":
      return (
        <AtInset style={styles.gone}>
          <EmptyLine line={POSTING_PAGE_WORDS.gone} />
          <LinkButton label={POSTING_PAGE_WORDS.backToTasks} onPress={onBack} />
        </AtInset>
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
          <OpenedPosting page={page} more={more} />
          {page.canManage ? (
            <WhoCanClaim
              page={page}
              hold={hold}
              busy={busy}
              onWho={(who) => onWho(page.posting, who)}
              onAssign={(userId) => onAssign(page.posting, userId)}
            />
          ) : null}
        </>
      );
  }
}

/** The posting as a task nobody has yet, its steps a list to read. */
function OpenedPosting({
  page: { posting, labels, due, dueUrgent, meta },
  more,
}: {
  page: Ready;
  more: readonly MenuEntry[];
}) {
  useTopName(posting.title, TASK_NAME_AWAY);
  return (
    <View style={styles.inset}>
      <OpenedTask
        box="free"
        name={posting.title}
        due={due}
        late={dueUrgent}
        by={meta}
        menu={
          more.length > 0 ? (
            <HeaderMenu label={moreLabel(posting.title)} entries={more} />
          ) : null
        }
        about={posting.description}
        labels={labels}
      >
        {posting.subtask_titles.length > 0
          ? posting.subtask_titles.map((step, index) => (
              <TaskStep key={`${index}-${step}`} step="bullet" words={step} />
            ))
          : null}
      </OpenedTask>
    </View>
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
  meta: { ...text("meta"), color: color.textMuted },
  under: { marginTop: space[2] },
});
