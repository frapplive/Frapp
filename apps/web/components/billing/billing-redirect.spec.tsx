import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: undefined as string[] | undefined,
  pending: false,
  failed: false,
  search: "",
  replace: vi.fn(),
}));

// The beta list emptied: a member without `billing:view` goes to chat
// whether or not dues is beta-off, since My invoices is gone (#7928).
vi.mock("@repo/validation/beta-off-modules", () => ({
  BETA_OFF_MODULES: [],
  isBetaOffModule: () => false,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: state.replace }),
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock("@repo/hooks", () => ({
  useMyPermissions: () => ({
    data: state.permissions ? { permissions: state.permissions } : undefined,
    isPending: state.pending,
    isError: state.failed,
  }),
}));
vi.mock("@/components/settings/settings-skeleton", () => ({
  SettingsBodySkeleton: () => null,
}));

import { BillingRedirect } from "./billing-redirect";

/** Where `/billing` sends each viewer (#3827), since #7928 with no My invoices. */
describe("BillingRedirect", () => {
  beforeEach(() => {
    state.permissions = undefined;
    state.pending = false;
    state.failed = false;
    state.search = "";
    state.replace.mockReset();
  });

  it("sends a billing:view holder to Plan and billing, carrying checkout", () => {
    state.permissions = ["billing:view"];
    state.search = "checkout=success";
    render(<BillingRedirect />);
    expect(state.replace).toHaveBeenCalledWith(
      "/settings?tab=billing&checkout=success",
    );
  });

  it("sends a member without billing:view to chat, never to My invoices", () => {
    state.permissions = ["members:view"];
    render(<BillingRedirect />);
    expect(state.replace).toHaveBeenCalledWith("/chat");
  });

  it("opens Plan and billing when the permissions failed to load", () => {
    state.failed = true;
    render(<BillingRedirect />);
    expect(state.replace).toHaveBeenCalledWith("/settings?tab=billing");
  });

  it("waits while the permissions load", () => {
    state.pending = true;
    render(<BillingRedirect />);
    expect(state.replace).not.toHaveBeenCalled();
  });
});
