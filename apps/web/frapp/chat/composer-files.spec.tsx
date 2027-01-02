import { controlHeightToken } from "@/tests/control-height";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GifResult } from "@repo/hooks";
import type { ComposerSent } from "@repo/hooks/use-composer";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import {
  COMPOSER_SIZED_PARTS,
  statesFor,
  composerStateSends,
  composerStateTarget,
  type ComposerState,
} from "@repo/chat-core/composer-states";
import { failingOnline } from "@repo/chat-core/test/staged-file";
import { composerAnatomy, size } from "@repo/theme/tokens";
import {
  composerCardSendError,
  gifComposerCard,
} from "@repo/chat-core/composer-card";
import {
  acceptAttribute,
  ASK_COPY,
  ASK_POST_COPY,
  COMPOSER_CARD_WORDS,
  COMPOSER_WORDS,
  CREATE_CARD_WORDS,
  GIF_PICKER_WORDS,
  type AskAccess,
} from "@repo/validation";
import { Pane } from "../ui/pane";
import { Composer } from "./composer";
import { ComposerClosed } from "./composer-held";
import type { ComposerCreate } from "./composer-plus";
import { resetStagedFilesForTests } from "./staged-files";
import { REACH_CLASS } from "@repo/ui/web/focus";
import { emojiSources, notoPath } from "@/tests/emoji";

/**
 * The composer's plus, step 3b of #6450 (R6Composer): Photo and GIF, the
 * photos waiting inside the box with their own remove, a pasted or dropped
 * file, and Send waiting for an upload. The upload itself is today's
 * (`useRequestChatUploadUrls`, the signed PUT), stubbed here.
 */
const hooks = vi.hoisted(() => ({
  gifs: { available: true, provider: "KLIPY" },
  mint: vi.fn(),
  put: vi.fn(),
  favorites: [] as GifResult[],
  results: [] as GifResult[],
  askAccess: "no" as AskAccess,
}));

// Whether this member has Ask (#7370), as `AskHost` would say.
vi.mock("../ask/ask-in-channel", () => ({
  useChannelAskAccess: () => hooks.askAccess,
}));

// How wide the box is drawn: jsdom lays nothing out.
const box = vi.hoisted(() => ({ width: null as number | null }));
vi.mock("../ui/element-width", async () => {
  const { useRef } = await import("react");
  return {
    useElementWidth: () => ({ ref: useRef(null), width: box.width }),
  };
});

const toast = vi.hoisted(() => vi.fn());
const toastDown = vi.hoisted(() => vi.fn());

const { taskLabelForStub, refreshTaskMentionsStub } = vi.hoisted(() => ({
  taskLabelForStub: () => "+Task",
  refreshTaskMentionsStub: () => undefined,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useGifAvailability: () => hooks.gifs,
  useRequestChatUploadUrls: () => ({ mutateAsync: hooks.mint }),
  useUploadSignedUrl: () => ({ mutateAsync: hooks.put }),
  useAutoplayGifs: () => true,
}));
vi.mock("@repo/hooks/autoplay-gifs", () => ({ useAutoplayGifs: () => true }));
vi.mock("@repo/hooks/use-gifs", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGifSearch: () => ({
    results: hooks.results,
    isLoading: false,
    isError: false,
    isSearching: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }),
  useGifFavorites: () => ({
    favorites: hooks.favorites,
    isStarred: () => false,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useToggleGifFavorite: () => ({ mutate: vi.fn() }),
}));
// An edit's `+` links read as the label a pick writes (#6990).
vi.mock("@repo/hooks/record-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // The `+` list's reads, which need a query client.
  useRecordMentionsOn: () => ({
    tasks: false,
    events: false,
    documents: false,
    any: false,
  }),
  useRecordMentionOptions: () => ({ options: [], isLoading: false }),
  useRecordMentionLabelFor: () => taskLabelForStub,
}));
// What went out, for the tasks it links (#7062).
vi.mock("@repo/hooks/task-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefreshTaskMentionsAfterSend: () => refreshTaskMentionsStub,
}));

const mocks = vi.hoisted(() => ({
  prepareChatVideo: vi.fn(),
  uploadChatVideo: vi.fn(),
}));

vi.mock("./video-prepare", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./video-prepare")>()),
  prepareChatVideo: mocks.prepareChatVideo,
}));

vi.mock("@/lib/chat/chat-upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/chat-upload")>()),
  uploadChatVideo: mocks.uploadChatVideo,
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast, toastDown),
}));

beforeEach(() => {
  hooks.askAccess = "no";
  box.width = null;
  hooks.gifs = { available: true, provider: "KLIPY" };
  hooks.results = [];
  let next = 0;
  hooks.mint.mockImplementation(
    async ({ body }: { body: { files: unknown[] } }) => ({
      tickets: body.files.map(() => {
        next += 1;
        return {
          upload_url: `https://storage.test/put/${next}`,
          storage_path: `chat/c1/${next}.png`,
        };
      }),
    }),
  );
  hooks.put.mockResolvedValue(undefined);
  mocks.prepareChatVideo.mockReset();
  mocks.uploadChatVideo.mockReset();
  toast.mockReset();
  URL.createObjectURL = vi.fn(() => "blob:picked");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  resetStagedFilesForTests();
});

function photo(name = "beach.png", type = "image/png", bytes = 1200) {
  return new File([new Uint8Array(bytes)], name, { type });
}

function Harness({
  uploadTo = "c1",
  onSend = vi.fn(),
  onSendGif,
  target = null,
  create,
  ...rest
}: Pick<ComponentProps<typeof Composer>, "sendsAhead" | "offline"> & {
  uploadTo?: string | null;
  onSend?: (
    text: string,
    attachments: unknown[],
  ) => void | Promise<ComposerSent>;
  onSendGif?: (gif: unknown) => void;
  target?: ComposerTarget | null;
  create?: ComposerCreate;
}) {
  const [draft, setDraft] = useState("");
  const zone = useRef<HTMLDivElement | null>(null);
  return (
    <div ref={zone} data-testid="zone">
      <p>the conversation</p>
      <Composer
        placeholder="Message # general"
        draft={draft}
        onDraftChange={setDraft}
        target={target}
        onCancelTarget={() => undefined}
        onSend={onSend}
        onSaveEdit={async () => undefined}
        onTyping={() => undefined}
        uploadTo={uploadTo}
        onSendGif={onSendGif}
        dropZone={zone}
        create={create}
        {...rest}
      />
    </div>
  );
}

/** The plus's forms for a member who may make all three, everything on. */
function creating(overrides: Partial<ComposerCreate> = {}): ComposerCreate {
  return {
    context: {
      forms: [
        { command: "poll", roleAllows: true },
        { command: "event", roleAllows: true },
        { command: "find_time", roleAllows: true },
        { command: "task", roleAllows: true },
      ],
      moduleStatus: "ready",
      isModuleEnabled: () => true,
      offline: false,
      roleRetryHint: "",
    },
    drafts: new Set(),
    onOpen: vi.fn(),
    ...overrides,
  };
}

async function openPlus(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: COMPOSER_WORDS.add }));
  return screen.findByRole("menu");
}

function fileInput(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("no file input");
  return input;
}

function send() {
  return screen.getByRole("button", { name: COMPOSER_WORDS.send });
}

