import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveTaskPhoto } from "@repo/hooks";
import { RESOURCES_WORDS } from "@repo/hooks/resources-view";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import {
  CONTROL_WORDS,
  MESSAGE_WORDS,
  PHOTO_LOAD_FAILED,
  PHOTOS_COPY,
} from "@repo/validation";
import { HandedIn } from "./task-proof";

/**
 * A task's handed-in photos open large (#6770), with Download beside the
 * close: the arrows and the arrow keys step and wrap, Escape closes, and
 * Download saves the bytes (the link is served inline), or opens the photo
 * in a tab when it can't.
 */
const download = vi.hoisted(() => vi.fn());
const toasts = vi.hoisted(() => [] as string[]);
const links = vi.hoisted(() => ({ refused: "" }));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useTaskPhotoUrl: (_taskId: string, photo: LiveTaskPhoto | null) => ({
    data:
      photo && photo.id !== links.refused
        ? `https://signed.test/${photo.id}?token=abc`
        : undefined,
    isError: photo?.id === links.refused,
  }),
}));
vi.mock("../download", () => ({ downloadBlob: download }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (message: { line: string }) => toasts.push(message.line),
  ),
}));

const photo = (id: string): LiveTaskPhoto => ({
  id,
  kind: "proof",
  storage_path: `t-1/${id}.jpg`,
});

function renderHandedIn(onContextMenu = vi.fn()) {
  render(
    <div onContextMenu={onContextMenu}>
      <HandedIn
        taskId="t-1"
        title="Submit your spring housing form"
        handedIn={{
          line: "Jordan Ellis marked it done today",
          photos: [photo("p1"), photo("p2"), photo("p3")],
          link: null,
          note: null,
        }}
      />
    </div>,
  );
  return onContextMenu;
}

beforeEach(() => {
  download.mockReset();
  toasts.length = 0;
  links.refused = "";
  vi.stubGlobal("fetch", vi.fn());
  vi.spyOn(window, "open").mockReturnValue({ opener: window } as Window);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a task's photo viewer on web", () => {
  it("opens the pressed photo with the task's title, its place, and Download", async () => {
    const user = userEvent.setup();
    renderHandedIn();
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(
      screen.getByRole("button", { name: TASK_PAGE_WORDS.proofPhoto(2, 3) }),
    );

    const dialog = screen.getByRole("dialog", {
      name: TASK_PAGE_WORDS.proofPhoto(2, 3),
    });
    expect(
      within(dialog).getByText("Submit your spring housing form"),
    ).toBeTruthy();
    expect(
      within(dialog).getByText(MESSAGE_WORDS.photoPlace(2, 3)),
    ).toBeTruthy();
    expect(within(dialog).getByRole("img").getAttribute("src")).toBe(
      "https://signed.test/p2?token=abc",
    );
    expect(
      within(dialog).getByRole("button", { name: PHOTOS_COPY.download }),
    ).toBeTruthy();
  });

  it("says a photo whose link couldn't be read didn't load", async () => {
    links.refused = "p2";
    const user = userEvent.setup();
    renderHandedIn();
    await user.click(
      screen.getByRole("button", { name: TASK_PAGE_WORDS.proofPhoto(1, 3) }),
    );
    await user.keyboard("{ArrowRight}");
    expect(
      within(screen.getByRole("dialog")).getByText(PHOTO_LOAD_FAILED),
    ).toBeTruthy();
  });

  it("steps with the arrows and the arrow keys, wrapping, and closes on Escape", async () => {
    const user = userEvent.setup();
    renderHandedIn();
    await user.click(
      screen.getByRole("button", { name: TASK_PAGE_WORDS.proofPhoto(3, 3) }),
    );
    const dialog = () => screen.getByRole("dialog");

    await user.click(
      within(dialog()).getByRole("button", { name: MESSAGE_WORDS.nextPhoto }),
    );
    expect(
      within(dialog()).getByText(MESSAGE_WORDS.photoPlace(1, 3)),
    ).toBeTruthy();

    fireEvent.keyDown(dialog(), { key: "ArrowLeft" });
    expect(
      within(dialog()).getByText(MESSAGE_WORDS.photoPlace(3, 3)),
    ).toBeTruthy();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes from its close", async () => {
    const user = userEvent.setup();
    renderHandedIn();
    await user.click(
      screen.getByRole("button", { name: TASK_PAGE_WORDS.proofPhoto(1, 3) }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: CONTROL_WORDS.close,
      }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("downloads the photo's bytes under an image type's own extension", async () => {
    const blob = new Blob(["x"], { type: "image/png" });
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      blob: () => Promise.resolve(blob),
    } as Response);
    const user = userEvent.setup();
    renderHandedIn();
    await user.click(
      screen.getByRole("button", { name: TASK_PAGE_WORDS.proofPhoto(1, 3) }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: PHOTOS_COPY.download,
      }),
    );
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenCalledWith("https://signed.test/p1?token=abc");
    expect(download.mock.calls[0]![1]).toBe("task-photo.png");
    expect(window.open).not.toHaveBeenCalled();
  });

  it("says so when the photo's link has run out", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 403 } as Response);
    const user = userEvent.setup();
    renderHandedIn();
    await user.click(
      screen.getByRole("button", { name: TASK_PAGE_WORDS.proofPhoto(1, 3) }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: PHOTOS_COPY.download,
      }),
    );
    await waitFor(() => expect(toasts).toEqual([RESOURCES_WORDS.cantDownload]));
    expect(window.open).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it("opens the photo in a tab when the page can't fetch its bytes", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    renderHandedIn();
    await user.click(
      screen.getByRole("button", { name: TASK_PAGE_WORDS.proofPhoto(1, 3) }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: PHOTOS_COPY.download,
      }),
    );
    await waitFor(() =>
      expect(window.open).toHaveBeenCalledWith(
        "https://signed.test/p1?token=abc",
        "_blank",
      ),
    );
    expect(vi.mocked(window.open).mock.results[0]!.value.opener).toBeNull();
    expect(download).not.toHaveBeenCalled();
    expect(toasts).toEqual([]);
  });

  it("says so when a popup blocker refuses that tab too", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    vi.mocked(window.open).mockReturnValue(null);
    const user = userEvent.setup();
    renderHandedIn();
    await user.click(
      screen.getByRole("button", { name: TASK_PAGE_WORDS.proofPhoto(1, 3) }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: PHOTOS_COPY.download,
      }),
    );
    await waitFor(() => expect(toasts).toEqual([RESOURCES_WORDS.cantDownload]));
  });

  it("gives the focus back to the thumbnail of the photo it was showing", async () => {
    const user = userEvent.setup();
    renderHandedIn();
    await user.click(
      screen.getByRole("button", { name: TASK_PAGE_WORDS.proofPhoto(1, 3) }),
    );
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowRight" });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowRight" });
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: TASK_PAGE_WORDS.proofPhoto(3, 3) }),
      ),
    );
  });

  it("keeps a right-click inside to itself, so no parent menu opens", async () => {
    const user = userEvent.setup();
    const parentMenu = renderHandedIn();
    await user.click(
      screen.getByRole("button", { name: TASK_PAGE_WORDS.proofPhoto(1, 3) }),
    );
    fireEvent.contextMenu(within(screen.getByRole("dialog")).getByRole("img"));
    expect(parentMenu).not.toHaveBeenCalled();
  });
});
