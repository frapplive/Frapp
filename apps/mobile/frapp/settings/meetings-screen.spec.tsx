import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  meetingsOn: true,
  sections: ["tldr", "summary", "dates", "decisions"] as string[] | null,
  failed: false,
  set: vi.fn(),
  offline: false,
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChatOnly: () => false,
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useFeatureModule: () => ({
      ready: true,
      on: state.meetingsOn,
      canManage: true,
      pending: false,
      set: vi.fn(),
    }),
    useWhoCan: () => ({
      loading: false,
      failed: false,
      retry: vi.fn(),
      hues: new Map(),
      rowsFor: () => [],
      viewOf: () => null,
    }),
  };
});
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMeetingTemplate: () => ({
    data: state.sections ? { sections: state.sections } : undefined,
    isPending: !state.sections && !state.failed,
    isError: state.failed,
    error: new TypeError("Failed to fetch"),
    refetch: vi.fn(),
  }),
  useSetMeetingTemplate: () => ({ mutateAsync: state.set, isPending: false }),
}));

import {
  MeetingSectionsScreen,
  MeetingsScreen,
} from "@/frapp/settings/meetings-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** Settings › Chapter › Meetings on the phone (3F8, #7450). */
describe("the phone's Chapter › Meetings", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["*"];
    state.meetingsOn = true;
    state.sections = ["tldr", "summary", "dates", "decisions"];
    state.failed = false;
    state.offline = false;
    state.set.mockResolvedValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async (screen: React.ReactNode) => {
    await act(async () => {
      tree = create(<FrappUi>{screen}</FrappUi>);
    });
    return tree!;
  };
  const switchNamed = (label: string) =>
    tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onValueChange === "function",
    );

  it("counts the sections under Rules", async () => {
    await draw(<MeetingsScreen />);
    const said = screenText(tree!);
    expect(said).toContain("Rules");
    expect(said).toContain("Sections in the minutes");
    expect(said).toContain("6 of 12");
  });

  it("shows only the switch while Meetings is off", async () => {
    state.meetingsOn = false;
    await draw(<MeetingsScreen />);
    expect(screenText(tree!)).not.toContain("Sections in the minutes");
  });

  it("flips a section and saves the template", async () => {
    await draw(<MeetingSectionsScreen />);
    await act(async () => switchNamed("Decisions").props.onValueChange(false));
    const sent = state.set.mock.calls[0]![0] as string[];
    expect(sent).toContain("summary");
    expect(sent).not.toContain("decisions");
  });

  it("holds the switches for a role that can't change them", async () => {
    state.permissions = ["members:view", "chapter-config:view"];
    await draw(<MeetingSectionsScreen />);
    // Facts with a lock, never greyed switches or a sentence under them.
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === "Decisions" &&
          typeof node.props.onValueChange === "function",
      ),
    ).toHaveLength(0);
    expect(screenText(tree!)).not.toContain("Your role can't change these.");
    expect(
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityLabel === "Locked for your role",
      ).length,
    ).toBeGreaterThan(0);
  });

  it("says a failed read", async () => {
    state.sections = null;
    state.failed = true;
    await draw(<MeetingSectionsScreen />);
    expect(screenText(tree!)).toContain("Couldn't load the minutes sections.");
  });
});
