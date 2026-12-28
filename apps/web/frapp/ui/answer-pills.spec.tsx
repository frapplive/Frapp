import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AnswerPills } from "@repo/ui/web/answer-pills";

/** A question's answers as pills: a vote's Yes, No and Abstain (#7674). */
const OPTIONS = [
  { answer: "yes", label: "Yes", picked: true },
  { answer: "no", label: "No", picked: false },
  { answer: "abstain", label: "Abstain", picked: false },
] as const;

function draw(onPick = vi.fn(), size?: "stage") {
  render(
    <AnswerPills
      size={size}
      label="Your vote on Owen Bradley"
      track="Bid vote answer"
      options={OPTIONS}
      onPick={onPick}
    />,
  );
  return onPick;
}

describe("AnswerPills", () => {
  it("records every pill's press under one name, so an answer can't be told from it", () => {
    draw();
    const recorded = screen
      .getAllByRole("button")
      .map((pill) =>
        [...pill.attributes]
          .filter(({ name }) => name.startsWith("data-ph"))
          .map(({ name, value }) => `${name}=${value}`),
      );
    expect(recorded[0]!.join()).toContain("Bid vote answer");
    expect(new Set(recorded.map((attributes) => attributes.join())).size).toBe(
      1,
    );
  });

  it("names the question, and says which answer is picked", () => {
    draw();
    expect(
      screen.getByRole("group", { name: "Your vote on Owen Bradley" }),
    ).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("button")
        .map((pill) => pill.getAttribute("aria-pressed")),
    ).toEqual(["true", "false", "false"]);
  });

  it("answers on a press alone: not on a key that moves, nor on the one picked", async () => {
    const user = userEvent.setup();
    const onPick = draw();
    await user.tab();
    await user.keyboard("{ArrowRight}");
    await user.tab();
    await user.click(screen.getByRole("button", { name: "Yes" }));
    expect(onPick).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Abstain" }));
    expect(onPick.mock.calls).toEqual([["abstain"]]);
  });

  it("marks the one picked with a check on a page's stage, where pressing it again goes on", async () => {
    const onPick = draw(vi.fn(), "stage");
    const [yes, no] = screen.getAllByRole("button");
    expect(yes!.querySelector("svg")).not.toBeNull();
    expect(no!.querySelector("svg")).toBeNull();
    await userEvent.click(yes!);
    expect(onPick.mock.calls).toEqual([["yes"]]);
  });
});
