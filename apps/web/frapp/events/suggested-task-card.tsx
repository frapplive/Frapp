"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Flag,
  Pencil,
  X,
} from "lucide-react";
import { useMyPermissions } from "@repo/hooks";
import { useWhoChoices, type WhoChoice } from "@repo/hooks/event-who-choices";
import { existingTaskLine } from "@repo/hooks/similar-tasks";
import {
  useSuggestedTaskCard,
  type SuggestedTaskCard as Card,
  type SuggestedTaskOutcome,
  type SuggestedTaskWho,
} from "@repo/hooks/suggested-task-card";
import {
  ACTION_ITEM_INVITED_ID,
  AI_REPORT_COPY,
  AI_SUGGESTION_COPY,
  MINUTES_DRAFT_COPY,
  SIMILAR_TASK_COPY,
  can,
  moreLabel,
  toggleActionItemWho,
  type ActionItemWho,
} from "@repo/validation";
import { ReportAnswerDialog } from "../ask/report-answer-dialog";
import { WhoFinder } from "../calendar/who-finder";
import { taskPagePath } from "../tasks/task-paths";
import type { SuggestionFormSeed } from "../tasks/task-form";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { IconButton } from "../ui/icon-button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { PickerPill } from "../ui/picker";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { toast } from "../ui/toast";

const COPY = AI_SUGGESTION_COPY;

/** The finder's line for everyone the meeting invites, when the minutes said so. */
const INVITED: WhoChoice = {
  kind: "role",
  id: ACTION_ITEM_INVITED_ID,
  name: MINUTES_DRAFT_COPY.everyoneInvited,
};

/** A failed press, said as one line. */
function say(outcome: SuggestedTaskOutcome | null) {
  if (!outcome) return;
  toast({
    line: outcome.ok ? outcome.line : `${outcome.line}. ${outcome.detail}`,
  });
}

/**
 * The suggested-task card at the top of posted minutes (cutover 3B7, #7289;
 * `spec/behavior/meetings.md` § Suggested tasks, Paul 2026-11-19's layout):
 * one suggestion at a time with "1 of 3", its title and the minutes' context
 * under it, a who chip and a due chip, Create task, and ⋯ with Change before
 * creating, Add to next meeting's agenda, Dismiss and Report this. It names
 * everyone the minutes named, and "Everyone invited" for an item for the
 * whole meeting (#6631), and Create task as shown sends exactly that. A chip
 * Frapp filled in is dashed and says so. What it holds and sends is
 * `useSuggestedTaskCard` (`@repo/hooks/suggested-task-card`), which the
 * phone's card reads too. With nothing waiting it draws nothing.
 */
export function SuggestedTaskCard({
  meeting,
  onChangeFirst,
}: {
  meeting: { id: string; event_start_time: string };
  /** Change before creating: the task form, opened on the card as it stands. */
  onChangeFirst: (seed: SuggestionFormSeed) => void;
}) {
  const card = useSuggestedTaskCard(meeting);
  if (!card) return null;
  return (
    <section aria-label={COPY.heading} className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={COPY.heading}
        count={
          card.count > 1 ? COPY.position(card.at + 1, card.count) : undefined
        }
        action={
          card.count > 1 ? (
            <span className="fr:flex fr:items-center fr:gap-1">
              <IconButton
                size="small"
                label={COPY.previous}
                disabled={!card.previous}
                onClick={() => card.previous?.()}
              >
                <ChevronLeft aria-hidden="true" />
              </IconButton>
              <IconButton
                size="small"
                label={COPY.next}
                disabled={!card.next}
                onClick={() => card.next?.()}
              >
                <ChevronRight aria-hidden="true" />
              </IconButton>
            </span>
          ) : undefined
        }
      />
      <div
        key={card.item.id}
        className="fr:flex fr:flex-col fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3"
      >
        {card.twin ? (
          <TwinCard card={card} />
        ) : (
          <SuggestionBody card={card} onChangeFirst={onChangeFirst} />
        )}
      </div>
    </section>
  );
}

