import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Directory, DirectoryRow } from "@repo/hooks";
import { OrderView } from "./order-view";

/**
 * The Directory's order view (#6529): the grips a `members:order` holder
 * drags by (here through the grip's arrow keys, the same `onMove` a drop
 * calls), the save, its Undo and a refused save, and the class tools.
 * `useDirectory`'s `order.drop` has its own spec in `@repo/hooks`.
 */

const state = vi.hoisted(() => ({
  offline: false,
  classes: [
    { id: "c1", name: "Spring 2025" },
    { id: "c2", name: "Fall 2025" },
  ] as { id: string; name: string }[],
  moveClass: vi.fn(),
  createClass: vi.fn(),
  deleteClass: vi.fn(),
  renameClass: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/hooks")>();
  const mutation = (fn: ReturnType<typeof vi.fn>) => ({
    mutateAsync: fn,
    isPending: false,
  });
  return {
    ...actual,
    usePledgeClassOrder: () => ({
      read: { data: state.classes },
      classes: state.classes,
      saving: false,
      move: state.moveClass,
    }),
    useCreatePledgeClass: () => mutation(state.createClass),
    useDeletePledgeClass: () => mutation(state.deleteClass),
    useRenamePledgeClass: () => mutation(state.renameClass),
    useMemberDisplayNames: () => ({
      avatarFor: () => null,
      avatarTintFor: () => null,
    }),
  };
});

function row(userId: string, name: string, rank: number | null): DirectoryRow {
  return {
    member: {
      id: `m-${userId}`,
      user_id: userId,
    } as DirectoryRow["member"],
    name,
    line: null,
    columns: { office: null, className: null, year: null },
    emailLocked: false,
    missingBase: false,
    lineReady: true,
    pending: false,
    rank,
    tied: rank === null ? 0 : 1,
    figure: null,
    own: false,
  };
}

const drop = vi.fn();

function directory(
  overrides: { draggable?: boolean; canOrder?: boolean } = {},
): Directory {
  const { draggable = true, canOrder = true } = overrides;
  return {
    classWord: "Pledge class",
    read: {
      data: [
        { pledge_class_id: "c1" },
        { pledge_class_id: "c1" },
        { pledge_class_id: "c2" },
      ],
    },
    can: {
      invite: false,
      giveRole: false,
      order: canOrder,
      seesPhoneReach: false,
    },
    order: { can: canOrder, draggable, saving: false, error: null, drop },
    classSections: [
      {
        key: "c1",
        title: "Spring 2025",
        rows: [row("u1", "Aaron Blake", 1), row("u2", "Ben Castillo", 2)],
      },
      { key: "c2", title: "Fall 2025", rows: [row("u3", "Cole Hart", 3)] },
      {
        key: "none",
        title: "No pledge class",
        rows: [row("u4", "Dev Patel", null)],
      },
    ],
  } as unknown as Directory;
}

function view(dir: Directory = directory()) {
  return render(<OrderView dir={dir} openId={null} onOpen={vi.fn()} />);
}

const grip = (name: string) =>
  screen.getByRole("button", { name: `Reorder ${name}` });

describe("OrderView", () => {
  beforeEach(() => {
    state.offline = false;
    for (const fn of [
      state.moveClass,
      state.createClass,
      state.deleteClass,
      state.renameClass,
      drop,
      toast,
    ]) {
      fn.mockReset();
      fn.mockResolvedValue(undefined);
    }
  });
  afterEach(cleanup);

  it("leads each row with its place and a grip, always shown", () => {
    view();
    for (const name of [
      "Aaron Blake",
      "Ben Castillo",
      "Cole Hart",
      "Dev Patel",
    ]) {
      expect(grip(name)).toBeVisible();
    }
    // The classes' own grips, to put the classes in order.
    expect(grip("Spring 2025")).toBeInTheDocument();
    expect(grip("Fall 2025")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("draws no grips without the drag (no permission, a filter or a search)", () => {
    view(directory({ draggable: false }));
    expect(screen.queryAllByRole("button", { name: /^Reorder/ })).toHaveLength(
      0,
    );
    expect(screen.getByText("Aaron Blake")).toBeInTheDocument();
  });

  it("saves a move inside a class, and its toast's Undo puts it back", async () => {
    const undo = vi.fn().mockResolvedValue(undefined);
    drop.mockResolvedValue(undo);
    view();
    grip("Aaron Blake").focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(drop).toHaveBeenCalledWith("u1", "c1", 1);
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    const shown = toast.mock.calls[0]![0] as {
      line: string;
      action: { label: string; onAction: () => void };
    };
    expect(shown.line).toBe("Moved Aaron Blake");
    expect(shown.action.label).toBe("Undo");
    shown.action.onAction();
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it("moves a member past the heading into the next class, first in it", async () => {
    drop.mockResolvedValue(null);
    view();
    grip("Ben Castillo").focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(drop).toHaveBeenCalledWith("u2", "c2", 0);
    // Nothing changed: no toast.
    expect(toast).not.toHaveBeenCalled();
  });

  it("gives a member with no class the class they are dragged into", async () => {
    drop.mockResolvedValue(vi.fn());
    view();
    grip("Dev Patel").focus();
    await userEvent.keyboard("{ArrowUp}");
    // Up past the no-class heading: last in Fall 2025.
    expect(drop).toHaveBeenCalledWith("u4", "c2", 1);
  });

  it("never orders a member into the no-class section", async () => {
    view();
    grip("Cole Hart").focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(drop).not.toHaveBeenCalled();
  });

  it("says a refused move in plain words, a 409 as someone else's change", async () => {
    drop.mockRejectedValue({ status: 409 });
    view();
    grip("Aaron Blake").focus();
    await userEvent.keyboard("{ArrowDown}");
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Someone changed this order. Reload and try again.",
        }),
      ),
    );
  });

  it("moves a class one place by its heading's arrows", async () => {
    view();
    grip("Spring 2025").focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(state.moveClass).toHaveBeenCalledWith(0, 1);
  });

  it("hides the class tools from a member without members:order", () => {
    view(directory({ draggable: false, canOrder: false }));
    expect(
      screen.queryByRole("button", { name: "More for Spring 2025" }),
    ).toBeNull();
    expect(
      screen.queryByRole("textbox", { name: "Add Pledge class" }),
    ).toBeNull();
  });

  it("adds a class at the end of the list", async () => {
    view();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Add Pledge class" }),
      "Spring 2026{Enter}",
    );
    expect(state.createClass).toHaveBeenCalledWith("Spring 2026");
  });

  it("renames a class from its heading's menu", async () => {
    view();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Fall 2025" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Rename" }),
    );
    const dialog = await screen.findByRole("dialog");
    const name = within(dialog).getByRole("textbox", { name: "Name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Autumn 2025{Enter}");
    expect(state.renameClass).toHaveBeenCalledWith({
      id: "c2",
      name: "Autumn 2025",
    });
  });

  it("deletes a class only after asking, saying who it leaves without one", async () => {
    view();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Spring 2025" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Delete Spring 2025" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(/Its 2 members are left/),
    ).toBeInTheDocument();
    expect(state.deleteClass).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete Spring 2025" }),
    );
    expect(state.deleteClass).toHaveBeenCalledWith("c1");
  });
});
