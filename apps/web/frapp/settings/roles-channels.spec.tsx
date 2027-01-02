import { render as draw, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { state, toast, hooks, fixtures } = await vi.hoisted(async () => {
  const fixtures = await import("@repo/hooks/roles-page-fixtures");
  const state = fixtures.rolesSpecState(() => vi.fn());
  const hooks = fixtures.rolesHookMocks(state, () => vi.fn());
  return { state, toast: vi.fn(), hooks, fixtures };
});

const presidency = vi.hoisted(() => ({ line: null as string | null }));
const setRoles = vi.hoisted(() => vi.fn());
// Each write reads the channel again first (`useRoleChannels`).
const get = vi.hoisted(() => vi.fn());
const channelApi = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  update: vi.fn(),
}));
// The section reads and writes channels through these, at their own path.
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChannels: () => ({ data: channelApi.rows }),
  useUpdateChannel: () => ({
    mutateAsync: channelApi.update,
    isPending: false,
  }),
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
// The claim's own rules are `@repo/hooks/presidency-claim.spec.tsx`'s.
vi.mock("@repo/hooks/presidency-claim", () => ({
  usePresidencyClaim: () => ({
    needsPresident: presidency.line !== null,
    eligible: false,
    line: presidency.line,
    pending: false,
    claim: vi.fn(),
  }),
}));
const push = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => "/settings/chapter/roles",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useIsPermissionHidden: () => () => false,
  useChapterRoleColors: () => [],
  useViewerDisplayName: () => "Alex Rivera",
}));
// The role's email is `roles-page.spec.tsx`'s.
vi.mock("@repo/hooks/use-role-emails", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRoleEmail: () => ({
    coming: false,
    failed: null,
    offered: false,
    email: null,
    refused: false,
  }),
}));
// A holder's Remove (#7898 row 1) writes through this, at its own path.
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useUpdateMemberRoles: () => ({ mutateAsync: setRoles, isPending: false }),
}));

// The shared roles hooks (`@repo/hooks/use-role-view` and the rest) import
// these modules directly, so mocking the barrel doesn't reach them.
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...hooks["use-roles"],
}));
vi.mock("@repo/hooks/use-role-tiers", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...hooks["use-role-tiers"],
}));
vi.mock("@repo/hooks/use-groups", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...hooks["use-groups"],
}));
vi.mock("@repo/hooks/roles-page", async (importOriginal) =>
  fixtures.rolesPageMock(
    state,
    () => vi.fn(),
    await importOriginal(),
    (
      await vi.importActual<typeof import("@repo/hooks/use-roles-data")>(
        "@repo/hooks/use-roles-data",
      )
    ).useRolesDataFrom,
  ),
);

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FrappClientProvider } from "@repo/hooks";
import type { ReactNode } from "react";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { useRolePreviewStore } from "@/lib/stores/role-preview-store";
import { RolesPage } from "./roles-page";

const context = () => ({ permissions: state.permissions });
const render = (ui: ReactNode) =>
  draw(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={new QueryClient()}>
        <FrappClientProvider client={{ GET: get } as never} chapterId="c1">
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    ),
  });

const channel = (
  id: string,
  name: string,
  who_can_see: string[] | null,
  extra: Record<string, unknown> = {},
) => ({
  id,
  name,
  type: who_can_see ? "ROLE_GATED" : "PUBLIC",
  who_can_see,
  ...extra,
});