function SuggestionBody({
  card,
  onChangeFirst,
}: {
  card: Card;
  onChangeFirst: (seed: SuggestionFormSeed) => void;
}) {
  return (
    <>
      <Words card={card} />
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
        <WhoChip card={card} />
        <DateField
          size="chip"
          label={
            card.dueGuessed
              ? COPY.suggestedDue
              : MINUTES_DRAFT_COPY.due(card.title)
          }
          placeholder={COPY.when}
          value={card.due}
          onChange={card.pickDue}
          className={card.dueGuessed ? "fr:border-dashed" : undefined}
        />
        <span className="fr:flex-1" />
        <Button
          variant="main"
          size="small"
          pending={card.creating}
          disabled={card.busy && !card.creating}
          onClick={async () => say(await card.create())}
        >
          {card.creating ? COPY.accepting : COPY.accept}
        </Button>
        <CardMenu card={card} onChangeFirst={onChangeFirst} />
      </div>
      {card.flagged ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-warn">
          {COPY.missingWho}
        </p>
      ) : null}
    </>
  );
}

function Words({ card }: { card: Card }) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
        {card.title}
      </p>
      {card.context ? (
        <p className="fr:m-0 fr:line-clamp-3 fr:text-meta fr:text-text-muted">
          {card.context}
        </p>
      ) : null}
    </div>
  );
}

/** The card's who as the finder ticks it: Everyone invited, or people. */
function asActionItemWho(who: SuggestedTaskWho): ActionItemWho {
  if (!who) return { kind: "nobody" };
  return who.kind === "invited"
    ? who
    : { kind: "people", userIds: who.userIds };
}

/**
 * Who: the shared finder, people only, with Everyone invited first when the
 * minutes said so (ticking it puts back what they said). Dashed when Frapp
 * guessed it; outlined in the warning tone once Create task was pressed with
 * nobody on it.
 */
function WhoChip({ card }: { card: Card }) {
  const people = useWhoChoices({ roles: false });
  const invited = !!card.item.task.meeting_invited;
  const now = asActionItemWho(card.who);
  const choiceOf = (choice: WhoChoice) =>
    choice.kind === "role" && choice.id === ACTION_ITEM_INVITED_ID
      ? ({ kind: "invited" } as const)
      : ({ kind: "person", userId: choice.id } as const);
  const label = card.whoGuessed
    ? COPY.suggestedWho
    : MINUTES_DRAFT_COPY.who(card.title);
  return (
    <WhoFinder
      label={label}
      peopleOnly
      choices={invited ? [INVITED, ...people.choices] : people.choices}
      loading={people.loading}
      picked={(choice) => {
        const picked = choiceOf(choice);
        return picked.kind === "invited"
          ? now.kind === "invited"
          : now.kind === "people" && now.userIds.includes(picked.userId);
      }}
      onToggle={(choice, on) => {
        const next = toggleActionItemWho(now, choiceOf(choice), on);
        card.pickWho(
          next.kind === "invited"
            ? null
            : next.kind === "people"
              ? next.userIds
              : [],
        );
      }}
      trigger={
        <PickerPill
          size="chip"
          label={label}
          shown={card.whoLabel}
          placeholder={COPY.who}
          aria-haspopup="dialog"
          className={cn(
            card.whoGuessed && "fr:border-dashed",
            card.flagged && "fr:border-warn-edge",
          )}
        />
      }
    />
  );
}

