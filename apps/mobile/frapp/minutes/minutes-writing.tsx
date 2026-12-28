import { type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { MinutesEditor } from "@repo/hooks/minutes-editor";
import {
  minutesDecisionDraft,
  useMinutesWriting,
  type MinutesExtra,
  type MinutesWriting as Writing,
} from "@repo/hooks/minutes-writing";
import {
  MINUTES_DRAFT_COPY,
  MINUTES_EDITOR_COPY,
  MINUTES_PAGE_EDITOR_COPY as C,
  clampMeetingVote,
  minutesVoteRead,
  type MeetingDecision,
  type MinutesDraftTaskRow,
} from "@repo/validation";
import { space } from "@repo/theme/phone";
import { TickBox } from "@repo/ui/phone/box";
import { Decision } from "@repo/ui/phone/decision";
import { WrittenTask } from "@repo/ui/phone/task-card";
import { ActionItemWhoChip } from "../events/action-item-who";
import { BulletBox } from "@repo/ui/phone/bullet-box";
import { DateField } from "@repo/ui/phone/date-field";
import { AtInset } from "@repo/ui/phone/edge";
import { Field, TextArea, TextField } from "@repo/ui/phone/field";
import { MoreMenu } from "@repo/ui/phone/menu";
import { PaperField } from "@repo/ui/phone/paper-field";
import { PickerPill } from "@repo/ui/phone/picker-pill";
import { RemovePress } from "../ui/remove-press";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Sheet } from "@repo/ui/phone/sheet";
import { ComingUp } from "./minutes-read";
import { WrittenTell } from "./minutes-tell";
import { memberFace } from "@repo/hooks/member-face";
import { useMemberDisplayNames } from "@repo/hooks";
import { Face } from "@repo/ui/phone/face";
import { AddMore } from "@repo/ui/phone/adding";

/**
 * Minutes being written, in the shapes they are read in: the author's draft
 * on its meeting's page, and any set on the minutes' own (`/minutes`). Every
 * word is typed where it stands. What each press changes is
 * `useMinutesWriting`, which web's `MinutesWriting`
 * (`apps/web/frapp/minutes/minutes-writing.tsx`) draws too.
 */
