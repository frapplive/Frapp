import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AlbumUploadFile, AlbumUploadTicket } from "./use-photo-albums";
import { addPhotosToAlbum } from "./add-to-album";

type Photo = { name: string };
const photo = (name: string): Photo => ({ name });

/** Every path ever put in the bucket, so a photo sent twice shows twice. */
let bucket: string[];
let minted: number;
/** The photos whose PUT fails, by name. */
let fails: Set<string>;

const parts = {
  describe: async () => ({ width: 4000, height: 3000, thumbhash: "hash" }),
  file: ({ name }: Photo): AlbumUploadFile => ({
    filename: name,
    content_type: "image/jpeg",
    size_bytes: 1,
  }),
  requestTickets: vi.fn(async (files: AlbumUploadFile[]) =>
    files.map(
      ({ filename }) =>
        ({
          storage_path: `${++minted}/${filename}`,
        }) as AlbumUploadTicket,
    ),
  ),
  upload: vi.fn(
    async (
      { name }: Photo,
      _: unknown,
      link: () => Promise<AlbumUploadTicket | undefined>,
    ) => {
      const { storage_path } = (await link())!;
      if (fails.has(name)) return { why: `${name} failed`, retryable: true };
      bucket.push(storage_path);
      return { storagePath: storage_path, previewStoragePath: null };
    },
  ),
  add: vi.fn<
    (input: { uploads?: { storage_path: string }[] }) => Promise<unknown>
  >(async () => undefined),
};

const send = (
  photos: readonly Photo[],
  more: Partial<typeof parts> & {
    chat?: string[];
    stopped?: () => boolean;
  } = {},
) => {
  const { chat = [], ...rest } = more;
  return addPhotosToAlbum(
    {
      albumId: "a",
      photos,
      chatAttachmentIds: chat,
      limitedToChannelId: null,
    },
    { ...parts, ...rest },
  );
};

/** The paths each add filed, one list per add. */
const filed = () =>
  parts.add.mock.calls.map(([{ uploads = [] }]) =>
    uploads.map(({ storage_path }) => storage_path),
  );

beforeEach(() => {
  vi.clearAllMocks();
  bucket = [];
  minted = 0;
  fails = new Set();
});

describe("adding photos to an album", () => {
  it("puts in what went up, in the order picked, and hands back the rest", async () => {
    fails = new Set(["two", "four"]);
    const picked = ["one", "two", "three", "four"].map(photo);

    const end = await send(picked, { chat: ["att-1"] });

    expect(parts.requestTickets).toHaveBeenCalledTimes(1);
    expect(filed()).toEqual([["1/one", "3/three"]]);
    expect(parts.add).toHaveBeenCalledWith(
      expect.objectContaining({ chat_attachment_ids: ["att-1"] }),
    );
    expect(end).toEqual({
      count: 3,
      refused: {
        photos: [picked[1], picked[3]],
        why: "two failed",
        retryable: true,
      },
    });
    // The very ones picked: an app finds them again by what they are.
    expect(end.refused!.photos[0]).toBe(picked[1]);
  });

  it("says another try may help when it may for any of them", async () => {
    const upload = async ({ name }: Photo) => ({
      why: name,
      retryable: name === "two",
    });
    const end = await send([photo("one"), photo("two")], {
      upload: upload as never,
    });
    expect(end.refused).toMatchObject({ why: "one", retryable: true });
  });

  it("asks the album for nothing when nothing went up", async () => {
    fails = new Set(["one"]);
    await expect(send([photo("one")])).resolves.toMatchObject({ count: 0 });
    expect(parts.add).not.toHaveBeenCalled();
  });

  it("describes and uploads four at a time", async () => {
    let now = 0;
    let most = 0;
    const busy = async () => {
      most = Math.max(most, ++now);
      await new Promise((resolve) => setTimeout(resolve, 1));
      now -= 1;
    };
    const describePhoto = vi.fn(async () => {
      await busy();
      return { width: null, height: null, thumbhash: null };
    });
    const upload = vi.fn(async () => {
      await busy();
      return { storagePath: "p", previewStoragePath: null };
    });
    await send(
      Array.from({ length: 10 }, (_, i) => photo(`${i}`)),
      { describe: describePhoto as never, upload: upload as never },
    );
    expect(describePhoto).toHaveBeenCalledTimes(10);
    expect(upload).toHaveBeenCalledTimes(10);
    expect(most).toBe(4);
  });

  it("stops where it is once the chapter was left", async () => {
    let left = false;
    const upload = vi.fn(async () => {
      left = true;
      return { storagePath: "p", previewStoragePath: null };
    });
    const end = await send(
      Array.from({ length: 10 }, (_, i) => photo(`${i}`)),
      { stopped: () => left, upload },
    );
    expect(end).toEqual({ count: 0, refused: null });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(parts.add).not.toHaveBeenCalled();
  });
});

describe("trying again after the add didn't answer (#9488)", () => {
  const lost = new TypeError("Failed to fetch");

  it("files the same uploads, and sends only the photos that never went up", async () => {
    fails = new Set(["two"]);
    parts.add.mockRejectedValueOnce(lost);
    const picked = ["one", "two", "three"].map(photo);
    await expect(send(picked)).rejects.toBe(lost);
    expect(bucket).toEqual(["1/one", "3/three"]);

    fails.clear();
    await expect(send(picked)).resolves.toEqual({ count: 3, refused: null });

    expect(bucket).toEqual(["1/one", "3/three", "4/two"]);
    expect(filed()).toEqual([
      ["1/one", "3/three"],
      ["1/one", "4/two", "3/three"],
    ]);
  });

  it("asks for no links when every photo is up already", async () => {
    parts.add.mockRejectedValueOnce(lost);
    const picked = [photo("one")];
    await expect(send(picked)).rejects.toBe(lost);
    await send(picked);
    expect(parts.requestTickets).toHaveBeenCalledTimes(1);
    expect(filed()).toEqual([["1/one"], ["1/one"]]);
  });

  it.each([
    ["no answer", lost],
    ["a server that failed", { statusCode: 503, message: "" }],
  ])(
    "files no second copy when the try after %s is refused",
    async (_, error) => {
      parts.add.mockRejectedValueOnce(error);
      const [first, later] = [photo("one"), photo("two")];
      await expect(send([first])).rejects.toBe(error);

      // Another photo is picked beside it, and the album can't hold both.
      const full = { statusCode: 400, message: "Full" };
      parts.add.mockRejectedValueOnce(full);
      await expect(send([first, later])).rejects.toBe(full);
      await send([first]);

      expect(filed()).toEqual([["1/one"], ["1/one", "2/two"], ["1/one"]]);
    },
  );

  it("sends nothing again when the album only changed", async () => {
    const changed = { statusCode: 409, message: "Changed" };
    parts.add.mockRejectedValueOnce(changed);
    const picked = [photo("one")];
    await expect(send(picked)).rejects.toBe(changed);
    await send(picked);
    expect(bucket).toEqual(["1/one"]);
  });

  it("sends the photos again once the album refused what was up", async () => {
    parts.add.mockRejectedValueOnce({ statusCode: 400, message: "Gone" });
    const picked = [photo("one")];
    await expect(send(picked)).rejects.toMatchObject({ statusCode: 400 });
    await send(picked);
    expect(filed()).toEqual([["1/one"], ["2/one"]]);
  });
});
