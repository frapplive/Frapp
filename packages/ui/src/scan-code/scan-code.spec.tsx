import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { scanCodeLook } from "./scan-code.look";
import { markPlace } from "./scan-code.model";
import { ScanCode as PhoneScanCode } from "./scan-code.phone";
import { SAMPLE_CODE, scanCodeStates } from "./scan-code.states";
import { ScanCode as WebScanCode } from "./scan-code.web";

describe.each(Object.entries(scanCodeStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(scanCodeLook, draw(WebScanCode, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(scanCodeLook, draw(PhoneScanCode, props))).toEqual(
      draws,
    );
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneScanCode, props))).toEqual(
      words(draw(WebScanCode, props)),
    );
  });
});

describe("the mark in the middle", () => {
  const props = {
    drawing: SAMPLE_CODE,
    label: "QR code for Quad table",
    mark: createElement("mark"),
  };

  it.each([
    ["web", () => partsOnWeb(scanCodeLook, draw(WebScanCode, props))],
    ["the phone", () => partsOnPhone(scanCodeLook, draw(PhoneScanCode, props))],
  ])("is drawn over the squares on %s", (_, parts) => {
    expect(parts()).toEqual(["tile", "squares", "dark", "mark"]);
  });

  it("isn't on a code that left it no room", () => {
    const plain = { ...props, drawing: { ...SAMPLE_CODE, mark: null } };
    expect(partsOnWeb(scanCodeLook, draw(WebScanCode, plain))).not.toContain(
      "mark",
    );
    expect(
      partsOnPhone(scanCodeLook, draw(PhoneScanCode, plain)),
    ).not.toContain("mark");
  });

  it("sits in the very middle", () => {
    const { left, width, top, height } = markPlace(SAMPLE_CODE)!;
    expect(parseFloat(left) * 2 + parseFloat(width)).toBeCloseTo(100);
    expect(parseFloat(top) * 2 + parseFloat(height)).toBeCloseTo(100);
  });
});
