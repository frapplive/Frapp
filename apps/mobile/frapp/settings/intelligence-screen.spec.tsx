import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

const state = vi.hoisted(() => ({
  consent: undefined as { answer: "yes" | "no" | null } | null | undefined,
  consentFailed: false,
  consentPaused: false,
  permissions: [] as string[],
  // Three of the chapter's four switches on.
  chapterAi: {
    meeting_notes: true,
    ask: true,
    chat_source: false,
    nudges: true,
  } as Record<string, boolean>,
  notNow: vi.fn(),
  ensureConsent: vi.fn(),
  deleteAll: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const words = await vi.importActual<
    typeof import("@repo/hooks/settings-user-pages")
  >("@repo/hooks/settings-user-pages");
  const pages = await vi.importActual<
    typeof import("@repo/hooks/settings-pages")
  >("@repo/hooks/settings-pages");
  const search = await vi.importActual<
    typeof import("@repo/hooks/settings-search")
  >("@repo/hooks/settings-search");
  const errors = await vi.importActual<typeof import("@repo/hooks/error-copy")>(
    "@repo/hooks/error-copy",
  );
  return {
    ...words,
    ...pages,
    ...search,
    ...errors,
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
    usePermissionList: () => state.permissions,
    useSettingsPages: () => ({
      ready: true,
      context: {
        platform: "phone",
        newSettings: true,
        permissions: state.permissions,
        aiAvailable: true,
        isModuleEnabled: () => true,
      },
    }),
    useAiConsent: () => ({
      data: state.consent,
      isError: state.consentFailed,
      isPaused: state.consentPaused,
      error: state.consentFailed ? new Error("500") : null,
      isFetching: false,
      refetch: vi.fn(),
    }),
    useFrappAiChoice: () => ({
      consent: state.consent,
      pending: false,
      notNow: state.notNow,
    }),
    useAiChapterSettings: ({ enabled }: { enabled: boolean }) => ({
      data: enabled ? state.chapterAi : undefined,
    }),
  };
});
vi.mock("@repo/hooks/use-ask-history", () => ({
  useDeleteAllAskConversations: () => ({
    mutateAsync: state.deleteAll,
    isPending: false,
  }),
}));
vi.mock("@/frapp/ask/meet-sheet", () => ({
  useMeetGate: () => ({
    ensureConsent: state.ensureConsent,
    consentSheet: null,
  }),
}));
vi.mock("@repo/ui/phone/toast", async () => {
  const actual = await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  );
  return {
    ...actual,
    toast: state.toast,
    errorToast: (said: object) => state.toast({ ...said, tone: "error" }),
  };
});

import { IntelligenceScreen } from "@/frapp/settings/intelligence-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** Your Frapp Intelligence page on the phone (3F3, #7445; R15Settings). */
describe("the phone's Frapp Intelligence settings", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.consent = { answer: "yes" };
    state.consentFailed = false;
    state.consentPaused = false;
    state.permissions = [];
    state.ensureConsent.mockResolvedValue(true);
    state.notNow.mockResolvedValue(undefined);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <IntelligenceScreen />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const press = async (label: string) => {
    const node = pressables().find((each) => {
      const name = each.props.accessibilityLabel as string | undefined;
      return name === label || name?.startsWith(`${label}, `);
    });
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };
  const toggle = () =>
    tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === "Frapp Intelligence" &&
        typeof node.props.onValueChange === "function",
    );
  const confirmDelete = async () => {
    const node = pressables().filter(
      (each) => each.props.accessibilityLabel === "Delete",
    );
    await act(async () => node.at(-1)!.props.onPress());
  };

  it("is one row while off, and turning it on opens Meet Frapp Intelligence", async () => {
    state.consent = { answer: "no" };
    await draw();
    expect(toggle().props.value).toBe(false);
    expect(screenText(tree!)).not.toContain("Delete your threads");
    await act(async () => toggle().props.onValueChange(true));
    expect(state.ensureConsent).toHaveBeenCalled();
    expect(state.notNow).not.toHaveBeenCalled();
  });

  it("turns off at once, and says so", async () => {
    await draw();
    await act(async () => toggle().props.onValueChange(false));
    expect(state.notNow).toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith({
      line: "Frapp Intelligence is off",
    });
  });

  it("says a failed turn-off", async () => {
    state.notNow.mockRejectedValue(new Error("offline"));
    await draw();
    await act(async () => toggle().props.onValueChange(false));
    expect(state.toast).toHaveBeenCalledWith({
      line: "Couldn't turn off Frapp Intelligence.",
      tone: "error",
    });
  });

  it("asks before deleting your threads, then says how many went", async () => {
    state.deleteAll.mockResolvedValue(3);
    await draw();
    await press("Delete your threads");
    const said = screenText(tree!);
    expect(said).toContain("Delete your threads?");
    expect(said).toContain("Every thread you've had with Frapp in Northfield");
    expect(state.deleteAll).not.toHaveBeenCalled();
    await confirmDelete();
    expect(state.deleteAll).toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Deleted 3 threads" }),
    );
  });

  it("says a deletion that failed", async () => {
    state.deleteAll.mockRejectedValue(new Error("500"));
    await draw();
    await press("Delete your threads");
    await confirmDelete();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't delete your threads.",
        tone: "error",
      }),
    );
  });

  it("gives the president the door to the chapter's switches, with how many are on", async () => {
    state.permissions = ["*"];
    await draw();
    const said = screenText(tree!);
    expect(said).toContain("Northfield");
    expect(said).toContain("What the chapter has on");
    expect(said).toContain("3 of 4");
    await press("What the chapter has on");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=chapter-intelligence",
    );
  });

  it("shows a member no chapter row", async () => {
    await draw();
    expect(screenText(tree!)).not.toContain("What the chapter has on");
  });

  it("keeps the president's door while their own switch is off", async () => {
    state.permissions = ["*"];
    state.consent = { answer: "no" };
    await draw();
    expect(screenText(tree!)).toContain("What the chapter has on");
  });

  it("gives no door to a member who can't read the chapter's switches", async () => {
    // A config reader has the page read-only since #7900, as today's AI tab.
    state.permissions = ["members:view"];
    await draw();
    expect(screenText(tree!)).not.toContain("What the chapter has on");
  });

  it("draws nothing to change where the server has no AI, as web does", async () => {
    state.consent = null;
    await draw();
    const said = screenText(tree!);
    expect(said).not.toContain("Your role can't change");
    expect(said).not.toContain("Delete your threads");
  });

  it("says a failed read with a retry, and offline without one", async () => {
    state.consent = undefined;
    state.consentFailed = true;
    await draw();
    expect(screenText(tree!)).toContain(
      "Couldn't load your Frapp Intelligence setting",
    );
    act(() => tree!.unmount());
    state.consentFailed = false;
    state.consentPaused = true;
    await draw();
    expect(screenText(tree!)).toContain(
      "Reconnect to see whether Frapp Intelligence is on.",
    );
  });
});
