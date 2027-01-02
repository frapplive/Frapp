import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { formatDayTime, formatMessageTime } from "@repo/formatting";
import type { MessageAttachment } from "@repo/hooks";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  copies: [] as unknown[],
  saves: [] as unknown[],
  shared: true,
  toasts: [] as string[],
  fresh: [] as { id: string; download_url: string }[],
  /** The message whose files the viewer would read again. */
  of: null as unknown,
}));

vi.mock("@repo/ui/phone/photo-viewer", async () => {
  const { createElement } = await import("react");
  return {
    PhotoViewer: (props: object) => createElement("PhotoViewer", props),
  };
});
vi.mock("../ui/copy-image", () => ({
  useCopyImage: (photo: unknown) => {
    state.copies.push(photo);
    return photo ? { symbol: "copy", label: "Copy Image" } : null;
  },
}));
vi.mock("../ui/photo-save", () => ({
  usePhotoSaver: () => ({}),
  savePhotoAction: (_saver: unknown, _key: string, photos: unknown[]) => {
    state.saves.push(...photos);
    return {
      main: true,
      symbol: "download",
      label: "Save",
      track: "Save photo",
    };
  },
}));
vi.mock("@/lib/share-remote-file", () => ({
  safeFileStem: (name: string) => name.replace(/\.[^.]+$/, ""),
  shareRemoteFile: vi.fn(async () => state.shared),
}));
vi.mock("@repo/ui/phone/toast", () => ({
  errorToast: ({ line }: { line: string }) => state.toasts.push(line),
}));
vi.mock("@repo/hooks", () => ({
  useFreshMessageAttachments: (...of: unknown[]) => {
    state.of = of;
    return { mutateAsync: async () => state.fresh };
  },
}));
vi.mock("@/lib/video-playback", async () => {
  const { createElement } = await import("react");
  return {
    playsVideo: (type: string | null) => type === "video/mp4",
    VideoPlayback: (props: object) => createElement("VideoPlayback", props),
  };
});

import { MESSAGE_WORDS } from "@repo/validation";
import { shareRemoteFile } from "@/lib/share-remote-file";
import { MessagePhotoViewer } from "./photo-viewer";

const SENT = "2026-11-06T18:40:00.000Z";
const photo = (id: string) =>
  ({
    id,
    filename: `${id}.jpg`,
    content_type: "image/jpeg",
    download_url: `https://files.test/${id}`,
    preview_url: null,
    message_id: "m1",
  }) as unknown as MessageAttachment;
const video = (id: string) =>
  ({
    ...photo(id),
    filename: `${id}.mp4`,
    content_type: "video/mp4",
    preview_url: `https://files.test/${id}-frame`,
  }) as MessageAttachment;

beforeEach(() => {
  state.copies = [];
  state.saves = [];
  state.shared = true;
  state.toasts = [];
  state.fresh = [];
  state.of = null;
  vi.mocked(shareRemoteFile).mockClear();
});

/** The shared viewer as drawn now, opened on the first of `files`. */
function viewerNode(files: MessageAttachment[]) {
  let tree: ReactTestRenderer;
  act(() => {
    tree = create(
      <MessagePhotoViewer
        channelId="ch1"
        photos={files}
        openId={files[0]!.id}
        onShow={() => {}}
        onClose={() => {}}
        sender="Tess Vaughn"
        sentAt={SENT}
      />,
    );
  });
  return () => tree!.root.findByType("PhotoViewer" as never);
}

const viewerOf = (files: MessageAttachment[]) => viewerNode(files)().props;

function metaFor(ids: string[]) {
  let tree: ReactTestRenderer;
  act(() => {
    tree = create(
      <MessagePhotoViewer
        channelId="ch1"
        photos={ids.map(photo)}
        openId={ids[0]!}
        onShow={() => {}}
        onClose={() => {}}
        sender="Tess Vaughn"
        sentAt={SENT}
      />,
    );
  });
  return tree!.root.findByType("PhotoViewer" as never).props.meta;
}

