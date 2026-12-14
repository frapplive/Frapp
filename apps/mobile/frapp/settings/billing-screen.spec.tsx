import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

type Invoice = {
  id: string;
  user_id: string;
  title: string;
  amount: number;
  status: "DRAFT" | "OPEN" | "PAID" | "VOID";
  due_date: string;
  created_at: string;
};

const state = vi.hoisted(() => ({
  status: "active" as string | undefined,
  chapterPending: false,
  chapterError: false,
  billing: {
    data: { stripe_customer_id: "cus_1" } as
      { stripe_customer_id?: string | null } | undefined,
    isPending: false,
    isSuccess: true,
    isError: false,
  },
  permissions: ["billing:view", "billing:manage"] as string[],
  reads: 0,
  /** One of the plan's reads, counted. */
  counted<T>(value: T): T {
    this.reads += 1;
    return value;
  },
  invoices: undefined as Invoice[] | undefined,
  invoicesError: false,
  betaOff: ["dues"] as string[],
  offline: false,
  refetch: vi.fn(),
  checkout: vi.fn(),
  portal: vi.fn(),
  transition: vi.fn(),
}));

// Dues draws on its own spec (`billing-dues.spec.tsx`).
vi.mock("./billing-dues", () => ({ BillingDues: () => null }));
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/validation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/validation")>()),
  isBetaOffModule: (key: string) => state.betaOff.includes(key),
}));
vi.mock("@repo/hooks/use-chapters", () => ({
  useCurrentChapter: () =>
    state.counted({
      data:
        state.chapterPending || state.chapterError
          ? undefined
          : { subscription_status: state.status, past_due_since: null },
      isPending: state.chapterPending,
      isError: state.chapterError,
      fetchStatus: state.chapterPending ? "fetching" : "idle",
      isFetching: false,
      refetch: state.refetch,
    }),
}));
vi.mock("@repo/hooks/use-billing", () => ({
  useBillingStatus: () =>
    state.counted({
      ...state.billing,
      fetchStatus: state.billing.isPending ? "fetching" : "idle",
      isFetching: false,
      refetch: state.refetch,
    }),
  useCreateCheckout: () => ({ mutateAsync: state.checkout, isPending: false }),
  useCreatePortal: () => ({ mutateAsync: state.portal, isPending: false }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({
    data: { permissions: state.permissions },
    isSuccess: true,
  }),
  useCurrentUser: () => ({ data: { id: "u1", email: "a@example.test" } }),
  currentUserIdOf: (data: unknown) =>
    (data as { id?: string } | undefined)?.id ?? null,
}));
vi.mock("@repo/hooks/use-invoices", () => ({
  useInvoices: () =>
    state.counted({
      data: state.invoices,
      isSuccess: state.invoices !== undefined,
      isError: state.invoicesError,
      error: state.invoicesError ? new Error("boom") : null,
      isFetching: false,
      refetch: vi.fn(),
    }),
  useOverdueInvoices: () => ({
    data: [{ id: "i1" }],
    isSuccess: true,
    isError: false,
    isPending: false,
    fetchStatus: "idle",
  }),
  useTransitionInvoiceStatus: () => ({
    mutateAsync: state.transition,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-members", () => ({
  useMembers: () => ({ data: [{ user_id: "u2", display_name: "Sam Rivera" }] }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMyPermissions: () => ({
    data: { permissions: state.permissions },
    isSuccess: true,
  }),
  useChapterAccent: () => null,
}));

import { BillingScreen } from "@/frapp/settings/billing-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const FALL: Invoice = {
  id: "i1",
  user_id: "u2",
  title: "Fall dues",
  amount: 15000,
  status: "OPEN",
  due_date: "2026-12-01",
  created_at: "2026-11-01T00:00:00Z",
};

/** Words no control on the phone's billing screens may carry. */
const PURCHASE = /checkout|pay|upgrade|portal|stripe|subscribe|restart/i;

/**
 * Plan and billing on the phone (3F10, #7452): no payment of any kind, and
 * an officer's invoice moves in each row's menu (#7900).
 */
describe("the phone's Plan and billing", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.status = "active";
    state.chapterPending = false;
    state.chapterError = false;
    state.billing = {
      data: { stripe_customer_id: "cus_1" },
      isPending: false,
      isSuccess: true,
      isError: false,
    };
    state.permissions = ["billing:view", "billing:manage"];
    state.reads = 0;
    state.invoices = undefined;
    state.invoicesError = false;
    state.betaOff = ["dues"];
    state.offline = false;
    state.transition.mockReset();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (view?: "invoices") => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <BillingScreen view={view} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const said = () => screenText(tree!);
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  /** A row with a menu, by the start of what a screen reader hears. */
  const menuRow = (title: string) =>
    tree!.root.findAll(
      (node) =>
        Array.isArray(node.props.accessibilityActions) &&
        node.props.accessibilityActions.length > 0 &&
        String(node.props.accessibilityLabel).startsWith(title),
    )[0];
  const actionLabels = (title: string) =>
    (menuRow(title)?.props.accessibilityActions ?? []).map(
      (action: { label: string }) => action.label,
    );
  const runAction = async (title: string, label: string) => {
    const row = menuRow(title)!;
    const index = row.props.accessibilityActions.findIndex(
      (action: { label: string }) => action.label === label,
    );
    await act(async () =>
      row.props.onAccessibilityAction({
        nativeEvent: { actionName: String(index) },
      }),
    );
  };
  const controlNames = () =>
    pressables()
      .map((node) => node.props.accessibilityLabel as string | undefined)
      .filter((name): name is string => Boolean(name));

  it("says a viewer without billing:view can't open it, and reads nothing", async () => {
    state.permissions = [];
    await draw();
    expect(said()).toContain(
      "Your role can't open the chapter's plan and billing.",
    );
    expect(said()).not.toContain("Plan changes are made on the web dashboard.");
    expect(state.reads).toBe(0);
    act(() => tree?.unmount());
    await draw("invoices");
    expect(said()).toContain(
      "Your role can't open the chapter's plan and billing.",
    );
    expect(state.reads).toBe(0);
  });

  it("shows the plan and its status, and that plan changes are on the web", async () => {
    await draw();
    const text = said();
    expect(text).toContain("Pro");
    expect(text).toContain("Active");
    expect(text).toContain("Plan changes are made on the web dashboard.");
    // A footnote, not a row that looks pressable and opens nothing (#7900).
    expect(text).not.toContain("Manage on the web");
    expect(state.reads).toBeGreaterThan(0);
  });

  it("has no pay, upgrade, checkout or portal control, for any status", async () => {
    for (const status of ["active", "past_due", "canceled", "incomplete"]) {
      state.status = status;
      state.betaOff = [];
      state.invoices = [FALL];
      await draw();
      for (const name of controlNames()) expect(name).not.toMatch(PURCHASE);
      expect(said()).not.toMatch(
        /Manage in Stripe|Complete checkout|Update payment method|Restart subscription/,
      );
      act(() => tree?.unmount());
      await draw("invoices");
      for (const name of controlNames()) expect(name).not.toMatch(PURCHASE);
      act(() => tree?.unmount());
      tree = undefined;
    }
    expect(state.checkout).not.toHaveBeenCalled();
    expect(state.portal).not.toHaveBeenCalled();
    expect(state.transition).not.toHaveBeenCalled();
  });

  it("banners a lapse and dates nothing it doesn't know", async () => {
    state.status = "canceled";
    await draw();
    expect(said()).toContain(
      "This chapter's subscription is canceled and the chapter is read-only.",
    );
    expect(said()).toContain("No subscription");
  });

  it("holds the plan's shape while it loads, and offers a retry when it failed", async () => {
    state.chapterPending = true;
    state.billing = {
      data: undefined,
      isPending: true,
      isSuccess: false,
      isError: false,
    };
    await draw();
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === "Loading the plan",
      ).length,
    ).toBeGreaterThan(0);
    act(() => tree?.unmount());
    state.chapterPending = false;
    state.chapterError = true;
    state.billing = {
      data: undefined,
      isPending: false,
      isSuccess: false,
      isError: true,
    };
    await draw();
    expect(said()).toContain("The plan didn't load");
  });

  it("has no invoices row while dues is beta-off", async () => {
    await draw("invoices");
    expect(said()).not.toContain("Member invoices");
    expect(said()).toContain("Plan changes are made on the web dashboard.");
  });

  it("opens the member invoices while dues is on, to read", async () => {
    state.betaOff = [];
    state.invoices = [FALL];
    await draw();
    expect(said()).toContain("1 open");
    const row = pressables().find((node) =>
      String(node.props.accessibilityLabel).startsWith("Member invoices"),
    );
    await act(async () => row!.props.onPress());
    expect(router.push).toHaveBeenCalled();
    act(() => tree?.unmount());
    await draw("invoices");
    const text = said();
    expect(text).toContain("Fall dues");
    expect(text).toContain("$150.00");
    expect(text).toContain("Sam Rivera");
    expect(text).toContain("1 open · 1 overdue · 0 paid");
  });

  it("gives an officer each invoice's moves in its menu, and asks before voiding", async () => {
    state.betaOff = [];
    state.transition.mockResolvedValue({});
    state.invoices = [
      FALL,
      { ...FALL, id: "i2", title: "Formal", status: "DRAFT" },
      { ...FALL, id: "i3", title: "Spring dues", status: "PAID" },
    ];
    await draw("invoices");
    expect(actionLabels("Fall dues")).toEqual(["Mark paid", "Void"]);
    expect(actionLabels("Formal")).toEqual(["Send"]);
    expect(menuRow("Spring dues")).toBeUndefined();
    // The menu has its visible way in, not only the long press.
    expect(controlNames()).toContain("More for Fall dues");
    await runAction("Formal", "Send");
    expect(state.transition).toHaveBeenCalledWith({
      id: "i2",
      body: { status: "OPEN" },
    });
    await runAction("Fall dues", "Void");
    expect(said()).toContain("Void Fall dues?");
    expect(state.transition).toHaveBeenCalledTimes(1);
    const confirm = pressables().filter(
      (node) => node.props.accessibilityLabel === "Void",
    );
    await act(async () => confirm[confirm.length - 1]!.props.onPress());
    expect(state.transition).toHaveBeenLastCalledWith({
      id: "i1",
      body: { status: "VOID" },
    });
  });

  it("holds the moves while the subscription can't take a paid write", async () => {
    state.betaOff = [];
    state.offline = true;
    state.transition.mockResolvedValue({});
    state.invoices = [
      FALL,
      { ...FALL, id: "i2", title: "Formal", status: "DRAFT" },
    ];
    await draw("invoices");
    // The ⋯ is still there, but nothing in it can be done: a held entry
    // isn't offered to a screen reader or a long press.
    expect(controlNames()).toContain("More for Formal");
    expect(actionLabels("Formal")).toEqual([]);
    expect(actionLabels("Fall dues")).toEqual([]);
    expect(state.transition).not.toHaveBeenCalled();
  });

  it("offers a billing:view reader no moves", async () => {
    state.betaOff = [];
    state.permissions = ["billing:view"];
    state.invoices = [FALL];
    await draw("invoices");
    expect(menuRow("Fall dues")).toBeUndefined();
    expect(controlNames()).not.toContain("More for Fall dues");
  });

  it("says when the invoices failed or there are none", async () => {
    state.betaOff = [];
    state.invoicesError = true;
    await draw("invoices");
    expect(said()).toContain("Couldn't load invoices");
    act(() => tree?.unmount());
    state.invoicesError = false;
    state.invoices = [];
    await draw("invoices");
    expect(said()).toContain("No invoices yet.");
  });
});
