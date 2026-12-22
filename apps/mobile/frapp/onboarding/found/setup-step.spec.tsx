import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FoundingSetupRow } from "@repo/hooks/founding-setup";
import { FOUND_WORDS } from "@repo/validation";

const ui = vi.hoisted(() => ({ reduceMotion: false }));
vi.mock("../../ui/provider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../ui/provider")>();
  return {
    ...actual,
    useUi: () => ({ ...actual.useUi(), reduceMotion: ui.reduceMotion }),
  };
});
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
}));

import { screenText } from "@/test/screen-text";
import { color } from "../../theme";
import { FrappUi } from "../../ui/provider";
import { Spinner } from "../../ui/spinner";
import { Symbol } from "../../ui/symbol";
import { SetupStep } from "./setup-step";

/**
 * The chapter being set up, on the phone (#8311): what it draws for the rows
 * it is handed. Which rows, and when the screen moves on, is
 * `founding-setup.spec.tsx`'s; the flow around it is `found-flow.spec.tsx`'s.
 * The chapter and its founder are from the TV show Greek.
 */
const PICKED = "#1F4FA8";
const ROWS: FoundingSetupRow[] = [
  { key: "founder", kind: "founder", name: "Rusty Cartwright", state: "done" },
  { key: "channel:general", kind: "channel", name: "general", state: "done" },
  { key: "more", kind: "more", name: null, count: 2, state: "done" },
  { key: "link", kind: "link", name: null, state: "doing" },
];

describe("the chapter being set up, on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    ui.reduceMotion = false;
  });

  function draw(rows: readonly FoundingSetupRow[] = ROWS) {
    act(() => {
      tree = create(
        <FrappUi>
          <SetupStep
            name="Kappa Tau Gamma"
            school="Cyprus-Rhodes University"
            logoUrl={null}
            mark={{ name: "Kappa Tau Gamma", branding: {} }}
            accent={PICKED}
            founderPhoto={null}
            rows={rows}
          />
        </FrappUi>,
      );
    });
    return tree!;
  }
  const mark = (state: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === `setup-row-${state}`,
    );
  const arriving = () =>
    tree!.root.findAll(
      (node) => typeof node.type === "string" && "entering" in node.props,
    );

  it("heads the screen with the chapter and its school, and says what it is", () => {
    draw();
    const [title] = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "header",
    );
    expect(title!.props.children).toBe("Kappa Tau Gamma");
    expect(screenText(tree!)).toContain("Cyprus-Rhodes University");
    expect(
      tree!.root.findByProps({ testID: "setup-step" }).props.accessibilityLabel,
    ).toBe(FOUND_WORDS.settingUp("Kappa Tau Gamma"));
  });

  it("paints the mark in the colour just picked, not the active chapter's", () => {
    draw();
    const painted = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        [node.props.style]
          .flat(Infinity)
          .some(
            (style) =>
              (
                style as { backgroundColor?: string } | null
              )?.backgroundColor?.toLowerCase() === PICKED.toLowerCase(),
          ),
    );
    expect(painted).toHaveLength(1);
  });

  it("writes each row with its words: the founder's title, a channel, the count left out, the link", () => {
    const words = screenText(draw());
    expect(words).toContain("Rusty Cartwright");
    expect(words).toContain(FOUND_WORDS.founderTitle);
    expect(words).toContain("general");
    expect(words).toContain(FOUND_WORDS.moreChannels(2));
    expect(words).toContain(FOUND_WORDS.inviteLink);
  });

  it("ends a row with a green check when it is done and a turning ring while it is made", () => {
    draw();
    expect(mark("done")).toHaveLength(3);
    for (const done of mark("done")) {
      expect(done.findByType(Symbol).props).toMatchObject({
        name: "done",
        tint: color.ok,
      });
    }
    const [doing] = mark("doing");
    expect(doing!.findAllByType(Spinner)).toHaveLength(1);
  });

  it("leaves a row that couldn't be made unmarked, in the same room", () => {
    draw([{ key: "link", kind: "link", name: null, state: "missed" }]);
    const [missed] = mark("missed");
    expect(missed!.children).toHaveLength(0);
    expect(missed!.props.style).toEqual(
      expect.objectContaining({ width: expect.any(Number) }),
    );
  });

  it("tells a screen reader each row's state, since it can't see the mark", () => {
    draw();
    const spoken = tree!.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          typeof node.props.accessibilityLabel === "string" &&
          /, (Done|Setting up)$/.test(node.props.accessibilityLabel),
      )
      .map((node) => node.props.accessibilityLabel);
    expect(spoken).toEqual([
      "Rusty Cartwright, President, Done",
      "general, Done",
      "and 2 more, Done",
      "Invite link, Setting up",
    ]);
  });

  it("offers nothing to press", () => {
    draw();
    expect(
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          typeof node.props.onPress === "function",
      ),
    ).toHaveLength(0);
  });

  it("fades each row in where it stays, never sliding it under the group's edge", () => {
    draw();
    expect(arriving()).toHaveLength(ROWS.length);
    for (const row of arriving()) {
      expect(row.props.entering).toMatchObject({ animation: "FadeIn" });
    }
  });

  it("draws each row in place for whoever asked for less motion", () => {
    ui.reduceMotion = true;
    draw();
    for (const row of arriving()) expect(row.props.entering).toBeUndefined();
  });
});
