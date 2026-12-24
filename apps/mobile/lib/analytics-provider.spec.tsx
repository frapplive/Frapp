/** @vitest-environment jsdom */
import { useContext } from "react";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useGlobalSearchParams, usePathname } from "expo-router";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "@repo/observability/identified-posthog";

const harness = vi.hoisted(() => ({
  post: vi.fn(),
  chapter: vi.fn(),
  activeChapter: "chap-mobile" as string | null,
  optOut: vi.fn(),
  records: vi.fn(),
  testLab: false,
}));

vi.mock("./test-lab", () => ({
  isFirebaseTestLab: () => harness.testLab,
}));

vi.mock("@repo/hooks", () => ({
  useFrappClient: () => ({ POST: harness.post }),
  useActiveChapterId: () => harness.activeChapter,
  useCurrentChapter: () => harness.chapter(),
}));

vi.mock("@repo/hooks/use-recorder", () => ({
  useRecorder: harness.records,
}));

vi.mock("@repo/observability/identified-posthog", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@repo/observability/identified-posthog")
    >();
  return {
    ...actual,
    // Recorded, then applied for real, so the route-view gate moves with it.
    applyAnalyticsOptOut: (next: boolean) => {
      harness.optOut(next);
      actual.applyAnalyticsOptOut(next);
    },
  };
});

const { AnalyticsProvider, AnalyticsContext } =
  await import("./analytics-provider");
const { noteLinkOpened, openedLinksWaiting, settleOpenedLinks } =
  await import("./links/link-opened");

function TrackButton({ eventName }: { eventName: string }) {
  const track = useContext(AnalyticsContext) ?? (() => {});
  return (
    <button type="button" onClick={() => track(eventName)}>
      send
    </button>
  );
}

function mountProvider(optOut: boolean | undefined) {
  harness.chapter.mockReturnValue({
    data: { analytics_opt_out: optOut },
  });
  return render(
    <AnalyticsProvider>
      <TrackButton eventName="logged-hours" />
    </AnalyticsProvider>,
  );
}

describe("mobile AnalyticsProvider", () => {
  beforeEach(() => {
    harness.activeChapter = "chap-mobile";
    harness.post.mockReset();
    harness.post.mockResolvedValue({ data: {}, error: undefined });
    harness.chapter.mockReset();
    harness.optOut.mockReset();
    harness.records.mockReset();
    harness.testLab = false;
  });

  it("posts logged-hours with the active chapter when opt-out is false", () => {
    mountProvider(false);
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    expect(harness.post).toHaveBeenCalledTimes(1);
    expect(harness.post.mock.calls[0]?.[0]).toBe("/v1/analytics/events");
    expect(harness.post.mock.calls[0]?.[1]).toEqual({
      body: { name: "logged-hours", app: "mobile", chapter_id: "chap-mobile" },
    });
  });

  it("does not POST when the chapter opted out, and still tells the SDK", () => {
    mountProvider(true);
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    expect(harness.post).not.toHaveBeenCalled();
    expect(harness.optOut).toHaveBeenCalledWith(true);
    expect(harness.records).toHaveBeenLastCalledWith(true);
  });

  it("posts nothing from a Firebase Test Lab device, even opted in (#6384)", () => {
    harness.testLab = true;
    mountProvider(false);
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    expect(harness.post).not.toHaveBeenCalled();
  });

  it("treats a missing analytics_opt_out as opted in", () => {
    mountProvider(undefined);
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    expect(harness.post).toHaveBeenCalledTimes(1);
  });

  // #3101: the chapter counts as opted out until its read answers, because
  // nothing on the server stands behind what the PostHog SDK sends directly.
  it.each([
    ["pending", { data: undefined, isPending: true, isError: false }],
    [
      "failed with nothing cached",
      { data: undefined, isPending: false, isError: true },
    ],
    ["answered null", { data: null, isPending: false, isError: false }],
  ])(
    "keeps the SDK opted out and posts nothing while the read is %s",
    (_, read) => {
      harness.chapter.mockReturnValue(read);
      render(
        <AnalyticsProvider>
          <TrackButton eventName="logged-hours" />
        </AnalyticsProvider>,
      );
      fireEvent.click(screen.getByRole("button", { name: "send" }));
      expect(harness.optOut).toHaveBeenLastCalledWith(true);
      expect(harness.optOut).not.toHaveBeenCalledWith(false);
      expect(harness.post).not.toHaveBeenCalled();
    },
  );

  it("opts the SDK in once the read answers false", () => {
    harness.chapter.mockReturnValue({ data: undefined });
    const view = render(
      <AnalyticsProvider>
        <TrackButton eventName="logged-hours" />
      </AnalyticsProvider>,
    );
    expect(harness.optOut).toHaveBeenLastCalledWith(true);
    // Our own records wait on the phone meanwhile, and begin at once.
    expect(harness.records).toHaveBeenLastCalledWith(false);

    harness.chapter.mockReturnValue({ data: { analytics_opt_out: false } });
    view.rerender(
      <AnalyticsProvider>
        <TrackButton eventName="logged-hours" />
      </AnalyticsProvider>,
    );
    expect(harness.optOut).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    expect(harness.post).toHaveBeenCalledTimes(1);
  });

  it("keeps the SDK opted out with no active chapter, whose read never runs", () => {
    harness.activeChapter = null;
    harness.chapter.mockReturnValue({ data: undefined });
    render(
      <AnalyticsProvider>
        <TrackButton eventName="logged-hours" />
      </AnalyticsProvider>,
    );
    expect(harness.optOut).toHaveBeenLastCalledWith(true);
    expect(harness.optOut).not.toHaveBeenCalledWith(false);
  });

  it("is a no-op until an active chapter exists", () => {
    harness.activeChapter = null;
    mountProvider(false);
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    expect(harness.post).not.toHaveBeenCalled();
  });
});

