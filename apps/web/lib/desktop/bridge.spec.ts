// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  desktopAuthLink,
  desktopAuthScheme,
  desktopBridge,
  desktopOpenLink,
} from "./bridge";

const HOST = "app.frapp.live";

afterEach(() => {
  delete (window as { frappDesktop?: unknown }).frappDesktop;
});

describe("desktopBridge", () => {
  it("is null in a browser", () => {
    expect(desktopBridge()).toBeNull();
  });

  it("is the shell's bridge inside the desktop app", () => {
    const bridge = { openExternal: async () => true };
    (window as { frappDesktop?: unknown }).frappDesktop = bridge;
    expect(desktopBridge()).toBe(bridge);
  });

  it("ignores an object that can't open the browser", () => {
    (window as { frappDesktop?: unknown }).frappDesktop = { version: "0.1.0" };
    expect(desktopBridge()).toBeNull();
  });
});

describe("desktopAuthLink", () => {
  it("hands the code, where to land and the flow back to the app", () => {
    expect(
      desktopAuthLink(new URLSearchParams("next=%2Fjoin%3Ftoken%3Dinv-1&flow=f-1&handoff=abc-123"), HOST),
    ).toBe("frapp-desktop://auth/callback?code=abc-123&next=%2Fjoin%3Ftoken%3Dinv-1&flow=f-1");
  });

  it("passes nothing else", () => {
    expect(desktopAuthLink(new URLSearchParams("handoff=abc&state=x&token_hash=y&intent=confirm"), HOST)).toBe(
      "frapp-desktop://auth/callback?code=abc",
    );
  });

  it("is null without a handed-off code, and never reads `code` itself", () => {
    expect(desktopAuthLink(new URLSearchParams("authError=access_denied"), HOST)).toBeNull();
    expect(desktopAuthLink(new URLSearchParams("code=abc&flow=f-1"), HOST)).toBeNull();
    expect(desktopAuthLink(new URLSearchParams(""), HOST)).toBeNull();
  });

  it("opens Frapp Staging from the staging origin, and Frapp from anywhere else", () => {
    expect(desktopAuthLink(new URLSearchParams("handoff=abc"), "app.staging.frapp.live")).toBe(
      "frapp-desktop-staging://auth/callback?code=abc",
    );
    expect(desktopAuthScheme("app.frapp.live")).toBe("frapp-desktop");
    expect(desktopAuthScheme("localhost")).toBe("frapp-desktop");
    // A look-alike host is not staging.
    expect(desktopAuthScheme("app.staging.frapp.live.example.com")).toBe("frapp-desktop");
  });
});

describe("desktopOpenLink (#6491)", () => {
  it("opens each environment's own app, and names a channel when there is one", () => {
    expect(desktopOpenLink("app.frapp.live")).toBe("frapp-desktop://open");
    expect(desktopOpenLink("app.staging.frapp.live", null)).toBe(
      "frapp-desktop-staging://open",
    );
    expect(desktopOpenLink("app.staging.frapp.live", "a b")).toBe(
      "frapp-desktop-staging://open?channel=a%20b",
    );
  });
});