// #7560: the box keeps one line's pill but stops its corner there as a long
// draft grows, so it reads as a rounded rectangle, not a stretched capsule.
describe("the composer's box", () => {
  it("takes the composer's corner, not a search field's round ends", () => {
    render(<Harness />);
    const classes: string[] = [];
    for (
      let node: HTMLElement | null =
        screen.getByPlaceholderText("Message # general");
      node;
      node = node.parentElement
    ) {
      classes.push(node.className);
    }
    expect(classes.some((name) => name.includes("fr:rounded-composer"))).toBe(
      true,
    );
    expect(classes.some((name) => name.includes("fr:rounded-field"))).toBe(
      false,
    );
  });

  it.each([
    ["fill", "fr:px-pane-pad"],
    ["side", "fr:px-side-pane-pad"],
  ] as const)("keeps the title's edge in a %s pane", (width, edge) => {
    const { container } = render(
      <Pane width={width}>
        <Harness />
        <ComposerClosed line="Closed" />
      </Pane>,
    );
    const field = screen.getByPlaceholderText("Message # general");
    const held = container.querySelector('[data-part="held"]')!;
    expect(field.closest("[data-toast-clears]")).toHaveClass(edge);
    expect(held.parentElement).toHaveClass(edge);
  });

  // #7599: the plus sits flush in the box's end as Send does, concentric with
  // its corner: a circle on Soft, never the button's squarer corner.
  it("draws the plus with the corner concentric with the box", () => {
    render(<Harness onSendGif={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: COMPOSER_WORDS.add }),
    ).toHaveClass("ui-icon-button-frame--corner-flush");
  });
});

