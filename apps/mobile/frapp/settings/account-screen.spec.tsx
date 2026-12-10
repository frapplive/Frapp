import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Method = {
  key: "email" | "google" | "apple";
  label: string;
  tone: "connected" | "off" | "expired";
  detail: string;
  identity: object | null;
  canLink: boolean;
  canUnlink: boolean;
};

const state = vi.hoisted(() => ({
  methods: [] as Method[] | undefined,
  methodsFailed: false,
  link: vi.fn(),
  confirmUnlink: vi.fn(),
  signOut: vi.fn(),
  deleteAccount: vi.fn(),
  leave: vi.fn(),
  toast: vi.fn(),
  duesOn: false,
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@tanstack/react-query", async () => {
  const actual = await vi.importActual<typeof import("@tanstack/react-query")>(
    "@tanstack/react-query",
  );
  return {
    ...actual,
    useQuery: () => ({
      data: state.methodsFailed ? undefined : state.methods,
      isError: state.methodsFailed,
      error: state.methodsFailed ? new Error("offline") : null,
      isFetching: false,
      refetch: vi.fn(),
    }),
  };
});
vi.mock("@repo/hooks", async () => {
  const words = await vi.importActual<
    typeof import("@repo/hooks/settings-user-pages")
  >("@repo/hooks/settings-user-pages");
  const linked = await vi.importActual<
    typeof import("@repo/hooks/linked-apps")
  >("@repo/hooks/linked-apps");
  const pages = await vi.importActual<
    typeof import("@repo/hooks/settings-pages")
  >("@repo/hooks/settings-pages");
  const search = await vi.importActual<
    typeof import("@repo/hooks/settings-search")
  >("@repo/hooks/settings-search");
  return {
    ...words,
    ...linked,
    ...pages,
    ...search,
    // Dues are off for the beta (`isBetaOffModule`); a spec can't turn them
    // on, so it stands in for the registry's answer.
    isSettingListed: (
      entry: Parameters<typeof search.isSettingListed>[0],
      ctx: Parameters<typeof search.isSettingListed>[1],
    ) =>
      entry.id === "my-invoices"
        ? state.duesOn
        : search.isSettingListed(entry, ctx),
    useChapterAccent: () => null,
    useDeleteAccount: () => ({
      mutateAsync: state.deleteAccount,
      isPending: false,
    }),
    useSettingsPages: () => ({
      pages: [],
      context: {
        permissions: [],
        platform: "phone" as const,
        isModuleEnabled: () => true,
      },
      ready: true,
    }),
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ signOut: state.signOut }),
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseClient: () => null }));
vi.mock("@/lib/settings/sign-in-link", () => ({
  useSignInMethodLinking: () => ({
    link: state.link,
    confirmUnlink: state.confirmUnlink,
    busy: null,
  }),
}));
vi.mock("@/lib/settings/settings-search", () => ({ openSetting: vi.fn() }));
vi.mock("@/lib/tenant-kind", () => ({ useIsCouncil: () => false }));
vi.mock("@/frapp/shell/use-leave-preview", () => ({
  useLeavePreview: () => ({ leave: state.leave, leaving: false }),
}));
vi.mock("@/frapp/ui/toast", async () => {
  const actual =
    await vi.importActual<typeof import("@/frapp/ui/toast")>(
      "@/frapp/ui/toast",
    );
  return { ...actual, toast: state.toast };
});

import { openSetting } from "@/lib/settings/settings-search";
import { AccountScreen } from "@/frapp/settings/account-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const EMAIL: Method = {
  key: "email",
  label: "Email",
  tone: "connected",
  detail: "maya.kim@example.edu",
  identity: {},
  canLink: false,
  canUnlink: false,
};
const APPLE_OFF: Method = {
  key: "apple",
  label: "Apple",
  tone: "off",
  detail: "Not linked",
  identity: null,
  canLink: true,
  canUnlink: false,
};
const GOOGLE_ON: Method = {
  key: "google",
  label: "Google",
  tone: "connected",
  detail: "maya.kim@example.edu",
  identity: {},
  canLink: false,
  canUnlink: true,
};

