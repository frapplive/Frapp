import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Entry = Record<string, unknown>;

const state = vi.hoisted(() => ({
  permissions: ["chapter-config:view", "members:view"] as string[],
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

import { LogsPage } from "./logs-page";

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
    state.permissions = ["chapter-config:view", "members:view"];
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
    render(<LogsPage />);
    expect(screen.getByText("Today")).toBeInTheDocument();
    const rows = screen.getAllByText(/^Alex Kim /);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toMatch(/Treasurer$/);
  });

  it("filters by Kind, Person and When, with the ones on as chips", async () => {
    render(<LogsPage />);
    await userEvent.click(screen.getByRole("button", { name: /Filter/ }));
    await userEvent.click(screen.getByRole("button", { name: /Person/ }));
    await userEvent.click(screen.getByRole("option", { name: "Sam Rivera" }));
    expect(state.filters.at(-1)).toMatchObject({ person: "u2" });
    const chips = screen.getByRole("group", { name: /filter/i });
    expect(within(chips).getByText("Sam Rivera")).toBeInTheDocument();
  });

  it("shows older entries on asking", async () => {
    state.hasNextPage = true;
    render(<LogsPage />);
    await userEvent.click(screen.getByRole("button", { name: "Show older" }));
    expect(state.fetchNextPage).toHaveBeenCalled();
  });

  it("says when nothing is logged", () => {
    state.pages = [[]];
    render(<LogsPage />);
    expect(
      screen.getByText("Nothing has been logged yet."),
    ).toBeInTheDocument();
  });

  it("draws its shape while it loads, and a retry when it fails", async () => {
    state.pages = undefined;
    const { unmount } = render(<LogsPage />);
    expect(screen.getByLabelText("Loading the logs")).toBeInTheDocument();
    unmount();
    state.failed = true;
    render(<LogsPage />);
    expect(screen.getByText("Couldn't load the logs.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalled();
  });

  it("is closed to a role without both of the route's permissions", () => {
    state.permissions = ["chapter-config:view"];
    render(<LogsPage />);
    expect(
      screen.getByText("Your role can't read the chapter's logs."),
    ).toBeInTheDocument();
  });
});