// #3382: one `$screen` per route, as its template, only once opted in.
describe("mobile AnalyticsProvider screen views", () => {
  let memory: ReturnType<typeof createMemoryPostHogAdapter>;
  const screens = () =>
    memory.calls.flatMap((c) => (c.type === "routeView" ? [c.path] : []));
  const tree = () => (
    <AnalyticsProvider>
      <TrackButton eventName="logged-hours" />
    </AnalyticsProvider>
  );
  const atPath = (path: string) => vi.mocked(usePathname).mockReturnValue(path);

  beforeEach(() => {
    harness.activeChapter = "chap-mobile";
    harness.chapter.mockReset();
    harness.optOut.mockReset();
    memory = createMemoryPostHogAdapter();
    bindPostHogAdapterForTests(memory.adapter);
  });

  afterEach(() => {
    bindPostHogAdapterForTests(null);
    vi.mocked(usePathname).mockReturnValue("/");
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
  });

  // A notification for another thread pushes `/chat-thread` again with new
  // params: a new screen view, sent as the bare template.
  it("records a push of the same screen with new params", () => {
    atPath("/chat-thread");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ channelId: "chan-a" });
    harness.chapter.mockReturnValue({ data: { analytics_opt_out: false } });
    const view = render(tree());
    view.rerender(tree());
    vi.mocked(useGlobalSearchParams).mockReturnValue({ channelId: "chan-b" });
    view.rerender(tree());
    expect(screens()).toEqual(["/chat-thread", "/chat-thread"]);
    expect(JSON.stringify(memory.calls)).not.toContain("chan-");
  });

  it("records the first screen once the chapter read opts in", () => {
    atPath("/");
    harness.chapter.mockReturnValue({ data: undefined });
    const view = render(tree());
    expect(screens()).toEqual([]);

    harness.chapter.mockReturnValue({ data: { analytics_opt_out: false } });
    view.rerender(tree());
    expect(screens()).toEqual(["/"]);

    view.rerender(tree());
    expect(screens()).toEqual(["/"]);
  });

  it("records each navigation", () => {
    atPath("/");
    harness.chapter.mockReturnValue({ data: { analytics_opt_out: false } });
    const view = render(tree());
    atPath("/chat-thread");
    view.rerender(tree());
    expect(screens()).toEqual(["/", "/chat-thread"]);
  });

  // Picking another chapter reloads the chapter read while the picker is
  // still on screen.
  it("does not record the same visit again when the gate flips", () => {
    atPath("/chapter-picker");
    harness.chapter.mockReturnValue({ data: { analytics_opt_out: false } });
    const view = render(tree());
    harness.chapter.mockReturnValue({ data: undefined });
    view.rerender(tree());
    harness.chapter.mockReturnValue({ data: { analytics_opt_out: false } });
    view.rerender(tree());
    expect(screens()).toEqual(["/chapter-picker"]);
  });

  it("records nothing for a chapter that opted out", () => {
    atPath("/events");
    harness.chapter.mockReturnValue({ data: { analytics_opt_out: true } });
    const view = render(tree());
    atPath("/event-details");
    view.rerender(tree());
    expect(screens()).toEqual([]);
  });
});

// #6050: the router reads the link that opened the app before the chapter's
// answer is in, so the event waits for it.
describe("mobile AnalyticsProvider links that opened the app", () => {
  let memory: ReturnType<typeof createMemoryPostHogAdapter>;
  const sent = () =>
    memory.calls.flatMap((c) =>
      c.type === "capture" && c.event === "app-link-opened"
        ? [c.properties]
        : [],
    );
  const tree = () => (
    <AnalyticsProvider>
      <TrackButton eventName="logged-hours" />
    </AnalyticsProvider>
  );
  const LINK = { page: "suggestions", opened: "asked", cold: true } as const;

  beforeEach(() => {
    harness.activeChapter = "chap-mobile";
    harness.chapter.mockReset();
    harness.optOut.mockReset();
    settleOpenedLinks(true);
    memory = createMemoryPostHogAdapter();
    bindPostHogAdapterForTests(memory.adapter);
  });

  afterEach(() => {
    bindPostHogAdapterForTests(null);
  });

  it("records the link that started the app once the chapter allows it, and once", () => {
    noteLinkOpened(LINK);
    harness.chapter.mockReturnValue({ data: undefined });
    const view = render(tree());
    expect(sent()).toEqual([]);
    expect(openedLinksWaiting()).toHaveLength(1);

    harness.chapter.mockReturnValue({ data: { analytics_opt_out: false } });
    view.rerender(tree());
    expect(sent()).toEqual([LINK]);
    view.rerender(tree());
    expect(sent()).toHaveLength(1);
  });

  it("records a link opened while the app is running", () => {
    harness.chapter.mockReturnValue({ data: { analytics_opt_out: false } });
    render(tree());
    const later = { page: "events", opened: "nearest", cold: false } as const;
    act(() => noteLinkOpened(later));
    expect(sent()).toEqual([later]);
  });

  it("drops it for a chapter that opted out, so a switch can't send it later", () => {
    noteLinkOpened(LINK);
    harness.chapter.mockReturnValue({ data: { analytics_opt_out: true } });
    const view = render(tree());
    harness.chapter.mockReturnValue({ data: { analytics_opt_out: false } });
    view.rerender(tree());
    expect(sent()).toEqual([]);
    expect(openedLinksWaiting()).toEqual([]);
  });
});
