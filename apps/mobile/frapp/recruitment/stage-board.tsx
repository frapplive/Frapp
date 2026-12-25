import { StyleSheet, View } from "react-native";
import {
  RUSH_MOVE_WORDS,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import { useKeptView } from "@repo/hooks/kept-view";
import { rushStageTabs } from "@repo/hooks/rush-entry";
import { rushCardMoves } from "@repo/hooks/rush-move";
import { size, space } from "@repo/theme/phone";
import type { MenuEntry } from "../ui/menu";
import { LinkButton } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { ViewWord } from "../ui/view-word";
import { ProspectRows } from "./prospect-rows";
import { RECRUITMENT_LIST_WORDS as WORDS } from "./words";

/** "Start a vote" or "Bid vote" at Bid ready's heading. */
type BoardVoteLink = {
  label: string;
  disabled: boolean;
  /** Why it is greyed. */
  why: string | null;
  open: () => void;
};

/**
 * The chair's board on the phone (R15Recruit, "The chair's board on the
 * phone"; web's `frapp/recruitment/board.tsx` at a phone's width): one
 * stage at a time, under the word that says which and opens the rest, each
 * with its count (`ViewWord`, #9141). They are the board's columns in its
 * order (`rushStageTabs`): the working stages, Bid given and Joined while
 * someone is in them, then one Closed for every Closed stage, whose rows say
 * why each was closed.
 *
 * Dragging is web's; here a long press on a row opens Move to in a sheet
 * headed by the row, the same targets as a web card's menu
 * (`rushCardMoves`), for whoever may move prospects now. The ring at a row's
 * end marks someone given a bid joined, as web's card does. Bid ready's
 * heading carries the way into the chapter's vote (#7674), as web's column
 * does.
 */
export function StageBoard({
  stages,
  all,
  shown,
  canMove,
  staleDays,
  today,
  vote,
  onOpen,
  onMove,
  onMarkJoined,
}: {
  stages: readonly RushStage[];
  /** Every prospect: the stages are drawn from all of them. */
  all: readonly RushPipelineCandidate[];
  /** What the filters leave: the rows drawn. */
  shown: readonly RushPipelineCandidate[];
  /** `rush:add`, and a paid write is open. */
  canMove: boolean;
  staleDays: number;
  today: string;
  /** Starts a vote on bids, or opens the one running; `null` hides it. */
  vote: BoardVoteLink | null;
  onOpen: (candidate: RushPipelineCandidate) => void;
  onMove: (
    candidate: RushPipelineCandidate,
    stages: readonly RushStage[],
  ) => void;
  /** Marks a row's prospect joined, or `null` for a row without the ring. */
  onMarkJoined: (candidate: RushPipelineCandidate) => (() => void) | null;
}) {
  const kept = new Set(shown.map((candidate) => candidate.id));
  const tabs = rushStageTabs(stages, all).map((tab) => ({
    ...tab,
    candidates: tab.candidates.filter((candidate) => kept.has(candidate.id)),
  }));
  const [picked, setPicked] = useKeptView<{ id: string; at: number } | null>(
    "recruitment:stage",
    null,
  );
  // The first stage until another is picked. When the picked one leaves (its
  // last person joined, an officer hid it), the one that took its place, so
  // the board stays where it was.
  const tab =
    tabs.find((t) => t.id === picked?.id) ??
    tabs[Math.min(picked?.at ?? 0, tabs.length - 1)] ??
    null;
  const bidReady = stages.some(
    (stage) => stage.key === tab?.id && stage.category === "bid_ready",
  );
  const menuFor = canMove
    ? (candidate: RushPipelineCandidate): MenuEntry[] =>
        rushCardMoves(candidate, stages).map((stage) => ({
          label: `${RUSH_MOVE_WORDS.moveTo} ${stage.label}`,
          track: "stage-board: move to",
          icon: "goTo",
          onSelect: () => onMove(candidate, [stage]),
        }))
    : undefined;

  if (!tab) return null;
  return (
    <View>
      <View style={styles.head}>
        <View style={styles.word}>
          <ViewWord
            label={WORDS.stages}
            views={tabs.map((each) => ({
              value: each.id,
              label: each.label,
              count: each.candidates.length,
            }))}
            value={tab.id}
            onChange={(id) =>
              setPicked({ id, at: tabs.findIndex((each) => each.id === id) })
            }
          />
        </View>
        {vote && bidReady ? (
          <LinkButton
            label={vote.label}
            track="Bid vote: open from the board"
            disabled={vote.disabled && vote.why === null}
            unmet={vote.why}
            onPress={vote.open}
          />
        ) : null}
      </View>
      {tab.candidates.length === 0 ? (
        <EmptyLine line={WORDS.nobodyIn(tab.label)} />
      ) : (
        <ProspectRows
          candidates={tab.candidates}
          staleDays={staleDays}
          today={today}
          closed={tab.closed}
          onOpen={onOpen}
          menuFor={menuFor}
          onMarkJoined={onMarkJoined}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  word: { flex: 1 },
});