describe("the date over a message's photos", () => {
  it("is written in full over a lone photo", () => {
    expect(metaFor(["a"])).toBe(formatDayTime(SENT));
  });

  // "10 of 12 · Wednesday, September 23 · 6:40 PM" lost its day number at 375.
  it("is chat's short one beside a count, so a narrow phone keeps the day", () => {
    expect(metaFor(["a", "b"])).toBe(formatMessageTime(SENT));
  });
});

describe("a video among a message's photos", () => {
  it("is a page that plays, on its link, over its first frame", () => {
    const { photos } = viewerOf([photo("a"), video("b")]);
    expect(photos).toEqual([
      expect.objectContaining({ id: "a", video: false }),
      expect.objectContaining({
        id: "b",
        video: true,
        label: "b.mp4",
        original: expect.objectContaining({ uri: "https://files.test/b" }),
        preview: expect.objectContaining({ uri: "https://files.test/b-frame" }),
      }),
    ]);
  });

  it("has Share and Save as a photo has, and no Copy Image", () => {
    const { actions } = viewerOf([video("b")]);
    expect(state.copies.at(-1)).toBeNull();
    expect(
      actions.map(({ label, track }: { label: string; track?: string }) => [
        label,
        track,
      ]),
    ).toEqual([
      [MESSAGE_WORDS.photoShare, undefined],
      ["Save", "Save video"],
    ]);
    expect(state.saves.at(-1)).toMatchObject({
      url: "https://files.test/b",
      contentType: "video/mp4",
    });
    // A photo keeps its own.
    expect(viewerOf([photo("a")]).actions.at(-1).track).toBe("Save photo");
    expect(state.copies.at(-1)).toMatchObject({ id: "a" });
  });

  it("is shared under its declared type's name, and says so when it couldn't be", async () => {
    state.shared = false;
    const { actions } = viewerOf([video("b")]);
    await act(async () => actions[0].onPress());
    expect(vi.mocked(shareRemoteFile).mock.calls[0]![0]).toMatchObject({
      url: "https://files.test/b",
      name: "b.mp4",
      mimeType: "video/mp4",
    });
    expect(state.toasts).toEqual([MESSAGE_WORDS.videoShareFailed]);
  });

  it("hands the page its player, which reads the message's links again for a fresh one", async () => {
    state.fresh = [photo("a"), video("b")].map((file) => ({
      ...file,
      download_url: `${file.download_url}?fresh`,
    }));
    const { photos, player } = viewerOf([photo("a"), video("b")]);
    const onFailed = vi.fn();
    const drawn = player(photos[1], { autoPlay: true, onFailed });
    expect(drawn.props).toMatchObject({
      uri: "https://files.test/b",
      contentType: "video/mp4",
      label: "b.mp4",
      autoPlay: true,
      onFailed,
    });
    await act(async () => {
      await expect(drawn.props.refresh()).resolves.toBe(
        "https://files.test/b?fresh",
      );
    });
    expect(state.of).toEqual(["ch1", "m1"]);
  });

  it("shares and saves a video by its fresh link once one was read", async () => {
    state.fresh = [
      { ...video("b"), download_url: "https://files.test/b?fresh" },
    ];
    const viewer = viewerNode([video("b")]);
    const { photos, player } = viewer().props;
    await act(async () => {
      await player(photos[0], {
        autoPlay: true,
        onFailed: vi.fn(),
      }).props.refresh();
    });
    expect(state.saves.at(-1)).toMatchObject({
      url: "https://files.test/b?fresh",
    });
    const share = viewer().props.actions.find(
      ({ label }: { label: string }) => label === MESSAGE_WORDS.photoShare,
    );
    await act(async () => share.onPress());
    expect(vi.mocked(shareRemoteFile).mock.calls[0]![0]).toMatchObject({
      url: "https://files.test/b?fresh",
    });
  });

  it("has no fresh link for one the message no longer carries", async () => {
    const { photos, player } = viewerOf([video("b")]);
    const drawn = player(photos[0], { autoPlay: false, onFailed: vi.fn() });
    await expect(drawn.props.refresh()).resolves.toBeNull();
  });
});
