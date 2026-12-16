import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReducedMotion } from "react-native-reanimated";

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return { ...actual, useChapterAccent: () => null };
});

import { houseInputFrom, type House as HouseRead } from "@repo/hooks";
import type { CatchUpRow } from "@repo/hooks/welcome-back";
import { WELCOME_BACK_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../../ui/provider";
import { WelcomeBackScreen } from "./welcome-back-screen";

/** Made up: Jordan Reyes of Northfield, and two brothers. */
const house = {
  viewer_member_id: "m-me",
  classes: [{ id: "fall", name: "Fall 2026" }],
  members: [
    {
      id: "m-me",
      user_id: "u-jordan",
      display_name: "Jordan Reyes",
      avatar_url: null,
      pledge_class_id: "fall",
      joined_at: "2025-09-01T12:00:00.000Z",
    },
    {
      id: "m-sam",
      user_id: "u-sam",
      display_name: "Sam Ortiz",
      avatar_url: null,
      pledge_class_id: "fall",
      joined_at: "2026-12-01T12:00:00.000Z",
    },
  ],
  invited_pending: 0,
} as unknown as HouseRead;

const rows: CatchUpRow[] = [
  { kind: "announcements", count: 6, latest: "Formal tickets" },
  { kind: "events", count: 2, next: "Chapter · Sunday" },
  { kind: "tasks", count: 1, due: "Due Friday" },
];

describe("Welcome back on the phone (#6564)", () => {
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);
  const handlers = {
    onContinue: vi.fn(),
    onCatchUp: vi.fn(),
    onSkip: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.mocked(useReducedMotion).mockReturnValue(false);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  function draw(
    over: Partial<Parameters<typeof WelcomeBackScreen>[0]> = {},
  ) {
    act(() => {
      tree = create(
        <FrappUi>
          <WelcomeBackScreen
            chapter={{ name: "Northfield", university: "State University" }}
            name="Jordan Reyes"
            houseInput={houseInputFrom(house)}
            chips={["profile", "channels", "settings"]}
            away={null}
            rows={[]}
            {...handlers}
            {...over}
          />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  }
  const houseState = () =>
    tree!.root
      .findAll(
        (node) =>
          typeof node.props.testID === "string" &&
          node.props.testID.startsWith("house-") &&
          typeof node.type === "string",
      )[0]
      ?.props.testID as string | undefined;

  it("greets the member in the chapter's house, with what came with them", async () => {
    const words = draw();
    expect(words).toContain("Northfield · State University");
    expect(words).toContain("Welcome back, Jordan.");
    expect(words).toContain(WELCOME_BACK_WORDS.chip.profile);
    expect(words).toContain(WELCOME_BACK_WORDS.chip.channels);
    expect(words).toContain(WELCOME_BACK_WORDS.chip.settings);
    // Never a front door.
    expect(words).not.toContain("Go inside");
    await press.press(WELCOME_BACK_WORDS.next);
    expect(handlers.onContinue).toHaveBeenCalledTimes(1);
  });

  it("draws only the chips it is given", () => {
    const words = draw({ chips: ["photo-less-profile"] });
    expect(words).toContain(WELCOME_BACK_WORDS.chip["photo-less-profile"]);
    expect(words).not.toContain(WELCOME_BACK_WORDS.chip.channels);
  });

  it("lights the rooms, then your room last with its ring", () => {
    draw();
    expect(houseState()).toBe("house-building");
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(houseState()).toBe("house-arriving");
  });

  it("Reduce Motion: the last beat, still", () => {
    vi.mocked(useReducedMotion).mockReturnValue(true);
    draw();
    expect(houseState()).toBe("house-arriving");
  });

  it("back after a long time: how long, the new faces ringed, and what was missed", async () => {
    const words = draw({ away: { days: 41, newFaces: 4 }, rows });
    expect(words).toContain("41 days away · 4 new faces in the house");
    expect(words).toContain("announcements");
    expect(words).toContain("Latest: Formal tickets");
    expect(words).toContain("events this week");
    expect(words).toContain("Chapter · Sunday");
    expect(words).toContain("task for you");
    expect(words).toContain("Due Friday");
    expect(words).not.toContain(WELCOME_BACK_WORDS.chip.profile);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(houseState()).toBe("house-newFaces");

    await press.press(WELCOME_BACK_WORDS.catchUp);
    expect(handlers.onCatchUp).toHaveBeenCalledTimes(1);
    await press.press(WELCOME_BACK_WORDS.skip);
    expect(handlers.onSkip).toHaveBeenCalledTimes(1);
  });

  it("leaves out the card when nothing was missed", () => {
    draw({ away: { days: 35, newFaces: 0 }, rows: [] });
    expect(
      tree!.root.findAll((node) => node.props.testID?.startsWith?.("missed-"))
        .length,
    ).toBe(0);
    expect(screenText(tree!)).toContain("35 days away");
  });
});
