"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
import { Check } from "lucide-react";
import {
  taskDueLine,
  useTaskMentionOptions,
  type TaskMentionOption,
} from "@repo/hooks";
import { cn } from "@/lib/utils";

/** What a pick from the `+` list puts on the task node. */
export interface TaskMentionPickAttrs {
  /** The task's id: the node writes `taskMentionToken(id)`. */
  id: string;
  /** The title as picked, which the chip shows until its read lands. */
  label: string;
}

export interface TaskMentionListHandle {
  onKeyDown: (props: SuggestionKeyDownProps) => boolean;
}

export interface TaskMentionListProps {
  /** The text after the `+`; the list reads the tasks for it itself. */
  query: string;
  command: (attrs: TaskMentionPickAttrs) => void;
}

/**
 * The `+` task search (#6485, `spec/behavior/chat/README.md` § Mentioning a
 * task): the `@` list's shape (`mention-list.tsx`), one row per task the
 * member can see, open ones first (`useTaskMentionOptions`, shared with the
 * phone). Each row is the task row's state mark, the title, and one quiet
 * fact: its due, or "Done".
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
  const [selectedIndex, setSelectedIndex] = useState(0);
  // A new list (another keystroke) starts at its first row, set during
  // render so the highlight never points into the last list for a frame.
  const [listedFor, setListedFor] = useState(options);
  if (listedFor !== options) {
    setListedFor(options);
    setSelectedIndex(0);
  }
  const clampedIndex = Math.min(selectedIndex, options.length - 1);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current
      ?.querySelector('[role="option"][aria-selected="true"]')
      ?.scrollIntoView?.({ block: "nearest" });
  }, [clampedIndex]);

  const selectItem = (index: number) => {
    const option = options[index];
    if (option) command({ id: option.id, label: option.title });
  };

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (options.length === 0) return false;
      if (event.key === "ArrowUp") {
        setSelectedIndex((clampedIndex + options.length - 1) % options.length);
        return true;
      }
      if (event.key === "ArrowDown") {
        setSelectedIndex((clampedIndex + 1) % options.length);
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        selectItem(clampedIndex);
        return true;
      }
      return false;
    },
  }));

  if (options.length === 0) {
    // While the tasks load, the box holds its place with nothing in it to
    // misread; a miss is one inline line, as the `@` list's is.
    return (
      <div
        role="listbox"
        aria-label="Matching tasks"
        aria-busy={isLoading || undefined}
        className="w-72 rounded-md border border-border bg-popover p-2 text-caption text-muted-foreground"
      >
        {isLoading ? " " : "No matching tasks."}
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Matching tasks"
      className="max-h-64 w-72 overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground"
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
  const due = option.done
    ? null
    : taskDueLine(option.due_date, "TODO", new Date());
  const fact = option.done ? "Done" : (due?.text ?? null);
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
      {fact ? (
        <span
          className={cn(
            "shrink-0",
            due?.overdue ? "text-destructive-text" : "text-muted-foreground",
          )}
        >
          {fact}
        </span>
      ) : null}
    </button>
  );
}