/** Settings › Account on the phone (3F3, #7445; R15Settings). */
describe("the phone's Account settings", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.methods = [EMAIL, APPLE_OFF, GOOGLE_ON];
    state.methodsFailed = false;
    state.duesOn = false;
    state.signOut.mockResolvedValue(undefined);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <AccountScreen />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const names = () =>
    pressables().map((node) => node.props.accessibilityLabel as string);
  const press = async (label: string) => {
    const node = pressables().find((each) => {
      const name = each.props.accessibilityLabel as string | undefined;
      return name === label || name?.startsWith(`${label}, `);
    });
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };

  it("draws Sign in, then Session, then the New Frapp switch, in web's order", async () => {
    await draw();
    const said = screenText(tree!);
    const order = [
      "Sign in",
      "Email",
      "Apple",
      "Google",
      "Session",
      "Sign out",
      "Delete account",
      "New Frapp",
      "Beta",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("links a way in that isn't set up", async () => {
    await draw();
    await press("Link Apple");
    expect(state.link).toHaveBeenCalledWith("apple");
  });

  it("offers Unlink only with another way in", async () => {
    await draw();
    // Email is never unlinked here: its row opens nothing.
    await expect(press("Email")).rejects.toThrow();
    await press("Google");
    await press("Unlink");
    expect(state.confirmUnlink).toHaveBeenCalledWith(GOOGLE_ON);
  });

  it("offers no Unlink for the last way in", async () => {
    state.methods = [EMAIL, { ...GOOGLE_ON, canUnlink: false }];
    await draw();
    await expect(press("Google")).rejects.toThrow();
    expect(screenText(tree!)).not.toContain("Unlink");
  });

  it("says a failed read with a retry", async () => {
    state.methodsFailed = true;
    await draw();
    expect(screenText(tree!)).toContain("Couldn't load how you sign in");
  });

  it("asks before deleting the account, then deletes and signs out", async () => {
    state.deleteAccount.mockResolvedValue(undefined);
    await draw();
    await press("Delete account");
    expect(screenText(tree!)).toContain("Delete your account?");
    expect(state.deleteAccount).not.toHaveBeenCalled();
    const confirms = pressables().filter(
      (node) => node.props.accessibilityLabel === "Delete account",
    );
    // The row, then the dialog's confirming press.
    await act(async () => confirms.at(-1)!.props.onPress());
    expect(state.deleteAccount).toHaveBeenCalled();
    expect(state.signOut).toHaveBeenCalled();
  });

  it("says a deletion that didn't finish, and stays signed in", async () => {
    state.deleteAccount.mockRejectedValue(new Error("502"));
    await draw();
    await press("Delete account");
    const confirms = pressables().filter(
      (node) => node.props.accessibilityLabel === "Delete account",
    );
    await act(async () => confirms.at(-1)!.props.onPress());
    expect(state.signOut).not.toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith({
      line: expect.stringContaining("Deletion didn't finish"),
    });
  });

  it("signs out", async () => {
    await draw();
    await press("Sign out");
    expect(state.signOut).toHaveBeenCalled();
  });

  it("goes back to the current Frapp when New Frapp is turned off", async () => {
    await draw();
    const toggle = tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === "New Frapp" &&
        typeof node.props.onValueChange === "function",
    );
    expect(toggle.props.value).toBe(true);
    await act(async () => toggle.props.onValueChange(false));
    expect(state.leave).toHaveBeenCalled();
  });

  it("hides My invoices while dues are off", async () => {
    await draw();
    expect(screenText(tree!)).not.toContain("My invoices");
  });

  it("opens My invoices where it lives today once dues are on", async () => {
    state.duesOn = true;
    await draw();
    expect(names()).toContain("My invoices");
    await press("My invoices");
    expect(vi.mocked(openSetting)).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: "my-invoices" }),
      expect.objectContaining({ chapterFeatures: true }),
    );
  });
});
