import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MinutesPartPage } from "@repo/hooks/event-minutes";

/**
 * A part of a meeting's minutes on its own phone screen (#7287), web's
 * `MinutesPartPage` (`apps/web/frapp/events/minutes-part.tsx`). What a part
 * holds is `useMinutesPart`'s and the find is `transcriptFind`'s, each
 * specified where it lives; these pin what the screen draws from them.
 */
const state = vi.hoisted(() => ({
  page: { status: "loading" } as MinutesPartPage,
  meetingPage: { status: "loading" } as MinutesPartPage,
  elsewhere: null as unknown,
  replace: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: state.replace }),
}));
vi.mock("@repo/hooks/event-minutes", () => ({
  useMinutesPart: () => state.page,
  useMeetingMinutesPart: () => ({
    page: state.meetingPage,
    elsewhere: state.elsewhere,
  }),
}));
vi.mock("@repo/hooks", async () => {
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  const minutes = await vi.importActual<
    typeof import("@repo/hooks/resources-minutes")
  >("@repo/hooks/resources-minutes");
  return {
    ...names,
    minutesOpening: minutes.minutesOpening,
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    useMemberDisplayNames: () => ({ avatarTintFor: () => null }),
  };
});

import { MINUTES_PAGE_COPY, transcriptTurns } from "@repo/validation";
import { MinutesPartScreen } from "@/frapp/events/minutes-part";
import { Chip } from "@/frapp/ui/chip";
import { Face } from "@/frapp/ui/face";
import type { BarAsks } from "@/frapp/ui/bar-asks";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { screenText } from "@/test/screen-text";

type Ready = Extract<MinutesPartPage, { status: "ready" }>;

function ready(body: Ready["body"], title = "Transcript"): Ready {
  return {
    status: "ready",
    title,
    subtitle: "Chapter · Sunday, November 29 · 3 voices",
    eventName: "Chapter",
    body,
  };
}

const TRANSCRIPT = transcriptTurns(
  [
    "Elias Brandt: Next is kitchen crews.",
    "Speaker 4: Does that mean more nights for each of us?",
    "Tess Vaughn: Three or four a semester.",
  ].join("\n"),
);

describe("a part of the minutes on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.page = { status: "loading" };
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesPartScreen eventId="e1" part="transcript" />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const find = () =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === MINUTES_PAGE_COPY.transcript.find,
    );

  it("draws a text part's lines under its title", async () => {
    state.page = ready(
      {
        kind: "lines",
        lines: [
          { kind: "point", depth: 0, text: "Gift Exchange is December 12." },
          { kind: "line", head: "Treasurer", text: "Dues are due Friday." },
        ],
      },
      "Announcements",
    );
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Announcements");
    expect(text).toContain("Gift Exchange is December 12.");
    expect(text).toContain("Treasurer: ");
    expect(text).toContain("Dues are due Friday.");
  });

  it("reads Discussion by topic", async () => {
    state.page = ready(
      {
        kind: "topics",
        topics: [
          {
            title: "Kitchen crews",
            lines: [{ kind: "point", depth: 0, text: "Three to a crew." }],
          },
        ],
      },
      "Discussion",
    );
    await draw();
    const lines = screenText(tree!).split("\n");
    expect(lines.indexOf("Kitchen crews")).toBeGreaterThan(-1);
    expect(lines.indexOf("Three to a crew.")).toBeGreaterThan(
      lines.indexOf("Kitchen crews"),
    );
  });

  it("finds in the transcript, and says when no line says it", async () => {
    state.page = ready({
      kind: "transcript",
      turns: TRANSCRIPT,
      speakers: new Map([["Elias Brandt", { userId: "u1", avatarUrl: null }]]),
    });
    await draw();
    let text = screenText(tree!);
    expect(text).toContain("Chapter · Sunday, November 29 · 3 voices");
    expect(text).toContain("Speaker 4");
    expect(text).toContain("Three or four a semester.");
    // A named member leads with a face; a voice nobody named, or one not
    // on the roster, is a plain chip.
    expect(
      tree!.root.findAllByType(Face).map((face) => face.props.name),
    ).toEqual(["Elias Brandt"]);
    expect(
      tree!.root.findAllByType(Chip).map((chip) => chip.props.label),
    ).toEqual(["Speaker 4", "Tess Vaughn"]);
    await act(async () => find().props.onChangeText("kitchen"));
    text = screenText(tree!);
    expect(text).toContain("kitchen");
    // The words found are marked, and only those.
    const marked = tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "Text" &&
          node.props.children === "kitchen" &&
          Array.isArray(node.props.style),
      )
      .map((node) => node.props.children);
    expect(marked).toEqual(["kitchen"]);
    expect(text).not.toContain("Three or four a semester.");
    await act(async () => find().props.onChangeText("parking"));
    expect(screenText(tree!)).toContain(
      MINUTES_PAGE_COPY.transcript.noMatch("parking"),
    );
  });

  it("types the transcript's search in the bar, and a text part has none", async () => {
    const bar = () => tree!.root.findByType(Screen).props.bar as BarAsks;
    state.page = ready({
      kind: "transcript",
      turns: TRANSCRIPT,
      speakers: new Map(),
    });
    await draw();
    expect(bar().search?.placeholder).toBe(MINUTES_PAGE_COPY.transcript.find);
    // The one search on the screen is the bar's.
    expect(find().props.value).toBe("");
    await act(async () => bar().search!.onChange("kitchen"));
    expect(find().props.value).toBe("kitchen");
    expect(screenText(tree!)).not.toContain("Three or four a semester.");
    act(() => tree!.unmount());
    state.page = ready({ kind: "lines", lines: [] }, "Announcements");
    await draw();
    expect(bar().search ?? null).toBeNull();
  });

  it("says when the part isn't there", async () => {
    state.page = { status: "gone" };
    await draw();
    expect(screenText(tree!)).toContain(MINUTES_PAGE_COPY.partGone);
  });

  it("draws a part of minutes with no event by their own id (#7809)", async () => {
    state.page = { status: "gone" };
    state.meetingPage = ready(
      {
        kind: "lines",
        lines: [{ kind: "line", head: null, text: "Retreat is in March." }],
      },
      "Announcements",
    );
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesPartScreen meetingId="m1" part="announcements" />
        </FrappUi>,
      );
    });
    expect(screenText(tree!)).toContain("Retreat is in March.");
  });

  it("takes a part of minutes that have an event now on to it (#7809)", async () => {
    state.elsewhere = { id: "m1", event_id: "e1", status: "posted" };
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesPartScreen meetingId="m1" part="transcript" />
        </FrappUi>,
      );
    });
    expect(state.replace).toHaveBeenCalledWith(
      "/minutes-part?id=e1&part=transcript",
    );
    state.elsewhere = null;
  });
});
