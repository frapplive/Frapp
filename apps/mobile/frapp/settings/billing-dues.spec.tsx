import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  betaOff: [] as string[],
  dues: null as Record<string, unknown> | null,
  patch: vi.fn(),
  offline: false,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/ui/toast", () => ({ toast }));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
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
      options?.enabled === false
        ? undefined
        : { dues: state.dues ?? undefined },
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  usePatchOrgConfig: () => ({ mutateAsync: state.patch, isPending: false }),
}));

import { BillingDues } from "@/frapp/settings/billing-dues";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const DUES = {
  cadence: "monthly",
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
const EXEC = [...CHAIR, "chapter-config:manage"];

/** Plan and billing › Dues on the phone, web's `billing-dues.tsx`. */
describe("the phone's Plan and billing › Dues", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = EXEC;
    state.betaOff = [];
    state.dues = { ...DUES };
    state.offline = false;
    state.patch.mockResolvedValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <BillingDues />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const field = (label: string) =>
    tree!.root.find(
      (node) =>
        typeof node.props.onChangeText === "function" &&
        node.props.accessibilityLabel === label,
    );
  const fields = () =>
    tree!.root.findAll((node) => typeof node.props.onChangeText === "function");
  const locks = (why: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.includes(why),
    );

  it("draws nothing for a member the config read refuses", async () => {
    state.permissions = MEMBER;
    await draw();
    expect(screenText(tree!)).toBe("");
  });

  it("reads every value as a fact with a lock for a config reader", async () => {
    state.permissions = CHAIR;
    await draw();
    const said = screenText(tree!);
    expect(said).toContain("Dues");
    expect(said).toContain("Monthly");
    expect(said).toContain("$425");
    expect(said).toContain("$25.50");
    expect(fields()).toHaveLength(0);
    expect(locks("Your role can't change this").length).toBeGreaterThan(0);
  });

  it("saves an amount typed in dollars as cents, with the rest of dues", async () => {
    await draw();
    expect(field("Active member dues").props.value).toBe("425");
    await act(async () =>
      field("Active member dues").props.onChangeText("450.75"),
    );
    await act(async () => field("Active member dues").props.onBlur());
    expect(state.patch).toHaveBeenCalledWith({
      dues: { ...DUES, active_amount_cents: 45075 },
    });
  });

  it("turns installments on", async () => {
    await draw();
    const toggle = tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === "Allow installments" &&
        typeof node.props.onValueChange === "function",
    );
    await act(async () => toggle.props.onValueChange(true));
    expect(state.patch).toHaveBeenCalledWith({
      dues: { ...DUES, installments_allowed: true },
    });
  });

  it("reads as facts while dues is off for the beta, and says why", async () => {
    state.betaOff = ["dues"];
    await draw();
    expect(fields()).toHaveLength(0);
    expect(locks("Dues is off during the beta").length).toBeGreaterThan(0);
  });
});
