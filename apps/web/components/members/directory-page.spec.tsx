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

// The real `Can` gate over a mocked permission read, so the screen's own
// fallbacks are what renders (#4225).
const perms = vi.hoisted(() => ({
  value: {
    data: { permissions: ["members:view"] },
    isPending: false,
    isError: false,
    fetchStatus: "idle",
  } as Record<string, unknown>,
  refetch: vi.fn(),
}));
vi.mock("@repo/hooks", () => ({
  useMyPermissions: () => ({ refetch: perms.refetch, ...perms.value }),
}));
const chapter = vi.hoisted(() => ({ id: "chapter-1" as string | null }));
vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: (
    selector: (s: { activeChapterId: string | null }) => unknown,
  ) => selector({ activeChapterId: chapter.id }),
}));
const network = vi.hoisted(() => ({ isOffline: false }));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => network,
}));
vi.mock("@/components/members/directory-skeleton", () => ({
  DirectoryBodySkeleton: () => <p data-testid="directory-skeleton" />,
}));

vi.mock("@/components/members/members-directory", () => ({
  MembersDirectory: () => <p data-testid="actives-list" />,
}));
vi.mock("@/components/alumni/alumni-directory", () => ({
  AlumniDirectory: () => <p data-testid="alumni-list" />,
}));

import { DirectoryPage } from "@/components/members/directory-page";

const GRANTED = {
  data: { permissions: ["members:view"] },
  isPending: false,
  isError: false,
  fetchStatus: "idle",
};

afterEach(() => {
  perms.value = GRANTED;
  chapter.id = "chapter-1";
  perms.refetch.mockClear();
  network.isOffline = false;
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

describe("DirectoryPage for a role without members:view (#4225)", () => {
  function expectNoLists() {
    // The lists are where the reads live; unmounted, none fires.
    expect(screen.queryByTestId("actives-list")).toBeNull();
    expect(screen.queryByTestId("alumni-list")).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
  }

  it("says the role can't see the directory, and who to ask, with no Retry", () => {
    perms.value = { ...GRANTED, data: { permissions: ["chat:view"] } };
    render(<DirectoryPage />);
    expect(
      screen.getByText(
        "Your role can't see the directory. Ask your chapter president for access.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
    expectNoLists();
  });

  it("draws the body skeleton while the permission read is in flight", () => {
    perms.value = {
      data: undefined,
      isPending: true,
      isError: false,
      fetchStatus: "fetching",
    };
    render(<DirectoryPage />);
    expect(screen.getByTestId("directory-skeleton")).toBeInTheDocument();
    expect(screen.queryByText(/your role can't/i)).toBeNull();
    expectNoLists();
  });

  it("shows an error with Retry, not the denied line, when the read failed", async () => {
    const user = userEvent.setup();
    perms.value = {
      data: undefined,
      isPending: false,
      isError: true,
      fetchStatus: "idle",
    };
    render(<DirectoryPage />);
    expect(screen.getByText("Couldn't check your access")).toBeInTheDocument();
    expect(screen.queryByText(/your role can't/i)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(perms.refetch).toHaveBeenCalled();
    expectNoLists();
  });

  it("draws the page, never the denied line, before a chapter is known", () => {
    // The server render, hydration and a member of several chapters with
    // none picked: nothing has been read, and the lists hold their reads
    // and draw their own no-chapter state.
    chapter.id = null;
    perms.value = {
      data: undefined,
      isPending: true,
      isError: false,
      fetchStatus: "idle",
    };
    render(<DirectoryPage />);
    expect(screen.queryByText(/your role can't/i)).toBeNull();
    expect(screen.getByTestId("actives-list")).toBeInTheDocument();
  });

  it("shows the offline state when the read can't run offline", () => {
    network.isOffline = true;
    perms.value = {
      data: undefined,
      isPending: true,
      isError: false,
      fetchStatus: "paused",
    };
    render(<DirectoryPage />);
    expect(
      screen.getByText("Reconnect to check whether you can see the directory."),
    ).toBeInTheDocument();
    expectNoLists();
  });
});
