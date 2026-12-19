import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function load() {
  return import("./config");
}

describe("web PostHog credentials", () => {
  it("is unconfigured when the write-only key is unset", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "");
    const { isPostHogConfigured, webPostHogKey } = await load();
    expect(webPostHogKey()).toBeUndefined();
    expect(isPostHogConfigured()).toBe(false);
  });

  it("reads the host from env and defaults to US Cloud", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "");
    const { webPostHogHost } = await load();
    expect(webPostHogHost()).toBe("https://us.i.posthog.com");
  });
});

describe("web-only person profiles", () => {
  it("uses identified_only and does not add landing's never-profile extras", async () => {
    const { buildWebPostHogInitOptions } = await load();
    const options = buildWebPostHogInitOptions({ environment: "preview" });
    expect(options.person_profiles).toBe("identified_only");
    expect(options).not.toHaveProperty("cross_subdomain_cookie");
    expect(options).not.toHaveProperty("advanced_disable_feature_flags");
    expect(options.property_denylist).toEqual(["$ip", "ip", "email", "$email"]);
    expect(typeof options.before_send).toBe("function");
  });

  it("wires the identified sanitizer, not landing's drop-$set helper", async () => {
    const {
      sanitizeIdentifiedPostHogCapture,
      sanitizeAnonymousPostHogCapture,
    } = await import("@repo/observability/next");
    const { buildWebPostHogInitOptions } = await load();
    const options = buildWebPostHogInitOptions({ environment: "preview" });
    expect(options.before_send).toBe(sanitizeIdentifiedPostHogCapture);
    expect(options.before_send).not.toBe(sanitizeAnonymousPostHogCapture);
  });
  it("keeps staging's browser identity apart from production's", async () => {
    const { buildWebPostHogInitOptions } = await load();
    expect(
      buildWebPostHogInitOptions({ environment: "staging" }).persistence_name,
    ).toBe("frapp_staging");
    expect(
      buildWebPostHogInitOptions({ environment: "production" }),
    ).not.toHaveProperty("persistence_name");
  });
});

describe("click capture (#8313)", () => {
  it("records every click with the element's text and attributes masked", async () => {
    const { buildWebPostHogInitOptions } = await load();
    const options = buildWebPostHogInitOptions({ environment: "production" });
    expect(options.autocapture).toEqual({
      dom_event_allowlist: ["click", "change", "submit"],
      capture_copied_text: false,
    });
    expect(options.mask_all_text).toBe(true);
    expect(options.mask_all_element_attributes).toBe(true);
    expect(options.rageclick).toBe(true);
    expect(options.capture_dead_clicks).toBe(true);
  });

  it("keeps a click's control name and drops everything else about it", async () => {
    // The web's `before_send` is this sanitizer (above).
    const { sanitizeIdentifiedPostHogCapture } =
      await import("@repo/observability/next");
    const sent = sanitizeIdentifiedPostHogCapture({
      uuid: "u",
      event: "$autocapture",
      properties: {
        $event_type: "click",
        target: "Copy link",
        $el_text: "Maya Kim",
        $elements_chain: 'button:attr__aria-label="Remove Maya Kim"',
        $elements: [{ tag_name: "button", $el_text: "Maya Kim" }],
        $external_click_url: "https://example.com/private",
      },
    });
    expect(sent?.properties).toMatchObject({
      $event_type: "click",
      target: "Copy link",
    });
    for (const gone of [
      "$el_text",
      "$elements_chain",
      "$elements",
      "$external_click_url",
    ]) {
      expect(sent?.properties).not.toHaveProperty(gone);
    }
  });
});
