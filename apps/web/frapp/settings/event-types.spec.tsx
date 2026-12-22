import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  types: [] as unknown[] | undefined,
  failed: false,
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
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  const settings = await vi.importActual<
    typeof import("@repo/hooks/event-types-settings")
  >("@repo/hooks/event-types-settings");
  return {
    ...actual,
    useEventTypesSettings: () => {
      const types = (state.types ?? []) as never[];
      return {
        query: {
          data: state.types,
          isPending: state.types === undefined && !state.failed,
          isError: state.failed,
          isFetching: false,
          error: new TypeError("Failed to fetch"),
          refetch: vi.fn(),
        },
        types,
        canManage: settings.canManageEventTypes(state.permissions),
        full: types.length >= 30,
      };
    },
    useEventTypeForm: ({
      type,
      types,
      tell,
    }: {
      type: {
        id: string;
        name: string;
        point_value: number;
        is_mandatory: boolean;
      } | null;
      types: never[];
      tell: (line: string) => void;
    }) => {
      const [draft, setDraft] = useState({
        name: type?.name ?? "",
        points: String(type?.point_value ?? 0),
        required: type?.is_mandatory ?? false,
      });
      return {
        draft,
        set: (patch: object) => setDraft((d) => ({ ...d, ...patch })),
        unmet: settings.eventTypeDraftUnmet(draft, type as never, types),
        nameMax: 60,
        saving: false,
        deleting: false,
        save: async () => {
          if (type) state.update(type.id, draft);
          else state.create(draft);
          return true;
        },
        remove: async () => {
          const ok = await state.remove(type?.id);
          if (!ok) tell("Couldn't delete the type.");
          return ok;
        },
      };
    },
  };
});

import { EventTypesRow, EventTypesView } from "./event-types";

const social = {
  id: "t1",
  name: "Social",
  point_value: 5,
  is_mandatory: false,
  color_key: "coral",
};
const meeting = {
  id: "t2",
  name: "Chapter meeting",
  point_value: 0,
  is_mandatory: true,
  color_key: "sky",
};

describe("Settings › Chapter › Calendar › Event types", () => {
  beforeEach(() => {
    state.permissions = ["*"];
    state.types = [social, meeting];
    state.failed = false;
    state.offline = false;
    state.create.mockReset();
    state.update.mockReset();
    state.remove.mockReset();
    toast.mockReset();
    pointWords.current = { point: "point", points: "points" };
  });

  it("says each type's points in the chapter's word, one and many (#7551)", async () => {
    pointWords.current = { point: "merit", points: "merits" };
    state.types = [
      social,
      meeting,
      { ...social, id: "t3", name: "Study", point_value: 1 },
    ];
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
      points: "0",
      required: true,
    });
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
    expect(state.update).toHaveBeenCalledWith("t1", {
      name: "Social",
      points: "8",
      required: false,
    });
  });

  it("deletes a type only after asking", async () => {
    state.remove.mockResolvedValue(true);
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
    expect(screen.getByText("No event types yet.")).toBeInTheDocument();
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
