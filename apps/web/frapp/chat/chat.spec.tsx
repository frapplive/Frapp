import type { ComposerTarget } from "@repo/chat-core/composer-target";
import { CLOSE_POLL_LABEL } from "@repo/chat-core/polls";
import type { SlashRunFailure } from "@repo/chat-core/slash-step";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MessageActions } from "@repo/chat-core/message-actions";
import { FORWARD_UNAVAILABLE_BODY } from "@repo/hooks/forward-destinations";
import {
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
  ASK_COPY,
  COMPOSER_WORDS,
  SLASH_WORDS,
  CONTROL_WORDS,
  jpegWithExif,
  MESSAGE_MENU_WORDS,
  PHOTOS_COPY,
  tooLongRefusal,
} from "@repo/validation";
import { toastLine } from "../root/toast-bridge";
import { dismissToast } from "../ui/toast";

const errorToasts = vi.hoisted(() => ({
  errorToast: vi.fn<(message: { line: string; retry?: () => void }) => number>(
    () => 7,
  ),
  dismissToast: vi.fn(),
}));
vi.mock("../ui/toast", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../ui/toast")>();
  return {
    ...actual,
    errorToast: errorToasts.errorToast,
    dismissToast: (id?: number) => {
      errorToasts.dismissToast(id);
      return actual.dismissToast(id);
    },
  };
});
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { PaneHeader } from "../ui/pane-header";
import {
  Composer,
  heldReason,
  type ComposerCreate,
  type ComposerSlash,
} from "./composer";
import {
  PLUS_MENU_CREATE_ROWS,
  PLUS_MENU_PERMISSIONS,
  plusCreateForms,
  TASK_CREATE_PERMISSIONS,
} from "@repo/chat-core/plus-menu";
import {
  downloadPhotos,
  messageMenu,
  type MessageMenuInput,
} from "./message-menu";

// The composer's plus reads whether GIFs are set up and mints upload URLs;
// these specs mount it without the API client.
const { taskLabelForStub, refreshTaskMentionsStub } = vi.hoisted(() => ({
  taskLabelForStub: () => "+Task",
  refreshTaskMentionsStub: () => undefined,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useGifAvailability: () => ({ available: false, provider: "" }),
  // The `+` list's reads (#6450 step 3e), which need a query client.
  useRecordMentionsOn: () => ({
    tasks: false,
    events: false,
    documents: false,
    any: false,
  }),
  useRecordMentionOptions: () => ({ options: [], isLoading: false }),
  useRecordMentionLabelFor: () => taskLabelForStub,
  useRefreshTaskMentionsAfterSend: () => refreshTaskMentionsStub,
  useRequestChatUploadUrls: () => ({ mutateAsync: vi.fn() }),
  useUploadSignedUrl: () => ({ mutateAsync: vi.fn() }),
}));

/**
 * The channel view's own rules (#6450's first slice): the message menu's
 * rows and order, the composer's send, and what it holds back. The data
 * under them is today's chat, specified where it lives.
 */
afterEach(() => {
  act(() => dismissToast());
  cleanup();
});

const ALL: MessageActions = {
  canOpen: true,
  canReply: true,
  canEdit: true,
  canDelete: true,
  canReport: true,
  canBlock: true,
  canForward: true,
  canRemovePreview: false,
};

function menu(overrides: Partial<MessageMenuInput> = {}): MenuEntry[] {
  const on = {
    reply: vi.fn(),
    thread: vi.fn(),
    edit: vi.fn(),
    copyText: vi.fn(),
    togglePinned: vi.fn(),
    markUnread: vi.fn(),
    copyLink: vi.fn(),
    remind: vi.fn(),
    remindPick: vi.fn(),
    report: vi.fn(),
    delete: vi.fn(),
    closePoll: vi.fn(),
    forward: vi.fn(),
  };
  return messageMenu({
    own: false,
    actions: ALL,
    copyText: "tailgate starts at 11",
    canPin: false,
    pinned: false,
    canMarkUnread: true,
    canCopyLink: true,
    canThread: false,
    canRemind: false,
    canClosePoll: false,
    canForward: false,
    on,
    ...overrides,
  });
}

/** The rows as words: a line is "-", and More lists its own after ">". */
function rows(entries: readonly MenuEntry[]): string[] {
  return entries.flatMap((entry) => {
    if (entry === "separator") return ["-"];
    const row = entry.danger ? `${entry.label} (red)` : entry.label;
    return entry.submenu
      ? [row, ...rows(entry.submenu).map((sub) => `> ${sub}`)]
      : [row];
  });
}

