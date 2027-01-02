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
  methodsComing: false,
  linking: null as null | "google" | "apple",
  link: vi.fn(),
  confirmUnlink: vi.fn(),
  signOut: vi.fn(),
  deleteAccount: vi.fn(),
  dropNotice: vi.fn(() => null as string | null),
  toast: vi.fn(),
  emails: {} as ReturnType<typeof useContactEmails>,
  preferEmail: vi.fn(),
  removeEmail: vi.fn(),
  formOptions: null as object | null,
  form: {} as Record<string, unknown>,
}));

// The beta list emptied, so a row hidden only while dues is beta-off would
// show here: these pin that the dues rows are gone, not hidden (#7928).
vi.mock("@repo/validation/beta-off-modules", () => ({
  BETA_OFF_MODULES: [],
  isBetaOffModule: () => false,
}));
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
      data:
        state.methodsFailed || state.methodsComing ? undefined : state.methods,
      errorUpdateCount: state.methodsFailed ? 1 : 0,
      failureCount: 0,
      fetchStatus: state.methodsComing ? "fetching" : "idle",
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
  const { EMAIL_CODE_WORDS } = await vi.importActual<
    typeof import("@repo/hooks/email-code-form")
  >("@repo/hooks/email-code-form");
  return {
    ...words,
    EMAIL_CODE_WORDS,
    ...linked,
    ...pages,
    ...search,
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
vi.mock("@/lib/backwork/session", () => ({
  backworkDropNotice: state.dropNotice,
  confirmDropUploads: async () => true,
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseClient: () => null }));
vi.mock("@/lib/settings/sign-in-link", () => ({
  useSignInMethodLinking: () => ({
    link: state.link,
    confirmUnlink: state.confirmUnlink,
    busy: state.linking,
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

/** Whether a council gets their email (#8921); null for most people. */
const council = vi.hoisted(() => ({
  coming: false,
  share: null as {
    failed: false;
    label: string;
    shared: boolean;
    pending: boolean;
    set: (shared: boolean) => void;
  } | null,
}));
vi.mock("@repo/hooks/use-council-officers", () => ({
  useCouncilEmailSwitch: () => council.share,
  useCouncilEmailComing: () => council.coming,
}));

vi.mock("@repo/hooks/use-contact-email", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useContactEmails: () => state.emails,
  usePreferContactEmail: () => ({
    mutate: state.preferEmail,
    isPending: false,
  }),
  useRemoveContactEmail: () => ({
    mutate: state.removeEmail,
    isPending: false,
  }),
  useContactEmailForm: (options: object) => {
    state.formOptions = options;
    return state.form;
  },
}));

import {
  contactEmailRows,
  type useContactEmails,
} from "@repo/hooks/use-contact-email";
import { AccountScreen } from "@/frapp/settings/account-screen";

/** Signs in with one, added another. */
const MINE = {
  email: "maya@school.edu",
  contact_emails: ["maya@example.com"],
};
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
    state.methodsComing = false;
    state.linking = null;
    state.signOut.mockResolvedValue(undefined);
    state.emails = {
      status: "ready",
      coming: false,
      error: null,
      retry: vi.fn(),
      rows: contactEmailRows(MINE),
      full: null,
    };
    state.form = {
      sentTo: null,
      email: "",
      setEmail: vi.fn(),
      code: "",
      setCode: vi.fn(),
      error: null,
      changed: false,
      pending: false,
      checking: false,
      wait: 0,
      main: { label: "Send code", unmet: null, press: vi.fn() },
      check: vi.fn(),
      resend: vi.fn(),
      useAnother: vi.fn(),
      reset: vi.fn(),
    };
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

  it("draws Sign in, then Session, in web's order, and no New Frapp switch", async () => {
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
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(said).not.toContain("New Frapp");
  });

  it("links a way in that isn't set up", async () => {
    await draw();
    await press("Link Apple");
    expect(state.link).toHaveBeenCalledWith("apple");
  });

  it("offers Unlink only with another way in", async () => {
    await draw();
    // Email is never unlinked here.
    await expect(press("Unlink Email")).rejects.toThrow();
    await press("Unlink Google");
    expect(state.confirmUnlink).toHaveBeenCalledWith(GOOGLE_ON);
  });

  // Two at once could take the last way in.
  it("holds every link and unlink while one is on its way", async () => {
    state.linking = "google";
    await draw();
    await press("Unlink Google");
    await press("Link Apple");
    expect(state.confirmUnlink).not.toHaveBeenCalled();
    expect(state.link).not.toHaveBeenCalled();
  });

  it("offers no Unlink for the last way in", async () => {
    state.methods = [EMAIL, { ...GOOGLE_ON, canUnlink: false }];
    await draw();
    expect(screenText(tree!)).not.toContain("Unlink");
  });

  it("says a failed read with a retry", async () => {
    state.methodsFailed = true;
    await draw();
    expect(screenText(tree!)).toContain("Couldn't load how you sign in");
  });

  it("asks before deleting the account, then deletes and signs out", async () => {
    state.deleteAccount.mockResolvedValue(undefined);
    state.dropNotice.mockReturnValueOnce("2 files aren't uploaded yet.");
    await draw();
    await press("Delete account");
    expect(screenText(tree!)).toContain("Delete your account?");
    expect(screenText(tree!)).toContain("2 files aren't uploaded yet.");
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
      tone: "error",
    });
  });

  it("holds Session back while a council's switch over it is read (#9265)", async () => {
    council.coming = true;
    await draw();
    expect(
      pressables().filter(
        (node) => node.props.accessibilityLabel === "Sign out",
      ),
    ).toHaveLength(0);
    council.coming = false;
  });

  it("holds each part back while one over it is read (#9265)", async () => {
    const labels = () =>
      pressables().map((node) => node.props.accessibilityLabel);
    state.methodsComing = true;
    await draw();
    expect(labels()).not.toContain("Add email");
    expect(labels()).not.toContain("Sign out");
    state.methodsComing = false;
    state.emails = { ...state.emails, coming: true };
    await draw();
    expect(labels()).toContain("Add email");
    expect(labels()).not.toContain("Sign out");
  });

  it("signs out", async () => {
    await draw();
    await press("Sign out");
    expect(state.signOut).toHaveBeenCalled();
  });

  it("adds an email: the address, then its code (#8944)", async () => {
    await draw();
    await press("Add email");
    await press("Send code");
    expect((state.form.main as { press: () => void }).press).toHaveBeenCalled();
    state.form = {
      ...state.form,
      sentTo: "ana@example.com",
      error: "That code isn't right.",
      wait: 40,
      main: { label: "Confirm", unmet: "Code needed", press: vi.fn() },
    };
    await act(async () =>
      tree!.update(
        <FrappUi>
          <AccountScreen />
        </FrappUi>,
      ),
    );
    const said = screenText(tree!);
    expect(said).toContain("ana@example.com");
    expect(said).toContain("That code isn't right.");
    await expect(press("Send a new code")).rejects.toThrow();
  });

  it("marks the preferred email, and offers Make preferred and Remove on another", async () => {
    await draw();
    // The one you sign in with has nothing to do while it is preferred.
    expect(screenText(tree!)).toContain("Preferred");
    await expect(press("maya@school.edu, Preferred")).rejects.toThrow();
    await press("maya@example.com");
    await press("Make preferred");
    expect(state.preferEmail.mock.calls[0]![0]).toBe("maya@example.com");

    await press("maya@example.com");
    await press("Remove");
    // It asks first, as Unlink does.
    expect(state.removeEmail).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("Remove this email?");
    await press("Remove");
    expect(state.removeEmail.mock.calls[0]![0]).toBe("maya@example.com");
  });

  it("has no My invoices row (#7928)", async () => {
    await draw();
    expect(screenText(tree!)).not.toContain("My invoices");
  });

  it("lets a council's officer stop sharing their email (#8921)", async () => {
    const label = "Share your email with Interfraternity Council";
    await draw();
    expect(screenText(tree!)).not.toContain(label);
    act(() => tree?.unmount());
    const set = vi.fn();
    council.share = { failed: false, label, shared: true, pending: false, set };
    await draw();
    expect(screenText(tree!)).toContain(label);
    const control = tree!.root.find(
      (node) => typeof node.props.onCheckedChange === "function",
    );
    await act(async () => control.props.onCheckedChange(false));
    expect(set).toHaveBeenCalledWith(false);
    council.share = null;
  });
});
