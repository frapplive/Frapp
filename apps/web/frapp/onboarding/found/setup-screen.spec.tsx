import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FoundingSetupRow } from "@repo/hooks/founding-setup";
import { FOUND_WORDS } from "@repo/validation";

vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
}));

import { pickedAccentStyle } from "../picked-accent";
import { SetupScreen } from "./setup-screen";

/**
 * The chapter being set up, on web (#8311): what it draws for the rows it is
 * handed. Which rows, and when the page moves on, is
 * `founding-setup.spec.tsx`'s; the page around it is `found-page.spec.tsx`'s.
 * The chapter and its founder are from the TV show Greek.
 */
const PICKED = "#1F4FA8";
const ROWS: FoundingSetupRow[] = [
  { key: "founder", kind: "founder", name: "Rusty Cartwright", state: "done" },
  { key: "channel:general", kind: "channel", name: "general", state: "done" },
  { key: "more", kind: "more", name: null, count: 2, state: "done" },
  { key: "link", kind: "link", name: null, state: "doing" },
];

function draw(rows: readonly FoundingSetupRow[] = ROWS) {
  render(
    <SetupScreen
      chapterName="Kappa Tau Gamma"
      school="Cyprus-Rhodes University"
      mark={{ name: "Kappa Tau Gamma", branding: {}, logoUrl: null }}
      accent={pickedAccentStyle(PICKED)}
      founderPhoto={null}
      rows={rows}
    />,
  );
  return screen.getByRole("main", {
    name: FOUND_WORDS.settingUp("Kappa Tau Gamma"),
  });
}

afterEach(cleanup);

describe("the chapter being set up, on web", () => {
  it("heads the page with the chapter and its school", () => {
    const page = draw();
    expect(
      within(page).getByRole("heading", { level: 1, name: "Kappa Tau Gamma" }),
    ).toBeInTheDocument();
    expect(
      within(page).getByText("Cyprus-Rhodes University"),
    ).toBeInTheDocument();
  });

  it("dresses the window in the colour just picked", () => {
    draw();
    expect(
      document
        .querySelector<HTMLElement>('[style*="--accent-primary"]')
        ?.style.getPropertyValue("--accent-primary"),
    ).toBe(PICKED);
  });

  it("writes each row with its words and says its state, which the mark alone can't", () => {
    const rows = within(draw()).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent(
      `Rusty Cartwright${FOUND_WORDS.founderTitle}${FOUND_WORDS.setupState.done}`,
    );
    expect(rows[1]).toHaveTextContent(`general${FOUND_WORDS.setupState.done}`);
    expect(rows[2]).toHaveTextContent(
      `${FOUND_WORDS.moreChannels(2)}${FOUND_WORDS.setupState.done}`,
    );
    expect(rows[3]).toHaveTextContent(
      `${FOUND_WORDS.inviteLink}${FOUND_WORDS.setupState.doing}`,
    );
  });

  it("ends a row with a green check when it is done and a turning ring while it is made", () => {
    const rows = within(draw()).getAllByRole("listitem");
    const mark = (row: HTMLElement) => row.querySelector("[data-state]")!;
    expect(mark(rows[0]!)).toHaveAttribute("data-state", "done");
    expect(mark(rows[0]!).querySelector("svg")).toHaveClass("fr:text-ok");
    expect(mark(rows[3]!)).toHaveAttribute("data-state", "doing");
    expect(mark(rows[3]!).querySelector("svg")).toHaveClass("fr:animate-spin");
  });

  it("leaves a row that couldn't be made unmarked, in the same room", () => {
    const [row] = within(
      draw([{ key: "link", kind: "link", name: null, state: "missed" }]),
    ).getAllByRole("listitem");
    const mark = row!.querySelector("[data-state]")!;
    expect(mark).toHaveAttribute("data-state", "missed");
    expect(mark.querySelector("svg")).toBeNull();
    expect(mark).toHaveClass("fr:size-icon");
    expect(row).toHaveTextContent(FOUND_WORDS.setupState.missed);
  });

  it("offers nothing to press, and tells a screen reader as rows arrive", () => {
    const page = draw();
    expect(within(page).queryAllByRole("button")).toHaveLength(0);
    expect(within(page).queryAllByRole("link")).toHaveLength(0);
    expect(within(page).getByRole("list")).toHaveAttribute(
      "aria-live",
      "polite",
    );
  });

  it("hangs the column from the top, so a row arriving moves nothing above it", () => {
    const page = draw();
    expect(page).not.toHaveClass("fr:justify-center");
    expect(page).toHaveClass("fr:pt-16");
  });
});