describe("a box too narrow for one row (#8151)", () => {
  const shape = () =>
    document.querySelector('[data-part="box"]')?.getAttribute("data-shape");

  it("puts the tools under the words while there are any", async () => {
    box.width = composerAnatomy.stackBelow - 1;
    const user = userEvent.setup();
    render(<Harness />);
    const field = screen.getByRole("textbox");
    expect(shape()).toBe("row");
    await user.type(field, "Hi");
    expect(shape()).toBe("stacked");
    // The same field, still being written in, and every tool still there.
    expect(screen.getByRole("textbox")).toBe(field);
    expect(field).toHaveFocus();
    for (const name of [
      COMPOSER_WORDS.add,
      COMPOSER_WORDS.emoji,
      COMPOSER_WORDS.send,
    ]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    // Tab moves as it is drawn: the words, then the plus under them (#8151).
    await user.tab();
    expect(
      screen.getByRole("button", { name: COMPOSER_WORDS.add }),
    ).toHaveFocus();
    act(() => field.focus());
    // A press on a tool takes the field's focus: nothing moves under it.
    act(() => field.blur());
    expect(shape()).toBe("stacked");
    await user.clear(field);
    expect(shape()).toBe("row");
  });

  // The quote (#8755) and the two rows meet here: it stays first in the box,
  // and the words keep a line of their own under it, with or without a plus.
  it.each([
    ["a reply", "reply"],
    ["an edit", "edit"],
  ] as const)("keeps %s over the words, and the tools under", (_name, kind) => {
    box.width = composerAnatomy.stackBelow - 1;
    render(
      <Harness
        target={
          kind === "reply"
            ? { kind, messageId: "m1", name: "Alex", text: "hi" }
            : { kind, messageId: "m1", text: "hey" }
        }
      />,
    );
    expect(shape()).toBe("stacked");
    const quote = document.querySelector('[data-part="box"] > [data-part]')!;
    expect(quote).toHaveAttribute("data-part", "quote");
    const field = screen.getByRole("textbox");
    const save = screen.getByRole("button", {
      name: kind === "edit" ? COMPOSER_WORDS.saveEdit : COMPOSER_WORDS.send,
    });
    const drawn = [
      quote,
      field,
      kind === "reply"
        ? screen.getByRole("button", { name: COMPOSER_WORDS.add })
        : null,
      screen.getByRole("button", { name: COMPOSER_WORDS.emoji }),
      save,
    ].filter((node) => node !== null);
    for (const [at, node] of drawn.slice(1).entries()) {
      expect(
        drawn[at]!.compareDocumentPosition(node) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    // One start for the words, never the one row's and the two rows' at once.
    const place = field.parentElement!.className.split(/\s+/);
    expect(place).toContain("fr:px-3.5");
    expect(place).not.toContain("fr:pl-3.5");
  });

  it("stays one row where there is room for it", async () => {
    box.width = composerAnatomy.stackBelow;
    render(<Harness />);
    await userEvent.setup().type(screen.getByRole("textbox"), "Hi");
    expect(shape()).toBe("row");
  });
});

describe("the composer's plus", () => {
  it("offers Photo and GIF, the two things 3b adds", async () => {
    const user = userEvent.setup();
    render(<Harness onSendGif={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: COMPOSER_WORDS.add }));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((row) => row.textContent),
    ).toEqual([COMPOSER_WORDS.photo, COMPOSER_WORDS.gif]);
  });

  it("opens the file picker from Photo, accepting images and chat video types", async () => {
    const user = userEvent.setup();
    render(<Harness onSendGif={vi.fn()} />);
    const input = fileInput();
    expect(input.accept).toBe(`image/*,${acceptAttribute("video")}`);
    const click = vi.spyOn(input, "click").mockImplementation(() => {});
    await user.click(screen.getByRole("button", { name: COMPOSER_WORDS.add }));
    await user.click(
      await screen.findByRole("menuitem", { name: COMPOSER_WORDS.photo }),
    );
    expect(click).toHaveBeenCalledOnce();
  });

  it("opens the GIF picker from GIF, and Escape puts the cursor back in the field", async () => {
    const user = userEvent.setup();
    render(<Harness onSendGif={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: COMPOSER_WORDS.add }));
    await user.click(
      await screen.findByRole("menuitem", { name: COMPOSER_WORDS.gif }),
    );
    expect(
      await screen.findByRole("searchbox", {
        name: GIF_PICKER_WORDS.field("KLIPY"),
      }),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.queryByRole("searchbox", {
          name: GIF_PICKER_WORDS.field("KLIPY"),
        }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("textbox")).toHaveFocus();
  });

  it("keeps the field in place when GIFs turn up after it, so its cursor stays", () => {
    hooks.gifs = { available: false, provider: "" };
    const { rerender } = render(<Harness onSendGif={vi.fn()} />);
    const field = screen.getByRole("textbox");
    hooks.gifs = { available: true, provider: "KLIPY" };
    rerender(<Harness onSendGif={vi.fn()} />);
    expect(screen.getByRole("textbox")).toBe(field);
  });

  it("leaves GIF out where the server has no GIF search", async () => {
    hooks.gifs = { available: false, provider: "" };
    const user = userEvent.setup();
    render(<Harness onSendGif={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: COMPOSER_WORDS.add }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(1);
  });

  it("opens the GIF picker itself where a GIF is all it adds, and a pick sends it", async () => {
    const gif: GifResult = {
      id: "g1",
      title: "thumbs up",
      preview: {
        url: "https://static.klipy.com/p.webp",
        width: 100,
        height: 80,
      },
      full: { url: "https://static.klipy.com/f.webp", width: 400, height: 320 },
      token: "signed",
    };
    hooks.results = [gif];
    const onSendGif = vi.fn();
    const user = userEvent.setup();
    render(<Harness uploadTo={null} onSendGif={onSendGif} />);
    // #7599: this plus sits flush in the box's end too.
    expect(
      screen.getByRole("button", { name: COMPOSER_WORDS.sendGif }),
    ).toHaveClass("ui-icon-button-frame--corner-flush");
    await user.click(
      screen.getByRole("button", { name: COMPOSER_WORDS.sendGif }),
    );
    expect(
      await screen.findByRole("searchbox", {
        name: GIF_PICKER_WORDS.field("KLIPY"),
      }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: GIF_PICKER_WORDS.send("thumbs up") }),
    );
    expect(onSendGif).toHaveBeenCalledWith({
      provider: "klipy",
      id: "g1",
      title: "thumbs up",
      url: "https://static.klipy.com/f.webp",
      width: 400,
      height: 320,
      token: "signed",
    });
  });

  it("isn't there with nothing to add, nor while editing", () => {
    hooks.gifs = { available: false, provider: "" };
    const { rerender } = render(<Harness uploadTo={null} />);
    expect(
      screen.queryByRole("button", { name: COMPOSER_WORDS.add }),
    ).not.toBeInTheDocument();
    hooks.gifs = { available: true, provider: "KLIPY" };
    rerender(
      <Harness
        onSendGif={vi.fn()}
        target={{ kind: "edit", messageId: "m1", text: "hey" }}
      />,
    );
    expect(
      screen.queryByRole("button", { name: COMPOSER_WORDS.add }),
    ).not.toBeInTheDocument();
  });
});

describe("photos waiting in the box", () => {
  it("draws a picked photo grey inside the box while it goes up, and Send waits for it", async () => {
    let land: () => void = () => undefined;
    hooks.put.mockImplementation(
      () => new Promise<void>((resolve) => (land = resolve)),
    );
    render(<Harness />);
    fireEvent.change(fileInput(), { target: { files: [photo()] } });
    const waiting = await screen.findByRole("img", {
      name: COMPOSER_WORDS.uploading("beach.png"),
    });
    expect(waiting.closest("li")).toHaveAttribute("aria-busy", "true");
    // Inside the box, over the row of the plus, the words and Send (#8179).
    const box = document.querySelector('[data-part="box"]');
    expect(box?.querySelector('[data-part="uploads"]')).toContainElement(
      waiting,
    );
    expect(
      box?.querySelector('[data-part="uploads"]')?.nextElementSibling,
    ).toHaveAttribute("data-part", "row");
    expect(send()).toHaveAttribute("aria-disabled", "true");
    await userEvent.setup().click(send());
    expect(screen.getByRole("status")).toHaveTextContent(
      COMPOSER_WORDS.stillUploading,
    );
    await act(async () => land());
    expect(
      await screen.findByRole("img", { name: "beach.png" }),
    ).toBeInTheDocument();
    expect(send()).toHaveAttribute("aria-disabled", "false");
  });

  it("sends at once where the files can follow: still going up, failed or offline (#9543)", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    hooks.put.mockImplementation(() => new Promise<void>(() => undefined));
    const { rerender } = render(<Harness sendsAhead onSend={onSend} />);
    fireEvent.change(fileInput(), { target: { files: [photo()] } });
    await screen.findByRole("progressbar");
    expect(send()).toHaveAttribute("aria-disabled", "false");

    // With no connection it waits, grey, with no ring to stand still.
    rerender(<Harness sendsAhead offline onSend={onSend} />);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: COMPOSER_WORDS.uploading("beach.png") }),
    ).toBeInTheDocument();
    await user.click(send());
    expect(onSend).toHaveBeenCalledWith("", [], [], []);

    hooks.mint.mockRejectedValue(new Error("Failed to fetch"));
    await act(() =>
      failingOnline(async () =>
        fireEvent.change(fileInput(), { target: { files: [photo("b.png")] } }),
      ),
    );
    expect(
      screen.getByRole("button", {
        name: COMPOSER_WORDS.uploadFailed("b.png"),
      }),
    ).toBeInTheDocument();
    await user.click(send());
    expect(onSend).toHaveBeenCalledTimes(2);
  });

  it("keeps Send, and its focus, when the upload it waits for lands (#6830)", async () => {
    let land: () => void = () => undefined;
    hooks.put.mockImplementation(
      () => new Promise<void>((resolve) => (land = resolve)),
    );
    render(<Harness />);
    fireEvent.change(fileInput(), { target: { files: [photo()] } });
    await screen.findByRole("img", {
      name: COMPOSER_WORDS.uploading("beach.png"),
    });
    const waiting = send();
    waiting.focus();
    expect(waiting).toHaveAccessibleDescription(COMPOSER_WORDS.stillUploading);
    await act(async () => land());
    await screen.findByRole("img", { name: "beach.png" });
    expect(send()).toBe(waiting);
    expect(document.activeElement).toBe(waiting);
    expect(waiting).toHaveAttribute("aria-disabled", "false");
  });

  it("fills a ring with what has gone up, and lets it go once the photo is in (#8179)", async () => {
    let tell: (sent: number) => void = () => undefined;
    let land: () => void = () => undefined;
    hooks.put.mockImplementation(
      ({ onProgress }: { onProgress?: (sent: number) => void }) =>
        new Promise<void>((resolve) => {
          if (onProgress) tell = onProgress;
          land = resolve;
        }),
    );
    render(<Harness />);
    fireEvent.change(fileInput(), { target: { files: [photo()] } });
    const ring = await screen.findByRole("progressbar", {
      name: COMPOSER_WORDS.uploadProgress,
    });
    expect(ring).toHaveAttribute("aria-valuenow", "0");
    act(() => tell(0.4));
    expect(
      screen.getByRole("progressbar", { name: COMPOSER_WORDS.uploadProgress }),
    ).toHaveAttribute("aria-valuenow", "40");
    // A step too small to see isn't drawn again.
    act(() => tell(0.41));
    expect(
      screen.getByRole("progressbar", { name: COMPOSER_WORDS.uploadProgress }),
    ).toHaveAttribute("aria-valuenow", "40");
    await act(async () => land());
    await screen.findByRole("img", { name: "beach.png" });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("asks for a whole pick's upload links in one request (#8530)", async () => {
    hooks.mint.mockClear();
    hooks.put.mockClear();
    render(<Harness onSend={vi.fn()} />);
    fireEvent.change(fileInput(), {
      target: {
        files: [
          photo("one.png"),
          photo("two.png"),
          new File(["c"], "three.pdf", { type: "application/pdf" }),
        ],
      },
    });

    await waitFor(() => expect(hooks.put).toHaveBeenCalledTimes(3));
    expect(hooks.mint).toHaveBeenCalledTimes(1);
    expect(hooks.mint).toHaveBeenCalledWith({
      id: expect.any(String),
      signal: expect.any(AbortSignal),
      body: {
        files: [
          expect.objectContaining({ filename: "one.png" }),
          expect.objectContaining({ filename: "two.png" }),
          expect.objectContaining({ filename: "three.pdf" }),
        ],
      },
    });
  });

  it("sends the photos with the words, then empties the row", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    fireEvent.change(fileInput(), {
      target: { files: [photo("a.png"), photo("b.png")] },
    });
    await screen.findByRole("img", { name: "b.png" });
    await waitFor(() =>
      expect(send()).toHaveAttribute("aria-disabled", "false"),
    );
    await user.type(screen.getByRole("textbox"), "work party pics");
    await user.click(send());
    expect(onSend).toHaveBeenCalledWith(
      "work party pics",
      [
        expect.objectContaining({
          storagePath: "chat/c1/1.png",
          filename: "a.png",
          contentType: "image/png",
          byteSize: 1200,
        }),
        expect.objectContaining({
          storagePath: "chat/c1/2.png",
          filename: "b.png",
        }),
      ],
      [],
      [],
    );
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("sends photos alone, with nothing written", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    fireEvent.change(fileInput(), { target: { files: [photo()] } });
    await screen.findByRole("img", { name: "beach.png" });
    await user.click(send());
    expect(onSend).toHaveBeenCalledWith(
      "",
      [expect.objectContaining({ filename: "beach.png" })],
      [],
      [],
    );
  });

  it("takes one off with its own remove", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    fireEvent.change(fileInput(), {
      target: { files: [photo("a.png"), photo("b.png")] },
    });
    await screen.findByRole("img", { name: "b.png" });
    await user.click(
      screen.getByRole("button", { name: COMPOSER_WORDS.removeFile("a.png") }),
    );
    expect(
      screen.queryByRole("img", { name: "a.png" }),
    ).not.toBeInTheDocument();
    await user.click(send());
    expect(onSend.mock.calls[0]![1]).toEqual([
      expect.objectContaining({ filename: "b.png" }),
    ]);
  });

  it("gives a waiting file's remove and Send a finger's reach of 44 (#8085)", async () => {
    render(<Harness />);
    fireEvent.change(fileInput(), { target: { files: [photo("a.png")] } });
    await screen.findByRole("img", { name: "a.png" });
    const reach = REACH_CLASS.split(" ");
    for (const control of [
      screen.getByRole("button", { name: COMPOSER_WORDS.removeFile("a.png") }),
      send(),
    ]) {
      for (const name of reach) expect(control.classList).toContain(name);
    }
  });

  it("says what was left out: a type chat won't take, and past ten", async () => {
    render(<Harness />);
    fireEvent.change(fileInput(), {
      target: {
        files: [
          new File(["x"], "run.exe", { type: "application/x-msdownload" }),
        ],
      },
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: COMPOSER_WORDS.wrongType }),
    );
    fireEvent.change(fileInput(), {
      target: {
        files: Array.from({ length: 12 }, (_, i) => photo(`p${i}.png`)),
      },
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: COMPOSER_WORDS.tooMany(10) }),
    );
    expect(await screen.findAllByRole("listitem")).toHaveLength(10);
  });

  it("says both when one pick is refused in part and runs past ten", () => {
    render(<Harness />);
    fireEvent.change(fileInput(), {
      target: {
        files: [
          new File(["x"], "run.exe", { type: "application/x-msdownload" }),
          ...Array.from({ length: 11 }, (_, i) => photo(`p${i}.png`)),
        ],
      },
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: `${COMPOSER_WORDS.wrongType}. ${COMPOSER_WORDS.tooMany(10)}`,
      }),
    );
  });

  it("keeps the photos waiting when the conversation is opened again", async () => {
    const { unmount } = render(<Harness />);
    fireEvent.change(fileInput(), { target: { files: [photo()] } });
    await screen.findByRole("img", { name: "beach.png" });
    unmount();
    render(<Harness />);
    expect(screen.getByRole("img", { name: "beach.png" })).toBeInTheDocument();
    cleanup();
    render(<Harness uploadTo="c2" />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it.each([
    ["a dropped connection", new Error("Failed to fetch")],
    [
      "the upload limit outlasting the waits",
      { statusCode: 429, message: "Too Many Requests" },
    ],
  ])(
    "keeps a photo that failed on %s with its retry mark, says so once, and tries it again (#8544)",
    async (_, error) => {
      hooks.mint.mockRejectedValue(error);
      render(<Harness />);
      await act(() =>
        failingOnline(async () =>
          fireEvent.change(fileInput(), { target: { files: [photo()] } }),
        ),
      );
      expect(toast.mock.calls[0]![0].line).toBe(COMPOSER_WORDS.photosFailed(1));
      expect(toast.mock.calls[0]![0].retry).toEqual(expect.any(Function));
      // Nothing over the box: Send's own reason is all that names it.
      expect(document.querySelector('[data-part="status"]')).toBeNull();
      expect(screen.getByRole("listitem")).toBeInTheDocument();
      hooks.mint.mockClear();
      const retry = screen.getByRole("button", {
        name: COMPOSER_WORDS.uploadFailed("beach.png"),
      });
      // Still grey: the layer it stands on takes no clicks once it fades.
      expect(retry.parentElement).toHaveClass("fr:opacity-shown");
      fireEvent.click(retry);
      await waitFor(() => expect(hooks.mint).toHaveBeenCalledOnce());
    },
  );

  it("drops a file the server refused, saying why with no Try again (#8544)", async () => {
    hooks.mint.mockRejectedValue({ statusCode: 403, message: "Forbidden" });
    render(<Harness />);
    fireEvent.change(fileInput(), { target: { files: [photo()] } });
    await waitFor(() => expect(toast).toHaveBeenCalledOnce());
    expect(toast.mock.calls[0]![0].retry).toBeUndefined();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it("stages a picked .mov with its poster and a progress ring, then its 0:42 length, with Send waiting until uploaded", async () => {
    let reportProgress: ((sent: number, total: number) => void) | undefined;
    let land: ((att: unknown) => void) | undefined;
    mocks.prepareChatVideo.mockResolvedValue({
      blob: new Blob(["stripped"], { type: "video/quicktime" }),
      seconds: 42,
      width: 1280,
      height: 720,
      poster: new Blob(["jpg"], { type: "image/jpeg" }),
      thumbhash: "abc",
    });
    mocks.uploadChatVideo.mockImplementation(
      ({ onProgress }: { onProgress?: (s: number, t: number) => void }) => {
        reportProgress = onProgress;
        return new Promise((resolve) => {
          land = resolve;
        });
      },
    );

    render(<Harness />);
    const clip = new File([new Uint8Array(2048)], "rush.mov", {
      type: "video/quicktime",
    });
    fireEvent.change(fileInput(), { target: { files: [clip] } });

    const waiting = await screen.findByRole("img", {
      name: COMPOSER_WORDS.uploading("rush.mov"),
    });
    expect(waiting).toBeInTheDocument();
    // Its length would lie over the ring, so it shows once the video is in.
    expect(screen.queryByText("0:42")).not.toBeInTheDocument();
    expect(send()).toHaveAttribute("aria-disabled", "true");

    act(() => reportProgress?.(500, 1000));
    expect(
      screen.getByRole("progressbar", { name: COMPOSER_WORDS.uploadProgress }),
    ).toHaveAttribute("aria-valuenow", "50");

    await act(async () => {
      land?.({
        storagePath: "chat/c1/rush.mov",
        filename: "rush.mov",
        contentType: "video/quicktime",
        byteSize: 2048,
        durationSeconds: 42,
      });
    });

    expect(
      await screen.findByRole("img", { name: "rush.mov" }),
    ).toBeInTheDocument();
    expect(screen.getByText("0:42")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(send()).toHaveAttribute("aria-disabled", "false");
  });
});

describe("a pasted or dropped file", () => {
  it("adds a pasted screenshot, and leaves pasted words to the field", async () => {
    render(<Harness />);
    const box = screen.getByRole("textbox");
    fireEvent.paste(box, {
      clipboardData: {
        files: [photo("shot.png")],
        items: [],
        types: ["Files"],
        getData: () => "",
      },
    });
    expect(await screen.findByRole("listitem")).toBeInTheDocument();
    hooks.mint.mockClear();
    const kept = fireEvent.paste(box, {
      clipboardData: {
        files: [],
        items: [],
        types: ["text/plain"],
        getData: () => "hi",
      },
    });
    // Not prevented: the browser pastes the words into the field.
    expect(kept).toBe(true);
    expect(hooks.mint).not.toHaveBeenCalled();
  });

  it("adds a file dropped anywhere on the conversation, saying where it goes while held", async () => {
    render(<Harness />);
    const zone = screen.getByTestId("zone");
    const dataTransfer = {
      types: ["Files"],
      files: [photo("drop.png")],
      dropEffect: "none",
    };
    fireEvent.dragEnter(zone, { dataTransfer });
    expect(screen.getByRole("status")).toHaveTextContent(
      COMPOSER_WORDS.dropHere,
    );
    fireEvent.drop(zone, { dataTransfer });
    expect(
      await screen.findByRole("img", { name: "drop.png" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(COMPOSER_WORDS.dropHere)).not.toBeInTheDocument();
  });

  it("adds no pasted or dropped photo beside a waiting card (#8187)", () => {
    render(<Harness target={composerStateTarget("card")} />);
    hooks.mint.mockClear();
    const box = screen.getByRole("textbox");
    const pasted = fireEvent.paste(box, {
      clipboardData: {
        files: [photo("shot.png")],
        items: [],
        types: ["Files"],
        getData: () => "",
      },
    });
    // Left to the browser, which pastes no file into a text field.
    expect(pasted).toBe(true);
    expect(hooks.mint).not.toHaveBeenCalled();
    const zone = screen.getByTestId("zone");
    fireEvent.dragEnter(zone, {
      dataTransfer: { types: ["Files"], files: [photo("drop.png")] },
    });
    expect(screen.queryByText(COMPOSER_WORDS.dropHere)).not.toBeInTheDocument();
  });

  it("takes no drop where nothing uploads: a thread's reply", () => {
    render(<Harness uploadTo={null} />);
    const zone = screen.getByTestId("zone");
    fireEvent.dragEnter(zone, {
      dataTransfer: { types: ["Files"], files: [] },
    });
    expect(screen.queryByText(COMPOSER_WORDS.dropHere)).not.toBeInTheDocument();
  });
});

describe("the plus's forms (R6Composer, #6450 step 3c)", () => {
  it("holds Photo, GIF, Poll, Event, Find a time and Task and nothing else", async () => {
    const user = userEvent.setup();
    render(<Harness onSendGif={vi.fn()} create={creating()} />);
    const menu = await openPlus(user);
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((row) => row.textContent),
    ).toEqual([
      COMPOSER_WORDS.photo,
      COMPOSER_WORDS.gif,
      "Poll",
      "Event",
      "Find a time",
      "Task",
    ]);
  });

  it("opens the form picked", async () => {
    const user = userEvent.setup();
    const create = creating();
    render(<Harness create={create} />);
    await openPlus(user);
    await user.click(screen.getByRole("menuitem", { name: "Event" }));
    expect(create.onOpen).toHaveBeenCalledWith("event");
  });

  it("leaves out what the role can't make", async () => {
    const user = userEvent.setup();
    const create = creating();
    create.context = {
      ...create.context,
      forms: [
        { command: "poll", roleAllows: true },
        { command: "event", roleAllows: false },
        { command: "task", roleAllows: false },
      ],
    };
    render(<Harness create={create} />);
    const menu = await openPlus(user);
    expect(within(menu).queryByRole("menuitem", { name: /Event/ })).toBeNull();
    expect(within(menu).queryByRole("menuitem", { name: /Task/ })).toBeNull();
    expect(within(menu).getByRole("menuitem", { name: "Poll" })).toBeTruthy();
  });

  it("greys a row that can't be made this second, and says why beside it", async () => {
    const user = userEvent.setup();
    const create = creating();
    create.context = { ...create.context, offline: true };
    render(<Harness create={create} />);
    await openPlus(user);
    // A poll queues like a message; an event can't be made offline.
    const event = screen.getByRole("menuitem", { name: /Event/ });
    expect(event.textContent).toContain("Reconnect first");
    expect(event.getAttribute("aria-disabled")).toBe("true");
    await user.click(event);
    expect(create.onOpen).not.toHaveBeenCalled();
    expect(
      screen
        .getByRole("menuitem", { name: "Poll" })
        .getAttribute("aria-disabled"),
    ).not.toBe("true");
  });

  it("marks a form holding a kept draft", async () => {
    const user = userEvent.setup();
    render(<Harness create={creating({ drafts: new Set(["poll"]) })} />);
    await openPlus(user);
    expect(
      screen.getByRole("menuitem", { name: /Poll/ }).textContent,
    ).toContain(CREATE_CARD_WORDS.draft);
  });

  it("isn't offered while a reply is staged, as today's plus isn't", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        create={creating()}
        target={{ kind: "reply", messageId: "m1", name: "Maya", text: "hi" }}
      />,
    );
    await openPlus(user);
    expect(
      screen.getByRole("menuitem", { name: /Poll/ }).textContent,
    ).toContain("Not while replying");
  });
});

describe("emoji in people's names (#6796)", () => {
  it("draws the name in the reply line as Noto's, keeping the characters", () => {
    render(
      <Harness
        target={{ kind: "reply", messageId: "m1", name: "Sam 🏈", text: "hi" }}
      />,
    );
    const name = screen.getByText(/^Sam/, { selector: "span" });
    expect(name).toHaveTextContent("Sam 🏈");
    expect(emojiSources(name)).toEqual([notoPath("🏈")]);
  });
});

/**
 * The state contract (#7626): web's composer drawn in every state of the
 * shared list, with the parts, their order, Send's state, what a press does
 * and its glyph that the phone's composer is held to as well
 * (`apps/mobile/frapp/chat/composer.spec.tsx`). A shell that drifts fails
 * here, in the required test job.
 */
describe("web's composer against the shared composer states", () => {
  const drawState = async (s: ComposerState) => {
    const { input } = s;
    const handlers = {
      onSend: vi.fn(),
      onSaveEdit: vi.fn(async () => undefined),
      onForward: vi.fn(async () => undefined),
      onCancelTarget: vi.fn(),
    };
    const post = vi.fn();
    const sendCard = vi.fn(async () => undefined);
    hooks.gifs = { available: input.adds.gif, provider: "KLIPY" };
    hooks.put.mockImplementation(() => new Promise<void>(() => undefined));
    const view = render(
      <Composer
        placeholder="Message # general"
        draft={input.target === "edit" ? "" : input.text}
        onDraftChange={() => undefined}
        target={composerStateTarget(input.target)}
        onTyping={() => undefined}
        hold={input.hold}
        needs={input.needs}
        busy={input.busy}
        uploadTo={input.adds.photos ? "c1" : null}
        sendsAhead={input.sendsAhead}
        onSendGif={input.adds.gif ? vi.fn() : undefined}
        askPost={
          input.target === "ask"
            ? { lines: [], warned: false, posting: false, post }
            : null
        }
        card={
          input.target === "card"
            ? {
                editing: input.cardEditing,
                onEdit: vi.fn(),
                onRemove: vi.fn(),
                onSend: sendCard,
              }
            : null
        }
        {...handlers}
      />,
    );
    // An edit opens on the message's words; the state's are typed over them.
    if (input.target === "edit") {
      fireEvent.change(
        screen.getByRole("textbox", { name: "Message # general" }),
        { target: { value: input.text } },
      );
    }
    if (input.files > 0) {
      fireEvent.change(fileInput(), {
        target: {
          files: Array.from({ length: input.files }, (_, i) =>
            photo(`p${i}.png`),
          ),
        },
      });
      await screen.findAllByRole("img", {
        name: COMPOSER_WORDS.uploading("p0.png"),
      });
    }
    return { view, handlers: { ...handlers, post, card: sendCard } };
  };
  /**
   * The size token a node's `fr:<prefix>-<token>` class draws it at, in
   * pixels: the new tree sizes only by token, so the class names the value.
   */
  const drawnSize = (node: Element, prefix: "size" | "min-h") => {
    const token =
      controlHeightToken(node) ??
      node.className
        .toString()
        .split(/\s+/)
        .map((name) => new RegExp(`^fr:${prefix}-([a-z-]+)$`).exec(name)?.[1])
        .find(Boolean);
    const key = token?.replace(/-([a-z])/g, (_, letter: string) =>
      letter.toUpperCase(),
    );
    return key ? size[key as keyof typeof size] : undefined;
  };
  const inDocumentOrder = (nodes: (Element | null)[]) =>
    nodes
      .filter((node): node is Element => node !== null)
      .sort((a, b) =>
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
          ? -1
          : 1,
      );

  it.each(statesFor("web").map((s) => [s.name, s] as const))(
    "%s",
    async (_name, s) => {
      const { view, handlers } = await drawState(s);
      // The parts over the box, and the box: what sits inside it is
      // checked on its own below.
      const parts = () =>
        Array.from(view.container.querySelectorAll("[data-part]"))
          .filter((node) => !node.parentElement?.closest('[data-part="box"]'))
          .map((node) => node.getAttribute("data-part"));
      expect(parts()).toEqual(s.expect.parts);
      // What is replied to or changed sits inside the box, first in it, never
      // as a strip over it (Paul, 2026-12-22, #8755).
      const quote = view.container.querySelector(
        '[data-part="box"] [data-part="quote"]',
      );
      expect(quote !== null).toBe(s.expect.quote ?? false);
      if (quote) expect(quote.previousElementSibling).toBeNull();
      // Photos waiting sit inside the box, never over it (#8179).
      expect(
        view.container.querySelector(
          '[data-part="box"] [data-part="uploads"]',
        ) !== null,
      ).toBe(s.expect.uploads ?? false);
      // A card waits inside the box too, never as a strip over it (#8187).
      expect(
        view.container.querySelector('[data-part="box"] [data-part="card"]') !==
          null,
      ).toBe(s.expect.card ?? false);

      const plus =
        screen.queryByRole("button", { name: COMPOSER_WORDS.add }) ??
        screen.queryByRole("button", { name: COMPOSER_WORDS.sendGif });
      const field = screen.getByRole("textbox", { name: "Message # general" });
      const sendLabel =
        s.expect.glyph === "save"
          ? COMPOSER_WORDS.saveEdit
          : s.input.target === "ask"
            ? ASK_POST_COPY.post
            : COMPOSER_WORDS.send;
      const button = screen.getByRole("button", { name: sendLabel });
      const box = new Map<Element, string>([
        ...(plus ? [[plus, "plus"] as const] : []),
        [field, "field"],
        [button, "send"],
      ]);
      expect(
        inDocumentOrder([...box.keys()]).map((node) => box.get(node)),
      ).toEqual(s.expect.box.web);
      expect(button).toHaveAttribute(
        "aria-disabled",
        String(s.expect.send === "off"),
      );
      expect(button.querySelector("[data-symbol]")).toHaveAttribute(
        "data-symbol",
        composerAnatomy.glyph[s.expect.glyph],
      );
      // The plus and the box are the anatomy's sizes: another size
      // token is legal to lint, so the one each draws is read here.
      if (plus) {
        expect(drawnSize(plus, "size")).toBe(
          composerAnatomy[COMPOSER_SIZED_PARTS.web.plus],
        );
      }
      const boxNode = view.container.querySelector('[data-part="box"]');
      expect(boxNode && drawnSize(boxNode, "min-h")).toBe(
        composerAnatomy[COMPOSER_SIZED_PARTS.web.box],
      );

      await userEvent.setup().click(button);
      const calls = {
        send: handlers.onSend,
        save: handlers.onSaveEdit,
        forward: handlers.onForward,
        post: handlers.post,
        card: handlers.card,
      };
      const went = Object.values(calls).reduce(
        (sum, handler) => sum + handler.mock.calls.length,
        0,
      );
      switch (s.expect.press) {
        case "send":
          expect(
            calls[composerStateSends(s.input.target)],
          ).toHaveBeenCalledOnce();
          expect(went).toBe(1);
          break;
        case "needs":
          expect(went).toBe(0);
          expect(view.container).toHaveTextContent(s.input.needs!);
          break;
        case "say":
          expect(went).toBe(0);
          expect(parts()).toContain("status");
          break;
        case "wait":
          expect(went).toBe(0);
          expect(parts()).toEqual(s.expect.parts);
          break;
      }
    },
  );
});

/**
 * `@Frapp` in a channel's composer (3E9, #7370): asked, never posted, for a
 * member with Ask; held while that isn't known; ordinary words without it.
 */
describe("asking Frapp from a channel's composer", () => {
  const mentions = {
    members: [
      {
        user_id: "u2",
        display_name: "Maya Kim",
        avatar_url: null,
      },
    ],
    roles: [],
    spacedNames: ["Maya Kim"],
    titleOf: () => null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  } as never;
  function AskHarness({
    ask,
    onSend,
    onCancelTarget = () => undefined,
    target = null,
  }: {
    ask: { busy: boolean; send: (question: string) => void } | null;
    onSend: (text: string) => void;
    onCancelTarget?: () => void;
    target?: ComposerTarget | null;
  }) {
    const [draft, setDraft] = useState("");
    return (
      <Composer
        placeholder="Message # general"
        draft={draft}
        onDraftChange={setDraft}
        target={target}
        onCancelTarget={onCancelTarget}
        onSend={onSend}
        onSaveEdit={async () => undefined}
        onTyping={() => undefined}
        uploadTo="c1"
        mentions={mentions}
        ask={ask}
      />
    );
  }
  const field = () =>
    screen.getByRole("textbox", { name: "Message # general" });

  it("asks a question naming @Frapp, says so first, and posts nothing", async () => {
    hooks.askAccess = "yes";
    const user = userEvent.setup();
    const onSend = vi.fn();
    const ask = { busy: false, send: vi.fn() };
    render(<AskHarness ask={ask} onSend={onSend} />);
    await user.type(field(), "@Frapp when is formal?");
    expect(screen.getByRole("status")).toHaveTextContent(
      ASK_COPY.only_you_hint,
    );
    await user.click(
      screen.getByRole("button", { name: ASK_COPY.send_from_channel }),
    );
    expect(ask.send).toHaveBeenCalledWith("when is formal?");
    expect(onSend).not.toHaveBeenCalled();
    expect(field()).toHaveValue("");
  });

  it("takes a reply waiting with it, since no message is sent", async () => {
    hooks.askAccess = "yes";
    const user = userEvent.setup();
    const onCancelTarget = vi.fn();
    const ask = { busy: false, send: vi.fn() };
    render(
      <AskHarness
        ask={ask}
        onSend={vi.fn()}
        onCancelTarget={onCancelTarget}
        target={{ kind: "reply", messageId: "m1", name: "Alex", text: "hi" }}
      />,
    );
    await user.type(field(), "@Frapp who is Alex?{Enter}");
    expect(ask.send).toHaveBeenCalledWith("who is Alex?");
    expect(onCancelTarget).toHaveBeenCalled();
  });

  it("holds the message while it isn't known whether the member has Ask", async () => {
    hooks.askAccess = "unknown";
    const user = userEvent.setup();
    const onSend = vi.fn();
    const ask = { busy: false, send: vi.fn() };
    render(<AskHarness ask={ask} onSend={onSend} />);
    await user.type(field(), "@Frapp when is formal?{Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(ask.send).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(ASK_COPY.ask_unknown);
    expect(field()).toHaveValue("@Frapp when is formal?");
  });

  it("holds a second question while the first is answered", async () => {
    hooks.askAccess = "yes";
    const user = userEvent.setup();
    const ask = { busy: true, send: vi.fn() };
    render(<AskHarness ask={ask} onSend={vi.fn()} />);
    await user.type(field(), "@Frapp and dues?{Enter}");
    expect(ask.send).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(
      ASK_COPY.still_answering,
    );
  });

  it("posts @Frapp as ordinary words for a member without Ask", async () => {
    hooks.askAccess = "no";
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<AskHarness ask={null} onSend={onSend} />);
    await user.type(field(), "@Frapp is a great app{Enter}");
    expect(onSend).toHaveBeenCalledWith("@Frapp is a great app", [], [], []);
  });

  it("lists Frapp first in the @ list only for a member with Ask", async () => {
    hooks.askAccess = "yes";
    const user = userEvent.setup();
    const { unmount } = render(
      <AskHarness ask={{ busy: false, send: vi.fn() }} onSend={vi.fn()} />,
    );
    await user.type(field(), "@");
    const options = screen.getAllByRole("option");
    expect(options[0]).toHaveTextContent("Frapp");
    expect(options[0]).toHaveTextContent(ASK_COPY.mention_hint);
    unmount();

    hooks.askAccess = "no";
    render(<AskHarness ask={null} onSend={vi.fn()} />);
    await user.type(field(), "@");
    expect(
      screen
        .getAllByRole("option")
        .some((option) => option.textContent?.includes(ASK_COPY.mention_hint)),
    ).toBe(false);
  });

  it("posts an answer waiting in the box, warned, with Post anyway", async () => {
    const user = userEvent.setup();
    const post = vi.fn();
    const [draft, setDraft] = ["for the trip", vi.fn()];
    render(
      <Composer
        placeholder="Message # general"
        draft={draft}
        onDraftChange={setDraft}
        target={{
          kind: "ask",
          turnId: "t1",
          question: "when is formal?",
          text: "Formal is Saturday, April 11.",
        }}
        onCancelTarget={() => undefined}
        onSend={vi.fn()}
        onSaveEdit={async () => undefined}
        onTyping={() => undefined}
        askPost={{
          lines: [
            ASK_POST_COPY.confirm,
            "Not everyone here can open: Cabinet.",
          ],
          warned: true,
          posting: false,
          post,
        }}
      />,
    );
    expect(screen.getByText("Formal is Saturday, April 11.")).toBeVisible();
    expect(
      screen.getByText("Not everyone here can open: Cabinet."),
    ).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: ASK_POST_COPY.post_anyway }),
    );
    expect(post).toHaveBeenCalledWith("for the trip", []);
  });

  it("holds a note naming @Frapp beside an answer waiting, which would post it for everyone", async () => {
    hooks.askAccess = "yes";
    const user = userEvent.setup();
    const post = vi.fn();
    render(
      <Composer
        placeholder="Message # general"
        draft="@Frapp who else is going?"
        onDraftChange={() => undefined}
        target={{
          kind: "ask",
          turnId: "t1",
          question: "when is formal?",
          text: "Saturday.",
        }}
        onCancelTarget={() => undefined}
        onSend={vi.fn()}
        onSaveEdit={async () => undefined}
        onTyping={() => undefined}
        mentions={mentions}
        ask={{ busy: false, send: vi.fn() }}
        askPost={{ lines: [], warned: false, posting: false, post }}
      />,
    );
    await user.click(screen.getByRole("button", { name: ASK_POST_COPY.post }));
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(ASK_COPY.not_in_note);
  });

  it("keeps an edit open for what is typed while it saves (#8849)", async () => {
    const user = userEvent.setup();
    let answer!: () => void;
    const onSaveEdit = vi.fn(
      () => new Promise<void>((resolve) => (answer = resolve)),
    );
    const onCancelTarget = vi.fn();
    render(
      <Composer
        placeholder="Message # general"
        draft=""
        onDraftChange={() => undefined}
        target={{ kind: "edit", messageId: "m1", text: "Ride list" }}
        onCancelTarget={onCancelTarget}
        onSend={vi.fn()}
        onSaveEdit={onSaveEdit}
        onForward={async () => undefined}
        onTyping={() => undefined}
        mentions={mentions}
      />,
    );
    const field = screen.getByRole<HTMLTextAreaElement>("textbox");
    const save = () =>
      user.click(screen.getByRole("button", { name: COMPOSER_WORDS.saveEdit }));
    await user.type(field, " is up");
    await save();
    await user.type(field, ", eight seats");
    await act(async () => answer());
    expect(onCancelTarget).not.toHaveBeenCalled();
    expect(field.value).toBe("Ride list is up, eight seats");
    await save();
    await act(async () => answer());
    expect(onSaveEdit.mock.calls.map((call: unknown[]) => call[1])).toEqual([
      "Ride list is up",
      "Ride list is up, eight seats",
    ]);
    expect(onCancelTarget).toHaveBeenCalledTimes(1);
  });

  it("holds the field while a note is on its way, whatever is picked meanwhile (#8849)", async () => {
    const user = userEvent.setup();
    let answer!: () => void;
    const onForward = vi.fn(
      () => new Promise<void>((resolve) => (answer = resolve)),
    );
    const onCancelTarget = vi.fn();
    const box = (target: ComposerTarget, posting = false) => (
      <Composer
        placeholder="Message # general"
        draft="Look at this"
        onDraftChange={() => undefined}
        target={target}
        onCancelTarget={onCancelTarget}
        onSend={vi.fn()}
        onSaveEdit={async () => undefined}
        onForward={onForward}
        onTyping={() => undefined}
        mentions={mentions}
        askPost={{ lines: [], warned: false, posting, post: vi.fn() }}
      />
    );
    const about = { messageId: "m1", name: "Sam", text: "Hi" };
    const field = () => screen.getByRole<HTMLTextAreaElement>("textbox");
    const locked = () => field().readOnly || field().disabled;
    const { rerender } = render(box({ kind: "forward", ...about }));
    expect(locked()).toBe(false);
    await user.click(screen.getByRole("button", { name: COMPOSER_WORDS.send }));
    // A reply picked before the forward answers: the words are still its note.
    rerender(box({ kind: "reply", ...about, messageId: "m2" }));
    expect(locked()).toBe(true);
    await act(async () => answer());
    expect(locked()).toBe(false);
    expect(onCancelTarget).not.toHaveBeenCalled();
    // An answer being posted holds its note the same way.
    rerender(box({ kind: "reply", ...about, messageId: "m2" }, true));
    expect(locked()).toBe(true);
  });

  it("holds @Frapp in a forward's note and in New message, saying where to ask", async () => {
    hooks.askAccess = "yes";
    const user = userEvent.setup();
    const onForward = vi.fn(async () => undefined);
    const { unmount } = render(
      <Composer
        placeholder="Message # general"
        draft="@Frapp is this right?"
        onDraftChange={() => undefined}
        target={{ kind: "forward", messageId: "m1", name: "Sam", text: "Hi" }}
        onCancelTarget={() => undefined}
        onSend={vi.fn()}
        onSaveEdit={async () => undefined}
        onForward={onForward}
        onTyping={() => undefined}
        mentions={mentions}
        ask={{ busy: false, send: vi.fn() }}
      />,
    );
    // Send says what it does: forwards, never asks.
    await user.click(screen.getByRole("button", { name: COMPOSER_WORDS.send }));
    expect(onForward).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(ASK_COPY.not_in_note);
    unmount();

    const onSend = vi.fn();
    render(
      <Composer
        placeholder="Message # general"
        draft="@Frapp when is formal?"
        onDraftChange={() => undefined}
        target={null}
        onCancelTarget={() => undefined}
        onSend={onSend}
        onSaveEdit={async () => undefined}
        onTyping={() => undefined}
        askElsewhere="new"
      />,
    );
    await user.click(screen.getByRole("button", { name: COMPOSER_WORDS.send }));
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(ASK_COPY.not_in_new);
  });
});

