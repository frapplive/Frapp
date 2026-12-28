"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { MinutesEditor } from "@repo/hooks/minutes-editor";
import {
  minutesDecisionDraft,
  useMinutesWriting,
  type MinutesExtra,
  type MinutesWriting as Writing,
} from "@repo/hooks/minutes-writing";
import { TickBox } from "@repo/ui/web/box";
import { Decision } from "@repo/ui/web/decision";
import { WrittenTask } from "@repo/ui/web/task-card";
import {
  MINUTES_DRAFT_COPY,
  MINUTES_EDITOR_COPY,
  MINUTES_PAGE_EDITOR_COPY as C,
  clampMeetingVote,
  minutesVoteRead,
  type MeetingDecision,
  type MeetingVote,
  type MinutesDraftTaskRow,
} from "@repo/validation";
import { ActionItemWhoChip } from "../events/action-item-who";
import { BulletBox } from "@repo/ui/web/bullet-box";
import { DateField } from "@repo/ui/web/date-field";
import { Field, TextArea, TextField } from "@repo/ui/web/field";
import { growField } from "@repo/ui/web/grow-field";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu } from "@repo/ui/web/menu";
import { PaperField } from "@repo/ui/web/paper-field";
import { PickerPill } from "@repo/ui/web/picker-pill";
import { Popover } from "@repo/ui/web/popover";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { LinkButton } from "@repo/ui/web/link-button";
import { MinutesColumns } from "./minutes-columns";
import { ComingUp, MinutesSection } from "./minutes-read";
import { WrittenTell } from "./minutes-tell";
import { memberFace } from "@repo/hooks/member-face";
import { useMemberDisplayNames } from "@repo/hooks";
import { Face } from "@repo/ui/web/face";
import { AddMore } from "@repo/ui/web/adding";

const LINES_CLASS = "fr:flex fr:flex-col fr:gap-3";
const CARDS_CLASS = "fr:flex fr:flex-col fr:gap-2.5";

/** The row an Add just made, which takes the focus as it mounts. */
type AddedRow = "decisions" | "action_items" | "tabled";
type Added = {
  list: AddedRow | MinutesExtra;
  index: number;
};

/**
 * Minutes being written, in the shapes they are read in: the author's draft
 * on its meeting's page, and any set on the minutes' own
 * (`/events?minutes=`). Every word is typed where it stands. What each press
 * changes is `useMinutesWriting`, which the phone's `MinutesWriting`
 * (`apps/mobile/frapp/minutes/minutes-writing.tsx`) draws too.
 */
export function MinutesWriting({
  editor,
}: {
  editor: Pick<MinutesEditor, "draft" | "isDraft" | "edit" | "addRow">;
}) {
  const writing = useMinutesWriting(editor);
  const { content, edit, change, items, item, isOpen } = writing;
  const { waiting } = items;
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
  return (
    <>
      <MinutesColumns
        first={
          <>
            <MinutesSection title={C.inShort}>
              <BulletBox
                value={content.tldr}
                onChange={(tldr) => edit({ tldr })}
                label={C.inShort}
                placeholder={C.inShortPlaceholder}
              />
            </MinutesSection>
            <MinutesSection
              title={C.decided}
              count={content.decisions.length || undefined}
            >
              <div className={LINES_CLASS}>
                {content.decisions.map((decision, index) => (
                  <WrittenDecision
                    key={index}
                    n={index + 1}
                    decision={decision}
                    isNew={isNew("decisions", index)}
                    onChange={(patch) => change("decisions", index, patch)}
                  />
                ))}
                <AddMore
                  track="minutes: add decision"
                  words={C.addDecision}
                  onPress={() => add("decisions")}
                />
              </div>
            </MinutesSection>
          </>
        }
        side={
          <>
            {items.tell.length > 0 ? (
              <MinutesSection
                title={MINUTES_DRAFT_COPY.toTell}
                count={items.tell.length}
              >
                <div className={CARDS_CLASS}>
                  {items.tell.map((row) => (
                    <WrittenTell key={row.index} row={row} item={item} />
                  ))}
                </div>
              </MinutesSection>
            ) : null}
            <MinutesSection
              title={C.tasks}
              count={
                waiting.tasks > 0
                  ? MINUTES_DRAFT_COPY.needSomeone(waiting.tasks)
                  : items.tasks.length || undefined
              }
              countTone={waiting.tasks > 0 ? "warn" : undefined}
            >
              <div className={CARDS_CLASS}>
                {items.tasks.map((row, index) => (
                  <WrittenItem
                    key={row.index}
                    n={index + 1}
                    row={row}
                    item={item}
                    isNew={isNew("action_items", row.index)}
                  />
                ))}
                <AddMore
                  track="minutes: add task"
                  words={C.addTask}
                  onPress={() => add("action_items")}
                />
              </div>
            </MinutesSection>
            <ComingUp rows={writing.comingUp} />
          </>
        }
        rest={
          writing.anyOpen ? (
            <>
              {isOpen("tabled") ? (
                <MinutesSection
                  title={C.tabled}
                  count={content.tabled.length || undefined}
                >
                  <div className={LINES_CLASS}>
                    {content.tabled.map((row, index) => (
                      <Decision
                        key={index}
                        outcome="tabled"
                        title={(atClass) => (
                          <PaperField
                            at={atClass}
                            on="page"
                            autoFocus={isNew("tabled", index)}
                            value={row.text}
                            onChange={(text) =>
                              change("tabled", index, { text })
                            }
                            label={MINUTES_EDITOR_COPY.tabled.label(index + 1)}
                            placeholder={C.tabledPlaceholder}
                          />
                        )}
                        remove={(cross) => (
                          <div className="fr:-mr-1.5">
                            <IconButton
                              track="minutes: remove tabled"
                              size="small"
                              label={C.removeTabled(index + 1)}

                              onClick={() => change("tabled", index, null)}
                            >
                              {cross}
                            </IconButton>
                          </div>
                        )}
                      />
                    ))}
                    <AddMore
                      track="minutes: add tabled"
                      words={MINUTES_EDITOR_COPY.tabled.add}
                      onPress={() => add("tabled")}
                    />
                  </div>
                </MinutesSection>
              ) : null}
              {isOpen("announcements") ? (
                <MinutesSection title={C.announcements}>
                  <BulletBox
                    value={content.announcements}
                    onChange={(announcements) => edit({ announcements })}
                    autoFocus={isNew("announcements", 0)}
                    label={C.announcements}
                    placeholder={C.announcementsPlaceholder}
                  />
                </MinutesSection>
              ) : null}
              {isOpen("discussion_log") ? (
                <MinutesSection title={C.discussion}>
                  <Discussion
                    value={content.discussion_log}
                    onChange={(discussion_log) => edit({ discussion_log })}
                  />
                </MinutesSection>
              ) : null}
            </>
          ) : null
        }
      />
      {writing.closed.length > 0 ? (
        <Group>
          {writing.closed.map(({ key, title }) => (
            <Row
              key={key}
              title={title}
              trailing={
                <LinkButton
                  label={C.add}
                  track="minutes: open section"
                  aria-label={C.addTo(title)}
                  onClick={() => open(key)}
                />
              }
            />
          ))}
        </Group>
      ) : null}
    </>
  );
}