describe("Download photo (#7567)", () => {
  const photo = (n: number) => ({
    id: `p${n}`,
    filename: `IMG_${n}.jpg`,
    contentType: "image/jpeg",
    url: `https://storage.example.test/signed/p${n}?download=IMG_${n}.jpg`,
    previewUrl: null,
  });

  it("follows Copy text on a message with photos, counting them", () => {
    expect(rows(menu({ photos: [photo(1)] })).slice(1, 4)).toEqual([
      MESSAGE_MENU_WORDS.copyText,
      "Download photo",
      "-",
    ]);
    expect(rows(menu({ photos: [photo(1), photo(2)] }))).toContain(
      "Download 2 photos",
    );
  });

  it("isn't offered on a message without photos", () => {
    expect(rows(menu()).join()).not.toContain("Download");
    expect(rows(menu({ photos: [] })).join()).not.toContain("Download");
  });

  it("downloads each photo through its signed link, a moment apart", () => {
    vi.useFakeTimers();
    try {
      const clicked: { href: string; download: string }[] = [];
      const click = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(function (this: HTMLAnchorElement) {
          clicked.push({ href: this.href, download: this.download });
        });
      downloadPhotos([photo(1), photo(2)], null, { bridge: null });
      expect(clicked).toEqual([{ href: photo(1).url, download: "IMG_1.jpg" }]);
      vi.runAllTimers();
      expect(clicked.map((link) => link.download)).toEqual([
        "IMG_1.jpg",
        "IMG_2.jpg",
      ]);
      // Nothing is left in the page.
      expect(document.querySelectorAll("a[download]")).toHaveLength(0);
      click.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });

  it("in the desktop app, dates each file from its capture time, else the sent time", async () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    const noted: [string, string][] = [];
    const bridge = {
      openExternal: async () => false,
      datePhotoDownload: (url: string, at: string) => noted.push([url, at]),
    };
    const dated = jpegWithExif(
      Uint8Array.from([
        0xff, 0xd8, 0xff, 0xdb, 0, 3, 0, 0xff, 0xda, 0, 2, 0x12, 0xff, 0xd9,
      ]),
      1,
      { dateTime: "2025:06:01 14:30:05", offset: "+02:00" },
    )!;
    const fetchPhoto = vi.fn(async (url: string | URL | Request) =>
      String(url).includes("p1")
        ? new Response(dated.slice().buffer as ArrayBuffer, { status: 206 })
        : new Response("", { status: 403 }),
    ) as unknown as typeof fetch;
    downloadPhotos([photo(1)], "2026-12-01T10:00:00.000Z", {
      bridge,
      fetchPhoto,
    });
    await vi.waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(noted).toEqual([[photo(1).url, "2025-06-01T12:30:05.000Z"]]);
    downloadPhotos([photo(2)], "2026-12-01T10:00:00.000Z", {
      bridge,
      fetchPhoto,
    });
    await vi.waitFor(() => expect(click).toHaveBeenCalledTimes(2));
    expect(noted[1]).toEqual([photo(2).url, "2026-12-01T10:00:00.000Z"]);
    expect(fetchPhoto).toHaveBeenCalledWith(photo(1).url, {
      headers: { Range: "bytes=0-131071" },
    });
    click.mockRestore();
  });
});

