import { signetDarkTokens } from "@repo/theme/signet";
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

  it("uses Signet's background, so the window doesn't flash a different black", () => {
    expect(WINDOW_BACKGROUND).toBe(signetDarkTokens.color.surface.background);
  });
});
