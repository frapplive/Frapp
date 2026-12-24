import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NowOrNext as NowOrNextShown } from "@repo/hooks";
import { CHANNELS_HOME_WORDS } from "@repo/validation";

/**
 * The event that is on, or the one ahead, on chat home (#8304). It draws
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
vi.mock("./use-home-reads", () => ({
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
  const press = (tree: ReactTestRenderer, title: string) => {
    const row = tree.root.find(
      (node) =>
        typeof node.props.onOpen === "function" && node.props.title === title,
    );
    act(() => row.props.onOpen());
  };

  it("draws nothing with nothing on and nothing ahead", () => {
    const tree = draw(<NowOrNext onOpenPath={() => undefined} />);
    expect(tree.toJSON()).toMatchObject({ children: null });
  });

  it("shows the next event while nothing is on, and opens its page", () => {
    data.shown = {
      kind: "next",
      rows: [
        {
          eventId: "v-1",
          title: "Prevention workshop",
          meta: "Today at 5:00 PM · 8 from us",
          council: {
            id: "c-1",
            name: "Interfraternity Council",
            mark_text: "IFC",
          },
        },
        {
          eventId: "e-1",
          title: "Chapter meeting",
          meta: "Today, 6:00 PM · Library",
          council: null,
        },
      ],
    };
    const opened: string[] = [];
    const tree = draw(<NowOrNext onOpenPath={(path) => opened.push(path)} />);
    expect(words(tree)).toContain(CHANNELS_HOME_WORDS.upNext);
    expect(JSON.stringify(tree.toJSON())).toContain("Today, 6:00 PM · Library");
    press(tree, "Chapter meeting");
    press(tree, "Prevention workshop");
    expect(opened).toEqual([
      expect.stringContaining("e-1"),
      councilVisitPath("v-1"),
    ]);
  });

  it("gives every event that is on a row, till when and then its rest", () => {
    data.shown = {
      kind: "now",
      rows: [
        {
          eventId: "e-1",
          title: "Chapter meeting",
          until: "Until 8:30 PM",
          rest: "Great Hall",
          narrowRest: "Great Hall",
          council: null,
        },
        {
          eventId: "e-2",
          title: "Study hours",
          until: "Until 9:00 PM",
          rest: null,
          narrowRest: null,
          council: null,
        },
      ],
    };
    const opened: string[] = [];
    const tree = draw(<NowOrNext onOpenPath={(path) => opened.push(path)} />);
    const said = JSON.stringify(tree.toJSON());
    expect(said).toContain(CHANNELS_HOME_WORDS.now);
    expect(said).not.toContain(CHANNELS_HOME_WORDS.upNext);
    for (const word of ["Until 8:30 PM", "Great Hall", "Until 9:00 PM"])
      expect(said).toContain(word);
    press(tree, "Study hours");
    expect(opened).toEqual([expect.stringContaining("e-2")]);
  });

  it("asks for no events in a council, which has none", () => {
    data.servesChapter = false;
    draw(<NowOrNext onOpenPath={() => undefined} />);
    expect(data.asked).toHaveBeenCalledWith({ enabled: false });
  });
});
