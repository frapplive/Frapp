import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const viewer = vi.hoisted(() => ({ id: "viewer-1" as string | null }));
vi.mock("@repo/hooks", () => ({ useViewerUserId: () => viewer.id }));

import {
  listLayoutStorageKey,
  useListLayout,
  readListLayout,
  resetListLayoutForTests,
  writeListLayout,
} from "@/lib/list-layout";

afterEach(() => {
  window.localStorage.clear();
  resetListLayoutForTests();
  viewer.id = "viewer-1";
  vi.restoreAllMocks();
});

describe("list-layout (#4175)", () => {
  it("keeps the pick per screen and per viewer", () => {
    writeListLayout("tasks", "viewer-1", "grid");
    expect(
      window.localStorage.getItem(listLayoutStorageKey("tasks", "viewer-1")),
    ).toBe("grid");
    expect(readListLayout("tasks", "viewer-1")).toBe("grid");
    expect(readListLayout("tasks", "viewer-2")).toBeNull();
    expect(readListLayout("tasks", null)).toBeNull();
  });

  it("reads an unknown stored value as nothing stored", () => {
    window.localStorage.setItem(
      listLayoutStorageKey("tasks", "viewer-1"),
      "calendar",
    );
    expect(readListLayout("tasks", "viewer-1")).toBeNull();
  });

  it("still switches before the viewer is known, and stores it once they are", () => {
    writeListLayout("tasks", null, "grid");
    expect(readListLayout("tasks", null)).toBe("grid");
    // Nothing stored for them yet, so the early pick stands.
    expect(readListLayout("tasks", "viewer-1")).toBe("grid");
    writeListLayout("tasks", "viewer-1", "list");
    expect(readListLayout("tasks", "viewer-1")).toBe("list");
    expect(
      window.localStorage.getItem(listLayoutStorageKey("tasks", "viewer-1")),
    ).toBe("list");
  });

  it("holds a pick in memory when storage refuses it", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    writeListLayout("tasks", "viewer-1", "grid");
    expect(readListLayout("tasks", "viewer-1")).toBe("grid");
  });
});

/** The hook as a screen uses it: the layout, and a way to pick Grid. */
function Probe() {
  const [layout, setLayout] = useListLayout("tasks");
  return (
    <button type="button" onClick={() => setLayout("grid")}>
      {layout}
    </button>
  );
}

describe("useListLayout", () => {
  it("opens on the screen's default, and remembers Grid once picked", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Probe />);
    expect(screen.getByRole("button")).toHaveTextContent("list");

    await user.click(screen.getByRole("button"));
    expect(screen.getByRole("button")).toHaveTextContent("grid");
    unmount();

    render(<Probe />);
    expect(screen.getByRole("button")).toHaveTextContent("grid");
  });

  it("switches while the viewer's id hasn't loaded", async () => {
    viewer.id = null;
    const user = userEvent.setup();
    render(<Probe />);
    await user.click(screen.getByRole("button"));
    expect(screen.getByRole("button")).toHaveTextContent("grid");
  });

  it("follows a pick made in another tab", () => {
    render(<Probe />);
    act(() => {
      window.localStorage.setItem(
        listLayoutStorageKey("tasks", "viewer-1"),
        "grid",
      );
      window.dispatchEvent(new StorageEvent("storage"));
    });
    expect(screen.getByRole("button")).toHaveTextContent("grid");
  });
});
