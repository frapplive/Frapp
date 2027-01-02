import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { goBack, inShell } from "@/tests/in-shell";

type Entry = Record<string, unknown>;

const state = vi.hoisted(() => ({
  permissions: ["chapter-config:view", "members:view"] as string[],
  newSettings: false,
  pages: [[]] as Entry[][] | undefined,
  failed: false,
  hasNextPage: false,
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
  filters: [] as unknown[],
}));

vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/chapter-logs", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterLogs: (filters: unknown) => {
    state.filters.push(filters);
    return {
      data: state.pages ? { pages: state.pages } : undefined,
      isError: state.failed,
      error: state.failed ? new TypeError("Failed to fetch") : null,
      isRefetching: false,
      hasNextPage: state.hasNextPage,
      isFetchingNextPage: false,
      fetchNextPage: state.fetchNextPage,
      refetch: state.refetch,
    };
  },
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterRoster: () => ({
    data: [
      { user_id: "u1", display_name: "Alex Kim" },
      { user_id: "u2", display_name: "Sam Rivera" },
    ],
  }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u1" ? "Alex Kim" : null),
  }),
}));

import { readBox } from "../shell/box";
import { LogsPage } from "./logs-page";

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
const draw = () =>
  inShell({
    at: "/settings/chapter/logs",
    draw: ({ address }) =>
      address === "/settings/chapter/logs" ? (
        <LogsPage
          context={{
            permissions: state.permissions,
            isModuleEnabled: () => true,
            newSettings: state.newSettings,
          }}
        />
      ) : (
        <p>At {address}</p>
      ),
  });

const now = new Date();
const entry = (id: string, at: Date, action = "role.created"): Entry => ({
  id,
  action,
  actor_user_id: "u1",
  target_label: "Treasurer",
  diff: {},
  created_at: at.toISOString(),
});

/** Settings › Chapter › Logs (3F10, #7452; R15Settings). */
describe("Chapter › Logs", () => {
  beforeEach(() => {
    dropAllKeptDrafts();
    state.permissions = ["chapter-config:view", "members:view"];
    state.newSettings = false;
    state.pages = [
      [
        entry("e1", now),
        entry("e2", new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000)),
      ],
    ];
    state.failed = false;
    state.hasNextPage = false;
    state.filters = [];
    state.fetchNextPage.mockReset();
    state.refetch.mockReset();
  });

  it("draws the changes newest first under their day, who first", () => {
    draw();
    expect(screen.getByText("Today")).toBeInTheDocument();
    const rows = screen.getAllByText(/^Alex Kim /);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toMatch(/Treasurer$/);
  });

  it("filters by Kind, Person and When, with the ones on as chips", async () => {
    draw();
    await userEvent.click(screen.getByRole("button", { name: /Filter/ }));
    await userEvent.click(screen.getByRole("button", { name: /Person/ }));
    await userEvent.click(screen.getByRole("option", { name: "Sam Rivera" }));
    expect(state.filters.at(-1)).toMatchObject({ person: "u2" });
    const chips = screen.getByRole("group", { name: /filter/i });
    expect(within(chips).getByText("Sam Rivera")).toBeInTheDocument();
  });

  it("shows older entries on asking", async () => {
    state.hasNextPage = true;
    draw();
    await userEvent.click(screen.getByRole("button", { name: "Show older" }));
    expect(state.fetchNextPage).toHaveBeenCalled();
  });

  const about = (action: string, type: string, id: string | null): Entry => ({
    ...entry("e1", now, action),
    target_type: type,
    target_id: id,
  });

  it("opens the page of this window a line is about, and Back returns", async () => {
    state.permissions = [...state.permissions, "roles:manage"];
    state.pages = [[about("role_updated", "role", "r-1")]];
    draw();
    await userEvent.click(screen.getByRole("link", { name: /Treasurer$/ }));
    expect(
      screen.getByText("At /settings/chapter/roles?view=role&item=r-1"),
    ).toBeInTheDocument();
    await goBack();
    expect(screen.getByText("Today")).toBeInTheDocument();
  });

  it("is filtered as it was when it is come back to", async () => {
    state.permissions = [...state.permissions, "roles:manage"];
    state.pages = [[about("role_updated", "role", "r-1")]];
    draw();
    await userEvent.click(screen.getByRole("button", { name: /Filter/ }));
    await userEvent.click(screen.getByRole("button", { name: /Person/ }));
    await userEvent.click(screen.getByRole("option", { name: "Sam Rivera" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("link", { name: /Treasurer$/ }));
    await goBack();
    expect(state.filters.at(-1)).toMatchObject({ person: "u2" });
  });

  it("opens a member's card over the list", async () => {
    state.pages = [
      [
        {
          ...about("member_timed_out", "member", "m-2"),
          diff: { user_id: "00000000-0000-4000-8000-000000000002" },
        },
      ],
    ];
    draw();
    await userEvent.click(screen.getByRole("button", { name: /Treasurer$/ }));
    const box = readBox();
    expect(box).toMatchObject({
      kind: "person",
      userId: "00000000-0000-4000-8000-000000000002",
    });
    expect(box?.kind === "person" && box.anchor?.element.textContent).toMatch(
      /^Alex Kim timed out Treasurer/,
    );
    expect(window.location.pathname).toBe("/settings/chapter/logs");
  });

  it("is a plain line where what it is about is gone, or isn't theirs", () => {
    state.pages = [
      [
        about("role_deleted", "role", "r-1"),
        { ...about("role_updated", "role", "r-1"), id: "e2" },
      ],
    ];
    draw();
    expect(screen.getAllByText(/Treasurer$/)).toHaveLength(2);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button", { name: /Treasurer$/ })).toBeNull();
  });

  it("is a plain line where they have the page, and not the list in it", () => {
    state.pages = [
      [about("chapter_custom_field_updated", "chapter_custom_field", "f-1")],
    ];
    // Who orders the pledge classes has Members and invites without its fields.
    state.newSettings = true;
    state.permissions = [...state.permissions, "members:order"];
    const { unmount } = draw();
    expect(screen.getByText(/Treasurer$/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    unmount();
    state.permissions = [...state.permissions, "chapter-config:manage"];
    draw();
    expect(screen.getByRole("link", { name: /Treasurer$/ })).toHaveAttribute(
      "href",
      "/settings/chapter/members?view=fields&item=f-1",
    );
  });

  it("says when nothing is logged", () => {
    state.pages = [[]];
    draw();
    expect(
      screen.getByText("Nothing has been logged yet."),
    ).toBeInTheDocument();
  });

  it("draws its shape while it loads, and a retry when it fails", async () => {
    state.pages = undefined;
    const { unmount } = draw();
    expect(screen.getByLabelText("Loading the logs")).toBeInTheDocument();
    unmount();
    state.failed = true;
    draw();
    expect(screen.getByText("Couldn't load the logs.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalled();
  });

  it("is closed to a role without both of the route's permissions", () => {
    state.permissions = ["chapter-config:view"];
    draw();
    expect(
      screen.getByText("Your role can't read the chapter's logs."),
    ).toBeInTheDocument();
  });
});
