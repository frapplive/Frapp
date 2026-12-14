import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useMyPermissions } from "@repo/hooks";
import { formatWeekdayDay } from "@repo/formatting";
import { existingTaskLine } from "@repo/hooks/similar-tasks";
import {
  useSuggestedTaskCard,
  type SuggestedTaskCard as Card,
  type SuggestedTaskOutcome,
} from "@repo/hooks/suggested-task-card";
import {
  AI_REPORT_COPY,
  AI_SUGGESTION_COPY,
  SIMILAR_TASK_COPY,
  can,
} from "@repo/validation";
import { color, radius, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { MoreMenu } from "../ui/menu";
import { PickerPill } from "../ui/picker";
import { SectionHeader } from "../ui/section-header";
import { toast, toastLine } from "../ui/toast";
import type { SuggestionTaskSeed } from "../tasks/task-form-screen";
import { ReportSuggestionSheet } from "./report-suggestion-sheet";
import type { TaskSuggestionEdits } from "@repo/hooks/use-ai-suggestions";

/** Change before creating's form, opened on a suggestion, and its accept. */
export type SuggestionChange = {
  seed: SuggestionTaskSeed;
  create: (task: TaskSuggestionEdits) => Promise<void>;
};

/** Says what a press on the card came to; nothing when it says nothing. */
function say(outcome: SuggestedTaskOutcome | null) {
  if (!outcome) return;
  toast({
    line: outcome.ok ? outcome.line : toastLine(outcome.line, outcome.detail),
  });
}

/**
 * A suggested task at the top of posted minutes on the phone (cutover 3B7,
 * #7289; `spec/behavior/meetings.md` § Suggested tasks; R7Phones), web's
 * `suggested-task-card.tsx` with its words in its order: one at a time,
 * "1 of 3" with previous and next, the title and the item's context, who
 * and when, Create task, and ⋯ with Change before creating, Add to next
 * meeting's agenda and Dismiss. Who and when are `useSuggestedTaskCard`'s
 * (`@repo/hooks/suggested-task-card`): several members by name, "Everyone
 * invited" for an item for everyone the meeting invites, and Frapp's guess
 * dashed only where the minutes named nobody. Either chip opens the task
 * form on the suggestion (`onChange`), as the spec has the phone's do; there
 * is no Create all.
 * Report this opens `report-suggestion-sheet.tsx` for a member who may
 * use Frapp Intelligence, and goes from the menu once sent.
 */
export function SuggestedTaskCard({
  meeting,
  onChangeFirst,
}: {
  meeting: { id: string; event_start_time: string };
  /** Change before creating: the screen opens the task form on it. */
  onChangeFirst: (change: SuggestionChange) => void;
}) {
  const card = useSuggestedTaskCard(meeting);
  // With nothing waiting, or for someone who can't create them: nothing.
  if (!card) return null;
  return (
    <CardView
      card={card}
      onChange={() =>
        onChangeFirst({
          seed: {
            title: card.title,
            description: card.item.task.description ?? null,
            assigneeIds: card.who?.kind === "people" ? card.who.userIds : [],
            // Everyone invited opens kept, until a pick replaces it (#7533).
            audience: card.who?.kind === "invited" ? "invited" : null,
            due: card.due,
          },
          create: card.createWith,
        })
      }
    />
  );
}

function CardView({ card, onChange }: { card: Card; onChange: () => void }) {
  const position = AI_SUGGESTION_COPY.position(card.at + 1, card.count);
  return (
    <View>
      <SectionHeader
        title={AI_SUGGESTION_COPY.heading}
        count={card.count}
        action={
          card.count > 1 ? (
            <View style={styles.pager}>
              <Text accessibilityLiveRegion="polite" style={styles.position}>
                {position}
              </Text>
              <IconButton
                symbol="back"
                size="base"
                label={AI_SUGGESTION_COPY.previous}
                onPress={() => card.previous?.()}
              />
              <IconButton
                symbol="open"
                size="base"
                label={AI_SUGGESTION_COPY.next}
                onPress={() => card.next?.()}
              />
            </View>
          ) : undefined
        }
      />
      <View style={styles.card}>
        <Text style={styles.title}>{card.title}</Text>
        {card.context ? (
          <Text numberOfLines={3} style={styles.context}>
            {card.context}
          </Text>
        ) : null}
        {card.twin ? (
          <Twin card={card} />
        ) : (
          <>
            <View style={styles.chips}>
              <PickerPill
                size="chip"
                shown={card.whoLabel}
                placeholder={AI_SUGGESTION_COPY.who}
                label={
                  card.whoGuessed
                    ? `${AI_SUGGESTION_COPY.who} ${AI_SUGGESTION_COPY.suggestedWho}`
                    : AI_SUGGESTION_COPY.who
                }
                dashed={card.whoGuessed}
                warn={card.flagged}
                onPress={onChange}
              />
              <PickerPill
                size="chip"
                shown={card.due ? formatWeekdayDay(card.due, new Date()) : null}
                placeholder={AI_SUGGESTION_COPY.when}
                label={
                  card.dueGuessed
                    ? `${AI_SUGGESTION_COPY.when} ${AI_SUGGESTION_COPY.suggestedDue}`
                    : AI_SUGGESTION_COPY.when
                }
                dashed={card.dueGuessed}
                onPress={onChange}
              />
            </View>
            {card.flagged ? (
              <Text accessibilityRole="alert" style={styles.warn}>
                {AI_SUGGESTION_COPY.missingWho}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button
                variant="main"
                label={
                  card.creating
                    ? AI_SUGGESTION_COPY.accepting
                    : AI_SUGGESTION_COPY.accept
                }
                pending={card.busy}
                onPress={() => void card.create().then(say)}
              />
              <View style={styles.fill} />
              <CardMenu card={card} onChange={onChange} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

/** ⋯: Change before creating, Add to next meeting's agenda, Dismiss, Report this. */
function CardMenu({ card, onChange }: { card: Card; onChange: () => void }) {
  const permissions = useMyPermissions().data?.permissions;
  const [reporting, setReporting] = useState<string | null>(null);
  const [reported, setReported] = useState<ReadonlySet<string>>(new Set());
  const mayReport = can("ai:use", permissions) && !reported.has(card.item.id);
  return (
    <>
      <MoreMenu
        label={`${AI_SUGGESTION_COPY.more}: ${card.title}`}
        size="base"
        entries={[
          {
            label: AI_SUGGESTION_COPY.change,
            icon: "edit",
            onSelect: onChange,
          },
          ...(card.canAgenda
            ? [
                {
                  label: AI_SUGGESTION_COPY.toAgenda,
                  icon: "addToAgenda" as const,
                  onSelect: () =>
                    void card.toAgenda().then((outcome) => {
                      if (!outcome.ok) {
                        say(outcome);
                        return;
                      }
                      toast({
                        line: outcome.detail
                          ? `${outcome.line}. ${outcome.detail}`
                          : outcome.line,
                        action: {
                          label: AI_SUGGESTION_COPY.undo,
                          onAction: () => void outcome.undo().then(say),
                        },
                      });
                    }),
                },
              ]
            : []),
          "separator" as const,
          {
            label: AI_SUGGESTION_COPY.dismiss,
            icon: "close",
            onSelect: () => void card.dismiss().then(say),
          },
          ...(mayReport
            ? [
                {
                  label: AI_REPORT_COPY.action,
                  icon: "report" as const,
                  onSelect: () => setReporting(card.item.id),
                },
              ]
            : []),
        ]}
      />
      {reporting ? (
        <ReportSuggestionSheet
          suggestionId={reporting}
          onClose={() => setReporting(null)}
          onReported={(id) => setReported((now) => new Set(now).add(id))}
        />
      ) : null}
    </>
  );
}

/**
 * "Looks like a task you already have": the suggestion and the open task it
 * reads like, side by side, with Already a task and Create anyway (#5562).
 */
function Twin({ card }: { card: Card }) {
  const twin = card.twin!;
  return (
    <View style={styles.twin}>
      <Text style={styles.twinHeading}>{SIMILAR_TASK_COPY.heading}</Text>
      <View style={styles.twinSide}>
        <Text style={styles.twinLabel}>{SIMILAR_TASK_COPY.existing}</Text>
        <Text style={styles.twinTitle}>{twin.title}</Text>
        <Text style={styles.context}>{existingTaskLine(twin)}</Text>
      </View>
      <View style={styles.actions}>
        <Button
          variant="main"
          label={SIMILAR_TASK_COPY.same}
          pending={card.busy}
          onPress={() => void card.sameAsTwin().then(say)}
        />
        <Button label={SIMILAR_TASK_COPY.different} onPress={card.notTwin} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pager: { flexDirection: "row", alignItems: "center", gap: space[1] },
  position: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  card: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
    padding: space[3],
    gap: space[2],
  },
  title: { ...text("body", "semibold"), color: color.text },
  context: { ...text("meta"), color: color.textMuted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  warn: { ...text("meta"), color: color.warn },
  actions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  fill: { flex: 1 },
  twin: { gap: space[2] },
  twinHeading: { ...text("label", "semibold"), color: color.text },
  twinSide: {
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    padding: space[2.5],
    gap: space[0.5],
  },
  twinLabel: { ...text("meta"), color: color.textMuted },
  twinTitle: { ...text("body"), color: color.text },
});
