import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AGENDA_EARLIER as EARLIER,
  agendaPageFixture as page,
} from "@repo/hooks/event-agenda-fixtures";
import type { AgendaSuggestion, EventAgendaItem } from "@repo/validation";

/**
 * The agenda on the phone (3B9, #7283), web's `EventAgenda`
 * (`apps/web/frapp/events/event-agenda.spec.tsx` pins the same cases there).
 * The real `useEventAgenda` runs; its reads and its one write are stood in
 * for at their own paths.
 */
const state = vi.hoisted(() => ({
  agenda: [] as EventAgendaItem[],
  changed: null as EventAgendaItem[] | null,
  meetingsOn: true,
  suggestions: [] as AgendaSuggestion[],
  add: vi.fn(),
  dismiss: vi.fn(),
  memberAdd: vi.fn(),
  memberRemove: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/hooks/use-event-agenda", async () =>
  (await import("@repo/hooks/event-agenda-fixtures")).agendaEditorMock(state),
);
vi.mock("@repo/hooks/channel-meeting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/channel-meeting")>()),
  ...(await import("@repo/hooks/event-agenda-fixtures")).agendaItemsMock(state),
}));
vi.mock("@repo/hooks/chapter-gates", async () =>
  (await import("@repo/hooks/event-agenda-fixtures")).agendaGatesMock(state),
);
vi.mock("@repo/hooks/use-agenda-suggestions", async () =>
  (await import("@repo/hooks/event-agenda-fixtures")).agendaSuggestionsMock(
    state,
  ),
);
vi.mock("@repo/hooks/use-members", async () => ({
  ...(await import("@repo/hooks/event-agenda-fixtures")).agendaMembersMock,
}));
vi.mock("@repo/hooks/use-user", () => ({ useViewerUserId: () => "u-me" }));
vi.mock("@repo/hooks/use-now", async () => {
  const { AGENDA_NOW } = await import("@repo/hooks/event-agenda-fixtures");
  return { useNow: () => AGENDA_NOW };
});

import { EventAgenda } from "@/frapp/events/event-agenda";
import { FrappUi } from "@/frapp/ui/provider";
import { Sortable } from "@repo/ui/phone/sortable";
import { screenText } from "@/test/screen-text";

type Ready = ReturnType<typeof page>;

const item = (id: string, text: string, extra: Partial<EventAgendaItem> = {}) =>
  ({ id, text, done: false, ...extra }) as EventAgendaItem;

const ITEMS = [
  item("a1", "Which night recruitment dinners are held", {
    tabled_from: {
      meeting_id: "m0",
      start_time: "2026-11-22T12:00:00.000Z",
      times: 1,
    },
  }),
  item("a2", "Chairs for the study room", { added_by: "u-tess" }),
  item("a3", "Quiet hours during finals", { added_by: "u-me" }),
];

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  state.agenda = ITEMS;
  state.changed = null;
  state.meetingsOn = true;
  state.suggestions = [];
  state.add.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const draw = async (ready: Ready) => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <EventAgenda page={ready} />
      </FrappUi>,
    );
  });
  return tree!;
};
const byLabel = (label: string) =>
  tree!.root.findAll((node) => node.props.accessibilityLabel === label)[0];

describe("a meeting's agenda on the phone", () => {
  it("reads as a numbered list with where each item came from", async () => {
    await draw(page(false));
    const words = screenText(tree!);
    expect(words).toContain("Agenda");
    expect(words).toContain("1.");
    expect(words).toMatch(/Tabled from .*November 22/);
    expect(words).toContain("Added by Tess Vaughn");
    expect(words).toContain("Added by you");
    // Anyone invited adds before the start (#7689).
    expect(byLabel("Add an agenda item")).toBeDefined();
    expect(words).not.toContain("Suggested");
  });

  it("folds a member's long agenda at five, then Show all", async () => {
    state.agenda = Array.from({ length: 7 }, (_, index) =>
      item(`i${index}`, `Item ${index + 1}`),
    );
    await draw(page(false));
    expect(screenText(tree!)).not.toContain("Item 6");
    const showAll = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "button" &&
        typeof node.props.onPress === "function" &&
        screenText({ root: node } as unknown as ReactTestRenderer).includes(
          "Show all 7",
        ),
    )[0]!;
    await act(async () => showAll.props.onPress());
    expect(screenText(tree!)).toContain("Item 7");
  });

  it("adds an item from the last row", async () => {
    await draw(page(true));
    const field = byLabel("Add an agenda item")!;
    await act(async () => field.props.onChangeText("Who is driving to formal"));
    await act(async () =>
      byLabel("Add an agenda item")!.props.onSubmitEditing(),
    );
    expect(state.changed?.at(-1)).toMatchObject({
      text: "Who is driving to formal",
    });
  });

  it("gives a screen reader Move up and Move down in place of the drag", async () => {
    await draw(page(true));
    const row = tree!.root.findAll(
      (node) =>
        Array.isArray(node.props.accessibilityActions) &&
        node.props.accessibilityLabel ===
          "Chairs for the study room, Added by Tess Vaughn",
    )[0]!;
    expect(
      row.props.accessibilityActions.map(
        (action: { label: string }) => action.label,
      ),
    ).toEqual(["Move up", "Move down", "Indent", "Remove"]);
    await act(async () =>
      row.props.onAccessibilityAction({
        nativeEvent: { actionName: "moveUp" },
      }),
    );
    expect(state.changed?.map((entry) => entry.id)).toEqual(["a2", "a1", "a3"]);
  });

  it("checks off and tables once the meeting starts; New business stays open", async () => {
    state.agenda = [ITEMS[0]!, { ...ITEMS[1]!, tabled: true }, ITEMS[2]!];
    await draw(page(true, EARLIER));
    expect(screenText(tree!)).toContain("0 of 2 done · 1 tabled");
    expect(byLabel("Add an agenda item")).toBeUndefined();
    const box = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "checkbox" &&
        node.props.accessibilityLabel === "Quiet hours during finals" &&
        typeof node.props.onPress === "function",
    )[0]!;
    await act(async () => box.props.onPress());
    expect(state.changed?.find((entry) => entry.id === "a3")?.done).toBe(true);
    const field = byLabel("Add a New business item")!;
    await act(async () => field.props.onChangeText("Spring formal date"));
    await act(async () =>
      byLabel("Add a New business item")!.props.onSubmitEditing(),
    );
    expect(state.changed?.at(-1)).toMatchObject({
      text: "Spring formal date",
      section: "new_business",
    });
  });

  it("draws no empty list over New business once a meeting with no agenda has started", async () => {
    state.agenda = [];
    await draw(page(true, EARLIER));
    expect(
      tree!.root.findAllByType(Sortable).map(({ props }) => props.label),
    ).toEqual(["New business"]);
  });

  it("offers Suggested with Add before the start", async () => {
    state.suggestions = [
      {
        id: "s1",
        kind: "tabled",
        text: "A photographer for the composite retake",
        tabled_from: {
          meeting_id: "m0",
          start_time: "2026-11-29T12:00:00.000Z",
          times: 1,
        },
        from_minutes: null,
        source_meeting_id: "m0",
        reason: null,
      },
    ];
    await draw(page(true));
    expect(screenText(tree!)).toContain("Suggested");
    const add = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel ===
          'Add "A photographer for the composite retake" to the agenda' &&
        typeof node.props.onPress === "function",
    )[0]!;
    await act(async () => add.props.onPress());
    expect(state.add).toHaveBeenCalledWith("s1");
  });
});
