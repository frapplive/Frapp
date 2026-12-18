import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_MOVED_WORDS, STORE_LISTING_URLS } from "@repo/validation";
import { AppMoved, productionAddress, readMoved } from "./app-moved";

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

  it("stands in place of the page once the API says the chapter moved", async () => {
    fetchMock.mockResolvedValue(answer({ moved: true }));
    render(
      <AppMoved>
        <p>the page</p>
      </AppMoved>,
    );
    expect(await screen.findByText(APP_MOVED_WORDS.title)).toBeTruthy();
    expect(screen.queryByText("the page")).toBeNull();
    expect(
      screen.getByRole("link", { name: APP_MOVED_WORDS.openWeb }),
    ).toHaveProperty("href", "https://app.frapp.live/");
    expect(
      screen.getByRole("link", { name: APP_MOVED_WORDS.places.ios }),
    ).toHaveProperty("href", STORE_LISTING_URLS.ios);
    expect(
      screen.getByRole("link", { name: APP_MOVED_WORDS.places.windows }),
    ).toHaveProperty(
      "href",
      "https://api.frapp.live/v1/desktop/downloads/windows",
    );
    expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(
      /\/v1\/client-policy$/,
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
