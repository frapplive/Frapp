import { describe, expect, it } from "vitest";
import {
  bindPostHogAdapterForTests,
  captureUiEvent,
  createMemoryPostHogAdapter,
  recordFailedRequest,
  applyAnalyticsOptOut,
} from "./posthog-adapter";
import {
  codeWordName,
  foldPressTarget,
  pickUiEventProperties,
  pressName,
} from "./ui-events";
import { sanitizeIdentifiedPostHogCapture } from "../next/posthog-options";

describe("pressName and codeWordName on ids", () => {
  it("drops a record id, whatever its digits", () => {
    expect(pressName("3f2acbde-9fab-4cde-abcd-ef0123abcdef")).toBeUndefined();
    expect(pressName("abcdefabcdef12")).toBeUndefined();
    expect(pressName("Copy link")).toBe("Copy link");
  });

  it("names a choice by its value only when it is a code word", () => {
    expect(codeWordName("weekly")).toBe("weekly");
    expect(codeWordName("all-members")).toBe("all-members");
    expect(codeWordName("opt_3")).toBeUndefined();
    expect(
      codeWordName("3f2acbde-9fab-4cde-abcd-ef0123abcdef"),
    ).toBeUndefined();
    expect(codeWordName("Maya Kim")).toBeUndefined();
  });
});

describe("pressName", () => {
  it("keeps fixed wording on one line", () => {
    expect(pressName("  Copy\n link ")).toBe("Copy link");
  });

  it("drops what reads as an address, a link or a long number", () => {
    expect(pressName("someone@example.com")).toBeUndefined();
    expect(pressName("https://frapp.live/join")).toBeUndefined();
    expect(pressName("Call 5551234567")).toBeUndefined();
  });

  it("cuts a long name and ignores what isn't a string", () => {
    expect(pressName("x".repeat(80))).toHaveLength(60);
    expect(pressName(4)).toBeUndefined();
    expect(pressName("   ")).toBeUndefined();
  });
});

describe("foldPressTarget", () => {
  it("names a phone press from the innermost named element, then drops the list", () => {
    const folded = foldPressTarget({
      $event_type: "touch",
      $elements: [
        { tag_name: "Text", $el_text: "A member's name" },
        { tag_name: "Copy link", "attr__ph-label": "Copy link" },
        { tag_name: "Invite", "attr__ph-label": "Invite row" },
      ],
      $touch_x: 10,
    });
    expect(folded).toEqual({
      $event_type: "touch",
      $touch_x: 10,
      target: "Copy link",
    });
  });

  it("carries a held-back state", () => {
    const folded = foldPressTarget({
      $elements: [{ "attr__ph-label": "Send", "attr__ph-state": "greyed" }],
    });
    expect(folded.target).toBe("Send");
    expect(folded.target_state).toBe("greyed");
  });

  it("keeps a web press's own target and drops its element chain and text", () => {
    const folded = foldPressTarget({
      target: "Copy link",
      $elements_chain: 'button:text="A member\'s name"',
      $el_text: "A member's name",
      $external_click_url: "https://example.com/?token=x",
    });
    expect(folded).toEqual({ target: "Copy link" });
  });

  it("leaves a press with no named control unnamed", () => {
    expect(
      foldPressTarget({
        $elements: [
          { tag_name: "View" },
          { tag_name: "PostHogProvider", "attr__ph-label": "PostHogProvider" },
        ],
      }),
    ).toEqual({});
  });
});

describe("the identified sanitizer on a press", () => {
  it("sends the name and never the element text", () => {
    const out = sanitizeIdentifiedPostHogCapture({
      event: "$autocapture",
      properties: {
        $screen_name: "/frapp/settings/members",
        $elements: [{ "attr__ph-label": "Copy link", $el_text: "Alex" }],
        $el_text: "Alex",
      },
    });
    expect(out?.properties).toEqual({
      $screen_name: "/frapp/settings/members",
      target: "Copy link",
    });
  });
});

describe("captureUiEvent", () => {
  it("sends only the event's own keys", () => {
    const { adapter, calls } = createMemoryPostHogAdapter();
    bindPostHogAdapterForTests(adapter);
    applyAnalyticsOptOut(false);
    captureUiEvent("copied", {
      target: "Copy link",
      ok: true,
      value: "https://frapp.live/join?token=secret",
    });
    expect(calls.at(-1)).toEqual({
      type: "capture",
      event: "copied",
      properties: { target: "Copy link", ok: true },
    });
  });

  it("says which step a picture's copy failed at (#8634)", () => {
    const { adapter, calls } = createMemoryPostHogAdapter();
    bindPostHogAdapterForTests(adapter);
    applyAnalyticsOptOut(false);
    captureUiEvent("copied", {
      target: "Copy Image",
      ok: false,
      why: "download",
    });
    expect(calls.at(-1)).toEqual({
      type: "capture",
      event: "copied",
      properties: { target: "Copy Image", ok: false, why: "download" },
    });
  });

  it("sends nothing while the chapter is opted out", () => {
    const { adapter, calls } = createMemoryPostHogAdapter();
    bindPostHogAdapterForTests(adapter);
    applyAnalyticsOptOut(true);
    captureUiEvent("toast-shown", { toast: "Link copied", tone: "done" });
    expect(calls.filter((call) => call.type === "capture")).toEqual([]);
    applyAnalyticsOptOut(false);
  });

  it("records a failed request by its route pattern, without /v1/", () => {
    const { adapter, calls } = createMemoryPostHogAdapter();
    bindPostHogAdapterForTests(adapter);
    applyAnalyticsOptOut(false);
    recordFailedRequest({
      route: "/v1/invites/chapter-link",
      method: "GET",
      status: 409,
      code: "invite.expired",
    });
    expect(calls.at(-1)).toEqual({
      type: "capture",
      event: "request-failed",
      properties: {
        route: "invites/chapter-link",
        method: "GET",
        status: 409,
        code: "invite.expired",
      },
    });
    recordFailedRequest({
      route: "/v1/users/me",
      method: "DELETE",
      status: null,
      code: null,
    });
    expect(calls.at(-1)).toEqual({
      type: "capture",
      event: "request-failed",
      properties: { route: "users/me", method: "DELETE", status: "none" },
    });
  });

  it("drops a sheet name built from data", () => {
    expect(
      pickUiEventProperties("sheet-opened", { sheet: "someone@example.com" }),
    ).toEqual({});
  });
});
