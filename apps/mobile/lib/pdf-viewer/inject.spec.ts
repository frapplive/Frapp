import { describe, expect, it } from "vitest";
import { CHUNK_CHARS, bytesScripts, sendBytes } from "./inject";

/** `base64` as a piece of a file of 900 bytes, from byte 300. */
const piece = (base64: string) => ({ begin: 300, total: 900, base64 });

describe("handing the file's bytes to the viewer page (#7300)", () => {
  it("sends a piece's base64 in parts, then says it is all there", () => {
    const base64 = "QUJD".repeat(5); // 20 characters
    const scripts = [...bytesScripts(piece(base64), 8)];
    expect(scripts).toEqual([
      'window.frappPdf.chunk(300,"QUJDQUJD");true;',
      'window.frappPdf.chunk(300,"QUJDQUJD");true;',
      'window.frappPdf.chunk(300,"QUJD");true;',
      "window.frappPdf.end(300,900);true;",
    ]);
    const joined = scripts
      .slice(0, -1)
      .map((script) => /"([^"]*)"/.exec(script)![1])
      .join("");
    expect(joined).toBe(base64);
  });

  it("splits a large piece at half a megabyte of base64", () => {
    const base64 = "A".repeat(CHUNK_CHARS * 2 + 4);
    expect([...bytesScripts(piece(base64))]).toHaveLength(4);
  });

  it("refuses anything but base64, so nothing else can be run in the page", () => {
    expect(() => [...bytesScripts(piece('");alert(1);("'))]).toThrow("Not base64");
    expect(() => [...bytesScripts(piece("QUJD\n"))]).toThrow("Not base64");
    expect(() => [
      ...bytesScripts({ ...piece("QUJD"), begin: "0" as unknown as number }),
    ]).toThrow("Not a place");
  });
});

describe("sending the parts (#7300)", () => {
  it("pauses between parts and stops once the screen has moved on", async () => {
    const sent: string[] = [];
    let wanted = true;
    const pause = async () => {
      if (sent.length === 2) wanted = false;
    };
    const base64 = "A".repeat(CHUNK_CHARS * 3);
    await expect(
      sendBytes(piece(base64), (script) => sent.push(script), () => wanted, pause),
    ).resolves.toBe(false);
    expect(sent).toHaveLength(2);
  });

  it("sends every part, then the end, while wanted", async () => {
    const sent: string[] = [];
    await expect(
      sendBytes(piece("QUJD"), (script) => sent.push(script), () => true, async () => {}),
    ).resolves.toBe(true);
    expect(sent.at(-1)).toBe("window.frappPdf.end(300,900);true;");
  });
});
