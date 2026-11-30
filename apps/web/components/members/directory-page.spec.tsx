import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The Directory's Actives / Alumni views (#5577): plain words beside the
 * title, with no List | Grid. The lists themselves have their own specs; here
 * they only say which one is mounted.
 */

vi.mock("next/navigation", async () => ({
  useSearchParams: (await import("@/tests/address-search-params"))
    .useAddressSearchParams,
}));
const tenant = vi.hoisted(() => ({ council: false }));
vi.mock("@/lib/hooks/use-tenant-kind", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-tenant-kind")>()),
  useTenantKind: () => (tenant.council ? "council" : "chapter"),
  useIsCouncil: () => tenant.council,
  useTenantIdentity: () => ({
    kind: tenant.council ? "council" : "chapter",
    councilType: null,
  }),
}));

vi.mock("@/components/members/members-directory", () => ({
  MembersDirectory: () => <p data-testid="actives-list" />,
}));
vi.mock("@/components/alumni/alumni-directory", () => ({
  AlumniDirectory: () => <p data-testid="alumni-list" />,
}));

import { DirectoryPage } from "@/components/members/directory-page";

afterEach(() => {
  tenant.council = false;
  window.history.replaceState(null, "", "/members");
});

describe("DirectoryPage's views in the address (#6046)", () => {
  it("pushes Alumni, and Back returns to Actives", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/members");
    render(<DirectoryPage />);
    const push = vi.spyOn(window.history, "pushState");
    await user.click(screen.getByRole("tab", { name: "Alumni" }));
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe("?tab=alumni");
    expect(await screen.findByTestId("alumni-list")).toBeInTheDocument();
    expect(screen.queryByTestId("actives-list")).not.toBeInTheDocument();
    push.mockRestore();
    act(() => window.history.back());
    expect(await screen.findByTestId("actives-list")).toBeInTheDocument();
  });
});

describe("DirectoryPage's header (#5577)", () => {
  it("draws Actives and Alumni as views, and no List | Grid", async () => {
    render(<DirectoryPage />);
    await screen.findByRole("tablist", { name: "Which members" });
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "ActivesActives",
      "AlumniAlumni",
    ]);
    expect(screen.getByRole("tab", { name: "Actives" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.queryByText("Grid")).not.toBeInTheDocument();
  });

  it("gives a council one list and no views (#5933)", async () => {
    tenant.council = true;
    render(<DirectoryPage />);
    expect(await screen.findByTestId("actives-list")).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  });
});
