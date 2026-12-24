import { describe, expect, it } from "vitest";
import { ownPage, stayOn } from "./own-page";

const BASE = "https://page.frapp.invalid/";

describe("a page of our own in the WebView", () => {
  it("stays on it: every navigation is refused", () => {
    const stays = stayOn(BASE);
    expect(stays({ url: BASE })).toBe(true);
    expect(stays({ url: "about:blank" })).toBe(true);
    expect(stays({ url: "https://signed/inline" })).toBe(false);
    expect(stays({ url: `${BASE}other` })).toBe(false);
    expect(stays({ url: "file:///cache/documents/x.pdf" })).toBe(false);
  });

  it("asks the app about every request, since the library hands the rest to the OS", () => {
    const props = ownPage("<p>", BASE);
    expect(props.originWhitelist).toEqual(["*"]);
    expect(props.onShouldStartLoadWithRequest!({ url: "tel:911" })).toBe(false);
  });
});
