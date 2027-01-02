import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["chapter-config:view"] as string[],
  consent: {} as unknown,
  settings: undefined as Record<string, unknown> | null | undefined,
  failed: false,
  /** One failure, as a read holds it: a new one each draw never settles. */
  error: new Error("no"),
  offline: false,
  update: vi.fn(),
  refetch: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-ai", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAiConsent: () => ({
    data: state.consent,
    error: null,
    errorUpdateCount: 0,
    fetchStatus: "idle",
    isFetching: false,
    refetch: vi.fn(),
  }),
  useAiChapterSettings: () => ({
    data: state.settings,
    error: state.failed ? state.error : null,
    errorUpdateCount: state.failed ? 1 : 0,
    fetchStatus: "idle",
    isFetching: false,
    refetch: state.refetch,
  }),
  useUpdateAiChapterSettings: () => ({
    mutateAsync: state.update,
    isPending: false,
  }),
}));

import { ChapterIntelligenceScreen } from "@/frapp/settings/chapter-intelligence-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const PRESIDENT = {
  meeting_notes: true,
  ask: true,
  chat_source: false,
  nudges: true,
  can_change: true,
  updated_at: null,
};

/** Settings › Chapter › Frapp Intelligence on the phone (3F9, #7451). */
describe("the phone's Chapter › Frapp Intelligence", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["chapter-config:view"];
    state.consent = { state: "on" };
    state.settings = PRESIDENT;
    state.failed = false;
    state.offline = false;
    state.update.mockResolvedValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ChapterIntelligenceScreen />
        </FrappUi>,
      );
    });
  };
  const switches = () =>
    tree!.root.findAll(
      (node) =>
        typeof node.props.onValueChange === "function" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityRole === "switch",
    );
  const switchNamed = (label: string) =>
    switches().find((node) => node.props.accessibilityLabel === label)!;

  it("draws the same four switches in web's order", async () => {
    await draw();
    expect([
      ...new Set(switches().map((node) => node.props.accessibilityLabel)),
    ]).toEqual([
      "Minutes from notes",
      "Questions and requests",
      "Include channel messages",
      "More time on tasks",
    ]);
    expect(screenText(tree!)).toContain("Frapp Intelligence");
  });

  it("saves a flip, and toasts a failure", async () => {
    state.update.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await draw();
    await act(async () =>
      switchNamed("More time on tasks").props.onValueChange(false),
    );
    expect(state.update).toHaveBeenCalledWith({ nudges: false });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringMatching(/^Couldn't change the AI setting\. /),
      }),
    );
  });

  it("holds channel messages until Questions and requests is on", async () => {
    state.settings = { ...PRESIDENT, ask: false };
    await draw();
    expect(switchNamed("Include channel messages").props.disabled).toBe(true);
  });

  it("locks the switches for a role that isn't the president, and offline", async () => {
    state.settings = { ...PRESIDENT, can_change: false };
    await draw();
    // A role that can't change them reads each as a fact: its value and a
    // lock whose word says why, never a greyed switch.
    expect(switches()).toHaveLength(0);
    expect(
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityLabel === "President only",
      ).length,
    ).toBeGreaterThan(0);
    act(() => tree?.unmount());
    state.settings = PRESIDENT;
    state.offline = true;
    await draw();
    expect(switchNamed("Minutes from notes").props.disabled).toBe(true);
  });

  it("says a failed read, and where the server has no AI", async () => {
    state.settings = undefined;
    state.failed = true;
    await draw();
    expect(screenText(tree!)).toContain(
      "Couldn't load the chapter's AI settings",
    );
    act(() => tree?.unmount());
    state.offline = true;
    await draw();
    expect(screenText(tree!)).toContain(
      "Reconnect to see which AI features are on.",
    );
    act(() => tree?.unmount());
    state.consent = null;
    await draw();
    expect(screenText(tree!)).toContain("AI features aren't available here.");
  });
});