/** A role's Channels (#5764): who can see, picked from the role. */
describe("a role's Channels", () => {
  beforeEach(() => {
    presidency.line = null;
    fixtures.seedRolesSpec(state, { groups: [] });
    useRolePreviewStore.setState({ preview: null });
    useChapterStore.setState({ activeChapterId: "c1" });
    for (const fn of [
      ...fixtures.rolesSpecMutations(state),
      state.refetch,
      toast,
    ]) {
      fn.mockReset();
      fn.mockResolvedValue({});
    }
    channelApi.rows = [
      channel("c-general", "general", null),
      channel("c-recruit", "recruitment", ["role:r-rec", "tier:t-exec"]),
      channel("c-rush", "rush-week", ["role:r-rec"]),
      channel("c-exec", "exec", ["tier:t-exec"]),
      channel("c-side", "side-project", null, { type: "PRIVATE" }),
    ];
    channelApi.update.mockReset().mockResolvedValue({});
    get.mockReset();
  });

  const section = () =>
    screen.getByRole("heading", { name: "Channels" }).closest("section")!;

  it("sits under Included in (#8816)", () => {
    render(<RolesPage context={context()} view="role" item="r-rec" />);
    const headings = screen
      .getAllByRole("heading")
      .map((heading) => heading.textContent);
    expect(headings).toContain("Included in");
    expect(headings[headings.indexOf("Included in") + 1]).toBe("Channels");
  });

  it("lists the channels the role sees, with Remove, and Add for restricted ones", async () => {
    render(<RolesPage context={context()} view="role" item="r-rec" />);
    const channels = within(section());
    expect(channels.getByText("recruitment")).toBeInTheDocument();
    expect(channels.getByText("rush-week")).toBeInTheDocument();
    expect(channels.queryByText("general")).toBeNull();
    // The only entry on rush-week's list: a lock, never Remove.
    expect(
      channels.queryByRole("button", {
        name: "Remove Recruitment Chair from #rush-week",
      }),
    ).toBeNull();
    expect(
      channels.getByRole("button", { name: "Only role listed" }),
    ).toBeInTheDocument();

    await userEvent.click(
      channels.getByRole("button", {
        name: /Add a channel Recruitment Chair can see/,
      }),
    );
    const list = screen.getByRole("listbox");
    expect(within(list).getByText("exec")).toBeInTheDocument();
    // Open to everyone or private: never offered.
    expect(within(list).queryByText("general")).toBeNull();
    expect(within(list).queryByText("side-project")).toBeNull();

    get.mockResolvedValue({
      data: { who_can_see: ["tier:t-exec"] },
      error: undefined,
    });
    await userEvent.click(within(list).getByText("exec"));
    expect(get).toHaveBeenCalledWith("/v1/channels/{id}", {
      params: { path: { id: "c-exec" } },
    });
    expect(channelApi.update).toHaveBeenCalledWith({
      id: "c-exec",
      body: { who_can_see: ["tier:t-exec", "role:r-rec"] },
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Recruitment Chair can see #exec",
      }),
    );
  });

  it("takes the role off a channel's list from a fresh read", async () => {
    get.mockResolvedValue({
      data: { who_can_see: ["role:r-rec", "tier:t-exec", "group:g-fall"] },
      error: undefined,
    });
    render(<RolesPage context={context()} view="role" item="r-rec" />);
    await userEvent.click(
      within(section()).getByRole("button", {
        name: "Remove Recruitment Chair from #recruitment",
      }),
    );
    expect(channelApi.update).toHaveBeenCalledWith({
      id: "c-recruit",
      body: { who_can_see: ["tier:t-exec", "group:g-fall"] },
    });
  });

  it("without channels:manage, the channels are facts under View only", () => {
    state.permissions = ["members:view", "roles:manage"];
    render(<RolesPage context={context()} view="role" item="r-rec" />);
    const channels = within(section());
    expect(channels.getByText("recruitment")).toBeInTheDocument();
    expect(
      channels.getByRole("button", { name: /^View only\./ }),
    ).toBeInTheDocument();
    expect(channels.queryByRole("button", { name: /^Remove / })).toBeNull();
    expect(
      channels.queryByRole("button", { name: /Add a channel/ }),
    ).toBeNull();
  });

  it("lists the channels a role sees through its tier as facts", () => {
    render(<RolesPage context={context()} view="role" item="r-vp" />);
    const channels = within(section());
    expect(channels.getByText("exec")).toBeInTheDocument();
    expect(channels.getAllByText("Through its tier").length).toBeGreaterThan(0);
    expect(
      channels.queryByRole("button", { name: /Remove Vice President/ }),
    ).toBeNull();
  });
});
