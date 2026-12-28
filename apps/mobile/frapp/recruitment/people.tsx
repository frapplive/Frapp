import { useRef, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import {
  rushCardLine,
  rushRatingSummary,
  type RushPipelineCandidate,
} from "@repo/hooks";
import { rushMayBeDuplicate } from "@repo/hooks/rush-work";
import { RUSH_ACTION_WORDS } from "@repo/hooks/rush-prospect-actions";
import { rushProspectColour } from "@repo/hooks/rush-people";
import type { RushStage } from "@repo/hooks/use-rush-pipeline";
import { faceInitials, STATUS_WORDS } from "@repo/validation";
import { opacity, size, space } from "@repo/theme/phone";
import { ProspectCard, ProspectFace } from "@repo/ui/phone/prospect";
import { Rating } from "@repo/ui/phone/rating";
import { CircleButton } from "../ui/day-list";
import { type MenuEntry, useThingMenu } from "@repo/ui/phone/menu";
import { pressTag } from "@repo/ui/phone/press-name";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { StatusSymbol } from "@repo/ui/phone/word-mark";

/** What a person on the list can do, on a card or in a row. */
export type PeoplePresses = {
  stages: readonly RushStage[];
  onOpen: (candidate: RushPipelineCandidate) => void;
  /** A hold's menu: Move to each other stage. Their page has it too. */
  menuFor?: (candidate: RushPipelineCandidate) => MenuEntry[];
};

/** Who to reach out to, a card each, with what to do or how long it has been. */
export function PeopleCards({
  people,
  ...presses
}: PeoplePresses & {
  people: readonly {
    candidate: RushPipelineCandidate;
    line: string;
    late: boolean;
  }[];
}) {
  return (
    <View style={styles.cards}>
      {people.map((person) => (
        <PersonCard key={person.candidate.id} {...person} {...presses} />
      ))}
    </View>
  );
}

function PersonCard({
  candidate,
  line,
  late,
  stages,
  onOpen,
  menuFor,
}: PeoplePresses & {
  candidate: RushPipelineCandidate;
  line: string;
  late: boolean;
}) {
  const node = useRef<View>(null);
  const name = candidate.display_name;
  const thing = useThingMenu(menuFor?.(candidate), { label: name, box: node });
  return (
    <View ref={node} collapsable={false}>
      <Pressable
        {...pressTag("Recruitment: reach out")}
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${line}`}
        {...thing.actions}
        onPress={() => onOpen(candidate)}
        onLongPress={thing.onLongPress}
        style={({ pressed }) => (pressed || thing.isOpen) && styles.pressed}
      >
        <ProspectCard
          initials={faceInitials(name)}
          color={rushProspectColour(candidate, stages)}
          name={name}
          line={line}
          late={late}
        />
      </Pressable>
      {thing.node}
    </View>
  );
}

/**
 * Everyone in a stage, a row each: in their stage's color, with how they stand
 * and, at the end, what the chapter rates them for a role that sees it, and
 * the ring that marks someone given a bid joined.
 */
export function PeopleRows({
  candidates,
  stages,
  today,
  onOpen,
  menuFor,
  onMarkJoined,
}: PeoplePresses & {
  candidates: readonly RushPipelineCandidate[];
  /** `YYYY-MM-DD` on this phone. */
  today: string;
  /** Marks a row's person joined, or `null` for a row without the ring. */
  onMarkJoined: (candidate: RushPipelineCandidate) => (() => void) | null;
}) {
  return (
    <Group>
      {candidates.map((candidate) => {
        const name = candidate.display_name;
        const line = rushCardLine(candidate, today);
        const rated = rushRatingSummary(candidate);
        const twin = rushMayBeDuplicate(candidate);
        const markJoined = onMarkJoined(candidate);
        const ends: ReactNode[] = [
          twin ? (
            <StatusSymbol
              key="twin"
              status="duplicate"
              word={STATUS_WORDS.duplicate}
            />
          ) : null,
          rated?.average ? (
            <Rating key="rated" average={rated.average} on="row" />
          ) : null,
          markJoined ? (
            <CircleButton
              key="joined"
              label={`${RUSH_ACTION_WORDS.joined}: ${name}`}
              track="Recruitment: mark joined"
              onPress={markJoined}
            />
          ) : null,
        ].filter(Boolean);
        return (
          <Row
            key={candidate.id}
            track="Recruitment: a prospect"
            lead={
              <ProspectFace
                initials={faceInitials(name)}
                color={rushProspectColour(candidate, stages)}
              />
            }
            title={name}
            wrap
            meta={line}
            label={[
              name,
              line,
              rated?.average && `${rated.average} ${rated.from}`,
              twin && STATUS_WORDS.duplicate,
            ]
              .filter(Boolean)
              .join(", ")}
            trailing={ends.length > 0 ? ends : undefined}
            menu={menuFor?.(candidate)}
            onOpen={() => onOpen(candidate)}
          />
        );
      })}
    </Group>
  );
}

const styles = StyleSheet.create({
  cards: { gap: space[2.5], paddingHorizontal: size.screenInset },
  pressed: { opacity: opacity.pressed },
});
