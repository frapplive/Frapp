import {
  cleanup,
  fireEvent,
  render as draw,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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
// A holder's Remove reads the member again first (`useTakeRole`).
const byUser = vi.hoisted(() => vi.fn());
/** Every role's email (#6598), and what the card writes. */
const emails = vi.hoisted(() => ({
  read: { offered: false, emails: [] as Record<string, unknown>[] },
  /** Nobody has read them yet, and what reading them comes to. */
  reading: null as Promise<unknown> | null,
  post: vi.fn(),
  remove: vi.fn(),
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

vi.mock("next/navigation", async () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => "/settings/chapter/roles",
  useSearchParams: (await import("@/tests/address-search-params"))
    .useAddressSearchParams,
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useIsPermissionHidden: () => () => false,
  useChapterRoleColors: () => [],
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  useViewerDisplayName: () => "Alex Rivera",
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

import { goBack, goForward } from "@/tests/in-shell";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FrappClientProvider, type SettingsPageView } from "@repo/hooks";
import {
  PRESIDENCY_CLAIM_WORDS,
  pickRoleColor,
  EMPTY_PLACES,
  EVERYONE_ROLE_SYSTEM_KEY,
} from "@repo/validation";
import { act, useEffect, type ReactNode } from "react";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { useRolePreviewStore } from "@/lib/stores/role-preview-store";
import {
  setAddress,
  useAddressSearchParams,
} from "@/tests/address-search-params";
import { roleEmailKeys } from "@repo/hooks/use-role-emails";
import { followHistory } from "../shell/screen-history";
import { RolesPage } from "./roles-page";

const client = {
  GET: (path: string, options: { params?: unknown }) =>
    path === "/v1/roles/emails"
      ? (emails.reading ?? Promise.resolve({ data: emails.read }))
      : byUser(path, { params: options.params }),
  POST: emails.post,
  DELETE: emails.remove,
};
const context = () => ({ permissions: state.permissions });
const render = (ui: ReactNode) => {
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  if (!emails.reading) {
    cache.setQueryData(roleEmailKeys.list("c1"), emails.read);
  }
  return draw(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={cache}>
        <FrappClientProvider client={client as never} chapterId="c1">
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    ),
  });
};

/** The page as the Settings window draws it: whatever the address names. */
function PageAtAddress() {
  const params = useAddressSearchParams();
  useEffect(() => followHistory(), []);
  return (
    <RolesPage
      key={params.toString()}
      context={context()}
      view={(params.get("view") ?? undefined) as SettingsPageView | undefined}
      item={params.get("item") ?? undefined}
    />
  );
}

const renderAt = (query = "") => {
  setAddress(`/settings/chapter/roles${query}`);
  return render(<PageAtAddress />);
};

/** Settings › Chapter › Roles and permissions (3F5, #7447; R15Settings). */
describe("Roles and permissions", () => {
  beforeEach(() => {
    presidency.line = null;
    emails.read = { offered: false, emails: [] };
    emails.reading = null;
    emails.post.mockReset();
    emails.remove.mockReset().mockResolvedValue({});
    fixtures.seedRolesSpec(state, {
      over: { "r-vp": { permissions: ["events:create", "roles:manage"] } },
      extraRoles: [fixtures.roleFixture("r-alum", "Alumni", null, 0)],
      groups: [
        fixtures.roleGroupFixture("g-1", "class_year", "Class of 2027", true, [
          "u-alex",
          "u-casey",
        ]),
        fixtures.roleGroupFixture("g-2", "major", "Biology", false, [
          "u-jordan",
        ]),
      ],
    });
    push.mockReset();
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
  });

  it("draws a group per tier with its permissions, its roles and who holds them", () => {
    render(<RolesPage context={context()} />);
    expect(
      screen.getByRole("heading", { name: "Exec board" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Chairs" })).toBeInTheDocument();
    // What a tier can do is on its heading, and opens the tier.
    expect(
      screen.getAllByRole("button", { name: "2 permissions" }),
    ).toHaveLength(1);
    // One holder reads as their name; two as a count.
    expect(screen.getByText("Alex Rivera")).toBeInTheDocument();
    expect(
      screen
        .getByRole("button", { name: "Recruitment Chair" })
        .closest("[role=listitem]"),
    ).toHaveTextContent(/2$/);
    expect(
      screen.getAllByRole("textbox", { name: /^Add a role/ }).length,
    ).toBeGreaterThan(1);
    expect(
      screen.getByRole("textbox", { name: "Add a tier" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Groups" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Transfer presidency" }),
    ).toBeInTheDocument();
  });

  it("says nothing of the presidency while it is held", () => {
    render(<RolesPage context={context()} />);
    expect(
      screen.queryByRole("region", { name: PRESIDENCY_CLAIM_WORDS.title }),
    ).toBeNull();
  });

  it("opens on who can claim a vacant presidency, and keeps a failed read apart (#7517)", () => {
    presidency.line = PRESIDENCY_CLAIM_WORDS.nobody;
    const { unmount } = render(<RolesPage context={context()} />);
    const status = screen.getByRole("region", {
      name: PRESIDENCY_CLAIM_WORDS.title,
    });
    expect(status).toHaveTextContent(
      "No eligible officer role was found. Contact Frapp support to resolve this.",
    );
    // The claim is the shell's bar, never a button here.
    expect(
      within(status).queryByRole("button", { name: "Claim presidency" }),
    ).toBeNull();
    unmount();

    presidency.line = PRESIDENCY_CLAIM_WORDS.checkFailed;
    render(<RolesPage context={context()} />);
    expect(
      screen.getByRole("region", { name: PRESIDENCY_CLAIM_WORDS.title }),
    ).toHaveTextContent("Couldn't check who can claim it. Retry in a moment.");
  });

  it("folds a tier of more than six under N more, and opens it", async () => {
    state.roles = [
      ...state.roles,
      ...["Song Leader", "House Manager", "Historian"].map((name, index) =>
        fixtures.roleFixture(`r-more-${index}`, name, "t-chairs", 4 + index),
      ),
    ];
    render(<RolesPage context={context()} />);
    expect(screen.getByText("Song Leader")).toBeInTheDocument();
    expect(screen.queryByText("House Manager")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "2 more" }));
    expect(screen.getByText("House Manager")).toBeInTheDocument();
    expect(screen.getByText("Historian")).toBeInTheDocument();
  });

  it("draws loading in the list's shape", () => {
    state.rolesPending = true;
    render(<RolesPage context={context()} />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("says a failed read and offers Try again", async () => {
    state.rolesFailed = true;
    render(<RolesPage context={context()} />);
    expect(screen.getByText("Couldn't load roles")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(state.refetch).toHaveBeenCalled();
  });

  it("reads only, with nothing to add, for a viewer who can't manage roles", () => {
    state.permissions = ["members:view"];
    state.viewer = "u-casey";
    render(<RolesPage context={context()} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Transfer presidency" }),
    ).toBeNull();
  });

  describe("A role's menu, on a right click", () => {
    const menuOf = (name: string) =>
      fireEvent.contextMenu(screen.getByRole("button", { name }));

    it("offers Move to and Delete role, last behind a line", async () => {
      render(<RolesPage context={context()} />);
      menuOf("Stewardship Chair");
      const items = (await screen.findAllByRole("menuitem")).map(
        (item) => item.textContent,
      );
      expect(items).toEqual(["Move to", "Delete role"]);
      expect(screen.getByRole("separator")).toBeInTheDocument();
    });

    it("deletes a role only after asking", async () => {
      render(<RolesPage context={context()} />);
      menuOf("Stewardship Chair");
      await userEvent.click(
        await screen.findByRole("menuitem", { name: /Delete role/ }),
      );
      expect(state.deleteRole).not.toHaveBeenCalled();
      const dialog = await screen.findByRole("dialog");
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Delete role" }),
      );
      expect(state.deleteRole).toHaveBeenCalledWith("r-stew");
    });

    it("has none on the President's role, which moves only through Transfer presidency, nor for a member", () => {
      const { unmount } = render(<RolesPage context={context()} />);
      menuOf("President");
      expect(screen.queryByRole("menu")).toBeNull();
      unmount();
      state.permissions = ["members:view"];
      state.viewer = "u-casey";
      render(<RolesPage context={context()} />);
      menuOf("Stewardship Chair");
      expect(screen.queryByRole("menu")).toBeNull();
    });

    it("draws no ⋯ on a row: the role's own page has it", () => {
      render(<RolesPage context={context()} />);
      expect(screen.queryByRole("button", { name: /^More for / })).toBeNull();
    });
  });

  it("says so to a viewer who can't see roles", () => {
    state.permissions = [];
    render(<RolesPage context={context()} />);
    expect(screen.getByText("Your role can't see roles.")).toBeInTheDocument();
  });

  describe("Adding on a line", () => {
    const line = (name: string) => screen.getByRole("textbox", { name });

    it("types a role into its tier, and opens it", async () => {
      state.createRole.mockResolvedValue({ id: "r-stew" });
      renderAt();
      await userEvent.type(
        line("Add a role to Chairs"),
        " Song Leader {Enter}",
      );
      expect(state.createRole).toHaveBeenCalledWith({
        name: "Song Leader",
        permissions: [],
        tier_id: "t-chairs",
      });
      expect(
        await screen.findByRole("heading", { name: "Stewardship Chair" }),
      ).toBeInTheDocument();
      expect(window.location.search).toBe("?view=role&item=r-stew");
    });

    it("keeps what was typed when it can't be added, and says so", async () => {
      state.createRole.mockRejectedValue(new Error("nope"));
      render(<RolesPage context={context()} />);
      await userEvent.type(line("Add a role to Chairs"), "Song Leader{Enter}");
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: expect.stringMatching(/^Couldn't add the role\./),
        }),
      );
      expect(line("Add a role to Chairs")).toHaveValue("Song Leader");
    });

    it("sends nothing for a blank line", async () => {
      render(<RolesPage context={context()} />);
      await userEvent.type(line("Add a role to Chairs"), "  {Enter}");
      expect(state.createRole).not.toHaveBeenCalled();
    });

    it("makes one typed under Non-chapter business one members can pick", async () => {
      render(<RolesPage context={context()} />);
      await userEvent.type(
        line("Add a role to Non-chapter business"),
        "Intramural soccer{Enter}",
      );
      expect(state.createRole).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Intramural soccer",
          self_assignable: true,
        }),
      );
    });

    it("types a tier", async () => {
      render(<RolesPage context={context()} />);
      await userEvent.type(line("Add a tier"), "Committees{Enter}");
      expect(state.createTier).toHaveBeenCalledWith({
        name: "Committees",
        permissions: [],
      });
      expect(line("Add a tier")).toHaveValue("");
    });
  });

  describe("A tier, opened", () => {
    it("opens from its heading and from the address", async () => {
      renderAt();
      const chairs = screen
        .getByRole("heading", { name: "Chairs" })
        .closest<HTMLElement>(".ui-section-header-frame")!;
      await userEvent.click(
        within(chairs).getByRole("button", { name: "1 permission" }),
      );
      expect(
        screen.getByRole("heading", { name: "Chairs" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Roles in this tier")).toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: "Roles and permissions" }),
      );
      expect(
        await screen.findByRole("heading", { name: "Exec board" }),
      ).toBeInTheDocument();
    });

    it("switches a permission for the whole tier, and snaps back when it fails", async () => {
      state.updateTier.mockRejectedValue(new Error("nope"));
      render(<RolesPage context={context()} view="tier" item="t-chairs" />);
      const toggle = screen.getByRole("switch", {
        name: "Manage roles for Chairs",
      });
      expect(toggle).toHaveAttribute("aria-checked", "false");
      await userEvent.click(toggle);
      expect(state.updateTier).toHaveBeenCalledWith({
        id: "t-chairs",
        body: { permissions: ["events:create", "roles:manage"] },
      });
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: expect.stringMatching(/^Couldn't update Chairs\./),
        }),
      );
      // The toast is said first, and the switch goes back just after.
      await waitFor(() =>
        expect(
          screen.getByRole("switch", { name: "Manage roles for Chairs" }),
        ).toHaveAttribute("aria-checked", "false"),
      );
    });

    it("draws a switch the viewer's own role doesn't have as a fact with a lock, its word why", () => {
      state.permissions = ["members:view", "roles:manage", "events:create"];
      state.viewer = "u-jordan";
      render(<RolesPage context={context()} view="tier" item="t-chairs" />);
      // No greyed switch and no "Locked ·" line: its value, and a lock.
      expect(
        screen.queryByRole("switch", {
          name: "See chapter settings for Chairs",
        }),
      ).toBeNull();
      const locks = screen.getAllByRole("button", {
        name: "Not in your role",
      });
      expect(locks.length).toBeGreaterThan(0);
      for (const lock of locks) {
        expect(lock.parentElement).toHaveTextContent(/^(On|Off)$/);
      }
      expect(screen.queryByText(/Locked ·/)).toBeNull();
      expect(
        screen.getByRole("switch", { name: "Create events for Chairs" }),
      ).toBeEnabled();
    });

    it("holds every control offline", () => {
      state.offline = true;
      render(<RolesPage context={context()} view="tier" item="t-chairs" />);
      expect(
        screen.getByRole("switch", { name: "Create events for Chairs" }),
      ).toBeDisabled();
      expect(screen.getByRole("textbox")).toBeDisabled();
    });

    it("renames on leaving the field, and puts the name back when it fails", async () => {
      state.updateTier.mockRejectedValue(new Error("nope"));
      render(<RolesPage context={context()} view="tier" item="t-chairs" />);
      const field = screen.getByRole("textbox");
      await userEvent.clear(field);
      await userEvent.type(field, "Committee heads{Enter}");
      expect(state.updateTier).toHaveBeenCalledWith({
        id: "t-chairs",
        body: { name: "Committee heads" },
      });
      expect(await screen.findByDisplayValue("Chairs")).toBeInTheDocument();
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: "Couldn't rename Chairs.",
        }),
      );
    });

    it("says a tier that was deleted, with a way back", async () => {
      renderAt("?view=tier&item=t-gone");
      expect(screen.getByText(/This tier was deleted/)).toBeInTheDocument();
      const backs = screen.getAllByRole("button", {
        name: "Roles and permissions",
      });
      await userEvent.click(backs[backs.length - 1]!);
      expect(
        screen.getByRole("heading", { name: "Exec board" }),
      ).toBeInTheDocument();
    });
  });

  describe("A role's email (#6598)", () => {
    const ADDRESS = "recruitment@example.com";
    const kept = (role_id: string, refused = false) => {
      emails.read = {
        offered: true,
        emails: [{ role_id, email: ADDRESS, refused }],
      };
    };
    const open = (item: string) =>
      render(<RolesPage context={context()} view="role" item={item} />);
    const pick = async (name: string) => {
      await userEvent.click(
        await screen.findByRole("button", { name: `More for ${ADDRESS}` }),
      );
      await userEvent.click(await screen.findByRole("menuitem", { name }));
    };

    it("lands with the rest of the card, or says it couldn't be read", async () => {
      let answer: ((given: unknown) => void) | undefined;
      emails.reading = new Promise((resolve) => {
        answer = resolve;
      });
      const { unmount } = open("r-rec");
      await act(async () => {});
      expect(screen.queryByText("Held by")).toBeNull();
      await act(async () => answer!({ data: { offered: true, emails: [] } }));
      expect(await screen.findByText("Held by")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Email, Add" }),
      ).toBeInTheDocument();
      unmount();

      emails.reading = Promise.resolve({ error: { statusCode: 403 } });
      open("r-rec");
      expect(
        await screen.findByText("Couldn't load its email"),
      ).toBeInTheDocument();
      expect(screen.getByText("Held by")).toBeInTheDocument();
    });

    it("can only be taken off once the chapter has no Drive folder", async () => {
      kept("r-rec");
      emails.read.offered = false;
      open("r-rec");
      await userEvent.click(
        screen.getByRole("button", { name: `More for ${ADDRESS}` }),
      );
      expect(
        (await screen.findAllByRole("menuitem")).map(
          (item) => item.textContent,
        ),
      ).toEqual(["Remove"]);
    });

    it("isn't there before the chapter has a Drive folder, nor on Everyone", () => {
      const { unmount } = open("r-rec");
      expect(screen.getByText("Held by")).toBeInTheDocument();
      expect(screen.queryByText("Email")).toBeNull();
      unmount();
      emails.read = { offered: true, emails: [] };
      state.roles = [
        ...state.roles,
        fixtures.roleFixture("r-all", "Everyone", null, 9, {
          is_system: true,
          system_key: EVERYONE_ROLE_SYSTEM_KEY,
        }),
      ];
      open("r-all");
      expect(screen.getByText("Held by")).toBeInTheDocument();
      expect(screen.queryByText("Email")).toBeNull();
    });

    it("is added from under Held by, with a code sent to it", async () => {
      emails.read = { offered: true, emails: [] };
      emails.post.mockImplementation((path: string) =>
        Promise.resolve({
          data: path.endsWith("/confirm")
            ? { role_id: "r-rec", email: ADDRESS, refused: false }
            : { email: ADDRESS, resend_after_seconds: 60 },
        }),
      );
      open("r-rec");
      const add = await screen.findByRole("button", { name: "Email, Add" });
      expect(
        screen.getByText("Held by").compareDocumentPosition(add) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      await userEvent.click(add);
      const dialog = screen.getByRole("dialog", {
        name: "Add an email to Recruitment Chair",
      });
      expect(dialog).toHaveTextContent(
        "For this role's folders in Google Drive.",
      );
      await userEvent.type(
        within(dialog).getByRole("textbox", { name: "Email" }),
        ADDRESS,
      );
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Send code" }),
      );
      expect(emails.post).toHaveBeenCalledWith("/v1/roles/{id}/email", {
        params: { path: { id: "r-rec" } },
        body: { email: ADDRESS },
      });
      await userEvent.type(
        await within(dialog).findByRole("textbox", { name: "6-digit code" }),
        "123456",
      );
      await waitFor(() =>
        expect(toast).toHaveBeenCalledWith(
          expect.objectContaining({ line: "Email added" }),
        ),
      );
      expect(emails.post).toHaveBeenLastCalledWith(
        "/v1/roles/{id}/email/confirm",
        { params: { path: { id: "r-rec" } }, body: { code: "123456" } },
      );
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(
        screen.getByRole("button", { name: `More for ${ADDRESS}` }),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("Google won't share with this email"),
      ).toBeNull();
    });

    it("says when Google won't share with it, and changes from an empty field", async () => {
      kept("r-rec", true);
      open("r-rec");
      expect(await screen.findByText(ADDRESS)).toBeInTheDocument();
      expect(
        screen.getByText("Google won't share with this email"),
      ).toBeInTheDocument();
      await pick("Change email");
      const dialog = await screen.findByRole("dialog", {
        name: "Change Recruitment Chair's email",
      });
      expect(
        within(dialog).getByRole("textbox", { name: "Email" }),
      ).toHaveValue("");
    });

    it("is removed only after asking", async () => {
      kept("r-rec");
      open("r-rec");
      await pick("Remove");
      const dialog = await screen.findByRole("dialog", {
        name: "Remove this email?",
      });
      expect(dialog).toHaveTextContent(ADDRESS);
      expect(emails.remove).not.toHaveBeenCalled();
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Remove" }),
      );
      expect(emails.remove).toHaveBeenCalledWith("/v1/roles/{id}/email", {
        params: { path: { id: "r-rec" } },
      });
      expect(
        await screen.findByRole("button", { name: "Email, Add" }),
      ).toBeInTheDocument();
    });

    it("keeps it and says so when it can't be removed", async () => {
      emails.remove.mockResolvedValue({ error: { statusCode: 500 } });
      kept("r-rec");
      open("r-rec");
      await pick("Remove");
      await userEvent.click(
        within(await screen.findByRole("dialog")).getByRole("button", {
          name: "Remove",
        }),
      );
      await waitFor(() =>
        expect(toast).toHaveBeenCalledWith(
          expect.objectContaining({
            tone: "error",
            line: expect.stringMatching(/^Couldn't remove the email/),
          }),
        ),
      );
      expect(screen.getByText(ADDRESS)).toBeInTheDocument();
    });

    it("can't be pressed offline", async () => {
      state.offline = true;
      emails.read = { offered: true, emails: [] };
      open("r-rec");
      expect(
        await screen.findByRole("button", { name: "Email, Add" }),
      ).toBeDisabled();
    });

    it("is set only by an officer who holds what the role carries, and removed by any who may edit it", async () => {
      state.permissions = ["members:view", "roles:manage"];
      state.viewer = "u-jordan";
      state.roles = state.roles.map((role) =>
        role.id === "r-rec"
          ? { ...role, permissions: ["finances:manage"] }
          : role,
      );
      emails.read = { offered: true, emails: [] };
      const { unmount } = open("r-rec");
      const row = (await screen.findByText("Email")).parentElement!
        .parentElement!;
      expect(row).toHaveTextContent("Not set");
      expect(
        within(row).getByLabelText(/Locked for your role/),
      ).toBeInTheDocument();
      unmount();

      kept("r-rec");
      open("r-rec");
      await userEvent.click(
        await screen.findByRole("button", { name: `More for ${ADDRESS}` }),
      );
      expect(
        (await screen.findAllByRole("menuitem")).map(
          (item) => item.textContent,
        ),
      ).toEqual(["Remove"]);
    });

    it("is the President's own to set, and a fact to every other officer", async () => {
      emails.read = { offered: true, emails: [] };
      const mine = open("r-pres");
      expect(
        await screen.findByRole("button", { name: "Email, Add" }),
      ).toBeEnabled();
      mine.unmount();

      state.permissions = ["members:view", "roles:manage", "events:create"];
      state.viewer = "u-jordan";
      const none = open("r-pres");
      const row = (await screen.findByText("Email")).parentElement!
        .parentElement!;
      expect(row).toHaveTextContent("Not set");
      expect(
        within(row).getByLabelText(/Changes with Transfer presidency/),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Email, Add" })).toBeNull();
      none.unmount();

      kept("r-pres");
      open("r-pres");
      expect(await screen.findByText(ADDRESS)).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: `More for ${ADDRESS}` }),
      ).toBeNull();
    });
  });

  describe("A role, opened", () => {
    it("opens from its row", async () => {
      renderAt();
      await userEvent.click(
        screen.getByRole("button", { name: "Recruitment Chair" }),
      );
      expect(
        screen.getByRole("heading", { name: "Recruitment Chair" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Set for this role")).toBeInTheDocument();
    });

    it("shows what each permission ends up with, and sets one apart from its tier", async () => {
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      const value = screen.getByRole("button", {
        name: /Manage roles for Recruitment Chair, Off/,
      });
      await userEvent.click(value);
      await userEvent.click(await screen.findByRole("option", { name: "On" }));
      expect(state.updateRole).toHaveBeenCalledWith({
        id: "r-rec",
        body: { permission_overrides: { "roles:manage": true } },
      });
    });

    it("puts a permission back to the tier's answer", async () => {
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(
        screen.getByRole("button", {
          name: /See the full directory for Recruitment Chair, On/,
        }),
      );
      await userEvent.click(
        await screen.findByRole("option", { name: /Same as the tier/ }),
      );
      expect(state.updateRole).toHaveBeenCalledWith({
        id: "r-rec",
        body: { permission_overrides: { "members:view": null } },
      });
    });

    it("renames once on Enter, not again on leaving, with a quiet check", async () => {
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      const name = screen.getByRole("textbox", { name: "Name" });
      await userEvent.clear(name);
      await userEvent.type(name, "Rush Chair{Enter}");
      await userEvent.tab();
      expect(
        await screen.findByRole("img", { name: "Saved" }),
      ).toBeInTheDocument();
      expect(state.updateRole).toHaveBeenCalledTimes(1);
      expect(state.updateRole).toHaveBeenCalledWith({
        id: "r-rec",
        body: { name: "Rush Chair" },
      });
    });

    it("says why On isn't offered for what the viewer's own role doesn't have", async () => {
      state.permissions = ["members:view", "roles:manage", "events:create"];
      state.viewer = "u-jordan";
      render(<RolesPage context={context()} view="role" item="r-stew" />);
      expect(screen.getAllByText("Not in your role").length).toBeGreaterThan(0);
      await userEvent.click(
        screen.getByRole("button", {
          name: /See chapter settings for Stewardship Chair/,
        }),
      );
      expect(
        await screen.findByRole("option", { name: "Off" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("option", { name: "On" })).toBeNull();
    });

    it("saves the @mention switch at once", async () => {
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(
        screen.getByRole("switch", { name: "Can be @mentioned" }),
      );
      expect(state.updateRole).toHaveBeenCalledWith({
        id: "r-rec",
        body: { mentionable: false },
      });
    });

    it("lists who holds it", async () => {
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(screen.getByRole("button", { name: "Held by, 2" }));
      expect(screen.getByText("Casey Park")).toBeInTheDocument();
      expect(screen.getByText("Jordan Lee")).toBeInTheDocument();
    });

    it("names the one who holds it, and opens nothing where nobody does", () => {
      const { unmount } = render(
        <RolesPage context={context()} view="role" item="r-vp" />,
      );
      expect(
        screen.getByRole("button", { name: "Held by, Jordan Lee" }),
      ).toBeInTheDocument();
      unmount();
      render(<RolesPage context={context()} view="role" item="r-stew" />);
      expect(screen.getByText("Held by")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Held by/ })).toBeNull();
    });

    it("moves it to another tier where its tier is shown", async () => {
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(
        screen.getByRole("button", { name: "Tier, Chairs" }),
      );
      await userEvent.click(
        await screen.findByRole("option", { name: "Exec board" }),
      );
      expect(state.updateRole).toHaveBeenCalledWith({
        id: "r-rec",
        body: { tier_id: "t-exec" },
      });
    });

    it("takes the role from a holder with Remove, for an officer who may (#7898 row 1)", async () => {
      setRoles.mockReset().mockResolvedValue({});
      // A fresh read holds a role given since the list was read: it stays.
      byUser.mockReset().mockResolvedValue({
        data: { role_ids: ["r-vp", "r-rec", "r-alum"] },
        error: undefined,
      });
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(screen.getByRole("button", { name: "Held by, 2" }));
      // Enter again mustn't take it from the first of them.
      expect(screen.getByRole("dialog", { name: "Held by" })).toHaveFocus();
      await userEvent.click(
        screen.getByRole("button", {
          name: "Remove Jordan Lee from Recruitment Chair",
        }),
      );
      expect(byUser).toHaveBeenCalledWith("/v1/members/by-user/{userId}", {
        params: { path: { userId: "u-jordan" } },
      });
      expect(setRoles).toHaveBeenCalledWith({
        id: "m-u-jordan",
        role_ids: ["r-vp", "r-alum"],
      });
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Jordan Lee no longer holds Recruitment Chair",
        }),
      );
    });

    it("says when who holds it couldn't be read, with a retry", async () => {
      state.membersFailed = true;
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      expect(screen.getByText("—")).toBeInTheDocument();
      expect(screen.getByText("Couldn't load members")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(state.refetch).toHaveBeenCalled();
    });

    it("offers no Remove to a viewer who can't manage roles", async () => {
      state.permissions = ["members:view"];
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(screen.getByRole("button", { name: "Held by, 2" }));
      expect(screen.getByText("Casey Park")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", {
          name: /^Remove .* from Recruitment Chair$/,
        }),
      ).toBeNull();
    });

    it("deletes after asking, and goes back", async () => {
      renderAt("?view=role&item=r-stew");
      await userEvent.click(
        screen.getByRole("button", { name: "More for Stewardship Chair" }),
      );
      await userEvent.click(
        await screen.findByRole("menuitem", { name: /Delete role/ }),
      );
      expect(state.deleteRole).not.toHaveBeenCalled();
      const dialog = await screen.findByRole("dialog");
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Delete role" }),
      );
      expect(state.deleteRole).toHaveBeenCalledWith("r-stew");
      expect(
        await screen.findByRole("heading", { name: "Exec board" }),
      ).toBeInTheDocument();
    });

    it("has its own address, and Back goes to what opened it", async () => {
      renderAt("?view=tier&item=t-chairs");
      await userEvent.click(
        screen.getByRole("button", { name: /^Roles in this tier/ }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Recruitment Chair" }),
      );
      expect(window.location.search).toBe("?view=role&item=r-rec");
      await userEvent.click(screen.getByRole("button", { name: "Chairs" }));
      // As it was left: its roles still open.
      expect(
        await screen.findByRole("button", { name: "Recruitment Chair" }),
      ).toBeInTheDocument();
      expect(window.location.search).toBe("?view=tier&item=t-chairs");
      // The address was a link's, so its own way back is the list.
      await userEvent.click(
        screen.getByRole("button", { name: "Roles and permissions" }),
      );
      expect(
        await screen.findByRole("heading", { name: "Exec board" }),
      ).toBeInTheDocument();
      expect(window.location.search).toBe("");
    });

    it("once it is gone, has one way back, to the tier it was opened from", async () => {
      renderAt("?view=tier&item=t-chairs");
      await userEvent.click(
        screen.getByRole("button", { name: /^Roles in this tier/ }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Recruitment Chair" }),
      );
      await goBack();
      state.roles = state.roles.filter((role) => role.id !== "r-rec");
      await goForward();
      expect(screen.getByText(/This role was deleted/)).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Roles and permissions" }),
      ).toBeNull();
      const backs = screen.getAllByRole("button", { name: "Chairs" });
      expect(backs).toHaveLength(2);
      await userEvent.click(backs[1]!);
      expect(window.location.search).toBe("?view=tier&item=t-chairs");
    });

    it("leaves a member who has gone elsewhere where they are when the delete ends", async () => {
      let deleted = () => {};
      state.deleteRole.mockReturnValue(
        new Promise<void>((resolve) => (deleted = resolve)),
      );
      const { unmount } = renderAt("?view=role&item=r-stew");
      await userEvent.click(
        screen.getByRole("button", { name: "More for Stewardship Chair" }),
      );
      await userEvent.click(
        await screen.findByRole("menuitem", { name: /Delete role/ }),
      );
      const dialog = await screen.findByRole("dialog");
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Delete role" }),
      );
      unmount();
      setAddress("/settings/chapter/members");
      await act(async () => deleted());
      expect(window.location.pathname).toBe("/settings/chapter/members");
    });

    it("says a role that was deleted", () => {
      render(<RolesPage context={context()} view="role" item="r-gone" />);
      expect(screen.getByText(/This role was deleted/)).toBeInTheDocument();
    });

    it("saves a swatch at once, and shows the saved one pressed", async () => {
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(screen.getByRole("button", { name: /^Color, / }));
      const none = await screen.findByRole("button", { name: "No color" });
      expect(none).toHaveAttribute("aria-pressed", "true");
      expect(none.querySelector("[data-symbol=block]")).not.toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Sky" }));
      expect(state.updateRole).toHaveBeenCalledWith({
        id: "r-rec",
        body: { color: "#5CC8F0" },
      });
    });

    it("saves a custom colour once, when the chooser closes, and says what it changed", async () => {
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(screen.getByRole("button", { name: /^Color, / }));
      const custom = await screen.findByRole("button", {
        name: "Custom color",
      });
      expect(custom).toHaveAttribute("aria-pressed", "false");
      await userEvent.click(custom);
      const hex = screen.getByRole("textbox", { name: "Hex" });
      await userEvent.clear(hex);
      // Too dark to read on Frapp's surfaces: made lighter, and said so.
      await userEvent.type(hex, "#1A237E{Enter}");
      expect(
        screen.getByText("Made lighter so names stay readable."),
      ).toBeInTheDocument();
      expect(custom).toHaveAttribute("aria-pressed", "true");
      expect(state.updateRole).not.toHaveBeenCalled();
      await userEvent.keyboard("{Escape}");
      expect(state.updateRole).toHaveBeenCalledTimes(1);
      const saved = vi.mocked(state.updateRole).mock.calls[0]![0] as {
        body: { color: string };
      };
      expect(saved.body.color).toMatch(/^#[0-9A-F]{6}$/i);
      expect(saved.body.color.toUpperCase()).not.toBe("#1A237E");
    });

    it("moves red to the nearest allowed hue, and says why", async () => {
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(screen.getByRole("button", { name: /^Color, / }));
      await userEvent.click(
        await screen.findByRole("button", { name: "Custom color" }),
      );
      const hex = screen.getByRole("textbox", { name: "Hex" });
      await userEvent.clear(hex);
      await userEvent.type(hex, "#FF0000{Enter}");
      expect(
        screen.getByText(/This is the nearest color you can use\./),
      ).toBeInTheDocument();
    });

    it.each([
      ["the chooser closes", () => userEvent.keyboard("{Escape}")],
      ["Back takes the page away", async () => cleanup()],
    ])("saves a hex still in the field when %s", async (_, leave) => {
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(screen.getByRole("button", { name: /^Color, / }));
      await userEvent.click(
        await screen.findByRole("button", { name: "Custom color" }),
      );
      const hex = screen.getByRole("textbox", { name: "Hex" });
      await userEvent.clear(hex);
      // Pasted, never Enter or Tab.
      await userEvent.type(hex, "#4A90E2");
      await leave();
      expect(state.updateRole).toHaveBeenCalledTimes(1);
      const saved = vi.mocked(state.updateRole).mock.calls[0]![0] as {
        body: { color: string };
      };
      expect(saved.body.color.toUpperCase()).toBe(
        pickRoleColor("#4A90E2")!.hex.toUpperCase(),
      );
    });

    it("says a hex that isn't one, and saves nothing", async () => {
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(screen.getByRole("button", { name: /^Color, / }));
      await userEvent.click(
        await screen.findByRole("button", { name: "Custom color" }),
      );
      const hex = screen.getByRole("textbox", { name: "Hex" });
      await userEvent.clear(hex);
      await userEvent.type(hex, "teal{Enter}");
      expect(
        screen.getByText("Enter a hex color, like #4A90E2."),
      ).toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
      expect(state.updateRole).not.toHaveBeenCalled();
    });

    it("opens Custom pressed on a saved custom colour", async () => {
      state.roles = state.roles.map((role) =>
        role.id === "r-rec" ? { ...role, color: "#7FDBCB" } : role,
      );
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(screen.getByRole("button", { name: /^Color, / }));
      expect(
        await screen.findByRole("button", { name: "Custom color" }),
      ).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("textbox", { name: "Hex" })).toHaveValue(
        "#7FDBCB",
      );
    });

    it("views the app as the role, and Exit comes back to it", async () => {
      // A member holding the role also holds Everyone: the preview is both.
      state.roles = [
        ...state.roles,
        fixtures.roleFixture("r-all", "Everyone", null, 9, {
          permissions: ["chat:read"],
          is_system: true,
          system_key: "EVERYONE",
        }),
      ];
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      await userEvent.click(
        screen.getByRole("button", { name: /View as Recruitment Chair/ }),
      );
      const preview = useRolePreviewStore.getState().preview;
      expect(preview).toMatchObject({
        chapterId: "c1",
        roleId: "r-rec",
        roleName: "Recruitment Chair",
        returnTo: "/settings/chapter/roles?view=role&item=r-rec",
      });
      expect([...preview!.permissions].sort()).toEqual([
        "chat:read",
        "events:create",
        "members:view",
      ]);
      expect(push).toHaveBeenCalledWith("/chat");
      act(() => useRolePreviewStore.getState().stop());
    });

    it("offers no View as on the President's role, nor to who can't manage roles", () => {
      const { unmount } = render(
        <RolesPage context={context()} view="role" item="r-pres" />,
      );
      expect(screen.queryByRole("button", { name: /View as/ })).toBeNull();
      unmount();
      state.permissions = ["members:view"];
      state.viewer = "u-casey";
      render(<RolesPage context={context()} view="role" item="r-rec" />);
      expect(screen.queryByRole("button", { name: /View as/ })).toBeNull();
    });

    it("shows the President's role as facts, each with its lock, since it only moves by transfer", () => {
      render(<RolesPage context={context()} view="role" item="r-pres" />);
      const why = "Changes with Transfer presidency";
      // The lock's word is the reason: never a sentence on the page.
      expect(screen.queryByText(why)).toBeNull();
      expect(
        screen.queryByRole("switch", { name: "Create events for President" }),
      ).toBeNull();
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(
        screen.queryByRole("button", { name: /^(Color|Tier),/ }),
      ).toBeNull();
      const locks = screen
        .getAllByRole("button", { name: why })
        .filter((node) => node.querySelector("[data-symbol=lock]"));
      expect(locks.length).toBeGreaterThan(3);
      expect(screen.getAllByText("President").length).toBeGreaterThan(0);
      expect(screen.getByText("No color")).toBeInTheDocument();
    });

    it("keeps Everyone's name and tier, and lists nobody: every member holds it", () => {
      state.roles = [
        ...state.roles,
        fixtures.roleFixture("r-all", "Everyone", null, 9, {
          system_key: "EVERYONE",
          is_system: true,
        }),
      ];
      render(<RolesPage context={context()} view="role" item="r-all" />);
      expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
      expect(
        screen.getAllByRole("button", { name: "Built-in role" }),
      ).toHaveLength(2);
      expect(screen.queryByRole("button", { name: /^Held by/ })).toBeNull();
      expect(
        screen.getByRole("switch", {
          name: "Anyone can use @everyone and @here",
        }),
      ).toBeEnabled();
    });
  });

  describe("A role's Included in (#8816)", () => {
    /** A role outside the tiers, opened, with `extra` fields on its row. */
    const open = (extra: Record<string, unknown> = {}) => {
      state.roles = [
        ...state.roles,
        fixtures.roleFixture("r-abroad", "Studying abroad", null, 8, extra),
      ];
      return render(
        <RolesPage context={context()} view="role" item="r-abroad" />,
      );
    };
    const group = () =>
      screen.getByRole("heading", { name: "Included in" }).closest("section")!;
    const rows = () =>
      within(group())
        .getAllByRole("listitem")
        .map((row) => row.textContent);

    it("draws four switches in order, under the first group and over Channels, on for a new role", () => {
      open();
      expect(rows()).toEqual([
        "Events for everyone",
        "Tasks for everyone",
        "Study hours",
        "Points",
      ]);
      for (const toggle of within(group()).getAllByRole("switch")) {
        expect(toggle).toHaveAttribute("aria-checked", "true");
      }
      const after = (node: Element) =>
        group().compareDocumentPosition(node) &
        Node.DOCUMENT_POSITION_FOLLOWING;
      expect(
        after(screen.getByRole("switch", { name: "Non-chapter business" })),
      ).toBe(0);
      expect(
        after(screen.getByRole("button", { name: /View as Studying abroad/ })),
      ).toBeTruthy();
    });

    it.each([
      ["Events for everyone", "included_in_events"],
      ["Tasks for everyone", "included_in_tasks"],
      ["Study hours", "included_in_study_hours"],
      ["Points", "included_in_points"],
    ])("saves %s on the flip, and only it", async (title, field) => {
      open();
      await userEvent.click(
        screen.getByRole("switch", { name: `Included in ${title}` }),
      );
      expect(state.updateRole).toHaveBeenCalledExactlyOnceWith({
        id: "r-abroad",
        body: { [field]: false },
      });
    });

    it("says a failed save in a toast and goes back", async () => {
      state.updateRole.mockRejectedValue(new Error("nope"));
      open();
      await userEvent.click(
        screen.getByRole("switch", { name: "Included in Points" }),
      );
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: expect.stringMatching(/^Couldn't update Studying abroad\./),
        }),
      );
      expect(
        screen.getByRole("switch", { name: "Included in Points" }),
      ).toHaveAttribute("aria-checked", "true");
    });

    it("holds offline", () => {
      state.offline = true;
      open();
      for (const toggle of within(group()).getAllByRole("switch")) {
        expect(toggle).toBeDisabled();
      }
    });

    it("reads On or Off with a lock for a viewer who can't change the role", () => {
      state.permissions = ["members:view"];
      state.viewer = "u-casey";
      open({ included_in_events: false, included_in_study_hours: false });
      expect(within(group()).queryAllByRole("switch")).toHaveLength(0);
      expect(rows()).toEqual([
        "Events for everyoneOff",
        "Tasks for everyoneOn",
        "Study hoursOff",
        "PointsOn",
      ]);
      expect(group().querySelectorAll("[data-symbol=lock]")).toHaveLength(4);
    });

    it("isn't on the Everyone role", () => {
      open({ system_key: "EVERYONE", is_system: true });
      expect(screen.queryByText("Included in")).toBeNull();
    });

    it("isn't on a role members pick themselves", () => {
      open({ self_assignable: true });
      expect(screen.queryByText("Included in")).toBeNull();
    });

    it("locks Non-chapter business, its lock saying why, while one is off", () => {
      open({ included_in_points: false });
      expect(
        screen.queryByRole("switch", { name: "Non-chapter business" }),
      ).toBeNull();
      expect(
        screen
          .getByRole("button", { name: "Only when fully included" })
          .querySelector("[data-symbol=lock]"),
      ).not.toBeNull();
    });
  });

  describe("Groups", () => {
    it("opens from its row and switches who can @mention one", async () => {
      renderAt();
      await userEvent.click(screen.getByRole("button", { name: "Groups" }));
      expect(screen.getByText("Class of 2027")).toBeInTheDocument();
      expect(screen.getByText("Biology")).toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("switch", { name: "Anyone can @mention Biology" }),
      );
      expect(state.setGroup).toHaveBeenCalledWith({
        id: "g-2",
        mentionable: true,
      });
    });

    it("says so with no groups", () => {
      state.groups = [];
      render(<RolesPage context={context()} view="groups" />);
      expect(screen.getByText(EMPTY_PLACES.groups.line)).toBeInTheDocument();
    });
  });

  describe("Transfer presidency", () => {
    it("asks first, naming who gets it, then hands it on", async () => {
      render(<RolesPage context={context()} view="transfer" />);
      await userEvent.click(
        screen.getByRole("button", { name: /Pick the new President/ }),
      );
      await userEvent.click(
        await screen.findByRole("option", { name: "Casey Park" }),
      );
      expect(state.transfer).not.toHaveBeenCalled();
      const dialog = await screen.findByRole("dialog");
      expect(
        within(dialog).getByText("Transfer presidency to Casey Park?"),
      ).toBeInTheDocument();
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Transfer presidency" }),
      );
      expect(state.transfer).toHaveBeenCalledWith({
        target_member_id: "m-u-casey",
      });
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Casey Park is now President",
        }),
      );
    });

    it("is the President's alone", () => {
      state.permissions = ["members:view", "roles:manage"];
      render(<RolesPage context={context()} view="transfer" />);
      expect(
        screen.getByText("Only the President can hand on the presidency."),
      ).toBeInTheDocument();
    });
  });
});
