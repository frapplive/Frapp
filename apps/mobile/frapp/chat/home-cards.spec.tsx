import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NowOrNext as NowOrNextShown } from "@repo/hooks";
import type { HomeEventRow } from "@repo/hooks/now-or-next";
import { CHANNELS_HOME_WORDS } from "@repo/validation";

/**
 * The event that is on, or the one ahead, atop Chat (#8304). It draws
 * nothing when there is nothing to show.
 */
const data = vi.hoisted(() => ({
  shown: null as NowOrNextShown | null,
  asked: vi.fn(),
  servesChapter: true,
}));

vi.mock("@repo/hooks/place-reads", () => ({
  useWarmPlace: () => () => {},
  useWarmRecord: () => () => {},
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("../shell/use-home-reads", () => ({
  useHomeReads: () => ({
    events: data.servesChapter,
    tasks: data.servesChapter,
    known: true,
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useNowOrNext: (options: { enabled?: boolean }) => {
    data.asked(options);
    return data.shown;
  },
  useNowOrNextState: () => "in",
}));

import { councilVisitPath } from "../shell/places";
import { NowOrNext } from "./home-cards";

let renderer: ReactTestRenderer | null = null;

function draw(node: React.ReactElement): ReactTestRenderer {
  act(() => {
    renderer = create(node);
  });
  return renderer!;
}

function words(tree: ReactTestRenderer): string {
  return tree.root
    .findAll((node) => typeof node.props.children === "string")
    .map((node) => node.props.children as string)
    .join("|");
}

beforeEach(() => {
  data.shown = null;
  data.servesChapter = true;
  data.asked.mockClear();
});

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

describe("Now and Up next (#8304)", () => {
  const ticket = (row: Partial<HomeEventRow>): HomeEventRow => ({
    eventId: "e-1",
    title: "Chapter meeting",
    time: "6:00 PM",
    place: "Today · Library",
    picture: "board",
    color: "plain",
    marked: false,
    council: null,
    ...row,
  });
  const press = (tree: ReactTestRenderer, label: string) => {
    const [row] = tree.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        String(node.props.accessibilityLabel).startsWith(label),
    );
    act(() => row!.props.onPress());
  };

  it("draws nothing with nothing on and nothing ahead", () => {
    const tree = draw(<NowOrNext onOpenPath={() => undefined} />);
    expect(tree.toJSON()).toMatchObject({ children: null });
  });

  it("draws a ticket for each event ahead, and opens it", () => {
    data.shown = {
      kind: "next",
      rows: [
        ticket({
          eventId: "v-1",
          title: "Prevention workshop",
          council: {
            id: "c-1",
            name: "Interfraternity Council",
            mark_text: "IFC",
            color: "#3e7bd6",
          },
        }),
        ticket({}),
      ],
    };
    const opened: string[] = [];
    const tree = draw(<NowOrNext onOpenPath={(path) => opened.push(path)} />);
    expect(words(tree)).toContain("Today · Library");
    press(tree, "Chapter meeting, 6:00 PM");
    press(tree, "Prevention workshop, Interfraternity Council");
    expect(opened).toEqual([
      expect.stringContaining("e-1"),
      councilVisitPath("v-1"),
    ]);
  });

  it("stamps one that is on once the member is checked in", () => {
    const on = ticket({ place: "Until 8:30 PM · Great Hall" });
    data.shown = { kind: "now", rows: [on] };
    const tree = draw(<NowOrNext onOpenPath={() => undefined} />);
    expect(words(tree)).toContain("Until 8:30 PM · Great Hall");
    expect(words(tree)).not.toContain(CHANNELS_HOME_WORDS.checkedIn);
    data.shown = { kind: "now", rows: [{ ...on, marked: true }] };
    expect(words(draw(<NowOrNext onOpenPath={() => undefined} />))).toContain(
      CHANNELS_HOME_WORDS.checkedIn,
    );
  });

  it("asks for no events in a council, which has none", () => {
    data.servesChapter = false;
    draw(<NowOrNext onOpenPath={() => undefined} />);
    expect(data.asked).toHaveBeenCalledWith({ enabled: false });
  });
});
