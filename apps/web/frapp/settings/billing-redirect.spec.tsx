import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  search: "",
  replace: vi.fn(),
  permissions: {
    isPending: false,
    isError: false,
    data: undefined as { permissions: string[] } | undefined,
  },
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.search),
  useRouter: () => ({ replace: state.replace }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMyPermissions: () => state.permissions,
}));

import { BillingRedirect, billingRedirectTarget } from "./billing-redirect";

describe("where /billing sends a viewer in the new Frapp (#7918)", () => {
  it("sends billing:view to Plan and billing, carrying a Stripe return", () => {
    expect(billingRedirectTarget(["billing:view"], false, null)).toBe(
      "/settings/chapter/billing",
    );
    expect(billingRedirectTarget(["billing:view"], false, "success")).toBe(
      "/settings/chapter/billing?checkout=success",
    );
  });

  it("sends a member without billing:view to chat, as today's does", () => {
    expect(billingRedirectTarget(["members:view"], false, "success")).toBe(
      "/chat",
    );
    expect(billingRedirectTarget(undefined, false, null)).toBe("/chat");
  });

  it("fails open to Plan and billing when permissions didn't load", () => {
    expect(billingRedirectTarget(undefined, true, null)).toBe(
      "/settings/chapter/billing",
    );
  });
});

describe("BillingRedirect", () => {
  beforeEach(() => {
    state.search = "";
    state.replace.mockReset();
    state.permissions = { isPending: false, isError: false, data: undefined };
  });

  it("waits for permissions before it sends anyone anywhere", () => {
    state.search = "checkout=success";
    state.permissions = { isPending: true, isError: false, data: undefined };
    const { getByRole } = render(<BillingRedirect />);
    expect(state.replace).not.toHaveBeenCalled();
    expect(
      getByRole("status", { name: "Loading Plan and billing" }),
    ).toBeInTheDocument();
  });

  it("sends a treasurer back from Stripe to the activation wait", () => {
    state.search = "checkout=success";
    state.permissions = {
      isPending: false,
      isError: false,
      data: { permissions: ["billing:view"] },
    };
    render(<BillingRedirect />);
    expect(state.replace).toHaveBeenCalledWith(
      "/settings/chapter/billing?checkout=success",
    );
  });
});
