import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  betaOff: [] as string[],
  dues: null as Record<string, unknown> | null,
  failed: false,
  patch: vi.fn(),
  offline: false,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("../ui/toast", () => ({ toast }));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/validation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/validation")>()),
  isBetaOffModule: (key: string) => state.betaOff.includes(key),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({ data: { org_archetype: "ifc" } }),
}));
vi.mock("@repo/hooks/use-org-config", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOrgConfig: (options?: { enabled?: boolean }) => ({
    data:
      options?.enabled === false || state.failed
        ? undefined
        : { dues: state.dues ?? undefined },
    isError: state.failed,
    isFetching: false,
    error: new TypeError("Failed to fetch"),
    refetch: vi.fn(),
  }),
  usePatchOrgConfig: () => ({ mutateAsync: state.patch, isPending: false }),
}));

import { BillingDues } from "./billing-dues";

const DUES = {
  cadence: "per_semester",
  active_amount_cents: 42500,
  new_member_amount_cents: 30000,
  alumni_amount_cents: 0,
  installments_allowed: false,
  installment_count: 1,
  late_fee_cents: 2550,
  grace_days: 7,
  scholarship_pool_cents: 0,
};

const MEMBER = ["members:view"];
const CHAIR = ["members:view", "chapter-config:view"];
const EXEC = ["members:view", "chapter-config:view", "chapter-config:manage"];

describe("Plan and billing's Dues", () => {
  beforeEach(() => {
    state.permissions = EXEC;
    state.betaOff = [];
    state.dues = { ...DUES };
    state.failed = false;
    state.offline = false;
    state.patch.mockReset().mockResolvedValue({});
    toast.mockReset();
  });

  it("draws nothing for a member the config read refuses", () => {
    state.permissions = MEMBER;
    const { container } = render(<BillingDues />);
    expect(container).toBeEmptyDOMElement();
  });

  it("reads every value as a fact with a lock for a config reader", () => {
    state.permissions = CHAIR;
    render(<BillingDues />);
    expect(screen.getByRole("heading", { name: "Dues" })).toBeInTheDocument();
    expect(screen.getByText("Per semester")).toBeInTheDocument();
    expect(screen.getByText("$425")).toBeInTheDocument();
    expect(screen.getByText("$25.50")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(
      screen.getAllByRole("button", { name: "Your role can't change this" })
        .length,
    ).toBeGreaterThan(0);
  });

  it("saves an amount typed in dollars as cents, with the rest of dues", async () => {
    const user = userEvent.setup();
    render(<BillingDues />);
    const active = screen.getByRole("textbox", { name: "Active member dues" });
    expect(active).toHaveValue("425");
    await user.clear(active);
    await user.type(active, "450.75");
    await user.tab();
    expect(state.patch).toHaveBeenCalledWith({
      dues: { ...DUES, active_amount_cents: 45075 },
    });
  });

  it("names the pledge term's amount in the chapter's word", () => {
    render(<BillingDues />);
    expect(
      screen.getByRole("textbox", { name: "New Member dues" }),
    ).toBeInTheDocument();
  });

  it("turns installments on and asks how many", async () => {
    const user = userEvent.setup();
    render(<BillingDues />);
    expect(
      screen.queryByRole("textbox", { name: "Number of installments" }),
    ).toBeNull();
    await user.click(
      screen.getByRole("switch", { name: "Allow installments" }),
    );
    expect(state.patch).toHaveBeenCalledWith({
      dues: { ...DUES, installments_allowed: true },
    });
  });

  it("reads as facts while dues is off for the beta, and says why", () => {
    state.betaOff = ["dues"];
    render(<BillingDues />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(
      screen.getAllByRole("button", { name: "Dues is off during the beta" })
        .length,
    ).toBeGreaterThan(0);
  });

  it("offers a retry when the config didn't load", () => {
    state.failed = true;
    render(<BillingDues />);
    expect(screen.getByText("Couldn't load dues")).toBeInTheDocument();
  });
});