/** Its glyph, not its button, meets the column's edge. */

/** A decision: its words, its count as a pill that opens it, and ×. */
function WrittenDecision({
  n,
  decision,
  isNew,
  onChange,
}: {
  n: number;
  decision: MeetingDecision;
  isNew: boolean;
  /** `null` takes it out. */
  onChange: (patch: Partial<MeetingDecision> | null) => void;
}) {
  const { title, body, vote, withTitle } = minutesDecisionDraft(decision);
  return (
    <Decision
      outcome={minutesVoteRead(decision.vote)?.outcome ?? "decided"}
      title={(atClass) => (
        <PaperField
          at={atClass}
          on="page"
          autoFocus={isNew}
          value={title}
          onChange={(typed) => onChange(withTitle(typed))}
          label={MINUTES_EDITOR_COPY.decision.label(n)}
          placeholder={C.decisionPlaceholder}
        />
      )}
      text={
        body === null
          ? null
          : (atClass) => (
              <PaperField
                at={atClass}
                on="page"
                breaks
                value={body}
                onChange={(text) => onChange({ text })}
                label={MINUTES_EDITOR_COPY.actionItem.detailsPlaceholder}
              />
            )
      }
      remove={(cross) => (
        <div className="fr:-mr-1.5">
          <IconButton
            track="minutes: remove decision"
            size="small"
            label={C.removeDecision(n)}

            onClick={() => onChange(null)}
          >
            {cross}
          </IconButton>
        </div>
      )}
    >
      <VotePicker
        shown={vote}
        vote={decision.vote}
        onChange={(next) => onChange({ vote: next })}
      />
    </Decision>
  );
}

const VOTES = ["for", "against", "abstain"] as const;

/** A decision's count, opening For, Against and Abstaining beside it. */
function VotePicker({
  shown,
  vote,
  onChange,
}: {
  /** "Passed 5 to 1", or No count. */
  shown: string;
  vote: MeetingVote | null;
  onChange: (vote: MeetingVote | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const counts = vote ?? { for: 0, against: 0, abstain: 0 };
  const words = MINUTES_EDITOR_COPY.decision;
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="start"
      label={C.vote}
      trigger={
        <PickerPill
          size="small"
          label={C.vote}
          shown={shown}
          aria-haspopup="dialog"
        />
      }
    >
      <div className={LINES_CLASS}>
        <div className="fr:grid fr:grid-cols-3 fr:gap-2">
          {VOTES.map((key) => (
            <Field key={key} label={words[key]}>
              <TextField
                size="base"
                inputMode="numeric"
                value={vote ? String(counts[key]) : ""}
                onChange={({ target }) =>
                  onChange({ ...counts, [key]: clampMeetingVote(target.value) })
                }
              />
            </Field>
          ))}
        </div>
        {vote ? (
          <div className="fr:flex fr:self-start">
            <LinkButton
              label={words.removeVote}
              track="minutes: remove vote"
              size="meta"
              onClick={() => onChange(null)}
            />
          </div>
        ) : null}
      </div>
    </Popover>
  );
}

/** A task: what needs doing, then who and by when, and ⋯. */
function WrittenItem({
  n,
  row: { index, title, who, due },
  item,
  isNew,
}: {
  n: number;
  row: MinutesDraftTaskRow;
  item: Writing["item"];
  isNew: boolean;
}) {
  const names = useMemberDisplayNames();
  const label = MINUTES_EDITOR_COPY.actionItem.label(n);
  const named = title || label;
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
      title={(atClass) => (
        <PaperField
          at={atClass}
          on="task"
          autoFocus={isNew}
          value={title}
          onChange={(text) => item.retitle(index, text)}
          label={label}
          placeholder={C.taskPlaceholder}
        />
      )}
      menu={
        <MoreMenu
          size="small"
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
        size="small"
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

/** Discussion: one box that grows with its words. */
function Discussion({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const box = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => growField(box.current), [value]);
  return (
    <TextArea
      ref={box}
      autoFocus={!value}
      aria-label={C.discussion}
      placeholder={C.discussionPlaceholder}
      value={value}
      onChange={({ target }) => onChange(target.value)}
    />
  );
}
