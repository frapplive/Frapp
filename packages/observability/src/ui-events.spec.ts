import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  captureUiEvent,
  createMemoryPostHogAdapter,
  record,
  recordCall,
  applyAnalyticsOptOut,
  SENT_BY_ITSELF,
} from "./posthog-adapter";
import { setRecorder, type Recorder } from "./recorder";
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

  it("sends a call that failed by its route pattern, without /v1/, and no other", () => {
    const { adapter, calls } = createMemoryPostHogAdapter();
    bindPostHogAdapterForTests(adapter);
    applyAnalyticsOptOut(false);
    const call = {
      method: "GET",
      route: "/v1/invites/chapter-link",
      requestId: "req_1",
      chapterId: null,
      waitedMs: 0,
      batch: false,
    };
    const refused = {
      outcome: "refused",
      status: 409,
      code: "invite.expired",
    } as const;
    recordCall(call)(refused);
    recordCall({ ...call, route: "/v1/users/me", method: "DELETE" })({
      outcome: "timed_out",
      status: null,
      code: null,
    });
    const captured = () => calls.filter(({ type }) => type === "capture");
    expect(captured()).toEqual([
      {
        type: "capture",
        event: "request-failed",
        properties: {
          route: "invites/chapter-link",
          method: "GET",
          status: 409,
          code: "invite.expired",
        },
      },
      {
        type: "capture",
        event: "request-failed",
        properties: { route: "users/me", method: "DELETE", status: "none" },
      },
    ]);
    recordCall(call)({ outcome: "ok", status: 200, code: null });
    recordCall(call)({ outcome: "abandoned", status: null, code: null });
    // Its reads go out by themselves and say so then.
    recordCall({ ...call, batch: true })(refused);
    // The recorder's own post never records that it failed.
    recordCall({ ...call, route: "/v1/rows" })(refused);
    expect(captured()).toHaveLength(2);
  });

  describe("reads that got no answer", () => {
    const { adapter, calls } = createMemoryPostHogAdapter();
    const none = { outcome: "failed", status: null, code: null } as const;
    const ok = { outcome: "ok", status: 200, code: null } as const;
    /** How a call to `route` ended, and the routes PostHog then heard of. */
    const ends = (
      route: string,
      ended: Parameters<ReturnType<typeof recordCall>>[0],
      call: Partial<Parameters<typeof recordCall>[0]> = {},
    ) => {
      calls.length = 0;
      recordCall({
        method: "GET",
        read: true,
        route: `/v1/${route}`,
        requestId: "req_1",
        chapterId: null,
        waitedMs: 0,
        batch: false,
        ...call,
      })(ended);
      vi.runAllTimers();
      return calls.flatMap((each) =>
        each.type === "capture" ? [each.properties?.route] : [],
      );
    };
    const away = new TypeError("Network request failed");
    beforeEach(() => {
      vi.useFakeTimers();
      bindPostHogAdapterForTests(adapter);
      setRecorder({
        call: () => () => undefined,
        wasAway: (error: unknown) => error === away,
      } as unknown as Recorder);
    });
    afterEach(() => {
      vi.useRealTimers();
      setRecorder(null);
      bindPostHogAdapterForTests(null);
    });

    it("are one event until something is answered, whatever it answers", () => {
      expect(ends("events", none)).toEqual(["events"]);
      expect(ends("tasks", { ...none, outcome: "timed_out" })).toEqual([]);
      expect(ends("search", { ...none, outcome: "abandoned" })).toEqual([]);
      expect(ends("tasks", none)).toEqual([]);
      expect(ends("tasks", ok)).toEqual([]);
      expect(ends("tasks", none)).toEqual(["tasks"]);
      const refused = { outcome: "refused", status: 404, code: null } as const;
      expect(ends("events", refused)).toEqual(["events"]);
      expect(ends("events", none)).toEqual(["events"]);
    });

    it("are none while the app was away, which starts no drop either", () => {
      expect(ends("events", { ...none, error: away })).toEqual([]);
      expect(ends("tasks", none)).toEqual(["tasks"]);
    });

    it("start no drop as a batch, or as the recorder's own post", () => {
      expect(ends("bootstrap", none, { batch: true })).toEqual([]);
      expect(ends("rows", none, { read: false })).toEqual([]);
      expect(ends("tasks", none)).toEqual(["tasks"]);
    });

    it("count as one with what the app sent by itself, and none of either while it was away", () => {
      const mark = { method: "POST", read: false };
      const sent = "channels/{id}/read";
      expect(ends(sent, { ...none, error: away }, mark)).toEqual([]);
      expect(ends(sent, none, mark)).toEqual([sent]);
      expect(ends("events", none)).toEqual([]);
      expect(ends(sent, none, mark)).toEqual([]);
      const refused = { outcome: "refused", status: 403, code: null } as const;
      expect(ends(sent, refused, mark)).toEqual([sent]);
    });

    it("never hide a write somebody made", () => {
      const write = { method: "POST", read: false };
      expect(ends("events", none)).toEqual(["events"]);
      expect(ends("tasks", none, write)).toEqual(["tasks"]);
      expect(ends("tasks", { ...none, error: away }, write)).toEqual(["tasks"]);
      expect(ends("events", none)).toEqual([]);
    });
  });

  it("names only calls the contract has as sent by the app itself", () => {
    const { paths } = JSON.parse(
      readFileSync(
        resolve(__dirname, "../../../apps/api/openapi.json"),
        "utf8",
      ),
    ) as { paths: Record<string, object> };
    const missing = [...SENT_BY_ITSELF].filter((call) => {
      const [method, route] = call.split(" ") as [string, string];
      return !(method.toLowerCase() in (paths[route] ?? {}));
    });
    expect(missing).toEqual([]);
  });

  it("drops a sheet name built from data", () => {
    expect(
      pickUiEventProperties("sheet-opened", { sheet: "someone@example.com" }),
    ).toEqual({});
  });
});

