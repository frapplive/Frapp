import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { timing } from "@repo/theme/phone";

const state = vi.hoisted(() => ({
  pick: null as unknown,
  prepared: [] as string[],
  prepare: { status: "picked", image: { uri: "file:///a-small.jpg" } } as {
    status: string;
    image?: { uri: string };
    reason?: string;
  },
}));

vi.mock("@repo/hooks", () => ({
  useRequestAskPhotoUpload: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/lib/camera-settings", () => ({ offerCameraSettings: vi.fn() }));
vi.mock("@/lib/chat/attachment-upload", () => ({
  pickPhotos: async (_options: unknown, _limit: number, opened: () => void) => {
    opened();
    return state.pick;
  },
  takeChatPhoto: async () => state.pick,
  preparePickedPhoto: async (photo: { previewUri: string }) => {
    state.prepared.push(photo.previewUri);
    return state.prepare;
  },
  uploadPickedImage: async () => ({
    status: "uploaded",
    image: { storagePath: "ask/a-small.jpg" },
  }),
}));

import { useAskPhotoPick } from "./ask-photos";

type Photos = Parameters<typeof useAskPhotoPick>[0];

describe("Ask's photo pick on the phone (Paul, 2026-12-19: slow to show)", () => {
  let tree: ReactTestRenderer | undefined;
  let seen: ReturnType<typeof useAskPhotoPick> | null = null;
  function Probe({
    photos,
    onRefused,
  }: {
    photos: Photos;
    onRefused: (reason: string) => void;
  }) {
    seen = useAskPhotoPick(photos, onRefused);
    return null;
  }
  const photosOf = () => {
    const added: { url: string; upload: () => Promise<string> }[] = [];
    const removed: string[] = [];
    const photos = {
      room: 4,
      add: (url: string, upload: () => Promise<string>) => {
        added.push({ url, upload });
        return `chip-${added.length}`;
      },
      remove: (key: string) => removed.push(key),
    } as unknown as Photos;
    return { photos, added, removed };
  };
  beforeEach(() => {
    state.prepared = [];
    state.prepare = {
      status: "picked",
      image: { uri: "file:///a-small.jpg" },
    };
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    seen = null;
  });

  it("puts each photo on the field as the picker hands it back, and re-encodes it with the upload", async () => {
    const { photos, added } = photosOf();
    let land: (result: unknown) => void = () => undefined;
    state.pick = new Promise((resolve) => {
      land = resolve;
    });
    await act(async () => {
      tree = create(<Probe photos={photos} onRefused={vi.fn()} />);
    });
    let picked: Promise<string | null> = Promise.resolve(null);
    vi.useFakeTimers();
    await act(async () => {
      picked = seen!.pick("library");
    });
    // Send waits from the press; a tile holds the photos' place only once the
    // library is over the field.
    expect(seen!.pending).toBe(true);
    expect(seen!.coming).toBe(false);
    act(() => {
      vi.advanceTimersByTime(timing.pickerCoversBox);
    });
    vi.useRealTimers();
    expect(seen!.coming).toBe(true);
    await act(async () => {
      land({
        status: "picked",
        photos: [{ previewUri: "file:///a.heic", asset: {} }],
      });
      await picked;
    });
    expect(seen!.pending).toBe(false);
    expect(seen!.coming).toBe(false);
    expect(seen!.landed).toBe(1);
    // On the field from the picker's own file, before anything is encoded.
    expect(added.map((photo) => photo.url)).toEqual(["file:///a.heic"]);
    expect(state.prepared).toEqual([]);
    await expect(added[0]!.upload()).resolves.toBe("ask/a-small.jpg");
    expect(state.prepared).toEqual(["file:///a.heic"]);
  });

  it("never shows a tile for a library cancelled, however long after", async () => {
    const { photos, added } = photosOf();
    state.pick = { status: "cancelled" };
    await act(async () => {
      tree = create(<Probe photos={photos} onRefused={vi.fn()} />);
    });
    vi.useFakeTimers();
    await act(async () => {
      await seen!.pick("library");
    });
    act(() => {
      vi.advanceTimersByTime(timing.pickerCoversBox * 2);
    });
    vi.useRealTimers();
    expect(seen!.coming).toBe(false);
    expect(seen!.pending).toBe(false);
    expect(added).toEqual([]);
  });

  it("takes a photo the gate turns away off the field, and says why", async () => {
    const { photos, added, removed } = photosOf();
    const onRefused = vi.fn();
    state.pick = {
      status: "picked",
      photos: [{ previewUri: "file:///big.jpg", asset: {} }],
    };
    state.prepare = { status: "refused", reason: "That photo is too big." };
    await act(async () => {
      tree = create(<Probe photos={photos} onRefused={onRefused} />);
    });
    await act(async () => {
      await seen!.pick("library");
    });
    await expect(added[0]!.upload()).rejects.toThrow("That photo is too big.");
    expect(onRefused).toHaveBeenCalledWith("That photo is too big.");
    expect(removed).toEqual(["chip-1"]);
  });

  it("hands back why the library was refused", async () => {
    const { photos } = photosOf();
    state.pick = { status: "refused", reason: "Allow photo access." };
    await act(async () => {
      tree = create(<Probe photos={photos} onRefused={vi.fn()} />);
    });
    let said: string | null = null;
    await act(async () => {
      said = await seen!.pick("library");
    });
    expect(said).toBe("Allow photo access.");
    expect(seen!.pending).toBe(false);
  });
});
