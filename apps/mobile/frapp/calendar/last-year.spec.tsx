import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * This time last year on the phone (#7811), web's `last-year.spec.tsx`:
 * the row's answers, Add to calendar only for who may create events, and
 * the form screen's frame, failure and made event. The rules are
 * `last-year-suggestions`'s own (`last-year-suggestions.hook.spec.tsx`).
 */
const state = vi.hoisted(() => ({
  form: { status: "loading" } as unknown,
  permissions: ["events:create", "members:view"] as string[],
  alreadyPlanned: vi.fn(async () => ({ ok: true, line: "Noted" })),
  notThisYear: vi.fn(async () => ({ ok: true, line: "Skipped" })),
  made: vi.fn(),
  pushed: [] as string[],
  toasts: [] as { line: string }[],
  eventScreen: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  router: { push: (path: string) => state.pushed.push(path) },
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
}));
vi.mock("@repo/hooks", async () => {
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  return {
    ...names,
    useAcceptAiSuggestion: () => ({ mutateAsync: vi.fn() }),
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
  };
});
vi.mock("@repo/hooks/last-year-suggestions", () => ({
  useLastYearEventForm: () => state.form,
  useLastYearDecide: () => ({
    pending: null,
    alreadyPlanned: state.alreadyPlanned,
    notThisYear: state.notThisYear,
  }),
}));
vi.mock("@/frapp/events/event-form-screen", async () => {
  const { Text } = await import("react-native");
  return {
    NewEventScreen: (props: Record<string, unknown>) => {
      state.eventScreen(props);
      return <Text>New event</Text>;
    },
  };
});
vi.mock("@repo/ui/phone/toast", () => ({
  errorToast: (message: { line: string }) => state.toasts.push(message),
  toast: (message: { line: string }) => state.toasts.push(message),
}));

import { LastYearEventScreen, LastYearCard } from "@/frapp/calendar/last-year";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const eventRow = {
  kind: "last-year" as const,
  key: "last-year:ly-event",
  suggestionId: "ly-event",
  what: "event" as const,
  title: "Winter Formal",
  meta: "Held on December 14, 2025.",
  seed: null,
};

describe("This time last year on the phone (#7811)", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.form = { status: "loading" };
    state.permissions = ["events:create", "members:view"];
    state.pushed = [];
    state.toasts = [];
    state.made.mockClear();
    state.eventScreen.mockClear();
    state.alreadyPlanned.mockClear();
    state.notThisYear.mockClear();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (node: React.ReactNode) => {
    await act(async () => {
      tree = create(<FrappUi>{node}</FrappUi>);
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const named = (start: string) =>
    pressables().find((node) =>
      (node.props.accessibilityLabel as string | undefined)?.startsWith(start),
    );
  const press = async (start: string) => {
    const node = named(start);
    if (!node) throw new Error(`Nothing to press named "${start}"`);
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };

  it("opens Add to calendar from a tap, and saves Already planned and Not this year from its menu", async () => {
    await draw(<LastYearCard row={eventRow} />);
    await press("Winter Formal");
    expect(state.pushed).toEqual(["/event-new?suggestion=ly-event"]);
    await press("More for Winter Formal");
    await press("Already planned");
    expect(state.alreadyPlanned).toHaveBeenCalledWith("ly-event");
    await press("More for Winter Formal");
    await press("Not this year");
    expect(state.notThisYear).toHaveBeenCalledWith("ly-event");
  });

  it("offers an officer who can't create events no Add to calendar", async () => {
    state.permissions = ["events:update"];
    await draw(<LastYearCard row={eventRow} />);
    await press("More for Winter Formal");
    expect(named("Add to calendar")).toBeUndefined();
    expect(named("Already planned")).toBeDefined();
  });

  it("holds its frame while it reads, then records the event it made", async () => {
    const onMade = vi.fn();
    await draw(
      <LastYearEventScreen
        suggestionId="ly-event"
        onLeave={vi.fn()}
        onMade={onMade}
      />,
    );
    expect(screenText(tree!)).not.toContain("New event");
    state.form = {
      status: "ready",
      template: { draft: { name: "Winter Formal 2026" } },
      made: state.made,
    };
    await draw(
      <LastYearEventScreen
        suggestionId="ly-event"
        onLeave={vi.fn()}
        onMade={onMade}
      />,
    );
    expect(screenText(tree!)).toContain("New event");
    const props = state.eventScreen.mock.calls.at(-1)![0] as {
      onCreated: (id: string | null) => void;
      settle: (id: string | null) => void;
    };
    act(() => props.settle("ev-new"));
    expect(onMade).not.toHaveBeenCalled();
    act(() => props.onCreated("ev-new"));
    expect(state.made).toHaveBeenCalledWith("ev-new");
    expect(onMade).toHaveBeenCalledWith("ev-new");
  });

  it("says why it can't open, and goes back", async () => {
    const onLeave = vi.fn();
    state.form = {
      status: "failed",
      line: "That suggestion was already decided.",
    };
    await draw(
      <LastYearEventScreen
        suggestionId="ly-event"
        onLeave={onLeave}
        onMade={vi.fn()}
      />,
    );
    expect(state.toasts).toEqual([
      expect.objectContaining({ line: "That suggestion was already decided." }),
    ]);
    expect(onLeave).toHaveBeenCalled();
  });

  it("says someone else decided it, and leaves the form open with what was typed", async () => {
    const onLeave = vi.fn();
    const screen = () => (
      <FrappUi>
        <LastYearEventScreen
          suggestionId="ly-event"
          onLeave={onLeave}
          onMade={vi.fn()}
        />
      </FrappUi>
    );
    const ready = { status: "ready", template: {}, made: state.made };
    state.form = { ...ready, decided: null };
    await act(async () => {
      tree = create(screen());
    });
    expect(state.toasts).toEqual([]);
    state.form = { ...ready, decided: "elsewhere" };
    await act(async () => tree!.update(screen()));
    expect(state.toasts).toEqual([
      expect.objectContaining({ line: "That suggestion was already decided." }),
    ]);
    expect(screenText(tree!)).toContain("New event");
    expect(onLeave).not.toHaveBeenCalled();
  });
});
