import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FreeMonths } from "@repo/hooks/free-months";
import type { PlanTerms } from "@repo/hooks/plan-billing-settings";

const state = vi.hoisted(() => ({
  status: "active" as string | undefined,
  chatOnly: false,
  chapterPending: false,
  chapterError: false,
  billing: {
    data: { stripe_customer_id: "cus_1", subscription_id: "sub_1" } as
      | ({
          stripe_customer_id?: string | null;
          contact?: { name: string; role: string } | null;
        } & PlanTerms)
      | undefined,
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
  offline: false,
  refetch: vi.fn(),
  checkout: vi.fn(),
  portal: vi.fn(),
  free: {
    data: { link: null, brought: [], credits: [] } as FreeMonths | undefined,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  },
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
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks/use-chapters", () => ({
  useCurrentChapter: () =>
    state.counted({
      data:
        state.chapterPending || state.chapterError
          ? undefined
          : {
              subscription_status: state.status,
              chat_only: state.chatOnly,
              chat_only_since: state.chatOnly ? "2020-10-31" : null,
            },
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
  useSetBillingInterval: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/free-months", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/free-months")>()),
  useFreeMonths: () => state.free,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({
    data: { permissions: state.permissions },
    isSuccess: true,
  }),
  useCurrentUser: () => ({ data: { id: "u1", email: "a@example.test" } }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMyPermissions: () => ({
    data: { permissions: state.permissions },
    isSuccess: true,
  }),
  useChapterAccent: () => null,
}));

import { Share } from "react-native";
import { BillingScreen } from "@/frapp/settings/billing-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** Words no control on the phone's billing screens may carry. */
const PURCHASE = /checkout|pay|upgrade|portal|stripe|subscribe|restart/i;

/**
 * Plan and billing on the phone (3F10, #7452): no payment of any kind. It
 * has no member invoices: dues's front end was taken out (#7928).
 */
describe("the phone's Plan and billing", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.status = "active";
    state.free.data = { link: null, brought: [], credits: [] };
    state.chatOnly = false;
    state.chapterPending = false;
    state.chapterError = false;
    state.billing = {
      data: { stripe_customer_id: "cus_1", subscription_id: "sub_1" },
      isPending: false,
      isSuccess: true,
      isError: false,
    };
    state.permissions = ["billing:view", "billing:manage"];
    state.reads = 0;
    state.offline = false;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <BillingScreen />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const said = () => screenText(tree!);
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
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
  });

  it("shows the plan and its status, and that plan changes are on the web", async () => {
    await draw();
    const text = said();
    expect(text).toContain("Frapp");
    // The phone names no plan: Apple was told so in review.
    expect(text).not.toContain("Pro");
    expect(text).toContain("Active");
    expect(text).toContain("Plan changes are made on the web dashboard.");
    // A footnote, not a row that looks pressable and opens nothing (#7900).
    expect(text).not.toContain("Manage on the web");
    expect(state.reads).toBeGreaterThan(0);
  });

  it("shares the link that brings a chapter in, and names no price", async () => {
    const share = vi.spyOn(Share, "share").mockResolvedValue({
      action: "sharedAction",
    });
    state.free.data = {
      link: "https://app.example.test/from/alpha",
      brought: [{ chapter_id: "c2", name: "Beta", up_and_running: true }],
      credits: [
        {
          id: "k1",
          reason: "brought",
          other_chapter_id: "c2",
          chapter: "Beta",
          months: 2,
          active_through: "2099-10-31",
        },
      ],
    };
    await draw();
    expect(said()).toContain("You both get 2 free months");
    expect(said()).toContain("+2 months · Active through October 31, 2099");
    expect(said()).not.toContain("$");
    const button = pressables().find(
      (node) => node.props.accessibilityLabel === "Share link",
    )!;
    await act(async () => button.props.onPress());
    expect(share).toHaveBeenCalledTimes(1);
  });

  it("shows a founding chapter its number and last free day, and no price", async () => {
    state.billing = {
      ...state.billing,
      data: {
        stripe_customer_id: null,
        subscription_id: null,
        billing_start: "founding",
        founding_number: 7,
        active_through: "2099-08-31",
        first_charge_pending: true,
        next_charge_on: "2099-09-01",
      },
    };
    await draw();
    expect(said()).toContain("Founding chapter, 7 of 25");
    expect(said()).toContain("Free until August 31, 2099");
    expect(said()).not.toContain("$");
  });

  it("shows a paying chapter when it renews, with no plan name or price", async () => {
    state.billing = {
      ...state.billing,
      data: {
        stripe_customer_id: "cus_1",
        subscription_id: "sub_1",
        billing_interval: "month",
        card_on_file: true,
        next_charge_on: "2099-11-01",
      },
    };
    await draw();
    expect(said()).toContain("Renews November 1, 2099");
    expect(said()).not.toMatch(/\$|Pro|month/);
  });

  it("has no pay, upgrade, checkout or portal control, for any status", async () => {
    for (const status of ["active", "past_due", "canceled", "incomplete"]) {
      state.status = status;
      await draw();
      for (const name of controlNames()) expect(name).not.toMatch(PURCHASE);
      expect(said()).not.toMatch(
        /Manage in Stripe|Complete checkout|Fix card|Bring it back/,
      );
      act(() => tree?.unmount());
      tree = undefined;
    }
    expect(state.checkout).not.toHaveBeenCalled();
    expect(state.portal).not.toHaveBeenCalled();
  });

  it("says when a chapter on its summer off is back, with no price", async () => {
    state.status = "active";
    state.chatOnly = true;
    state.billing = {
      ...state.billing,
      data: {
        summer_off: { state: "on", from: "2099-06-01", back_on: "2099-08-01" },
      },
    };
    await draw();
    expect(said()).toContain("Summer off");
    expect(said()).toContain("Back August 1, 2099");
    expect(said()).not.toMatch(/\$/);
  });

  it("says a chat only chapter is, since when, and who to ask", async () => {
    state.status = "canceled";
    state.chatOnly = true;
    state.billing = {
      ...state.billing,
      data: { contact: { name: "Dana Whitlow", role: "Treasurer" } },
    };
    await draw();
    expect(said()).toContain("Chat only since October 31, 2020");
    expect(said()).toContain("Dana Whitlow · Treasurer");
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

  it("has no member invoices row", async () => {
    await draw();
    expect(said()).not.toContain("Member invoices");
    expect(said()).toContain("Plan changes are made on the web dashboard.");
  });
});
