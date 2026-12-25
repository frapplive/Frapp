import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  types: [] as unknown[] | undefined,
  failed: false,
  modules: {} as Record<string, boolean>,
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  offline: false,
}));
const toast = vi.hoisted(() => vi.fn());

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
// The page's model is the real one (`@repo/hooks/event-types-settings`):
// only its reads and writes are stood in for.
vi.mock("@repo/hooks/use-event-types", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useEventTypes: () => ({
    data: state.types,
    isPending: state.types === undefined && !state.failed,
    isError: state.failed,
    isFetching: false,
    error: new TypeError("Failed to fetch"),
    refetch: vi.fn(),
  }),
  useCreateEventType: () => ({ mutateAsync: state.create, isPending: false }),
  useUpdateEventType: () => ({ mutateAsync: state.update, isPending: false }),
  useDeleteEventType: () => ({ mutateAsync: state.remove, isPending: false }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({ data: { enabled_modules: state.modules } }),
}));

import { EventTypesRow, EventTypesView } from "./event-types";

const social = {
  id: "t1",
  name: "Social",
  point_value: 5,
  is_mandatory: false,
  counts_study_hours: false,
  color_key: "coral",
};
const meeting = {
  id: "t2",
  name: "Chapter meeting",
  point_value: 0,
  is_mandatory: true,
  counts_study_hours: false,
  color_key: "sky",
};
const study = {
  id: "t3",
  name: "Study",
  point_value: 1,
  is_mandatory: false,
  counts_study_hours: true,
  color_key: "sky",
};

describe("Settings › Chapter › Calendar › Event types", () => {
  beforeEach(() => {
    state.permissions = ["*"];
    state.types = [social, meeting];
    state.failed = false;
    state.offline = false;
    state.modules = {};
    state.create.mockReset().mockResolvedValue({});
    state.update.mockReset().mockResolvedValue({});
    state.remove.mockReset().mockResolvedValue({});
    toast.mockReset();
    pointWords.current = { point: "point", points: "points" };
  });

  it("says each type's points in the chapter's word, one and many (#7551)", async () => {
    pointWords.current = { point: "merit", points: "merits" };
    state.types = [social, meeting, { ...study, counts_study_hours: false }];
    render(<EventTypesView />);
    expect(screen.getByText("5 merits")).toBeInTheDocument();
    expect(screen.getByText("1 merit")).toBeInTheDocument();
    expect(screen.getByText("No merits · Required")).toBeInTheDocument();
    expect(
      screen.getByText(/take a type's merits and attendance/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByText("Social"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Merits")).toBeInTheDocument();
  });

  it("counts the types on its row", () => {
    render(<EventTypesRow onOpen={vi.fn()} />);
    expect(screen.getByText("2 types")).toBeInTheDocument();
  });

  it("lists each type with what it sets", () => {
    render(<EventTypesView />);
    expect(screen.getByText("Social")).toBeInTheDocument();
    expect(screen.getByText("5 points")).toBeInTheDocument();
    expect(screen.getByText("No points · Required")).toBeInTheDocument();
  });

  it("adds a type", async () => {
    render(<EventTypesView />);
    await userEvent.click(screen.getByRole("button", { name: /New type/ }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Name"), "Philanthropy");
    await userEvent.click(
      within(dialog).getByRole("radio", { name: "Required" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add type" }),
    );
    expect(state.create).toHaveBeenCalledWith({
      name: "Philanthropy",
      point_value: 0,
      is_mandatory: true,
      counts_study_hours: false,
    });
  });

  it("says which types count as study hours, and turns one on (#8758)", async () => {
    state.types = [social, study];
    render(<EventTypesView />);
    expect(screen.getByText("1 point · Study hours")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Social"));
    const dialog = screen.getByRole("dialog");
    const counts = within(dialog).getByRole("switch", {
      name: "Counts as study hours",
    });
    expect(counts).toHaveAttribute("aria-checked", "false");
    await userEvent.click(counts);
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(state.update).toHaveBeenCalledWith({
      id: "t1",
      body: {
        name: "Social",
        point_value: 5,
        is_mandatory: false,
        counts_study_hours: true,
      },
    });
  });

  it("offers no study hours in a chapter with Hours off", async () => {
    state.modules = { hours: false };
    render(<EventTypesView />);
    await userEvent.click(screen.getByText("Social"));
    expect(
      within(screen.getByRole("dialog")).queryByRole("switch", {
        name: "Counts as study hours",
      }),
    ).toBeNull();
  });

  it("holds a name another type has", async () => {
    render(<EventTypesView />);
    await userEvent.click(screen.getByRole("button", { name: /New type/ }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Name"), "social");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add type" }),
    );
    expect(state.create).not.toHaveBeenCalled();
  });

  it("edits a type from its row", async () => {
    render(<EventTypesView />);
    await userEvent.click(screen.getByText("Social"));
    const dialog = screen.getByRole("dialog");
    const points = within(dialog).getByLabelText("Points");
    await userEvent.clear(points);
    await userEvent.type(points, "8");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(state.update).toHaveBeenCalledWith({
      id: "t1",
      body: {
        name: "Social",
        point_value: 8,
        is_mandatory: false,
        counts_study_hours: false,
      },
    });
  });

  it("deletes a type only after asking", async () => {
    render(<EventTypesView />);
    await userEvent.click(screen.getByText("Social"));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete type" }),
    );
    expect(state.remove).not.toHaveBeenCalled();
    expect(
      within(dialog).getByText(
        "Its events keep their points and lose the type.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete" }),
    );
    expect(state.remove).toHaveBeenCalledWith("t1");
  });

  it("reads the list, unpressable, under View only, for a role that can't change it", async () => {
    state.permissions = ["members:view"];
    render(<EventTypesView />);
    expect(screen.queryByRole("button", { name: /New type/ })).toBeNull();
    // Each type is a fact, not a row that opens.
    expect(screen.getByText(social.name)).toBeInTheDocument();
    await userEvent.click(screen.getByText(social.name));
    expect(screen.queryByRole("dialog")).toBeNull();
    // "View only" with a lock whose word is why, never a sentence under it.
    expect(
      screen.getByRole("button", {
        name: "View only. Locked for your role",
      }),
    ).toHaveAttribute("data-view-only");
    expect(
      screen.queryByText("Your role can't change event types."),
    ).toBeNull();
  });

  it("says an empty list", () => {
    state.types = [];
    render(<EventTypesView />);
    expect(screen.getByText(EMPTY_PLACES.types.line)).toBeInTheDocument();
  });

  it("says a failed read with a retry", () => {
    state.types = undefined;
    state.failed = true;
    render(<EventTypesView />);
    expect(
      screen.getByText("Couldn't load the event types."),
    ).toBeInTheDocument();
  });
});
