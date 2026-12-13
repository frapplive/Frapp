import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AskWorkStep } from "@repo/validation";
import { AskSteps } from "./ask-steps";

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

const read = (fields: Partial<AskWorkStep>): AskWorkStep => ({
  key: "call:1",
  kind: "minutes",
  label: "Reading minutes",
  state: "done",
  found: 2,
  names: ["Chapter", "Cabinet"],
  ...fields,
});

/** The line above an answer (R6AskSteps3). */
describe("AskSteps", () => {
  it("says Thinking while Frapp works, and nothing for a turn not sent yet", () => {
    const { rerender, container } = render(
      <AskSteps turn={{ phase: "working", step: "search", answer: null }} />,
    );
    expect(screen.getByText("Thinking")).toBeInTheDocument();
    rerender(
      <AskSteps turn={{ phase: "working", step: null, answer: null }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("says how long it thought, and its caret opens and closes what it read", async () => {
    render(
      <AskSteps
        turn={{
          phase: "done",
          thoughtMs: 12_000,
          answer: { status: "answered" },
          steps: [read({})],
        }}
      />,
    );
    const caret = screen.getByRole("button", {
      name: "Thought for 12 seconds. Show what it read",
    });
    expect(caret).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("listitem")).toBeNull();
    await userEvent.click(caret);
    expect(caret).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("listitem")).toHaveAccessibleName(/^Minutes/);
    await userEvent.click(caret);
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("draws no caret when nothing was read", () => {
    render(
      <AskSteps
        turn={{
          phase: "done",
          thoughtMs: 3_000,
          answer: { status: "answered" },
        }}
      />,
    );
    expect(screen.getByText("Thought for 3 seconds")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