export function MinutesWriting({
  editor,
}: {
  editor: Pick<MinutesEditor, "draft" | "isDraft" | "edit" | "addRow">;
}) {
  const writing = useMinutesWriting(editor);
  const { content, edit, change, items, item, isOpen } = writing;
  const [added, setAdded] = useState<Added | null>(null);
  const add = (list: AddedRow) => {
    setAdded({ list, index: content[list].length });
    writing.addRow(list);
  };
  const isNew = (list: Added["list"], index: number) =>
    added?.list === list && added.index === index;
  const open = (key: MinutesExtra) => {
    setAdded({ list: key, index: 0 });
    writing.open(key);
  };
  const [voting, setVoting] = useState<number | null>(null);
  const { waiting } = items;
  return (
    <>
      <Part title={C.inShort}>
        <BulletBox
          value={content.tldr}
          onChange={(tldr) => edit({ tldr })}
          label={C.inShort}
          placeholder={C.inShortPlaceholder}
        />
      </Part>
      <Part title={C.decided} count={content.decisions.length}>
        {content.decisions.map((decision, index) => (
          <WrittenDecision
            key={index}
            n={index + 1}
            decision={decision}
            isNew={isNew("decisions", index)}
            onChange={(patch) => change("decisions", index, patch)}
            onVote={() => setVoting(index)}
            voting={voting === index}
          />
        ))}
        <AddMore
          track="minutes: add decision"
          words={C.addDecision}
          onPress={() => add("decisions")}
        />
      </Part>
      {items.tell.length > 0 ? (
        <Part title={MINUTES_DRAFT_COPY.toTell} count={items.tell.length} cards>
          {items.tell.map((row) => (
            <WrittenTell key={row.index} row={row} item={item} />
          ))}
        </Part>
      ) : null}
      <Part
        title={C.tasks}
        count={
          waiting.tasks > 0
            ? MINUTES_DRAFT_COPY.needSomeone(waiting.tasks)
            : items.tasks.length
        }
        warn={waiting.tasks > 0}
        cards
      >
        {items.tasks.map((row, index) => (
          <WrittenItem
            key={row.index}
            n={index + 1}
            row={row}
            isNew={isNew("action_items", row.index)}
            item={item}
          />
        ))}
        <AddMore
          track="minutes: add task"
          words={C.addTask}
          onPress={() => add("action_items")}
        />
      </Part>
      <ComingUp rows={writing.comingUp} />
      {isOpen("tabled") ? (
        <Part title={C.tabled} count={content.tabled.length}>
          {content.tabled.map((row, index) => (
            <Decision
              key={index}
              outcome="tabled"
              title={(at) => (
                <PaperField
                  at={at}
                  on="page"
                  role="title"
                  autoFocus={isNew("tabled", index)}
                  value={row.text}
                  onChange={(text) => change("tabled", index, { text })}
                  label={MINUTES_EDITOR_COPY.tabled.label(index + 1)}
                  placeholder={C.tabledPlaceholder}
                />
              )}
              remove={(cross) => (
                <RemovePress
                  track="minutes: remove tabled"
                  label={C.removeTabled(index + 1)}
                  onPress={() => change("tabled", index, null)}
                >
                  {cross}
                </RemovePress>
              )}
            />
          ))}
          <AddMore
            track="minutes: add tabled"
            words={MINUTES_EDITOR_COPY.tabled.add}
            onPress={() => add("tabled")}
          />
        </Part>
      ) : null}
      {isOpen("announcements") ? (
        <Part title={C.announcements}>
          <BulletBox
            value={content.announcements}
            onChange={(announcements) => edit({ announcements })}
            autoFocus={isNew("announcements", 0)}
            label={C.announcements}
            placeholder={C.announcementsPlaceholder}
          />
        </Part>
      ) : null}
      {isOpen("discussion_log") ? (
        <Part title={C.discussion}>
          <TextArea
            autoFocus={isNew("discussion_log", 0)}
            value={content.discussion_log}
            onChangeText={(discussion_log) => edit({ discussion_log })}
            accessibilityLabel={C.discussion}
            placeholder={C.discussionPlaceholder}
          />
        </Part>
      ) : null}
      {writing.closed.length > 0 ? (
        <Group>
          {writing.closed.map(({ key, title }) => (
            <Row
              key={key}
              track="minutes: open section"
              size="base"
              title={title}
              label={C.addTo(title)}
              onOpen={() => open(key)}
              trailing={<LinkButton label={C.add} onPress={() => open(key)} />}
            />
          ))}
        </Group>
      ) : null}
      <VoteSheet
        decision={voting === null ? null : (content.decisions[voting] ?? null)}
        onClose={() => setVoting(null)}
        onVote={(vote) => {
          if (voting !== null) change("decisions", voting, { vote });
        }}
      />
    </>
  );
}

/** What was just added, whose field is typed in at once. */
type AddedRow = "decisions" | "action_items" | "tabled";
type Added = {
  list: AddedRow | MinutesExtra;
  index: number;
};

/** A part being written, under its name. */
function Part({
  title,
  count,
  warn = false,
  cards = false,
  children,
}: {
  title: string;
  count?: number | string;
  warn?: boolean;
  /** It holds cards, not lines. */
  cards?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.part}>
      <SectionHeader
        title={title}
        count={count || undefined}
        countTone={warn ? "warn" : undefined}
      />
      <AtInset style={cards ? styles.cards : styles.lines}>{children}</AtInset>
    </View>
  );
}