describe("Copy Image (#8634)", () => {
  const photo = (n: number) => ({
    id: `p${n}`,
    filename: `IMG_${n}.jpg`,
    contentType: "image/jpeg",
    url: `https://storage.example.test/signed/p${n}`,
    previewUrl: null,
  });
  const photoRows = (input: Partial<MessageMenuInput>) =>
    rows(menu(input)).filter((row) => /Copy|Download/.test(row));

  beforeEach(() => {
    vi.stubGlobal("ClipboardItem", class {});
    vi.stubGlobal("navigator", {
      ...navigator,
      clipboard: { write: vi.fn() },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("follows Copy text and leads Download on a message with one photo", () => {
    expect(photoRows({ photos: [photo(1)] })).toEqual([
      MESSAGE_MENU_WORDS.copyText,
      PHOTOS_COPY.copyImage,
      "Download photo",
      `> ${MESSAGE_MENU_WORDS.copyLink}`,
    ]);
  });

  it("needs one of several photos to have been pressed", () => {
    const photos = [photo(1), photo(2)];
    expect(photoRows({ photos })).not.toContain(PHOTOS_COPY.copyImage);
    expect(photoRows({ photos, pressedFileId: null })).not.toContain(
      PHOTOS_COPY.copyImage,
    );
    expect(photoRows({ photos, pressedFileId: "p2" })).toContain(
      PHOTOS_COPY.copyImage,
    );
  });

  it("isn't offered on a video or a document beside a lone photo", () => {
    expect(
      photoRows({ photos: [photo(1)], pressedFileId: "clip" }),
    ).not.toContain(PHOTOS_COPY.copyImage);
  });

  it("isn't offered without photos, or where the browser can't copy one", () => {
    expect(photoRows({})).not.toContain(PHOTOS_COPY.copyImage);
    vi.stubGlobal("ClipboardItem", undefined);
    expect(photoRows({ photos: [photo(1)] })).not.toContain(
      PHOTOS_COPY.copyImage,
    );
  });
});

describe("Close poll (#6804)", () => {
  it("comes first in More, before Pin, and never red", () => {
    const more = menu({ canClosePoll: true, canPin: true }).find(
      (entry) => entry !== "separator" && entry.label === CONTROL_WORDS.more,
    );
    const rare = more && more !== "separator" ? (more.submenu ?? []) : [];
    expect(rows(rare).slice(0, 2)).toEqual([
      CLOSE_POLL_LABEL,
      MESSAGE_MENU_WORDS.pin,
    ]);
  });

  it("isn't offered where the viewer can't close the poll", () => {
    expect(rows(menu()).join()).not.toContain(CLOSE_POLL_LABEL);
  });
});

describe("Remind me (R6Menu)", () => {
  it("sits in More after Pin, opening today's times and then your own", () => {
    const more = menu({ canRemind: true, canPin: true }).find(
      (entry) => entry !== "separator" && entry.label === CONTROL_WORDS.more,
    );
    const rare = more && more !== "separator" ? (more.submenu ?? []) : [];
    expect(rows(rare).slice(0, 2)).toEqual([
      MESSAGE_MENU_WORDS.pin,
      MESSAGE_MENU_WORDS.remindMe,
    ]);
    expect(rows(rare).filter((row) => row.startsWith("> "))).toEqual([
      "> In 20 minutes",
      "> In 1 hour",
      "> In 3 hours",
      "> Tomorrow",
      "> Next week",
      "> -",
      `> ${MESSAGE_MENU_WORDS.remindPick}`,
    ]);
  });

  it("isn't offered on a message that can't be reminded of", () => {
    expect(rows(menu()).join()).not.toContain(MESSAGE_MENU_WORDS.remindMe);
  });

  it("reminds at the time a preset names, worked out as it is pressed", () => {
    const remind = vi.fn();
    const remindPick = vi.fn();
    const entries = messageMenu({
      own: false,
      actions: ALL,
      copyText: null,
      canPin: false,
      pinned: false,
      canMarkUnread: false,
      canCopyLink: false,
      canThread: false,
      canRemind: true,
      canClosePoll: false,
      canForward: false,
      on: {
        reply: vi.fn(),
        thread: vi.fn(),
        edit: vi.fn(),
        copyText: vi.fn(),
        togglePinned: vi.fn(),
        markUnread: vi.fn(),
        copyLink: vi.fn(),
        remind,
        remindPick,
        report: vi.fn(),
        delete: vi.fn(),
        closePoll: vi.fn(),
        forward: vi.fn(),
      },
    });
    const find = (
      list: readonly MenuEntry[],
      label: string,
    ): Exclude<MenuEntry, "separator"> => {
      const entry = list.find(
        (row) => row !== "separator" && row.label === label,
      );
      if (!entry || entry === "separator") throw new Error(`no ${label}`);
      return entry;
    };
    const times =
      find(
        find(entries, CONTROL_WORDS.more).submenu ?? [],
        MESSAGE_MENU_WORDS.remindMe,
      ).submenu ?? [];
    const before = Date.now();
    find(times, "In 1 hour").onSelect();
    const at = remind.mock.calls[0]?.[0] as Date;
    expect(at.getTime() - before).toBeGreaterThanOrEqual(60 * 60_000);
    expect(at.getTime() - before).toBeLessThan(60 * 60_000 + 5_000);
    find(times, MESSAGE_MENU_WORDS.remindPick).onSelect();
    expect(remindPick).toHaveBeenCalled();
  });
});

describe("the message menu", () => {
  it("puts Reply in a thread second, where the message opens one (R6Menu)", () => {
    expect(rows(menu({ canThread: true })).slice(0, 3)).toEqual([
      MESSAGE_MENU_WORDS.reply,
      MESSAGE_MENU_WORDS.replyInThread,
      MESSAGE_MENU_WORDS.copyText,
    ]);
    expect(rows(menu())).not.toContain(MESSAGE_MENU_WORDS.replyInThread);
  });

  it("on someone else's message: Reply first, then the rare rows under More, Report last", () => {
    expect(rows(menu())).toEqual([
      MESSAGE_MENU_WORDS.reply,
      MESSAGE_MENU_WORDS.copyText,
      "-",
      CONTROL_WORDS.more,
      `> ${MESSAGE_MENU_WORDS.markUnread}`,
      `> ${MESSAGE_MENU_WORDS.copyLink}`,
      "> -",
      `> ${MESSAGE_MENU_WORDS.report}`,
      `> ${MESSAGE_MENU_WORDS.delete} (red)`,
    ]);
  });

  it("on your own: Edit takes Reply's place, and Delete is last and red", () => {
    const own = rows(
      menu({
        own: true,
        actions: { ...ALL, canReport: false },
        canMarkUnread: false,
      }),
    );
    expect(own[0]).toBe(MESSAGE_MENU_WORDS.edit);
    expect(own).not.toContain(MESSAGE_MENU_WORDS.reply);
    expect(own.at(-1)).toBe(`> ${MESSAGE_MENU_WORDS.delete} (red)`);
  });

  it("lists only what the member may do: nothing greyed, and no More with nothing in it", () => {
    const bare = rows(
      menu({
        actions: {
          ...ALL,
          canReply: false,
          canReport: false,
          canDelete: false,
        },
        copyText: null,
        canMarkUnread: false,
        canCopyLink: false,
      }),
    );
    expect(bare).toEqual([]);
  });

  it("a pinned message offers the way back", () => {
    const entries = rows(menu({ canPin: true, pinned: true }));
    expect(entries).toContain(`> ${MESSAGE_MENU_WORDS.unpin}`);
    expect(rows(menu({ canPin: true }))).toContain(
      `> ${MESSAGE_MENU_WORDS.pin}`,
    );
  });
});

function Harness({
  target = null,
  onSend = vi.fn(),
  onSaveEdit = vi.fn(async () => undefined),
  onForward,
  onCancelTarget = vi.fn(),
}: {
  target?: ComposerTarget | null;
  onSend?: (text: string) => void;
  onSaveEdit?: (messageId: string, text: string) => Promise<void>;
  onForward?: (messageId: string, note: string) => Promise<void>;
  onCancelTarget?: () => void;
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
      onSaveEdit={onSaveEdit}
      onForward={onForward}
      onTyping={() => undefined}
    />
  );
}

describe("a message waiting to be forwarded (#6524)", () => {
  const WAITING: ComposerTarget = {
    kind: "forward",
    messageId: "m7",
    name: "Elias Brandt",
    text: "the van leaves at six",
  };

  it("leads More's sharing rows, before Copy link, on your own message too", () => {
    const more = (overrides: Partial<MessageMenuInput>) =>
      rows(menu({ canForward: true, ...overrides })).filter((row) =>
        row.startsWith("> "),
      );
    expect(more({})).toEqual([
      `> ${MESSAGE_MENU_WORDS.markUnread}`,
      `> ${MESSAGE_MENU_WORDS.forward}`,
      `> ${MESSAGE_MENU_WORDS.copyLink}`,
      "> -",
      `> ${MESSAGE_MENU_WORDS.report}`,
      `> ${MESSAGE_MENU_WORDS.delete} (red)`,
    ]);
    expect(more({ own: true })).toContain(`> ${MESSAGE_MENU_WORDS.forward}`);
    // A card or a deleted message can't be forwarded, and isn't offered it.
    expect(rows(menu()).join()).not.toContain(MESSAGE_MENU_WORDS.forward);
  });

  it("waits in the box over the field naming who wrote it, and goes with no note at all", async () => {
    const user = userEvent.setup();
    const onForward = vi.fn(async () => undefined);
    const onSend = vi.fn();
    const onCancelTarget = vi.fn();
    render(
      <Harness
        target={WAITING}
        onForward={onForward}
        onSend={onSend}
        onCancelTarget={onCancelTarget}
      />,
    );
    expect(document.querySelector('[data-part="quote"]')).toHaveTextContent(
      `${COMPOSER_WORDS.forwardingFrom}Elias Brandt`,
    );
    expect(screen.getByText("the van leaves at six")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveFocus();
    const send = screen.getByRole("button", { name: COMPOSER_WORDS.send });
    // Nothing written is still something to send.
    expect(send).toHaveAttribute("aria-disabled", "false");
    await user.click(send);
    expect(onForward).toHaveBeenCalledWith("m7", "", []);
    expect(onSend).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onCancelTarget).toHaveBeenCalledOnce());
  });

  it("forwards with the note written in the field, and empties it", async () => {
    const user = userEvent.setup();
    const onForward = vi.fn(async () => undefined);
    render(<Harness target={WAITING} onForward={onForward} />);
    const box = screen.getByRole("textbox");
    await user.type(box, " can you drive? {Enter}");
    expect(onForward).toHaveBeenCalledWith("m7", "can you drive?", []);
    await vi.waitFor(() => expect(box).toHaveValue(""));
  });

  it("forwards nothing when it is removed, or on Escape", async () => {
    const user = userEvent.setup();
    const onForward = vi.fn(async () => undefined);
    const onCancelTarget = vi.fn();
    render(
      <Harness
        target={WAITING}
        onForward={onForward}
        onCancelTarget={onCancelTarget}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: COMPOSER_WORDS.stopForwarding }),
    );
    await user.type(screen.getByRole("textbox"), "{Escape}");
    expect(onCancelTarget).toHaveBeenCalledTimes(2);
    expect(onForward).not.toHaveBeenCalled();
  });

  it("stays waiting with its note when it couldn't be forwarded, and says why once in an error toast (#8544)", async () => {
    const user = userEvent.setup();
    const onForward = vi.fn(async () => {
      throw Object.assign(new Error("gone"), { status: 404 });
    });
    const onCancelTarget = vi.fn();
    render(
      <Harness
        target={WAITING}
        onForward={onForward}
        onCancelTarget={onCancelTarget}
      />,
    );
    const box = screen.getByRole("textbox");
    errorToasts.errorToast.mockClear();
    await user.type(box, "fyi{Enter}");
    await waitFor(() =>
      expect(errorToasts.errorToast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: FORWARD_UNAVAILABLE_BODY,
          retry: undefined,
        }),
      ),
    );
    expect(screen.queryByText(FORWARD_UNAVAILABLE_BODY)).toBeNull();
    expect(box).toHaveValue("fyi");
    expect(onCancelTarget).not.toHaveBeenCalled();
  });

  it("keeps an edit that didn't save open, and Try again saves it (#8544)", async () => {
    const user = userEvent.setup();
    const onSaveEdit = vi
      .fn<(messageId: string, text: string) => Promise<void>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(undefined);
    const onCancelTarget = vi.fn();
    render(
      <Harness
        target={{ kind: "edit", messageId: "m2", text: "works for me" }}
        onSaveEdit={onSaveEdit}
        onCancelTarget={onCancelTarget}
      />,
    );
    const box = screen.getByRole("textbox");
    errorToasts.errorToast.mockClear();
    await user.type(box, " too{Enter}");
    await waitFor(() => expect(errorToasts.errorToast).toHaveBeenCalledOnce());
    const said = errorToasts.errorToast.mock.calls[0]![0];
    expect(said.line).toContain(COMPOSER_WORDS.editFailed);
    expect(box).toHaveValue("works for me too");
    expect(onCancelTarget).not.toHaveBeenCalled();

    await act(async () => said.retry!());
    await waitFor(() => expect(onCancelTarget).toHaveBeenCalledOnce());
    expect(onSaveEdit).toHaveBeenCalledTimes(2);
    expect(onSaveEdit.mock.calls[1]!.slice(0, 2)).toEqual([
      "m2",
      "works for me too",
    ]);
  });

  it("offers no Try again on an edit the API refused for good", async () => {
    const user = userEvent.setup();
    const onSaveEdit = vi.fn(async () => {
      throw Object.assign(new Error("Not yours"), { status: 403 });
    });
    render(
      <Harness
        target={{ kind: "edit", messageId: "m2", text: "works for me" }}
        onSaveEdit={onSaveEdit}
      />,
    );
    errorToasts.errorToast.mockClear();
    await user.type(screen.getByRole("textbox"), " too{Enter}");
    await waitFor(() => expect(errorToasts.errorToast).toHaveBeenCalledOnce());
    expect(errorToasts.errorToast.mock.calls[0]![0].retry).toBeUndefined();
  });

  it("waits for its answer once sent: nothing can be written, and a remove pressed then removes nothing", async () => {
    const user = userEvent.setup();
    let land: () => void = () => undefined;
    const onForward = vi.fn(
      () => new Promise<void>((resolve) => (land = resolve)),
    );
    const onCancelTarget = vi.fn();
    render(
      <Harness
        target={WAITING}
        onForward={onForward}
        onCancelTarget={onCancelTarget}
      />,
    );
    const box = screen.getByRole("textbox");
    await user.type(box, "fyi{Enter}");
    expect(box).toHaveAttribute("readonly");
    const remove = screen.getByRole("button", {
      name: COMPOSER_WORDS.stopForwarding,
    });
    expect(remove).toHaveAttribute("aria-disabled", "true");
    await user.click(remove);
    await user.keyboard("{Escape}");
    expect(onCancelTarget).not.toHaveBeenCalled();
    await act(async () => land());
    await vi.waitFor(() => expect(onCancelTarget).toHaveBeenCalledOnce());
    expect(box).not.toHaveAttribute("readonly");
  });

  it("leaves waiting what was picked while it was on its way, as the phone's does", async () => {
    const user = userEvent.setup();
    let land: () => void = () => undefined;
    const onForward = vi.fn(
      () => new Promise<void>((resolve) => (land = resolve)),
    );
    const onCancelTarget = vi.fn();
    const { rerender } = render(
      <Harness
        target={WAITING}
        onForward={onForward}
        onCancelTarget={onCancelTarget}
      />,
    );
    await user.type(screen.getByRole("textbox"), "fyi{Enter}");
    const other: ComposerTarget = { ...WAITING, messageId: "m8" };
    rerender(
      <Harness
        target={other}
        onForward={onForward}
        onCancelTarget={onCancelTarget}
      />,
    );
    await act(async () => land());
    await vi.waitFor(() =>
      expect(screen.getByRole("textbox")).not.toHaveAttribute("readonly"),
    );
    expect(onCancelTarget).not.toHaveBeenCalled();
  });

  it("takes its failure toast down when it is removed", async () => {
    const user = userEvent.setup();
    const onForward = vi.fn(async () => {
      throw Object.assign(new Error("gone"), { status: 404 });
    });
    const { rerender } = render(
      <Harness target={WAITING} onForward={onForward} />,
    );
    errorToasts.errorToast.mockClear();
    errorToasts.dismissToast.mockClear();
    await user.type(screen.getByRole("textbox"), "{Enter}");
    await waitFor(() => expect(errorToasts.errorToast).toHaveBeenCalled());
    expect(errorToasts.dismissToast).not.toHaveBeenCalledWith(7);
    rerender(<Harness target={null} onForward={onForward} />);
    expect(errorToasts.dismissToast).toHaveBeenCalledWith(7);
  });

  it("holds a note longer than a message may be, in the words a post is refused in", async () => {
    const user = userEvent.setup();
    const onForward = vi.fn(async () => undefined);
    render(<Harness target={WAITING} onForward={onForward} />);
    const box = screen.getByRole("textbox");
    await user.click(box);
    await user.paste("x".repeat(CHAT_MESSAGE_CONTENT_MAX_LENGTH + 1));
    await user.keyboard("{Enter}");
    expect(onForward).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(
      tooLongRefusal("your message", CHAT_MESSAGE_CONTENT_MAX_LENGTH),
    );
  });

  it("doesn't name a copy whose author can't be named", () => {
    render(<Harness target={{ ...WAITING, name: null }} />);
    expect(screen.getByText(COMPOSER_WORDS.forwarding)).toBeInTheDocument();
  });
});

