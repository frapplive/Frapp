import { createRef } from "react";
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { taskMentionToken } from "@repo/validation";

const { mention, options } = vi.hoisted(() => ({
  mention: {
    current: { data: null as unknown, isPending: false } as {
      data: unknown;
      isPending: boolean;
    },
  },
  options: { current: [] as unknown[] },
}));

vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/hooks")>();
  return {
    ...actual,
    useNow: () => new Date("2026-12-01T12:00:00Z").getTime(),
    useTaskMention: () => mention.current,
    useTaskMentionOptions: (query: string | null) => ({
      options: query === null ? [] : options.current,
      isLoading: false,
    }),
  };
});

import { MessageMarkdown } from "./renderers/message-markdown";
import {
  TaskMentionList,
  type TaskMentionListHandle,
} from "./task-mention-list";

const TASK = "0f8fad5b-d9cb-469f-a165-70867728950e";

function ok(fields: Record<string, unknown> = {}) {
  return {
    data: {
      task_id: TASK,
      state: "ok",
      title: "Book the venue",
      assignee_id: "u1",
      assignee_name: "Moiz Steenhuis",
      due_date: null,
      due_at: null,
      status: "TODO",
      done: false,
      reminder_count: 0,
      ...fields,
    },
    isPending: false,
  };
}

const NOTHING = {
  task_id: TASK,
  title: null,
  assignee_id: null,
  assignee_name: null,
  due_date: null,
  due_at: null,
  status: null,
  done: null,
  reminder_count: null,
};

beforeEach(() => {
  mention.current = { data: null, isPending: false };
  options.current = [];
});

describe("a task mention in a message (#6485)", () => {
  const body = `can you do ${taskMentionToken(TASK)} today`;

  it("draws the chip with the title for a task the reader may see, opening its panel", () => {
    mention.current = ok({ reminder_count: 3 });
    const { container } = render(<MessageMarkdown content={body} />);
    const chip = screen.getByRole("link", { name: /Task: Book the venue/ });
    expect(chip).toHaveAttribute("href", `/activity?task=${TASK}`);
    expect(chip).toHaveTextContent("Moiz Steenhuis");
    expect(chip).toHaveTextContent("Reminded 3 times");
    // The address itself is never on screen.
    expect(container.textContent).not.toContain("https://");
    expect(container.textContent).toContain("can you do ");
  });

  it("says nothing of reminders at 0, and draws a done task as done", () => {
    mention.current = ok({ done: true, status: "COMPLETED" });
    const { container } = render(<MessageMarkdown content={body} />);
    expect(container.textContent).not.toContain("Reminded");
    expect(
      container.querySelector('[data-task-mention-mark="done"]'),
    ).not.toBeNull();
  });

  it("reads 'a task', with no title and no way in, for a task the reader can't see", () => {
    mention.current = {
      data: { ...NOTHING, state: "hidden" },
      isPending: false,
    };
    const { container } = render(<MessageMarkdown content={body} />);
    expect(container.textContent).toContain("a task");
    expect(container.textContent).not.toContain("Book the venue");
    expect(container.textContent).not.toContain("https://");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("reads 'Removed task' once it is gone, and 'Task' while it loads", () => {
    mention.current = {
      data: { ...NOTHING, state: "removed" },
      isPending: false,
    };
    const { container, unmount } = render(<MessageMarkdown content={body} />);
    expect(container.textContent).toContain("Removed task");
    unmount();
    mention.current = { data: undefined, isPending: true };
    const loading = render(<MessageMarkdown content={`${body} `} />);
    expect(loading.container.textContent).toContain("Task");
    expect(loading.container.textContent).not.toContain("https://");
  });

  it("reads 'Task', never 'Removed task', after a failed read", () => {
    mention.current = { data: undefined, isPending: false };
    const { container } = render(<MessageMarkdown content={body} />);
    expect(container.textContent).toContain("Task");
    expect(container.textContent).not.toContain("Removed task");
  });

  it("leaves a task address inside backticks as code", () => {
    mention.current = ok();
    const { container } = render(
      <MessageMarkdown content={`see \`${taskMentionToken(TASK)}\``} />,
    );
    expect(container.textContent).toContain(taskMentionToken(TASK));
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("TaskMentionList", () => {
  function press(
    ref: React.RefObject<TaskMentionListHandle | null>,
    key: string,
  ) {
    let handled = false;
    act(() => {
      handled = ref.current!.onKeyDown({
        event: { key } as KeyboardEvent,
      } as never);
    });
    return handled;
  }

  it("lists the tasks with a quiet fact and picks with the keyboard", () => {
    options.current = [
      {
        id: "t1",
        title: "Book the venue",
        done: false,
        due_date: null,
        assignee_id: "u1",
        assignee_name: "Casey Lee",
      },
      {
        id: "t2",
        title: "Order shirts",
        done: true,
        due_date: null,
        assignee_id: null,
        assignee_name: null,
      },
    ];
    const command = vi.fn();
    const ref = createRef<TaskMentionListHandle>();
    render(<TaskMentionList ref={ref} query="" command={command} />);
    expect(screen.getAllByRole("option")).toHaveLength(2);
    expect(
      screen.getByRole("option", { name: /Order shirts/ }),
    ).toHaveTextContent("Done");
    // Who has it, which tells two copies of a group task apart (#6509).
    expect(
      screen.getByRole("option", { name: /Book the venue/ }),
    ).toHaveTextContent("Casey Lee");
    expect(press(ref, "ArrowDown")).toBe(true);
    expect(press(ref, "Enter")).toBe(true);
    expect(command).toHaveBeenCalledWith({ id: "t2", label: "Order shirts" });
  });

  it("lets Enter through when nothing matches, so the message still sends", () => {
    const ref = createRef<TaskMentionListHandle>();
    render(<TaskMentionList ref={ref} query="zzz" command={vi.fn()} />);
    expect(screen.getByText("No matching tasks")).toBeInTheDocument();
    expect(press(ref, "Enter")).toBe(false);
  });
});
