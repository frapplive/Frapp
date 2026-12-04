import { color, radius } from "@repo/theme/tokens";
import { describe, expect, it } from "vitest";
import { offlinePageHtml, WINDOW_BACKGROUND } from "./offline-page";

describe("offlinePageHtml", () => {
  it("retries the app's own address", () => {
    expect(offlinePageHtml("https://app.frapp.live", "Frapp")).toContain('const target = "https://app.frapp.live";');
  });

  it("can't be broken out of by the address", () => {
    const html = offlinePageHtml('https://app.frapp.live/"</script><script>alert(1)</script>', "Frapp");
    expect(html).not.toContain("</script><script>alert(1)");
  });

  it("names the app it is", () => {
    const html = offlinePageHtml("https://app.staging.frapp.live", "Frapp Staging");
    expect(html).toContain("<title>Frapp Staging</title>");
    expect(html).toContain("Can't reach Frapp Staging");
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

  it("corners its button like every other button, not round (#6720)", () => {
    const html = offlinePageHtml("https://app.frapp.live", "Frapp");
    const button = html.slice(html.indexOf("  button {"), html.indexOf("}", html.indexOf("  button {")));
    expect(button).toContain(`border-radius: ${radius.button}px;`);
  });
});
