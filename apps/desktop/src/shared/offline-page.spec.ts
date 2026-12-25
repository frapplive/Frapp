import { color } from "@repo/theme/tokens";
import { describe, expect, it, vi } from "vitest";
import { ARRIVE_MS, offlinePageHtml, RETRY_MS, WINDOW_BACKGROUND } from "./offline-page";

describe("offlinePageHtml", () => {
  it("retries the address it is given", () => {
    expect(offlinePageHtml("https://app.frapp.live/chat?channel=c1", "Frapp")).toContain(
      'const target = "https://app.frapp.live/chat?channel=c1";',
    );
  });

  // A bad network that never drops fires no `online`, and the page stayed up.
  it("goes to the app by itself once its address answers, and not before", async () => {
    vi.useFakeTimers();
    const html = offlinePageHtml("https://app.frapp.live/chat", "Frapp");
    const script = html.slice(html.indexOf("<script>") + 8, html.indexOf("</script>"));
    const nothing = { addEventListener: () => {} };
    const location = { href: "data:" };
    const fetch = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));
    new Function("location", "fetch", "document", "window", script)(
      location,
      fetch,
      { getElementById: () => nothing },
      nothing,
    );
    await vi.advanceTimersByTimeAsync(3 * RETRY_MS);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(location.href).toBe("data:");
    fetch.mockResolvedValue({} as never);
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(location.href).toBe("https://app.frapp.live/chat");
    // On its way, however slowly: going again would cancel it.
    expect(fetch).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(ARRIVE_MS - 1);
    expect(fetch).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(5);
    vi.useRealTimers();
  });

  it.each([
    ["before it asks", RETRY_MS - 1],
    ["while it asks", RETRY_MS + 1],
  ])("goes once for a press %s", async (_when, pressedAt) => {
    vi.useFakeTimers();
    const html = offlinePageHtml("https://app.frapp.live/chat", "Frapp");
    const script = html.slice(html.indexOf("<script>") + 8, html.indexOf("</script>"));
    let press = () => {};
    const went = vi.fn();
    const answered = () => new Promise((resolve) => setTimeout(resolve, 2_000));
    new Function("location", "fetch", "document", "window", script)(
      { set href(address: string) { went(address); } },
      answered,
      { getElementById: () => ({ addEventListener: (_type: string, heard: () => void) => { press = heard; } }) },
      { addEventListener: () => {} },
    );
    await vi.advanceTimersByTimeAsync(pressedAt);
    press();
    await vi.advanceTimersByTimeAsync(ARRIVE_MS - 1);
    expect(went).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("may ask the app's own address and no other", () => {
    expect(offlinePageHtml("https://app.frapp.live/chat?channel=c1", "Frapp")).toContain(
      "connect-src https://app.frapp.live\">",
    );
  });

  it("can't be broken out of by the address", () => {
    const html = offlinePageHtml('https://app.frapp.live/"</script><script>alert(1)</script>', "Frapp");
    expect(html).not.toContain("</script><script>alert(1)");
  });

  it("names the app it is", () => {
    const html = offlinePageHtml("https://app.staging.frapp.live", "Frapp Staging");
    expect(html).toContain("<title>Frapp Staging</title>");
    expect(html).toContain("Frapp Staging didn't load");
    expect(offlinePageHtml("https://app.frapp.live", "<b>x")).not.toContain("<b>x");
  });

  it("uses the new Frapp's ground, so the window doesn't flash a different black", () => {
    expect(WINDOW_BACKGROUND).toBe(color.ground);
  });

  it("draws from the tokens: no colour of its own", () => {
    const html = offlinePageHtml("https://app.frapp.live", "Frapp");
    const style = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
    // Every colour on the page is one the tokens name.
    const named: string[] = Object.values(color);
    const written = style.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g) ?? [];
    expect(written.length).toBeGreaterThan(0);
    for (const value of written) expect(named).toContain(value);
  });
});
