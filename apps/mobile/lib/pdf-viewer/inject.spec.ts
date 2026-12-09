import { describe, expect, it } from "vitest";
import { CHUNK_CHARS, bytesScripts } from "./inject";

describe("handing the file's bytes to the viewer page (#7300)", () => {
  it("sends the base64 in pieces, then opens the file", () => {
    const base64 = "QUJD".repeat(5); // 20 characters
    const scripts = bytesScripts(base64, 8);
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
    expect(bytesScripts(base64)).toHaveLength(4);
  });

  it("refuses anything but base64, so nothing else can be run in the page", () => {
    expect(() => bytesScripts('");alert(1);("')).toThrow("Not base64");
    expect(() => bytesScripts("QUJD\n")).toThrow("Not base64");
  });
});