describe("the composer", () => {
  it("holds Send while nothing is written, and says why on a press and to a screen reader", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Harness onSend={onSend} />);
    const send = screen.getByRole("button", { name: COMPOSER_WORDS.send });
    expect(send).toHaveAttribute("aria-disabled", "true");
    expect(send).toHaveAccessibleDescription(COMPOSER_WORDS.nothingToSend);
    await user.click(send);
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(
      COMPOSER_WORDS.nothingToSend,
    );
  });

  it("Enter sends the words trimmed and empties the box; Shift+Enter starts a new line", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Harness onSend={onSend} />);
    const box = screen.getByRole("textbox", { name: "Message # general" });
    await user.type(box, "  bring chairs{Shift>}{Enter}{/Shift}and a tent ");
    expect(onSend).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: COMPOSER_WORDS.send }),
    ).toHaveAttribute("aria-disabled", "false");
    await user.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledWith("bring chairs\nand a tent", [], [], []);
    expect(box).toHaveValue("");
  });

  it("a reply names who it answers, and Escape stops it", async () => {
    const user = userEvent.setup();
    const onCancelTarget = vi.fn();
    render(
      <Harness
        target={{
          kind: "reply",
          messageId: "m1",
          name: "Elias Brandt",
          text: "bring chairs 🎉",
        }}
        onCancelTarget={onCancelTarget}
      />,
    );
    const waiting = document.querySelector('[data-part="quote"]');
    expect(waiting).toHaveTextContent(
      `${COMPOSER_WORDS.replyingTo}Elias Brandt`,
    );
    // The quoted line draws its emoji as Noto's, keeping the words (#6735).
    const quoted = screen.getByText("bring chairs", { exact: false });
    expect(quoted).toHaveTextContent("bring chairs 🎉");
    expect(quoted.querySelector("img")?.getAttribute("src")).toBe(
      "/emoji/16.0.0/1f389.png",
    );
    // The box takes the cursor as the reply starts.
    expect(screen.getByRole("textbox")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onCancelTarget).toHaveBeenCalledOnce();
  });

  it("Reply picked again on the message already waiting puts the cursor back in the box (#8755)", () => {
    const reply = (): ComposerTarget => ({
      kind: "reply",
      messageId: "m1",
      name: "Elias Brandt",
      text: "bring chairs",
    });
    const waiting = reply();
    const { rerender } = render(<Harness target={waiting} />);
    const box = screen.getByRole("textbox");
    act(() => box.blur());
    // Drawn again with nothing picked: the focus stays where it went.
    rerender(<Harness target={waiting} />);
    expect(box).not.toHaveFocus();
    rerender(<Harness target={reply()} />);
    expect(box).toHaveFocus();
  });

  it("keeps the same field and its cursor as a reply comes and goes (#8755)", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness />);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox");
    await user.type(box, "bring chairs");
    box.setSelectionRange(5, 5);
    rerender(
      <Harness
        target={{ kind: "reply", messageId: "m1", name: "Elias", text: "ok" }}
      />,
    );
    expect(document.querySelector('[data-part="quote"]')).not.toBeNull();
    expect(screen.getByRole("textbox")).toBe(box);
    expect(box.selectionStart).toBe(5);
    rerender(<Harness />);
    expect(document.querySelector('[data-part="quote"]')).toBeNull();
    expect(screen.getByRole("textbox")).toBe(box);
    expect(box.selectionStart).toBe(5);
  });

  it("a save that lands after another message was picked leaves that one waiting (#8755)", async () => {
    const user = userEvent.setup();
    const onCancelTarget = vi.fn();
    let saved = () => {};
    const onSaveEdit = vi.fn(
      () => new Promise<void>((done) => (saved = () => done())),
    );
    const harness = (target: ComposerTarget) => (
      <Harness
        target={target}
        onSaveEdit={onSaveEdit}
        onCancelTarget={onCancelTarget}
      />
    );
    const { rerender } = render(
      harness({ kind: "edit", messageId: "m2", text: "works for me" }),
    );
    await user.type(screen.getByRole("textbox"), " too");
    await user.click(
      screen.getByRole("button", { name: COMPOSER_WORDS.saveEdit }),
    );
    expect(onSaveEdit).toHaveBeenCalledOnce();
    rerender(
      harness({
        kind: "reply",
        messageId: "m1",
        name: "Elias Brandt",
        text: "bring chairs",
      }),
    );
    await act(async () => saved());
    expect(onCancelTarget).not.toHaveBeenCalled();
  });

  it("a reply waiting in the box draws its author as their quote will: small face, role colour (#8205)", () => {
    render(
      <Harness
        target={{
          kind: "reply",
          messageId: "m1",
          name: "Elias Brandt",
          text: "bring chairs",
          author: {
            src: null,
            tint: { fill: "#4a1f2e", text: "#f0739a" },
            roleColor: "#f0739a",
          },
        }}
      />,
    );
    const waiting = document.querySelector('[data-part="quote"]');
    expect(
      waiting?.querySelector('[class~="fr:size-face-tiny"]'),
    ).toBeInTheDocument();
    expect(screen.getByText("Elias Brandt").closest("span[style]")).toHaveStyle(
      {
        color: "#f0739a",
      },
    );
  });

  it("editing fills the box with the message, saves with the check, and leaves the draft alone", async () => {
    const user = userEvent.setup();
    const onSaveEdit = vi.fn(async () => undefined);
    const onCancelTarget = vi.fn();
    render(
      <Harness
        target={{ kind: "edit", messageId: "m2", text: "works for me" }}
        onSaveEdit={onSaveEdit}
        onCancelTarget={onCancelTarget}
      />,
    );
    const box = screen.getByRole("textbox");
    expect(box).toHaveValue("works for me");
    await user.type(box, " too");
    await user.click(
      screen.getByRole("button", { name: COMPOSER_WORDS.saveEdit }),
    );
    expect(onSaveEdit).toHaveBeenCalledWith("m2", "works for me too", [], []);
    await vi.waitFor(() => expect(onCancelTarget).toHaveBeenCalledOnce());
  });

  it("closes an unchanged edit without saving, so it isn't marked edited (#6990)", async () => {
    const user = userEvent.setup();
    const onSaveEdit = vi.fn(async () => undefined);
    const onCancelTarget = vi.fn();
    render(
      <Harness
        target={{ kind: "edit", messageId: "m2", text: "works for me" }}
        onSaveEdit={onSaveEdit}
        onCancelTarget={onCancelTarget}
      />,
    );
    await user.type(screen.getByRole("textbox"), " ");
    await user.click(
      screen.getByRole("button", { name: COMPOSER_WORDS.saveEdit }),
    );
    expect(onSaveEdit).not.toHaveBeenCalled();
    expect(onCancelTarget).toHaveBeenCalledOnce();
  });

  it("holds a command where none runs, never posting it as words", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Harness onSend={onSend} />);
    await user.type(screen.getByRole("textbox"), "/poll Lunch?{Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(
      SLASH_WORDS.cantRunHere("poll"),
    );
    // Writing again clears the line.
    await user.type(screen.getByRole("textbox"), "!");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("slash commands in a channel's own box (#7873)", () => {
  const gate = {
    offline: false,
    moduleStatus: "ready" as const,
    isModuleEnabled: () => true,
    canAnnounce: true,
    permissions: undefined,
  };
  function SlashHarness({
    run,
    onOpen = vi.fn(),
    onSend = vi.fn(),
    onSaveEdit = vi.fn(async () => undefined),
    target = null,
    slashGate = gate,
  }: {
    run: ComposerSlash["run"];
    onOpen?: ComposerCreate["onOpen"];
    onSend?: (text: string) => void;
    onSaveEdit?: ComponentProps<typeof Composer>["onSaveEdit"];
    target?: ComposerTarget | null;
    slashGate?: typeof gate;
  }) {
    const [draft, setDraft] = useState("");
    return (
      <Composer
        placeholder="Message # general"
        draft={draft}
        onDraftChange={setDraft}
        target={target}
        onCancelTarget={() => undefined}
        onSend={onSend}
        onSaveEdit={onSaveEdit}
        onTyping={() => undefined}
        create={{
          context: {
            rows: PLUS_MENU_CREATE_ROWS,
            forms: plusCreateForms(
              [
                ...PLUS_MENU_PERMISSIONS.poll,
                ...PLUS_MENU_PERMISSIONS.event,
                ...PLUS_MENU_PERMISSIONS.task,
                ...TASK_CREATE_PERMISSIONS,
              ],
              false,
            ),
            moduleStatus: "ready",
            isModuleEnabled: () => true,
            offline: false,
            roleRetryHint: "",
          },
          drafts: new Set(),
          onOpen,
        }}
        slash={{ gate: slashGate, resolveMember: () => null, run }}
      />
    );
  }

  it("lists the commands over the field as / is typed, and a pick writes one", async () => {
    const user = userEvent.setup();
    render(<SlashHarness run={vi.fn(async () => null)} />);
    const box = screen.getByRole("textbox");
    await user.type(box, "/");
    const list = screen.getByRole("listbox", { name: SLASH_WORDS.list });
    expect(within(list).getAllByRole("option")[0]).toHaveTextContent("/event");
    expect(within(list).queryByText("/dues")).not.toBeInTheDocument();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(box).toHaveValue("/task ");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    // Escape closes it for these words.
    await user.clear(box);
    await user.type(box, "/p");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("runs a typed command, clearing the box, and puts the words back with why when it didn't run", async () => {
    const user = userEvent.setup();
    let answer: (failure: SlashRunFailure | null) => void = () => undefined;
    const run = vi.fn(
      () =>
        new Promise<SlashRunFailure | null>((resolve) => (answer = resolve)),
    );
    const onSend = vi.fn();
    render(<SlashHarness run={run} onSend={onSend} />);
    const box = screen.getByRole("textbox");
    await user.type(box, "/points grant @nobody 5{Enter}");
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ name: "points" }),
      "grant @nobody 5",
    );
    expect(onSend).not.toHaveBeenCalled();
    expect(box).toHaveValue("");
    await act(async () => answer({ failure: "No member matches @nobody" }));
    expect(box).toHaveValue("/points grant @nobody 5");
    expect(errorToasts.errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "No member matches @nobody" }),
    );
  });

  it("offers the prospects a command named, and runs it again for the one picked (#5985)", async () => {
    const user = userEvent.setup();
    const choices = {
      title: 'Several prospects match "Jake Smith"',
      options: [
        {
          label: "Jake Smith",
          detail: "Met · added November 20",
          args: "grant c-1 5",
        },
        {
          label: "Jake Smith",
          detail: "Bid · added December 2",
          args: "grant c-2 5",
        },
      ],
    };
    const run = vi
      .fn<ComposerSlash["run"]>()
      .mockResolvedValueOnce({ failure: "Pick one.", choices })
      .mockResolvedValueOnce({ failure: "Pick one.", choices })
      .mockResolvedValue(null);
    render(<SlashHarness run={run} />);
    const box = screen.getByRole("textbox");
    await user.type(box, "/points grant Jake Smith 5{Enter}");
    // The words and why come back, with the matches over the box.
    expect(box).toHaveValue("/points grant Jake Smith 5");
    expect(screen.getByRole("status")).toHaveTextContent("Pick one.");
    const list = screen.getByRole("listbox", { name: choices.title });
    const rows = within(list).getAllByRole("option");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent("Bid · added December 2");
    // Escape closes it, with its "Pick one", and leaves the words.
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(box).toHaveValue("/points grant Jake Smith 5");
    expect(run).toHaveBeenCalledOnce();
    // Run again, the arrows and Enter pick the second, by its own args.
    await user.keyboard("{Enter}");
    expect(screen.getByRole("listbox", { name: choices.title })).toBeVisible();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: "points" }),
      "grant c-2 5",
    );
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(box).toHaveValue("");
  });

  it("runs the prospect clicked", async () => {
    const user = userEvent.setup();
    const run = vi
      .fn<ComposerSlash["run"]>()
      .mockResolvedValueOnce({
        failure: "Pick one.",
        choices: {
          title: "Pick",
          options: [
            { label: "Jake Smith", detail: "Met", args: "grant c-1 5" },
            { label: "Jake Smith", detail: "Bid", args: "grant c-2 5" },
          ],
        },
      })
      .mockResolvedValue(null);
    render(<SlashHarness run={run} />);
    await user.type(screen.getByRole("textbox"), "/points grant Jake 5{Enter}");
    await user.click(screen.getAllByRole("option")[0]!);
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: "points" }),
      "grant c-1 5",
    );
  });

  const twoJakes = {
    failure: "Pick one.",
    choices: {
      title: "Pick",
      options: [
        { label: "Jake Smith", detail: "Met", args: "grant c-1 5" },
        { label: "Jake Smith", detail: "Bid", args: "grant c-2 5" },
      ],
    },
  };

  it("never picks on Tab: it closes the choices and moves on", async () => {
    const user = userEvent.setup();
    const run = vi.fn<ComposerSlash["run"]>().mockResolvedValue(twoJakes);
    render(<SlashHarness run={run} />);
    const box = screen.getByRole("textbox");
    await user.type(box, "/points grant Jake 5{Enter}");
    expect(screen.getByRole("listbox", { name: "Pick" })).toBeVisible();
    await user.keyboard("{Tab}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(box).not.toHaveFocus();
    expect(run).toHaveBeenCalledOnce();
  });

  it("moves up through the choices, wrapping from the first to the last", async () => {
    const user = userEvent.setup();
    const run = vi
      .fn<ComposerSlash["run"]>()
      .mockResolvedValueOnce(twoJakes)
      .mockResolvedValue(null);
    render(<SlashHarness run={run} />);
    await user.type(screen.getByRole("textbox"), "/points grant Jake 5{Enter}");
    const rows = screen.getAllByRole("option");
    expect(rows[0]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowUp}");
    expect(rows[1]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowUp}");
    expect(rows[0]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowUp}{Enter}");
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: "points" }),
      "grant c-2 5",
    );
  });

  it("closes the choices on a keystroke, so Enter runs the words typed", async () => {
    const user = userEvent.setup();
    const run = vi
      .fn<ComposerSlash["run"]>()
      .mockResolvedValueOnce(twoJakes)
      .mockResolvedValue(null);
    render(<SlashHarness run={run} />);
    const box = screen.getByRole("textbox");
    await user.type(box, "/points grant Jake 5{Enter}");
    expect(screen.getByRole("listbox", { name: "Pick" })).toBeVisible();
    await user.type(box, "0");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: "points" }),
      "grant Jake 50",
    );
  });

  it("closes the choices when the box turns to an edit, and Enter saves the edit", async () => {
    const user = userEvent.setup();
    const run = vi.fn<ComposerSlash["run"]>().mockResolvedValue(twoJakes);
    const onSaveEdit = vi.fn(async () => undefined);
    const { rerender } = render(
      <SlashHarness run={run} onSaveEdit={onSaveEdit} />,
    );
    await user.type(screen.getByRole("textbox"), "/points grant Jake 5{Enter}");
    expect(screen.getByRole("listbox", { name: "Pick" })).toBeVisible();
    rerender(
      <SlashHarness
        run={run}
        onSaveEdit={onSaveEdit}
        target={{ kind: "edit", messageId: "m2", text: "works for me" }}
      />,
    );
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.type(screen.getByRole("textbox"), "!{Enter}");
    expect(onSaveEdit).toHaveBeenCalledWith(
      "m2",
      "works for me!",
      expect.anything(),
      expect.anything(),
    );
    expect(run).toHaveBeenCalledOnce();
  });

  it("holds a pick the gate refuses now, as a typed command is held", async () => {
    const user = userEvent.setup();
    const run = vi.fn<ComposerSlash["run"]>().mockResolvedValue(twoJakes);
    const { rerender } = render(<SlashHarness run={run} />);
    await user.type(screen.getByRole("textbox"), "/points grant Jake 5{Enter}");
    rerender(<SlashHarness run={run} slashGate={{ ...gate, offline: true }} />);
    await user.keyboard("{Enter}");
    expect(run).toHaveBeenCalledOnce();
    expect(screen.getByRole("status")).toHaveTextContent(
      SLASH_WORDS.needsConnection("points"),
    );
  });

  it("opens the plus's form for a command typed without details, and holds what has no form", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const run = vi.fn(async () => null);
    render(<SlashHarness run={run} onOpen={onOpen} />);
    const box = screen.getByRole("textbox");
    await user.type(box, "/task{Enter}");
    expect(onOpen).toHaveBeenCalledWith("task", undefined);
    expect(box).toHaveValue("");
    await user.type(box, "/hours{Enter}");
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(
      SLASH_WORDS.writeAs("hours", "log <duration> <description>"),
    );
  });

  it("never posts a lone slash or a bare /title", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<SlashHarness run={vi.fn(async () => null)} onSend={onSend} />);
    const box = screen.getByRole("textbox");
    await user.type(box, "/title{Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(
      SLASH_WORDS.writeAs("title", "<text>"),
    );
    await user.clear(box);
    await user.type(box, "/");
    await user.keyboard("{Escape}{Enter}");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("sends /title as a titled message", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<SlashHarness run={vi.fn(async () => null)} onSend={onSend} />);
    await user.type(screen.getByRole("textbox"), "/title Rush week{Enter}");
    expect(onSend).toHaveBeenCalledWith(
      "# Rush week",
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );
  });
});

