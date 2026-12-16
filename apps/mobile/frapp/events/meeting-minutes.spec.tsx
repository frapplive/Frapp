import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingMinutesView } from "@repo/hooks/event-minutes";

/**
 * Posted minutes with no event on their own phone screen (#7809), web's
 * `MeetingMinutesPage`. What the minutes say is `useMeetingMinutes`'s, and
 * the tabs and the card are the event screen's own parts, each specified
 * where it lives; these pin what this screen puts together and where it
 * sends minutes that belong elsewhere.
 */
const state = vi.hoisted(() => ({
  view: { status: "loading" } as unknown,
  replace: vi.fn(),
  push: vi.fn(),
  panels: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ back: vi.fn(), push: state.push, replace: state.replace }),
}));
vi.mock("@repo/hooks/event-minutes", () => ({
  useMeetingMinutes: () => state.view,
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
    useViewerUserId: () => "me",
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    useMemberDisplayNames: () => ({ avatarTintFor: () => null }),
  };
});
vi.mock("@repo/chat-core/staged-minutes", () => ({
  stageMinutes: vi.fn(),
  stagedMinutesOf: vi.fn(),
}));
vi.mock("@/frapp/chat/forward-picker", () => ({ ForwardPicker: () => null }));
vi.mock("@/frapp/minutes/minutes-menu", () => ({
  useMinutesMenu: () => ({
    entriesFor: () => ({ rows: [], last: [] }),
    dialogs: null,
  }),
}));
vi.mock("@/frapp/minutes/minutes-readers", () => ({
  MinutesReadersChip: () => null,
}));
vi.mock("@/frapp/events/suggested-task-card", async () => {
  const { Text } = await import("react-native");
  return { SuggestedTaskCard: () => <Text>Suggested tasks</Text> };
});
vi.mock("@/frapp/events/minutes-tabs", async () => {
  const { Text } = await import("react-native");
  return {
    minutesTabPanels: (options: unknown) => {
      state.panels(options);
      return {
        tabs: ["summary", "notes", "tasks"],
        entries: [
          { value: "summary", label: "Summary", content: <Text>In short</Text> },
          { value: "notes", label: "Notes", content: <Text>Notes body</Text> },
          { value: "tasks", label: "Tasks", content: <Text>Tasks body</Text> },
        ],
      };
    },
  };
});

import { MeetingMinutesScreen } from "@/frapp/events/meeting-minutes";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

function posted(): MeetingMinutesView {
  return {
    status: "posted",
    title: "Retreat planning · Sunday, November 29",
    meeting: {
      id: "m1",
      event_id: null,
      event_name: "Retreat planning",
    } as never,
    tabs: ["summary", "notes", "tasks"],
    postedLine: "Minutes posted by Elias Brandt at 10:05 PM",
    canEdit: false,
  } as unknown as MeetingMinutesView;
}

describe("posted minutes with no event on the phone (#7809)", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.view = { status: "loading" };
    state.replace.mockReset();
    state.push.mockReset();
    state.panels.mockReset();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MeetingMinutesScreen meetingId="m1" />
        </FrappUi>,
      );
    });
    return tree!;
  };

  it("draws their title, who posted them, the card and the tabs, with no People", async () => {
    state.view = posted();
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Retreat planning · Sunday, November 29");
    expect(text).toContain("Minutes posted by Elias Brandt at 10:05 PM");
    expect(text).toContain("Suggested tasks");
    expect(text).toContain("Summary");
    expect(text).toContain("In short");
    expect(state.panels).toHaveBeenCalledWith(
      expect.objectContaining({ people: null }),
    );
  });

  it("pushes a Notes row's part by the minutes' id", async () => {
    state.view = posted();
    await draw();
    const options = state.panels.mock.calls[0]![0] as {
      onOpenPart: (part: string) => void;
    };
    options.onOpenPart("announcements");
    expect(state.push).toHaveBeenCalledWith(
      "/x/minutes-part?meeting=m1&part=announcements",
    );
  });

  it("sends minutes with an event, or a draft, on in its place", async () => {
    state.view = {
      status: "elsewhere",
      meeting: { id: "m1", event_id: "e1", status: "posted" },
    };
    await draw();
    expect(state.replace).toHaveBeenCalledWith("/x/event?id=e1");
    act(() => tree?.unmount());
    state.view = {
      status: "elsewhere",
      meeting: { id: "m1", event_id: null, status: "draft" },
    };
    await draw();
    expect(state.replace).toHaveBeenCalledWith("/x/minutes?id=m1");
  });

  it("says minutes that are gone are gone", async () => {
    state.view = { status: "none" };
    await draw();
    expect(screenText(tree!)).toContain("These minutes aren't here.");
  });
});
