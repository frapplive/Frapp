import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnAccentContext, useOpaqueFill } from "./on-accent";
import { OverBackgroundContext } from "./over-background";
import { RecordPill } from "./record-pill";
import { TaskPill } from "./task-pill";

/**
 * On the viewer's own bubble and over a chat background, a fill in the words
 * is opaque (`useOpaqueFill`, §11 § Bubbles): never a see-through tint over
 * the accent or a paint.
 */
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useTaskMention: () => ({
    data: { title: "Order shirts", status: "open" },
  }),
  useRecordMention: () => ({ data: { title: "Formal" } }),
}));

afterEach(cleanup);

function Probe() {
  return <span>{useOpaqueFill() ? "opaque" : "see-through"}</span>;
}

function under(
  { onAccent = false, overBackground = false },
  child: React.ReactNode,
) {
  return render(
    <OverBackgroundContext.Provider value={overBackground}>
      <OnAccentContext.Provider value={onAccent}>
        {child}
      </OnAccentContext.Provider>
    </OverBackgroundContext.Provider>,
  );
}

describe("useOpaqueFill", () => {
  it.each([
    [{}, "see-through"],
    [{ onAccent: true }, "opaque"],
    [{ overBackground: true }, "opaque"],
  ])("with %o reads %s", (where, expected) => {
    under(where, <Probe />);
    expect(screen.getByText(expected)).toBeInTheDocument();
  });
});

describe("the pills on the viewer's own bubble", () => {
  it("paints a task's pill opaque", () => {
    const { container } = under({ onAccent: true }, <TaskPill taskId="t1" />);
    const pill = container.querySelector("[data-task-mention]");
    expect(pill?.className).toContain("fr:bg-raised");
    expect(pill?.className).not.toContain("fr:bg-fill-active");
  });

  it("paints an event's pill opaque, and over a chat background too", () => {
    const { container } = under(
      { onAccent: true },
      <RecordPill kind="event" id="e1" />,
    );
    expect(
      container.querySelector("[data-record-mention]")?.className,
    ).toContain("fr:bg-raised");
    cleanup();
    const again = under(
      { overBackground: true },
      <RecordPill kind="event" id="e1" />,
    );
    expect(
      again.container.querySelector("[data-record-mention]")?.className,
    ).toContain("fr:bg-raised");
  });

  it("keeps the see-through fill on a plain row", () => {
    const { container } = under({}, <TaskPill taskId="t1" />);
    expect(container.querySelector("[data-task-mention]")?.className).toContain(
      "fr:bg-fill-active",
    );
  });
});