describe("a GIF waiting in the box", () => {
  const waiting = (
    name: string,
    card: Partial<NonNullable<ComponentProps<typeof Composer>["card"]>> = {},
  ) => (
    <Composer
      placeholder="Message # general"
      draft=""
      onDraftChange={() => undefined}
      target={{
        kind: "card",
        card: gifComposerCard({
          id: name,
          url: `https://static.klipy.com/${name}.gif`,
          width: 320,
          height: 180,
          title: name,
        } as Parameters<typeof gifComposerCard>[0]),
      }}
      onCancelTarget={() => undefined}
      onSaveEdit={() => Promise.resolve()}
      onTyping={() => undefined}
      onSend={vi.fn()}
      onSendGif={vi.fn()}
      card={{
        editing: false,
        onEdit: vi.fn(),
        onRemove: vi.fn(),
        onSend: async () => undefined,
        onStageGif: vi.fn(),
        ...card,
      }}
    />
  );

  it("is the picture with one remove; a press on it opens the picker again", async () => {
    const onRemove = vi.fn();
    render(waiting("wave", { onRemove }));
    const user = userEvent.setup();
    const change = screen.getByRole("button", {
      name: COMPOSER_CARD_WORDS.changeGif,
    });
    await user.click(change);
    expect(
      await screen.findByRole("searchbox", {
        name: GIF_PICKER_WORDS.field("KLIPY"),
      }),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(
      screen.getByRole("button", { name: COMPOSER_CARD_WORDS.remove("GIF") }),
    );
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it("starts clean when another takes its place: no old picture, no old refusal", async () => {
    toast.mockClear();
    toastDown.mockClear();
    const onSend = () =>
      Promise.reject(
        composerCardSendError({ error: "", cause: { statusCode: 503 } }),
      );
    const { rerender } = render(waiting("wave", { onSend }));
    const picture = () =>
      screen
        .getByRole("button", { name: COMPOSER_CARD_WORDS.changeGif })
        .querySelector("img");
    const first = picture();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: COMPOSER_WORDS.send }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toastDown).not.toHaveBeenCalled();
    rerender(waiting("clap", { onSend }));
    expect(toastDown).toHaveBeenCalledOnce();
    // A new element: a reused one shows the last GIF until this one loads.
    expect(picture()).not.toBe(first);
    expect(picture()).toHaveAttribute(
      "src",
      "https://static.klipy.com/clap.gif",
    );
  });
});

describe("a waiting card's foot and its failed Send (#8279)", () => {
  const drawCard = (
    onSend: () => Promise<void>,
    warn: {
      line: string;
      action?: { label: string; onPress: () => void };
    } | null = null,
  ) => {
    const onRemove = vi.fn();
    render(
      <Composer
        placeholder="Message # general"
        draft="Anything is useful"
        onDraftChange={() => undefined}
        target={composerStateTarget("card")}
        onCancelTarget={() => undefined}
        onSaveEdit={() => Promise.resolve()}
        onTyping={() => undefined}
        onSend={vi.fn()}
        card={{ editing: false, warn, onEdit: vi.fn(), onRemove, onSend }}
      />,
    );
    return { onRemove };
  };

  it("draws who isn't invited at the card's foot, with its own Invite", async () => {
    const onPress = vi.fn();
    drawCard(async () => undefined, {
      line: COMPOSER_CARD_WORDS.personNotInvited("Zach Hill"),
      action: { label: COMPOSER_CARD_WORDS.invite, onPress },
    });
    expect(
      screen.getByText(COMPOSER_CARD_WORDS.personNotInvited("Zach Hill")),
    ).toBeTruthy();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: COMPOSER_CARD_WORDS.invite }));
    expect(onPress).toHaveBeenCalledOnce();
  });

  it("offers Remove, never Retry, when the API refused the card", async () => {
    const { onRemove } = drawCard(() =>
      Promise.reject(
        composerCardSendError({
          error: "You can't post in this channel",
          cause: { statusCode: 403, message: "You can't post in this channel" },
        }),
      ),
    );
    toast.mockClear();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: COMPOSER_WORDS.send }));
    // Said once in an error toast (#8544), with no Try again: the card
    // keeps its own remove.
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0]![0].line).toBe(
      `${COMPOSER_CARD_WORDS.couldntSend}. You can't post in this channel.`,
    );
    expect(toast.mock.calls[0]![0].retry).toBeUndefined();
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("keeps Retry when the send may go through next time", async () => {
    drawCard(() =>
      Promise.reject(
        composerCardSendError({ error: "", cause: { statusCode: 503 } }),
      ),
    );
    toast.mockClear();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: COMPOSER_WORDS.send }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0]![0].retry).toEqual(expect.any(Function));
  });
});

