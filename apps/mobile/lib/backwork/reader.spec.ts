import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cantOpen, standInPage } from "@/test/backwork-page";
import { BackworkReader, CantOpenError, PageLostError } from "./reader";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const SIZES = [{ width: 600, height: 800 }];
const OPEN = { file: "a", photo: false };

describe("the hidden page's phone end", () => {
  it("is wanted from the first ask, and takes a file's bytes in order", async () => {
    const reader = new BackworkReader();
    const page = standInPage(reader, { open: () => SIZES });
    expect(reader.getPage()).toBeNull();
    const on = await reader.open();
    expect(reader.getPage()).toBe(on);
    for (const part of ["one ", "two"]) {
      const sent = reader.bytes(on, "a", Buffer.from(part).toString("base64"));
      await vi.advanceTimersByTimeAsync(0);
      await sent;
    }
    expect(page.sent.get("a")).toBe("one two");
    await expect(reader.ask(on, "open", OPEN)).resolves.toEqual(SIZES);
  });

  it("asks for the next part of a covered file only once the last is written", async () => {
    const reader = new BackworkReader();
    standInPage(reader, { cover: () => null }, { parts: ["a", "b"] });
    const on = await reader.open();
    const written: string[] = [];
    let free: () => void = () => undefined;
    const covered = reader.ask(
      on,
      "cover",
      { file: "a", boxes: {}, smaller: false },
      {
        onPart: async (part) => {
          written.push(Buffer.from(part, "base64").toString());
          await new Promise<void>((done) => (free = done));
        },
      },
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(written).toEqual(["a"]);
    free();
    await vi.advanceTimersByTimeAsync(0);
    expect(written).toEqual(["a", "b"]);
    free();
    await expect(covered).resolves.toBeNull();
  });

  it("tells a file nothing will open from one worth another try", async () => {
    const reader = new BackworkReader();
    const answers = {
      open: () => {
        throw cantOpen();
      },
      picture: () => {
        throw new Error("canvas");
      },
    };
    standInPage(reader, answers);
    const on = await reader.open();
    await expect(reader.ask(on, "open", OPEN)).rejects.toBeInstanceOf(
      CantOpenError,
    );
    await expect(
      reader.ask(on, "picture", { file: "a", page: 1 }),
    ).rejects.not.toBeInstanceOf(CantOpenError);
  });

  it("fails what was asked of a page that goes, and never uses it again", async () => {
    const reader = new BackworkReader();
    standInPage(reader, {});
    const gone = vi.fn();
    reader.onGone = gone;
    const on = await reader.open();
    const asked = reader.ask(on, "open", OPEN);
    reader.leave();
    await expect(asked).rejects.toBeInstanceOf(PageLostError);
    expect(gone).toHaveBeenCalledOnce();
    await expect(reader.ask(on, "open", OPEN)).rejects.toBeInstanceOf(
      PageLostError,
    );
    await expect(reader.open()).resolves.toBe(on + 1);
  });

  it("gives up on a page that never says it is ready", async () => {
    const reader = new BackworkReader();
    const opened = reader.open();
    const failed = expect(opened).rejects.toBeInstanceOf(PageLostError);
    await vi.advanceTimersByTimeAsync(30_000);
    await failed;
    expect(reader.getPage()).toBeNull();
  });

  it("stops what was called off", async () => {
    const reader = new BackworkReader();
    const page = standInPage(reader, {});
    const on = await reader.open();
    const abort = new AbortController();
    const asked = reader.ask(on, "open", OPEN, { signal: abort.signal });
    const failed = expect(asked).rejects.toThrow();
    abort.abort();
    await failed;
    expect(page.stopped).toHaveLength(1);
  });
});
