"use client";

import { forwardRef } from "react";
import { Check } from "lucide-react";
import { TASK_MENTION_NO_MATCH } from "@repo/validation";
import {
  taskMentionOptionFacts,
  useTaskMentionOptions,
  type TaskMentionOption,
} from "@repo/hooks";
import { cn } from "@/lib/utils";
import {
  useSuggestionListKeys,
  type SuggestionListHandle,
} from "./suggestion-list";

/** What a pick from the `+` list puts on the task node. */
export interface TaskMentionPickAttrs {
  /** The task's id: the node writes `taskMentionToken(id)`. */
  id: string;
  /** The title as picked, which the chip shows until its read lands. */
  label: string;
}

export type TaskMentionListHandle = SuggestionListHandle;

export interface TaskMentionListProps {
  /** The text after the `+`; the list reads the tasks for it itself. */
  query: string;
  command: (attrs: TaskMentionPickAttrs) => void;
}

/**
 * The `+` task search (#6485, `spec/behavior/chat/README.md` § Mentioning a
 * task): the `@` list's shape (`mention-list.tsx`), one row per task the
 * member can see, open ones first (`useTaskMentionOptions`, shared with the
 * phone). Each row is the task row's state mark, the title, and the quiet
 * facts the phone's row reads too (`taskMentionOptionFacts`): who has it,
 * which tells two copies of a group task apart, then its due or "Done".
 *
 * Unlike the `@` list it reads its own rows, from a hook: the tasks are a
 * query, and the popup is mounted by `ReactRenderer` inside the editor's React
 * tree, so it has the query client. Keys pass through while nothing is listed,
 * so Enter still sends "+hello" as a message.
 */
export const TaskMentionList = forwardRef<
  TaskMentionListHandle,
  TaskMentionListProps
>(function TaskMentionList({ query, command }, ref) {
  const { options, isLoading } = useTaskMentionOptions(query);
  const {
    selectedIndex: clampedIndex,
    setSelectedIndex,
    pick: selectItem,
    listRef,
  } = useSuggestionListKeys(ref, options, (option) =>
    command({ id: option.id, label: option.title }),
  );

  if (options.length === 0) {
    // While the tasks load, the box holds its place with nothing in it to
    // misread; a miss is one inline line, as the `@` list's is.
    return (
      <div
        role="listbox"
        aria-label="Matching tasks"
        aria-busy={isLoading || undefined}
        className="w-96 max-w-[calc(100vw-2rem)] rounded-md border border-border bg-popover p-2 text-caption text-muted-foreground"
      >
        {isLoading ? " " : TASK_MENTION_NO_MATCH}
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Matching tasks"
      className="max-h-64 w-96 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground"
    >
      {options.map((option, index) => (
        <TaskOptionRow
          key={option.id}
          option={option}
          selected={index === clampedIndex}
          onHover={() => setSelectedIndex(index)}
          onPick={() => selectItem(index)}
        />
      ))}
    </div>
  );
});

function TaskOptionRow({
  option,
  selected,
  onHover,
  onPick,
}: {
  option: TaskMentionOption;
  selected: boolean;
  onHover: () => void;
  onPick: () => void;
}) {
  const facts = taskMentionOptionFacts(option, new Date());
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      // Selection is the hover feedback, as in the `@` list.
      className={cn(
        "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-caption",
        selected && "bg-card-hover text-foreground",
      )}
      onMouseEnter={onHover}
      onClick={onPick}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
          option.done
            ? "border-success bg-success text-success-foreground"
            : "border-control-edge",
        )}
      >
        {option.done ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          option.done && "text-muted-foreground",
        )}
      >
        {option.title}
      </span>
      {facts.length > 0 ? (
        // The facts give way before the title does (rulebook § 2), as the
        // chip's do.
        <span className="min-w-0 max-w-[45%] shrink-[3] truncate text-muted-foreground">
          {facts.map((fact, index) => (
            <span key={index}>
              {index > 0 ? " · " : null}
              <span className={cn(fact.overdue && "text-destructive-text")}>
                {fact.text}
              </span>
            </span>
          ))}
        </span>
      ) : null}
    </button>
  );
}
