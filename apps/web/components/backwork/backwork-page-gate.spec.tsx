import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * `/backwork` for a role with neither `backwork:upload` nor `backwork:admin`
 * (#4225). The library spec beside this one stubs `Can` out to test the page
 * body; here the real gate runs over a mocked permission read, and the body's
 * reads are spies that must never be called.
 */

const perms = vi.hoisted(() => ({
  value: {} as Record<string, unknown>,
  refetch: vi.fn(),
}));
const reads = vi.hoisted(() => ({ resources: vi.fn() }));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMyPermissions: () => ({ refetch: perms.refetch, ...perms.value }),
  useBackworkResources: (...args: unknown[]) => {
    reads.resources(...args);
    throw new Error("the library read mounted for a viewer the gate holds");
  },
}));
vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: (
    selector: (s: { activeChapterId: string | null }) => unknown,
  ) => selector({ activeChapterId: "chapter-1" }),
}));
const network = vi.hoisted(() => ({ isOffline: false }));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => network,
}));
vi.mock("@/components/backwork/backwork-skeleton", () => ({
  BackworkRowsSkeleton: () => <p data-testid="backwork-skeleton" />,
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/backwork",
}));

import { BackworkPage } from "@/components/backwork/backwork-page";

afterEach(() => {
  perms.refetch.mockClear();
  reads.resources.mockClear();
  network.isOffline = false;
});

describe("BackworkPage for a role that can't browse backwork (#4225)", () => {
  it("says the role can't see the library, and who to ask, with no Retry", () => {
    perms.value = {
      data: { permissions: ["members:view"] },
      isPending: false,
      isError: false,
      fetchStatus: "idle",
    };
    render(<BackworkPage />);
    expect(
      screen.getByText(
        "Your role can't see the backwork library. Ask your chapter president for access.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/couldn't load backwork/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
    expect(reads.resources).not.toHaveBeenCalled();
  });

  it("draws the rows' skeleton while the permission read is in flight", () => {
    perms.value = {
      data: undefined,
      isPending: true,
      isError: false,
      fetchStatus: "fetching",
    };
    render(<BackworkPage />);
    expect(screen.getByTestId("backwork-skeleton")).toBeInTheDocument();
    expect(screen.queryByText(/your role can't/i)).toBeNull();
    expect(reads.resources).not.toHaveBeenCalled();
  });

  it("shows an error with Retry, not the denied line, when the read failed", async () => {
    const user = userEvent.setup();
    perms.value = {
      data: undefined,
      isPending: false,
      isError: true,
      fetchStatus: "idle",
    };
    render(<BackworkPage />);
    expect(screen.getByText("Couldn't check your access")).toBeInTheDocument();
    expect(screen.queryByText(/your role can't/i)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(perms.refetch).toHaveBeenCalled();
    expect(reads.resources).not.toHaveBeenCalled();
  });

  it("shows the offline state when the read can't run offline", () => {
    network.isOffline = true;
    perms.value = {
      data: undefined,
      isPending: true,
      isError: false,
      fetchStatus: "paused",
    };
    render(<BackworkPage />);
    expect(
      screen.getByText("Reconnect to check whether you can browse backwork."),
    ).toBeInTheDocument();
    expect(reads.resources).not.toHaveBeenCalled();
  });
});
