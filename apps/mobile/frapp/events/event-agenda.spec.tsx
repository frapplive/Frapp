import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventPage } from "@repo/hooks/event-page";
import type { AgendaSuggestion, EventAgendaItem } from "@repo/validation";

/**
 * The agenda on the phone (3B9, #7283), web's `EventAgenda`
 * (`apps/web/frapp/events/event-agenda.spec.tsx` pins the same cases there).
 * The real `useEventAgenda` runs; its reads and its one write are stood in
 * for at their own paths.
 */
const NOW = Date.parse("2026-12-06T18:00:00.000Z");
const BEFORE = "2026-12-06T23:48:00.000Z";
const AFTER = "2026-12-07T00:48:00.000Z";
const EARLIER = "2026-12-06T17:00:00.000Z";

const state = vi.hoisted(() => ({
  agenda: [] as EventAgendaItem[],
  changed: null as EventAgendaItem[] | null,
  meetingsOn: true,
  suggestions: [] as AgendaSuggestion[],
  add: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/hooks/use-event-agenda", () => ({
  useEventListsEditor: () => ({
    agenda: state.agenda,
    attachments: [],
    attachmentsHidden: 0,
    saving: false,
    change: (
      _field: string,
      update: (current: EventAgendaItem[]) => EventAgendaItem[],
    ) => {
      state.changed = update(state.agenda);
    },
    flush: async () => {},
    settle: async () => {},
  }),
}));
vi.mock("@repo/hooks/chapter-gates", () => ({
  useMeetingsOn: () => state.meetingsOn,
}));
vi.mock("@repo/hooks/use-agenda-suggestions", () => ({
  useAgendaSuggestions: () => ({
    suggestions: state.suggestions,
    aiAvailable: false,
    loading: false,
    writing: false,
    refreshFailed: false,
    refresh: () => {},
  }),
  useAgendaSuggestionActions: () => ({
    add: state.add,
    dismiss: vi.fn(),
    adding: false,
  }),
}));
vi.mock("@repo/hooks/use-members", () => ({
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u-tess" ? "Tess Vaughn" : null),
  }),
}));
vi.mock("@repo/hooks/use-user", () => ({ useViewerUserId: () => "u-me" }));
vi.mock("@repo/hooks/use-now", () => ({ useNow: () => NOW }));

import { EventAgenda } from "@/frapp/events/event-agenda";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

type Ready = Extract<EventPage, { status: "ready" }>;

function page(canEdit: boolean, start = BEFORE): Ready {
  return {
    status: "ready",
    event: {
      id: "e1",
      name: "Chapter",
      start_time: start,
      end_time: AFTER,
    } as unknown as Ready["event"],
    canEdit,
  } as Ready;
}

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
    expect(byLabel("Add an agenda item")).toBeUndefined();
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
    await act(async () => byLabel("Add an agenda item")!.props.onSubmitEditing());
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
      row.props.accessibilityActions.map((action: { label: string }) => action.label),
    ).toEqual(["Move up", "Move down", "Indent", "Remove"]);
    await act(async () =>
      row.props.onAccessibilityAction({ nativeEvent: { actionName: "moveUp" } }),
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
