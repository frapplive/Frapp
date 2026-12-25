import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANDROID_TEST_GROUP_URL,
  APP_MOVED_WORDS,
  STORE_LISTING_URLS,
} from "@repo/validation";
import {
  AppMoved,
  movedDeviceOf,
  productionAddress,
  readMoved,
} from "./app-moved";

const WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const LINUX_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

function answer(body: unknown, ok = true): Response {
  return { ok, json: () => Promise.resolve(body) } as Response;
}

/**
 * The staging web's moved notice (#7334): it asks the API, stands in place of
 * the page only on a literal `moved: true`, and never asks on production.
 */
describe("AppMoved", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const originalLocation = window.location;

  function at(origin: string) {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...originalLocation, origin },
    });
  }

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    at("https://app.staging.frapp.live");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation,
    });
  });

  it("keeps the page and its token on the way to production", () => {
    expect(
      productionAddress({ pathname: "/withdraw", search: "?token=abc" }),
    ).toBe("https://app.frapp.live/withdraw?token=abc");
    expect(productionAddress({ pathname: "/", search: "" })).toBe(
      "https://app.frapp.live/",
    );
  });

  it("reads moved only as a literal true", () => {
    expect(readMoved({ moved: true })).toBe(true);
    for (const data of [{ moved: "true" }, { moved: 1 }, {}, null, "moved"]) {
      expect(readMoved(data)).toBe(false);
    }
  });

  it("names the device it is open on, and no other", () => {
    expect(movedDeviceOf(WINDOWS_UA, 0)).toBe("windows");
    expect(movedDeviceOf(MAC_UA, 0)).toBe("mac");
    expect(movedDeviceOf(IPHONE_UA, 5)).toBe("ios");
    expect(movedDeviceOf(ANDROID_UA, 5)).toBe("android");
    // An iPad says Mac, and Linux has no row.
    expect(movedDeviceOf(MAC_UA, 5)).toBeNull();
    expect(movedDeviceOf(LINUX_UA, 0)).toBeNull();
  });

  it("stands in place of the page once the API says the chapter moved", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(WINDOWS_UA);
    fetchMock.mockResolvedValue(answer({ moved: true }));
    window.__frappStarted = vi.fn();
    render(
      <AppMoved>
        <p>the page</p>
      </AppMoved>,
    );
    expect(await screen.findByText(APP_MOVED_WORDS.title)).toBeTruthy();
    expect(screen.queryByText("the page")).toBeNull();
    // Or it is reloaded as a page whose app never came (`useStarted`).
    expect(window.__frappStarted).toHaveBeenCalledTimes(1);
    delete window.__frappStarted;
    expect(
      screen.getByRole("link", { name: APP_MOVED_WORDS.openWeb }),
    ).toHaveProperty("href", "https://app.frapp.live/");
    // The web's own button opens Frapp on the web, so it lists no Web row.
    const folds = screen
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(folds).toEqual([
      "iPhone",
      "Android",
      `Windows${APP_MOVED_WORDS.thisDevice}`,
      "Mac",
    ]);
    // This computer's row is open, with its download; the rest are folded.
    expect(
      screen
        .getByRole("button", { name: /Windows/ })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(screen.getByRole("link", { name: "Download" })).toHaveProperty(
      "href",
      "https://api.frapp.live/v1/desktop/downloads/windows",
    );
    expect(screen.queryByRole("link", { name: "App Store" })).toBeNull();
    expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(
      /\/v1\/client-policy$/,
    );
  });

  it("unfolds another device's steps on a click", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(LINUX_UA);
    fetchMock.mockResolvedValue(answer({ moved: true }));
    render(
      <AppMoved>
        <p>the page</p>
      </AppMoved>,
    );
    const iphone = await screen.findByRole("button", { name: "iPhone" });
    expect(iphone.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(iphone);
    expect(iphone.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: "App Store" })).toHaveProperty(
      "href",
      STORE_LISTING_URLS.ios,
    );
    fireEvent.click(screen.getByRole("button", { name: "Android" }));
    expect(screen.getByRole("link", { name: "Join the group" })).toHaveProperty(
      "href",
      ANDROID_TEST_GROUP_URL,
    );
  });

  it("leaves the page open on false, a failure, or an unknown shape", async () => {
    for (const reply of [
      () => Promise.resolve(answer({ moved: false })),
      () => Promise.resolve(answer({ moved: true }, false)),
      () => Promise.reject(new Error("offline")),
      () => Promise.resolve(answer({ update_required: false })),
    ]) {
      fetchMock.mockImplementationOnce(reply);
      const view = render(
        <AppMoved>
          <p>the page</p>
        </AppMoved>,
      );
      await waitFor(() => expect(fetchMock).toHaveBeenCalled());
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(screen.getByText("the page")).toBeTruthy();
      expect(screen.queryByText(APP_MOVED_WORDS.title)).toBeNull();
      view.unmount();
      fetchMock.mockClear();
    }
  });

  it("never asks on production", async () => {
    at("https://app.frapp.live");
    render(
      <AppMoved>
        <p>the page</p>
      </AppMoved>,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText("the page")).toBeTruthy();
  });
});
