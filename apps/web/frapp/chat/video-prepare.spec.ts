// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VideoPrepareError } from "@repo/chat-core/video-location";
import { prepareChatVideo, VideoRefusedError } from "./video-prepare";

const POSTER = new Blob(["poster"], { type: "image/jpeg" });

vi.mock("@/lib/chat/photo-preview", () => ({
  previewOf: vi.fn(async () => POSTER),
  thumbhashOf: vi.fn(() => "hash"),
}));

// The clips the shared stripper is tested on, with a location written in.
const FIXTURES = path.join(
  __dirname,
  "../../../../packages/chat-core/src/video-fixtures",
);

function movie(name = "clip.mov", type = "video/quicktime"): File {
  const bytes = readFileSync(path.join(FIXTURES, "xyz-moov-last.mov"));
  return new File([new Uint8Array(bytes)], name, { type });
}

async function bufferOf(blob: Blob): Promise<Buffer> {
  return Buffer.from(await blob.arrayBuffer());
}

/** The off-screen `<video>`: it loads, or fails, as soon as it is given a file. */
class FakeVideo extends EventTarget {
  muted = false;
  playsInline = false;
  preload = "";
  videoWidth = 64;
  videoHeight = 48;
  duration = 2.4;
  plays = true;
  private at = 0;

  set src(_url: string) {
    queueMicrotask(() =>
      this.dispatchEvent(new Event(this.plays ? "loadedmetadata" : "error")),
    );
  }

  get currentTime() {
    return this.at;
  }

  set currentTime(value: number) {
    this.at = value;
    queueMicrotask(() => this.dispatchEvent(new Event("seeked")));
  }

  removeAttribute() {}
  load() {}
}

let video: FakeVideo;

beforeEach(() => {
  video = new FakeVideo();
  vi.stubGlobal("document", { createElement: () => video });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function refusal(file: File): Promise<VideoRefusedError> {
  const error = await prepareChatVideo(file, file.type).catch((e) => e);
  expect(error).toBeInstanceOf(VideoRefusedError);
  return error as VideoRefusedError;
}

describe("prepareChatVideo", () => {
  it("sends a copy of a MOV with its location gone, the same length and type, and the picture untouched", async () => {
    const file = movie();
    const before = await bufferOf(file);
    expect(before.includes(Buffer.from("40.7306"))).toBe(true);

    const prepared = await prepareChatVideo(file, file.type);
    const after = await bufferOf(prepared.blob);

    expect(prepared.blob).not.toBe(file);
    expect(prepared.blob.type).toBe("video/quicktime");
    expect(after.length).toBe(before.length);
    for (const leak of ["\u00a9xyz", "40.7306", "TestCam"]) {
      expect(after.includes(Buffer.from(leak, "latin1"))).toBe(false);
    }
    const mdat = before.indexOf("mdat") - 4;
    const mdatEnd = mdat + before.readUInt32BE(mdat);
    expect(
      after.subarray(mdat, mdatEnd).equals(before.subarray(mdat, mdatEnd)),
    ).toBe(true);
    expect(prepared).toMatchObject({
      seconds: 2,
      width: 64,
      height: 48,
      poster: POSTER,
      thumbhash: "hash",
    });
  });

  it("zeroes a box outside the movie and keeps every byte around it in place", async () => {
    const xmp = Buffer.from("<x:xmpmeta>exif:GPSLatitude 40.7306</x:xmpmeta>");
    const head = Buffer.alloc(8 + 16, 0xbe);
    head.writeUInt32BE(head.length + xmp.length, 0);
    head.write("uuid", 4, "latin1");
    const tail = Buffer.alloc(16);
    tail.writeUInt32BE(16, 0);
    tail.write("freeTAILTAIL", 4, "latin1");
    const clip = readFileSync(path.join(FIXTURES, "loci-moov-first.mp4"));
    const file = new File(
      [new Uint8Array(Buffer.concat([clip, head, xmp, tail]))],
      "clip.mp4",
      { type: "video/mp4" },
    );

    const after = await bufferOf(
      (await prepareChatVideo(file, file.type)).blob,
    );

    expect(after.length).toBe(file.size);
    expect(after.includes(Buffer.from("GPSLatitude"))).toBe(false);
    expect(after.subarray(clip.length + 4, clip.length + 8).toString()).toBe(
      "free",
    );
    expect(after.subarray(after.length - 16).equals(tail)).toBe(true);
  });

  it("strips a MOV renamed as a WebM, going by its bytes", async () => {
    const file = movie("clip.webm", "video/webm");
    const prepared = await prepareChatVideo(file, file.type);
    expect(
      (await bufferOf(prepared.blob)).includes(Buffer.from("40.7306")),
    ).toBe(false);
  });

  it("sends a WebM as picked, and refuses one that names a location", async () => {
    const magic = [0x1a, 0x45, 0xdf, 0xa3];
    const clean = new File([new Uint8Array([...magic, 1, 2, 3])], "a.webm", {
      type: "video/webm",
    });
    expect((await prepareChatVideo(clean, clean.type)).blob).toBe(clean);

    const tagged = new File(
      [new Uint8Array(magic), "LOCATION+40.7306-073.9352/"],
      "b.webm",
      { type: "video/webm" },
    );
    const error = await refusal(tagged);
    expect(error.refusal).toBe("unprepared");
    expect(error.cause).toBeInstanceOf(VideoPrepareError);
  });

  it("refuses a file it can't clean, and one that is no video container", async () => {
    // A box whose size runs past the end of the file.
    const broken = Buffer.alloc(16);
    broken.writeUInt32BE(9999, 0);
    broken.write("ftyp", 4, "latin1");
    const unwalkable = await refusal(
      new File([new Uint8Array(broken)], "a.mp4", { type: "video/mp4" }),
    );
    expect(unwalkable.refusal).toBe("unprepared");
    expect(unwalkable.cause).toBeInstanceOf(VideoPrepareError);

    const other = await refusal(
      new File(["not a video at all"], "a.mp4", { type: "video/mp4" }),
    );
    expect(other.refusal).toBe("unprepared");
  });

  it("refuses a video this browser can't play before reading it", async () => {
    video.plays = false;
    expect((await refusal(movie())).refusal).toBe("unplayable");
  });
});