/** ⋯: Change before creating, Add to next meeting's agenda, Dismiss, Report this. */
function CardMenu({
  card,
  onChangeFirst,
}: {
  card: Card;
  onChangeFirst: (seed: SuggestionFormSeed) => void;
}) {
  const permissions = useMyPermissions().data?.permissions;
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState<ReadonlySet<string>>(new Set());
  const id = card.item.id;
  const entries: MenuEntry[] = [
    {
      label: COPY.change,
      icon: <Pencil />,
      onSelect: () =>
        onChangeFirst({
          suggestionId: id,
          title: card.title,
          description: card.item.task.description ?? null,
          // The form gives a copy each to the people it lists; everyone
          // invited is the card's own, so the form opens with nobody.
          assigneeIds: card.who?.kind === "people" ? card.who.userIds : [],
          due: card.due,
        }),
    },
    ...(card.canAgenda
      ? [
          {
            label: COPY.toAgenda,
            icon: <CalendarPlus />,
            onSelect: async () => {
              const outcome = await card.toAgenda();
              if (!outcome.ok) return say(outcome);
              toast({
                line: outcome.detail
                  ? `${outcome.line}. ${outcome.detail}`
                  : outcome.line,
                action: {
                  label: COPY.undo,
                  onAction: async () => say(await outcome.undo()),
                },
              });
            },
          } satisfies MenuEntry,
        ]
      : []),
    {
      label: COPY.dismiss,
      icon: <X />,
      onSelect: async () => say(await card.dismiss()),
    },
    ...(can("ai:use", permissions) && !reported.has(id)
      ? [
          "separator" as const,
          {
            label: AI_REPORT_COPY.action,
            icon: <Flag />,
            onSelect: () => setReporting(true),
          } satisfies MenuEntry,
        ]
      : []),
  ];
  return (
    <>
      <MoreMenu size="small" label={moreLabel(card.title)} entries={entries} />
      {reporting ? (
        <ReportAnswerDialog
          askId={id}
          subject="ai_suggestion"
          receipt={null}
          onClose={() => setReporting(false)}
          onReported={() => setReported((now) => new Set(now).add(id))}
        />
      ) : null}
    </>
  );
}

/**
 * "Looks like a task you already have" (#5562): the suggestion and the
 * existing task side by side, Already a task records the existing one as
 * the suggestion's, and Create anyway brings back the card.
 */
function TwinCard({ card }: { card: Card }) {
  const twin = card.twin!;
  const router = useRouter();
  return (
    <>
      <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text">
        {SIMILAR_TASK_COPY.heading}
      </p>
      <dl className="fr:m-0 fr:flex fr:flex-col fr:gap-2">
        <div className="fr:flex fr:flex-col fr:gap-0.5">
          <dt className="fr:text-meta fr:text-text-muted">
            {SIMILAR_TASK_COPY.suggested}
          </dt>
          <dd className="fr:m-0 fr:text-body fr:text-text">{card.title}</dd>
        </div>
        <div className="fr:flex fr:flex-col fr:gap-0.5">
          <dt className="fr:text-meta fr:text-text-muted">
            {SIMILAR_TASK_COPY.existing}
          </dt>
          <dd className="fr:m-0 fr:flex fr:flex-col fr:items-start fr:gap-0.5">
            <span className="fr:text-body fr:text-text">{twin.title}</span>
            <span className="fr:text-meta fr:text-text-muted">
              {existingTaskLine(twin)}
            </span>
            <LinkButton
              size="meta"
              onClick={() => router.push(taskPagePath(twin.id))}
            >
              {SIMILAR_TASK_COPY.openExisting}
            </LinkButton>
          </dd>
        </div>
      </dl>
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
        <Button
          variant="main"
          size="small"
          pending={card.busy}
          onClick={async () => say(await card.sameAsTwin())}
        >
          {SIMILAR_TASK_COPY.same}
        </Button>
        <Button size="small" disabled={card.busy} onClick={card.notTwin}>
          {SIMILAR_TASK_COPY.different}
        </Button>
        <span className="fr:flex-1" />
        <MoreMenu
          size="small"
          label={moreLabel(card.title)}
          entries={[
            {
              label: COPY.dismiss,
              icon: <X />,
              onSelect: async () => say(await card.dismiss()),
            },
          ]}
        />
      </div>
    </>
  );
}
