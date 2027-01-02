import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { pickedFiles } from "@repo/hooks/picked-files";
import { openedAlbum } from "@/tests/photo-albums";

const state = vi.hoisted(() => ({
  run: vi.fn(),
  album: undefined as unknown,
  /** The channels that are locked. */
  locked: ["c9"],
  channelPhotos: [] as unknown[],
  hasNextPage: false,
  fetchNextPage: vi.fn(),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("./use-add-to-album", () => ({
  useAddToAlbum: () => state.run,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useAlbumSourceChannels: () => ({
    data: [
      { id: "c2", name: "pictures" },
      { id: "c1", name: "general" },
      { id: "c9", name: "exec" },
    ].map((each) => ({ ...each, locked: state.locked.includes(each.id) })),
    isError: false,
  }),
  usePhotoAlbum: () => ({ data: state.album }),
  useChannelPhotos: () => ({
    isPending: false,
    isError: false,
    data: { pages: [{ photos: state.channelPhotos }] },
    hasNextPage: state.hasNextPage,
    isFetchingNextPage: false,
    fetchNextPage: state.fetchNextPage,
  }),
}));

const { AddPhotosPane } = await import("./add-photos");

/** What a send is given, as far as these look. */
type Sent = { uploads: { file: File }[]; chatAttachmentIds: string[] };
/** Everything sent went in. */
const allIn = ({ uploads, chatAttachmentIds }: Sent) => ({
  count: uploads.length + chatAttachmentIds.length,
  refused: null,
});

const jpeg = (name: string) => new File(["x"], name, { type: "image/jpeg" });
const channelPhoto = (id: string) => ({
  attachment_id: id,
  message_id: `m-${id}`,
  url: `https://storage.test/${id}.jpg`,
  preview_url: null,
  width: 10,
  height: 10,
  thumbhash: null,
  created_at: "2026-11-29T12:00:00Z",
});

const onDone = vi.fn();
const onBack = vi.fn();

const pane = () => (
  <AddPhotosPane
    albumId="a"
    albumTitle="Spring formal"
    onBack={onBack}
    onDone={onDone}
  />
);
const draw = () => render(pane());

beforeEach(() => {
  dropAllKeptDrafts();
  said.toast.mockReset();
  state.run.mockReset().mockImplementation(async (sent: Sent) => allIn(sent));
  state.album = openedAlbum();
  state.locked = ["c9"];
  state.channelPhotos = [channelPhoto("x1"), channelPhoto("x2")];
  state.hasNextPage = false;
  state.fetchNextPage.mockReset();
  onDone.mockReset();
  onBack.mockReset();
  URL.createObjectURL = vi.fn(() => "blob:local");
  URL.revokeObjectURL = vi.fn();
});

async function openChannel(name: string) {
  await userEvent.click(screen.getByRole("radio", { name: "Channel" }));
  await userEvent.click(screen.getByRole("button", { name: /Pick a channel/ }));
  await userEvent.click(await screen.findByRole("option", { name }));
}

async function pickChannelPhoto(name: string, channel = "pictures") {
  await openChannel(channel);
  await userEvent.click(screen.getByRole("button", { name }));
}

describe("Add photos (#7694)", () => {
  it("goes back to the album by its crumb, and waits for a pick before adding", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Spring formal" }),
    );
    expect(onBack).toHaveBeenCalled();
    const add = screen.getByRole("button", { name: "Add photos" });
    expect(add).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(add);
    expect(state.run).not.toHaveBeenCalled();
  });

  it("keeps picks from both sources and adds them all in one press", async () => {
    draw();
    await userEvent.upload(screen.getByTestId("album-upload-input"), [
      jpeg("one.jpg"),
      jpeg("two.jpg"),
    ]);
    await pickChannelPhoto("Photo 2 of 2");
    // The one picked wears the tick, and says so.
    const photo = (name: string) => screen.getByRole("button", { name });
    expect(photo("Photo 2 of 2")).toHaveAttribute("aria-pressed", "true");
    expect(photo("Photo 2 of 2").querySelector("svg")).not.toBeNull();
    expect(photo("Photo 1 of 2")).toHaveAttribute("aria-pressed", "false");
    expect(photo("Photo 1 of 2").querySelector("svg")).toBeNull();
    // Back on Upload, its picks are still there.
    await userEvent.click(screen.getByRole("radio", { name: "Upload" }));
    expect(
      screen.getByRole("button", { name: "Remove one.jpg" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add 3 photos" }));
    expect(state.run).toHaveBeenCalledWith(
      expect.objectContaining({
        albumId: "a",
        chatAttachmentIds: ["x2"],
        uploads: [
          expect.objectContaining({ contentType: "image/jpeg" }),
          expect.objectContaining({ contentType: "image/jpeg" }),
        ],
      }),
      expect.any(Function),
    );
    expect(onDone).toHaveBeenCalled();
  });

  it("has the picks again after something else took its place, for this album alone", async () => {
    const first = draw();
    await userEvent.upload(screen.getByTestId("album-upload-input"), [
      jpeg("one.jpg"),
    ]);
    await pickChannelPhoto("Photo 2 of 2");
    first.unmount();

    const again = draw();
    expect(screen.getByText("Draft restored")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add 2 photos" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove one.jpg" }),
    ).toBeInTheDocument();
    again.unmount();

    const other = render(
      <AddPhotosPane
        albumId="b"
        albumTitle="Big little reveal"
        onBack={onBack}
        onDone={onDone}
      />,
    );
    expect(screen.queryByText("Draft restored")).toBeNull();
    other.unmount();

    draw();
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
    expect(hasUnsavedWork()).toBe(false);
  });

  /** The next send, held until the test says how it went. */
  function held() {
    let land = () => {};
    let fail = () => {};
    let landBut: (name: string, retryable: boolean) => void = () => {};
    state.run.mockImplementationOnce(
      (sent: Sent) =>
        new Promise((resolve, reject) => {
          const why = new TypeError("Failed to fetch");
          land = () => resolve(allIn(sent));
          fail = () => reject(why);
          landBut = (name, retryable) =>
            resolve({
              count: allIn(sent).count - 1,
              refused: {
                photos: sent.uploads.filter(({ file }) => file.name === name),
                why,
                retryable,
              },
            });
        }),
    );
    return {
      land: () => act(async () => land()),
      fail: () => act(async () => fail()),
      /** All of it but the photo named, which didn't go up. */
      landBut: (name: string, { retryable = true } = {}) =>
        act(async () => landBut(name, retryable)),
    };
  }
  const upload = (...names: string[]) =>
    userEvent.upload(screen.getByTestId("album-upload-input"), names.map(jpeg));
  const pressAdd = (label: string) =>
    userEvent.click(screen.getByRole("button", { name: label }));
  const removable = () =>
    screen
      .queryAllByRole("button", { name: /^Remove/ })
      .map((button) => button.getAttribute("aria-label"));

  it("says a failed add wherever the member is, and sends those photos again from there", async () => {
    const sending = held();
    const first = draw();
    await upload("one.jpg");
    await pressAdd("Add 1 photo");
    first.unmount();
    await sending.fail();
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringContaining("Couldn't add the photos."),
      }),
    );
    const again = draw();
    expect(removable()).toEqual(["Remove one.jpg"]);
    again.unmount();
    await act(async () => said.toast.mock.lastCall![0].retry());
    expect(state.run).toHaveBeenCalledTimes(2);
    // The very same picks, so the ones already up aren't sent again (#9488).
    const [sentFirst, sentAgain] = state.run.mock.calls.map(
      ([sent]) => (sent as Sent).uploads[0],
    );
    expect(sentAgain).toBe(sentFirst);
    expect(said.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: "Added 1 photo" }),
    );
    expect(onDone).not.toHaveBeenCalled();
    draw();
    expect(removable()).toEqual([]);
  });

  it("keeps only the photo that didn't go up when the rest went in, and sends that one again", async () => {
    const sending = held();
    draw();
    await upload("one.jpg", "two.jpg");
    await pickChannelPhoto("Photo 2 of 2");
    await pressAdd("Add 3 photos");
    await sending.landBut("two.jpg");

    expect(onDone).not.toHaveBeenCalled();
    expect(said.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringMatching(/^Couldn't add 1 photo\. /),
      }),
    );
    await userEvent.click(screen.getByRole("radio", { name: "Upload" }));
    expect(removable()).toEqual(["Remove two.jpg"]);
    expect(
      screen.getByRole("button", { name: "Add 1 photo" }),
    ).toBeInTheDocument();

    await act(async () => said.toast.mock.lastCall![0].retry());
    const again = state.run.mock.lastCall![0] as Sent;
    expect(again.uploads.map(({ file }) => file.name)).toEqual(["two.jpg"]);
    expect(again.chatAttachmentIds).toEqual([]);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("offers no Try again for a photo that can't go up, and keeps it to take out", async () => {
    const sending = held();
    draw();
    await upload("one.jpg", "two.jpg");
    await pressAdd("Add 2 photos");
    await sending.landBut("two.jpg", { retryable: false });
    expect(said.toast.mock.lastCall![0].retry).toBeUndefined();
    expect(removable()).toEqual(["Remove two.jpg"]);
  });

  it("shows what is on its way when come back to, and keeps what is picked meanwhile", async () => {
    const sending = held();
    const first = draw();
    await upload("one.jpg", "two.jpg");
    await pressAdd("Add 2 photos");
    first.unmount();

    draw();
    expect(screen.getByText("one.jpg, Uploading")).toBeInTheDocument();
    expect(screen.getByText("two.jpg, Uploading")).toBeInTheDocument();
    expect(screen.queryByText("Draft restored")).toBeNull();
    await upload("three.jpg");
    await sending.land();
    expect(onDone).not.toHaveBeenCalled();
    expect(said.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: "Added 2 photos" }),
    );
    expect(screen.queryByText("one.jpg, Uploading")).toBeNull();
    expect(removable()).toEqual(["Remove three.jpg"]);
    await pressAdd("Add 1 photo");
    expect(state.run.mock.lastCall?.[0].uploads).toHaveLength(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("lets go of both with the chapter, and says nothing of them there", async () => {
    const sending = held();
    const view = draw();
    await upload("one.jpg");
    await pressAdd("Add 1 photo");
    await upload("two.jpg");
    view.unmount();
    expect(pickedFiles()).toBe(2);
    dropAllKeptDrafts();
    expect(pickedFiles()).toBe(0);
    const stopped = state.run.mock.lastCall?.[1] as () => boolean;
    expect(stopped()).toBe(true);
    said.toast.mockClear();
    await sending.fail();
    expect(said.toast).not.toHaveBeenCalled();
    draw();
    expect(removable()).toEqual([]);
  });

  it("lists the channels by name, a locked one with its lock", async () => {
    draw();
    await userEvent.click(screen.getByRole("radio", { name: "Channel" }));
    await userEvent.click(
      screen.getByRole("button", { name: /Pick a channel/ }),
    );
    const rows = await screen.findAllByRole("option");
    expect(rows.map((row) => row.textContent)).toEqual([
      "exec",
      "general",
      "pictures",
    ]);
    expect(
      rows.map((row) => row.querySelector("[data-symbol=lock]") !== null),
    ).toEqual([true, false, false]);
  });

  it("takes no more than 50 at a time, and says so", async () => {
    draw();
    await userEvent.upload(
      screen.getByTestId("album-upload-input"),
      Array.from({ length: 51 }, (_, i) => jpeg(`p${i}.jpg`)),
    );
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Up to 50 photos at a time."),
        }),
      ),
    );
    expect(
      screen.getByRole("button", { name: "Add 50 photos" }),
    ).toBeInTheDocument();
  });

  it("skips a file that isn't a photo and says which kinds are", async () => {
    draw();
    await userEvent.upload(
      screen.getByTestId("album-upload-input"),
      [jpeg("one.jpg"), new File(["x"], "notes.txt", { type: "text/plain" })],
      { applyAccept: false },
    );
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Some photos weren't added."),
        }),
      ),
    );
    expect(
      screen.getByRole("button", { name: "Add 1 photo" }),
    ).toBeInTheDocument();
  });

  it("keeps the picks and says what failed when the add is refused", async () => {
    state.run.mockRejectedValue(new TypeError("Failed to fetch"));
    draw();
    await userEvent.upload(screen.getByTestId("album-upload-input"), [
      jpeg("one.jpg"),
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Add 1 photo" }));
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Couldn't add the photos."),
        }),
      ),
    );
    expect(onDone).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Remove one.jpg" }),
    ).toBeInTheDocument();
  });

  it("takes no channel pick past 50, and says so", async () => {
    draw();
    await userEvent.upload(
      screen.getByTestId("album-upload-input"),
      Array.from({ length: 50 }, (_, i) => jpeg(`p${i}.jpg`)),
    );
    await pickChannelPhoto("Photo 1 of 2");
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Up to 50 photos at a time."),
        }),
      ),
    );
    expect(
      screen.getByRole("button", { name: "Photo 1 of 2" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("takes photos dropped on the pane, on Upload", async () => {
    draw();
    await userEvent.click(screen.getByRole("radio", { name: "Channel" }));
    const pane = screen
      .getByRole("radio", { name: "Upload" })
      .closest("[aria-busy], div.fr\\:overflow-y-auto") as HTMLElement;
    fireEvent.drop(pane, {
      dataTransfer: { files: [jpeg("dropped.jpg")], types: ["Files"] },
    });
    expect(screen.getByRole("radio", { name: "Upload" })).toBeChecked();
    expect(
      screen.getByRole("button", { name: "Remove dropped.jpg" }),
    ).toBeInTheDocument();
  });

  it("reads a channel's next page as its foot comes near", async () => {
    let reach: (() => void) | undefined;
    const Observer = vi.fn(function (
      this: unknown,
      callback: (entries: { isIntersecting: boolean }[]) => void,
    ) {
      reach = () => callback([{ isIntersecting: true }]);
      return { observe: vi.fn(), disconnect: vi.fn() };
    });
    vi.stubGlobal("IntersectionObserver", Observer);
    try {
      state.hasNextPage = true;
      draw();
      await pickChannelPhoto("Photo 1 of 2");
      expect(reach).toBeDefined();
      reach!();
      expect(state.fetchNextPage).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("who will see photos from a locked channel", () => {
  /** The member's own album with nothing in it: its first photos decide. */
  const empty = () => openedAlbum({ photos: [], can_limit: true });
  const audience = () => screen.queryByRole("status")?.textContent ?? null;
  const add = async (label: string) => {
    await userEvent.click(screen.getByRole("button", { name: label }));
    return state.run.mock.lastCall?.[0] as {
      chatAttachmentIds: string[];
      limitedToChannelId: string | null;
    };
  };

  it("says a new album becomes the channel's before anything is picked, and sends that with the add", async () => {
    state.album = empty();
    draw();
    expect(audience()).toBeNull();
    await openChannel("exec");
    expect(audience()).toBe("Only people in exec will see this album.");
    await userEvent.click(screen.getByRole("button", { name: "Photo 1 of 2" }));
    expect(await add("Add 1 photo")).toMatchObject({
      chatAttachmentIds: ["x1"],
      limitedToChannelId: "c9",
    });
  });

  it("keeps saying it on Upload, with the lock the picker no longer shows", async () => {
    state.album = empty();
    draw();
    await pickChannelPhoto("Photo 1 of 2", "exec");
    const lock = () =>
      screen.getByRole("status").querySelector("[data-symbol=lock]") !== null;
    expect(lock()).toBe(false);
    await userEvent.click(screen.getByRole("radio", { name: "Upload" }));
    expect(audience()).toBe("Only people in exec will see this album.");
    expect(lock()).toBe(true);
    await userEvent.upload(screen.getByTestId("album-upload-input"), [
      jpeg("one.jpg"),
    ]);
    expect(await add("Add 2 photos")).toMatchObject({
      limitedToChannelId: "c9",
    });
  });

  it("says the photos alone stay with the channel in an album more people see, and sends no limit", async () => {
    draw();
    await pickChannelPhoto("Photo 1 of 2", "exec");
    expect(audience()).toBe("Only people in exec will see these.");
    // With another channel's beside them, only its own.
    await userEvent.click(screen.getByRole("button", { name: /^Pick a chan/ }));
    await userEvent.click(
      await screen.findByRole("option", { name: "pictures" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Photo 2 of 2" }));
    expect(audience()).toBe("Only people in exec will see its photos.");
    expect(await add("Add 2 photos")).toMatchObject({
      chatAttachmentIds: ["x1", "x2"],
      limitedToChannelId: null,
    });
  });

  it("says nothing for an open channel, or an album that is the channel's already", async () => {
    state.album = empty();
    const first = draw();
    await pickChannelPhoto("Photo 1 of 2");
    expect(audience()).toBeNull();
    expect(await add("Add 1 photo")).toMatchObject({
      limitedToChannelId: null,
    });
    first.unmount();
    state.album = openedAlbum({ limited_to: { id: "c9", name: "exec" } });
    draw();
    await pickChannelPhoto("Photo 1 of 2", "exec");
    expect(audience()).toBeNull();
  });

  it("sends an album's own lock with photos of the member's own, so one limited since is refused", async () => {
    state.album = openedAlbum({ limited_to: { id: "c9", name: "exec" } });
    draw();
    await userEvent.upload(screen.getByTestId("album-upload-input"), [
      jpeg("one.jpg"),
    ]);
    expect(audience()).toBeNull();
    expect(await add("Add 1 photo")).toMatchObject({
      limitedToChannelId: "c9",
    });
  });

  it("goes by a channel locked since its photos were picked", async () => {
    state.album = empty();
    const view = draw();
    await pickChannelPhoto("Photo 1 of 2");
    expect(audience()).toBeNull();
    state.locked = ["c2", "c9"];
    view.rerender(pane());
    expect(audience()).toBe("Only people in pictures will see this album.");
    expect(await add("Add 1 photo")).toMatchObject({
      limitedToChannelId: "c2",
    });
  });

  it("takes the line down with the last pick from it", async () => {
    draw();
    await pickChannelPhoto("Photo 1 of 2", "exec");
    await userEvent.click(screen.getByRole("radio", { name: "Upload" }));
    expect(audience()).toBe("Only people in exec will see these.");
    await userEvent.click(screen.getByRole("radio", { name: "Channel" }));
    await userEvent.click(screen.getByRole("button", { name: "Photo 1 of 2" }));
    await userEvent.click(screen.getByRole("radio", { name: "Upload" }));
    expect(audience()).toBeNull();
  });

  it("says so in the server's words when the album changed meanwhile, and keeps the picks", async () => {
    state.album = empty();
    state.run.mockRejectedValue({
      statusCode: 409,
      message:
        "This album changed while you were adding. Check who can see it, then add the photos again.",
    });
    draw();
    await pickChannelPhoto("Photo 1 of 2", "exec");
    await add("Add 1 photo");
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: "Couldn't add the photos. This album changed while you were adding. Check who can see it, then add the photos again.",
        }),
      ),
    );
    expect(onDone).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Photo 1 of 2" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