describe("what a send holds back", () => {
  it("holds today's slash commands and questions for Frapp, and lets everything else through", () => {
    expect(heldReason("/poll Lunch?")).toBe(SLASH_WORDS.cantRunHere("poll"));
    // Recruitment's waits until after the flip; a title is words.
    expect(heldReason("/rush add @sam")).toBe(SLASH_WORDS.notHere("rush"));
    expect(heldReason("/title Rush week")).toBeNull();
    // Where there is nowhere to draw the answer (#7370): told where to ask,
    // held while Ask isn't known, ordinary words without it.
    expect(heldReason("@Frapp when is dues day?", "yes")).toBe(
      ASK_COPY.not_in_reply,
    );
    expect(heldReason("@Frapp when is dues day?", "unknown")).toBe(
      ASK_COPY.ask_unknown,
    );
    expect(heldReason("@Frapp when is dues day?", "no")).toBeNull();
    // A channel's composer reads the question itself.
    expect(heldReason("@Frapp when is dues day?", "yes", [], true)).toBeNull();
    expect(heldReason("tailgate starts at 11")).toBeNull();
    expect(heldReason("/notacommand hello")).toBeNull();
    expect(heldReason("and/or")).toBeNull();
  });
});

describe("a toast's one line", () => {
  it("joins a title and its body as one sentence, and keeps a lone part as it is", () => {
    expect(toastLine("Report sent", "Your officers will see it.")).toBe(
      "Report sent. Your officers will see it.",
    );
    expect(toastLine("Already reported.", "Your officers have it.")).toBe(
      "Already reported. Your officers have it.",
    );
    expect(toastLine("Copied", undefined)).toBe("Copied");
    expect(toastLine(undefined, "  ")).toBe("");
  });
});

describe("the menu rows as a screen reader meets them", () => {
  it("draws More's rows beside it", async () => {
    const user = userEvent.setup();
    render(<MoreMenu label={MESSAGE_MENU_WORDS.menuLabel} entries={menu()} />);
    await user.click(
      screen.getByRole("button", { name: MESSAGE_MENU_WORDS.menuLabel }),
    );
    const list = await screen.findByRole("menu");
    expect(
      within(list)
        .getAllByRole("menuitem")
        .map((row) => row.textContent),
    ).toEqual([
      MESSAGE_MENU_WORDS.reply,
      MESSAGE_MENU_WORDS.copyText,
      CONTROL_WORDS.more,
    ]);
  });
});

describe("a conversation's header", () => {
  it("keeps one h1 for the name, with the count or the face beside it", () => {
    const { unmount } = render(
      <PaneHeader title="# general" meta="26 members" />,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "# general",
    );
    expect(screen.getByText("26 members")).toBeInTheDocument();
    unmount();
    render(
      <PaneHeader
        title="Cole Bennett"
        meta="Online"
        lead={<span data-testid="face" />}
      />,
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByTestId("face")).toBeInTheDocument();
    expect(screen.getByText("Online")).toBeInTheDocument();
  });
});
