import { describe, expect, it } from "vitest";
import { CHUNK_CHARS, bytesScripts, sendBytes } from "./inject";

describe("handing the file's bytes to the viewer page (#7300)", () => {
  it("sends the base64 in pieces, then opens the file", () => {
    const base64 = "QUJD".repeat(5); // 20 characters
    const scripts = [...bytesScripts(base64, 8)];
    expect(scripts).toEqual([
      'window.frappPdf.chunk("QUJDQUJD");true;',
      'window.frappPdf.chunk("QUJDQUJD");true;',
      'window.frappPdf.chunk("QUJD");true;',
      "window.frappPdf.end();true;",
    ]);
    const joined = scripts
      .slice(0, -1)
      .map((script) => /"([^"]*)"/.exec(script)![1])
      .join("");
    expect(joined).toBe(base64);
  });

  it("pieces a large file at half a megabyte of base64", () => {
    const base64 = "A".repeat(CHUNK_CHARS * 2 + 4);
    expect([...bytesScripts(base64)]).toHaveLength(4);
  });

  it("refuses anything but base64, so nothing else can be run in the page", () => {
    expect(() => [...bytesScripts('");alert(1);("')]).toThrow("Not base64");
    expect(() => [...bytesScripts("QUJD\n")]).toThrow("Not base64");
  });
});

describe("sending the pieces (#7300)", () => {
  it("pauses between pieces and stops once the screen has moved on", async () => {
    const sent: string[] = [];
    let wanted = true;
    const pause = async () => {
      if (sent.length === 2) wanted = false;
    };
    const base64 = "A".repeat(CHUNK_CHARS * 3);
    await expect(
      sendBytes(
        base64,
        (script) => sent.push(script),
        () => wanted,
        pause,
      ),
    ).resolves.toBe(false);
    expect(sent).toHaveLength(2);
  });

  it("sends every piece, then the end, while wanted", async () => {
    const sent: string[] = [];
    await expect(
      sendBytes(
        "QUJD",
        (script) => sent.push(script),
        () => true,
        async () => {},
      ),
    ).resolves.toBe(true);
    expect(sent.at(-1)).toBe("window.frappPdf.end();true;");
  });
});