describe("a send that couldn't be queued (#9020)", () => {
  const words = () => screen.getByRole("textbox");
  /** Writes, attaches and sends; `answer` says whether it was queued. */
  async function sent() {
    const user = userEvent.setup();
    let answer: (sent: ComposerSent) => void = () => undefined;
    const onSend = vi.fn(
      () => new Promise<ComposerSent>((resolve) => (answer = resolve)),
    );
    const { unmount } = render(<Harness onSend={onSend} />);
    await user.type(words(), "The beach");
    await user.upload(fileInput(), photo());
    await waitFor(() =>
      expect(send()).toHaveAttribute("aria-disabled", "false"),
    );
    await user.click(send());
    expect(onSend).toHaveBeenCalledOnce();
    expect(words()).toHaveValue("");
    expect(screen.queryByAltText("beach.png")).not.toBeInTheDocument();
    return {
      user,
      unmount,
      answer: (queued: boolean) =>
        act(async () =>
          answer(queued ? { queued } : { queued, giveBack: () => undefined }),
        ),
    };
  }

  it("puts the words and the photo back", async () => {
    const { answer } = await sent();
    await answer(false);
    expect(words()).toHaveValue("The beach");
    expect(screen.getByAltText("beach.png")).toBeInTheDocument();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it("leaves the box empty once it was, and lets the photo go", async () => {
    const { answer } = await sent();
    await answer(true);
    expect(words()).toHaveValue("");
    expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
  });

  it("keeps what was written since, and lets the photo go", async () => {
    const { user, answer } = await sent();
    await user.type(words(), "Next");
    await answer(false);
    expect(words()).toHaveValue("Next");
    expect(screen.queryByAltText("beach.png")).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
  });
});
