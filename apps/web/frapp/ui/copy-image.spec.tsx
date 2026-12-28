import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHOTO_MAX_EDGE, PHOTOS_COPY } from "@repo/validation";
import { canCopyImages, copyImage, useCopyImage } from "./copy-image";
import { PhotoViewer } from "@repo/ui/web/photo-viewer";
import { writeClipboard } from "@repo/ui/web/copy";

/**
 * Copy Image on web (#8634). jsdom has no picture clipboard, no
 * `createImageBitmap` and no canvas that encodes, so each is stubbed: what
 * these pin is what is handed to the clipboard and when, what is said, and
 * what is recorded. Real pixels are the browser's.
 */
const events = vi.hoisted(() => [] as [string, Record<string, unknown>][]);
const toasts = vi.hoisted(() => [] as string[]);
/** The last error toast's Try again. */
const retry = vi.hoisted(() => ({
  now: undefined as (() => void) | undefined,
}));
vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/observability/identified-posthog")
  >()),
  captureUiEvent: (event: string, properties: Record<string, unknown>) =>
    events.push([event, properties]),
}));
vi.mock("@repo/ui/web/toast", () => ({
  toast: (message: { line: string }) => toasts.push(message.line),
  errorToast: (message: { line: string; retry?: () => void }) => {
    toasts.push(message.line);
    retry.now = message.retry;
  },
}));

const LINK = "https://storage.example.test/signed/p1?token=secret";

/** Reads the picture it was given, as a browser's does before it writes. */
const write = vi.fn(async (items: { data: Record<string, Promise<Blob>> }[]) =>
  Promise.all(items.map((item) => item.data["image/png"])),
);
let drawn: { width: number; height: number } | null;

function photo(type: string, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: status === 200,
      status,
      blob: async () => new Blob(["bytes"], { type }),
    })),
  );
}

beforeEach(() => {
  events.length = 0;
  toasts.length = 0;
  drawn = null;
  write.mockClear();
  vi.stubGlobal(
    "ClipboardItem",
    class {
      constructor(public data: Record<string, Promise<Blob>>) {}
    },
  );
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { write },
  });
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width: 4032, height: 3024, close: vi.fn() })),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      const { width, height } = this;
      return {
        drawImage: () => {
          drawn = { width, height };
        },
      } as never;
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
    (done, type) => done(new Blob(["png"], { type })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("copyImage", () => {
  it("puts a photograph on the clipboard as a PNG, upright and at the phone's photo size", async () => {
    photo("image/jpeg");
    await copyImage(LINK);
    const [picture] = await write.mock.results[0]!.value;
    expect(picture.type).toBe("image/png");
    expect(createImageBitmap).toHaveBeenCalledWith(expect.any(Blob), {
      imageOrientation: "from-image",
    });
    expect(drawn).toEqual({
      width: PHOTO_MAX_EDGE,
      height: (PHOTO_MAX_EDGE * 3) / 4,
    });
    expect(toasts).toEqual([PHOTOS_COPY.imageCopied]);
    expect(events).toEqual([["copied", { target: "Copy Image", ok: true }]]);
  });

  it("copies a PNG as it is", async () => {
    photo("image/png");
    await copyImage(LINK);
    expect(createImageBitmap).not.toHaveBeenCalled();
    expect((await write.mock.results[0]!.value)[0].type).toBe("image/png");
  });

  it("starts the write inside the press, before the photo is read (Safari)", () => {
    photo("image/png");
    void copyImage(LINK);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["download", () => photo("image/jpeg", 400)],
    [
      "convert",
      () => {
        photo("image/jpeg");
        vi.mocked(createImageBitmap).mockRejectedValue(new Error("not one"));
      },
    ],
    [
      "refused",
      () => {
        photo("image/png");
        write.mockRejectedValueOnce(new Error("NotAllowedError"));
      },
    ],
  ])(
    "says so, with Try again, and records why when it fails: %s",
    async (why, breaks) => {
      breaks();
      await copyImage(LINK);
      expect(toasts).toEqual([PHOTOS_COPY.copyImageFailed]);
      expect(retry.now).toBeTypeOf("function");
      expect(events).toEqual([
        ["copied", { target: "Copy Image", ok: false, why }],
      ]);
      expect(JSON.stringify(events)).not.toContain("token");
    },
  );
});

describe("a copy with something newer after it", () => {
  it("never lands over words copied since, and leaves the word to them", async () => {
    photo("image/png");
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { write, writeText },
    });
    const copying = copyImage(LINK);
    await writeClipboard("Friday at 7", "Copy text");
    await copying;
    await expect(write.mock.results[0]!.value).rejects.toBeInstanceOf(Error);
    expect(toasts).toEqual([]);
    expect(events).toContainEqual([
      "copied",
      { target: "Copy Image", ok: false, why: "replaced" },
    ]);
  });
});

describe("the viewers' Copy Image button", () => {
  function Shown({ url }: { url: string | null }) {
    const copy = useCopyImage(url);
    return (
      <PhotoViewer
        photos={[{ id: "a", label: "Photo A", original: url }]}
        openId="a"
        onShow={vi.fn()}
        onClose={vi.fn()}
        title="Spring formal"
        tileAttribute="data-tile"
        actions={copy ? [copy] : []}
      />
    );
  }

  it("is left out where the browser can't copy a picture", () => {
    vi.stubGlobal("ClipboardItem", undefined);
    expect(canCopyImages()).toBe(false);
    render(<Shown url={LINK} />);
    expect(screen.queryByRole("button", { name: "Copy Image" })).toBeNull();
  });

  it("copies the photo shown once, greyed while it is on the way", async () => {
    photo("image/png");
    let land = () => undefined as void;
    write.mockImplementationOnce(
      () => new Promise((done) => (land = () => done([]))),
    );
    render(<Shown url={LINK} />);
    const button = screen.getByRole("button", { name: "Copy Image" });
    await userEvent.click(button);
    await userEvent.click(button);
    expect(write).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveFocus();
    await act(async () => land());
    expect(button).not.toHaveAttribute("aria-disabled");
  });

  it("waits for a photo whose link isn't read yet", async () => {
    render(<Shown url={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Copy Image" }));
    expect(write).not.toHaveBeenCalled();
  });
});