describe("the recorder's tap", () => {
  const ended = vi.fn();
  const recorder = {
    uiEvent: vi.fn(),
    fact: vi.fn(),
    call: vi.fn(() => ended),
  };
  const heard = () => setRecorder(recorder as unknown as Recorder);
  const call = {
    method: "POST",
    route: "/v1/tasks",
    requestId: "req_1",
    chapterId: "c1",
    waitedMs: 0,
    batch: false,
  };
  afterEach(() => {
    vi.clearAllMocks();
    setRecorder(null);
    bindPostHogAdapterForTests(null);
    applyAnalyticsOptOut(false);
  });

  it("hears everything with no PostHog key, and with PostHog told to stop", () => {
    heard();
    for (const optedOut of [false, true]) {
      bindPostHogAdapterForTests(null);
      applyAnalyticsOptOut(optedOut);
      vi.clearAllMocks();
      captureUiEvent("toast-shown", {
        toast: "Link copied",
        tone: "done",
        why: "not one of its keys",
      });
      expect(recorder.uiEvent.mock.calls).toEqual([
        ["toast-shown", { toast: "Link copied", tone: "done" }, undefined],
      ]);
      record("contact-email", { action: "send", ok: true });
      expect(recorder.fact.mock.calls).toEqual([
        ["contact-email", { action: "send", ok: true }],
      ]);
      const error = new TypeError("Failed to fetch");
      recordCall(call)({ outcome: "failed", status: 502, code: null });
      recordCall(call)({ outcome: "failed", status: null, code: null, error });
      expect(recorder.call.mock.calls).toEqual([[call], [call]]);
      expect(ended.mock.calls).toEqual([
        [{ outcome: "failed", code: "502" }],
        [{ outcome: "failed", error }],
      ]);
      // The call's own row says it failed. There is no second one.
      expect(recorder.uiEvent).toHaveBeenCalledTimes(1);
    }
  });

  it("gives PostHog a fact it has an event for, once, and no other", () => {
    const { adapter, calls } = createMemoryPostHogAdapter();
    bindPostHogAdapterForTests(adapter);
    heard();
    record("contact-email", { action: "send", ok: true });
    record("something-new", { ok: true });
    expect(calls).toEqual([
      {
        type: "capture",
        event: "contact-email",
        properties: { action: "send", ok: true },
      },
    ]);
    expect(recorder.fact).toHaveBeenCalledTimes(2);
    expect(recorder.uiEvent).not.toHaveBeenCalled();
  });

  it("alone gets what a file failed with", () => {
    const { adapter, calls } = createMemoryPostHogAdapter();
    bindPostHogAdapterForTests(adapter);
    heard();
    const error = new TypeError("/private/photo.jpg");
    const properties = { kind: "network", status: "none", code: "TypeError" };
    captureUiEvent("upload-failed", properties, error);
    expect(recorder.uiEvent.mock.calls).toEqual([
      ["upload-failed", properties, error],
    ]);
    expect(calls).toEqual([
      { type: "capture", event: "upload-failed", properties },
    ]);
  });

  it("does nothing where an app set up no recorder", () => {
    expect(() => {
      captureUiEvent("toast-shown", { toast: "Link copied", tone: "done" });
      record("contact-email", { action: "send", ok: true });
      recordCall(call)({ outcome: "failed", status: 502, code: null });
    }).not.toThrow();
  });
});