/** A decision: its words, its count as a pill that opens it, and ×. */
function WrittenDecision({
  n,
  decision,
  isNew,
  onChange,
  onVote,
  voting,
}: {
  n: number;
  decision: MeetingDecision;
  isNew: boolean;
  /** `null` takes it out. */
  onChange: (patch: Partial<MeetingDecision> | null) => void;
  onVote: () => void;
  voting: boolean;
}) {
  const { title, body, vote, withTitle } = minutesDecisionDraft(decision);
  const label = MINUTES_EDITOR_COPY.decision.label(n);
  return (
    <Decision
      outcome={minutesVoteRead(decision.vote)?.outcome ?? "decided"}
      title={(at) => (
        <PaperField
          at={at}
          on="page"
          role="title"
          autoFocus={isNew}
          value={title}
          onChange={(typed) => onChange(withTitle(typed))}
          label={label}
          placeholder={C.decisionPlaceholder}
        />
      )}
      text={
        body === null
          ? null
          : (at) => (
              <PaperField
                at={at}
                on="page"
                role="bodyLarge"
                breaks
                value={body}
                onChange={(text) => onChange({ text })}
                label={MINUTES_EDITOR_COPY.actionItem.detailsPlaceholder}
              />
            )
      }
      remove={(cross) => (
        <RemovePress
          track="minutes: remove decision"
          label={C.removeDecision(n)}
          onPress={() => onChange(null)}
        >
          {cross}
        </RemovePress>
      )}
    >
      <PickerPill
        size="small"
        label={C.vote}
        shown={vote}
        held={voting}
        onPress={onVote}
      />
    </Decision>
  );
}

/** A task: what needs doing, then who and by when, and ⋯. */
function WrittenItem({
  n,
  row: { index, title, who, due },
  isNew,
  item,
}: {
  n: number;
  row: MinutesDraftTaskRow;
  isNew: boolean;
  item: Writing["item"];
}) {
  const names = useMemberDisplayNames();
  const named = title || MINUTES_EDITOR_COPY.actionItem.label(n);
  const [first] = who.kind === "people" ? who.userIds : [];
  return (
    <WrittenTask
      lead={
        first ? (
          <Face size="medium" {...memberFace(names, first)} />
        ) : (
          <TickBox state="free" />
        )
      }
      title={(at) => (
        <PaperField
          at={at}
          on="task"
          role="title"
          autoFocus={isNew}
          value={title}
          onChange={(text) => item.retitle(index, text)}
          label={MINUTES_EDITOR_COPY.actionItem.label(n)}
          placeholder={C.taskPlaceholder}
        />
      )}
      menu={
        <MoreMenu
          track="minutes: task more"
          label={MINUTES_DRAFT_COPY.more(named)}
          entries={[
            ...(due
              ? [
                  {
                    label: MINUTES_DRAFT_COPY.removeDate,
                    icon: "removeDate" as const,
                    onSelect: () => item.setDue(index, null),
                  },
                ]
              : []),
            {
              label: MINUTES_DRAFT_COPY.remove,
              icon: "delete",
              danger: true,
              onSelect: () => item.remove(index),
            },
          ]}
        />
      }
    >
      <ActionItemWhoChip
        who={who}
        label={MINUTES_DRAFT_COPY.who(named)}
        onChange={(next) => item.setWho(index, next)}
      />
      <DateField
        size="small"
        label={MINUTES_DRAFT_COPY.due(named)}
        placeholder={MINUTES_DRAFT_COPY.addDate}
        value={due}
        onChange={(day) => item.setDue(index, day)}
      />
    </WrittenTask>
  );
}

const VOTES = ["for", "against", "abstain"] as const;

/** A decision's count: For, Against and Abstaining, each a whole number. */
function VoteSheet({
  decision,
  onClose,
  onVote,
}: {
  decision: MeetingDecision | null;
  onClose: () => void;
  onVote: (vote: MeetingDecision["vote"]) => void;
}) {
  const counted = decision?.vote;
  const vote = counted ?? { for: 0, against: 0, abstain: 0 };
  const words = MINUTES_EDITOR_COPY.decision;
  return (
    <Sheet open={decision !== null} onClose={onClose} title={C.vote}>
      <View style={styles.votes}>
        {VOTES.map((key) => (
          <Field key={key} label={words[key]}>
            <TextField
              keyboardType="number-pad"
              value={counted ? String(counted[key]) : ""}
              placeholder="0"
              onChangeText={(typed) =>
                onVote({ ...vote, [key]: clampMeetingVote(typed) })
              }
            />
          </Field>
        ))}
        {counted ? (
          <LinkButton
            track="minutes: remove vote"
            label={words.removeVote}
            onPress={() => {
              onVote(null);
              onClose();
            }}
          />
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  part: { gap: space[2] },
  lines: { gap: space[3] },
  cards: { gap: space[2.5] },
  votes: { gap: space[3], paddingBottom: space[2] },
});
