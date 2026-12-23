import { ScrollView, StyleSheet, View } from "react-native";
import {
  RUSH_MOVE_WORDS,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import { useKeptView } from "@repo/hooks/kept-view";
import { rushStageTabs } from "@repo/hooks/rush-entry";
import { rushCardMoves } from "@repo/hooks/rush-move";
import { size, space } from "../theme";
import { Chip } from "../ui/chip";
import type { MenuEntry } from "../ui/menu";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { ProspectRows } from "./prospect-rows";
import { RECRUITMENT_LIST_WORDS as WORDS } from "./words";

/**
 * The chair's board on the phone (R15Recruit, "The chair's board on the
 * phone"; web's `frapp/recruitment/board.tsx` at a phone's width): one
 * stage at a time, picked from chips that scroll sideways, each with its
 * count. The chips are the board's columns in its order (`rushStageTabs`):
 * the working stages, Bid given and Joined while someone is in them, then one
 * Closed chip for every Closed stage, whose rows say why each was closed.
 *
 * Dragging is web's; here a long press on a row opens Move to in a sheet
 * headed by the row, the same targets as a web card's menu
 * (`rushCardMoves`), for whoever may move prospects now.
 */
export function StageBoard({
  stages,
  all,
  shown,
  canMove,
  staleDays,
  today,
  onOpen,
  onMove,
}: {
  stages: readonly RushStage[];
  /** Every prospect: the chips are drawn from all of them. */
  all: readonly RushPipelineCandidate[];
  /** What the filters leave: the rows drawn. */
  shown: readonly RushPipelineCandidate[];
  /** `rush:add`, and a paid write is open. */
  canMove: boolean;
  staleDays: number;
  today: string;
  onOpen: (candidate: RushPipelineCandidate) => void;
  onMove: (
    candidate: RushPipelineCandidate,
    stages: readonly RushStage[],
  ) => void;
}) {
  const kept = new Set(shown.map((candidate) => candidate.id));
  const tabs = rushStageTabs(stages, all).map((tab) => ({
    ...tab,
    candidates: tab.candidates.filter((candidate) => kept.has(candidate.id)),
  }));
  const [picked, setPicked] = useKeptView<string | null>(
    "recruitment:stage",
    null,
  );
  // The first chip until another is picked, and again if the picked one
  // leaves (an officer hid its stage while it was open).
  const tab = tabs.find((t) => t.id === picked) ?? tabs[0] ?? null;
  const menuFor = canMove
    ? (candidate: RushPipelineCandidate): MenuEntry[] =>
        rushCardMoves(candidate, stages).map((stage) => ({
          label: `${RUSH_MOVE_WORDS.moveTo} ${stage.label}`,
          track: "stage-board: move to",
          icon: "goTo",
          onSelect: () => onMove(candidate, [stage]),
        }))
    : undefined;

  return (
    <View style={styles.board}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel={WORDS.stages}
        contentContainerStyle={styles.chips}
      >
        {tabs.map((t) => (
          <Chip
            key={t.id}
            label={`${t.label} ${t.candidates.length}`}
            pressed={t.id === tab?.id}
            onPress={() => setPicked(t.id)}
          />
        ))}
      </ScrollView>
      {tab ? (
        <View>
          <SectionHeader title={tab.label} count={tab.candidates.length} />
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
            />
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  board: { gap: space[2] },
  chips: {
    flexDirection: "row",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
});
