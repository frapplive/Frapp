/** @vitest-environment jsdom */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { timing } from "@repo/theme/tokens";
import { PLACE_READS } from "@repo/hooks/place-reads";
import { tasksWebHref } from "@repo/validation";
import { SHELL_PAGES } from "./pages";
import { WarmAhead, warmTargetOf } from "./warm-ahead";
import { warmsAddress } from "./warms-address";

const at = vi.hoisted(() => ({ pathname: "/messages" }));
const place = vi.hoisted(() => vi.fn());
const record = vi.hoisted(() => vi.fn());
const channel = vi.hoisted(() => vi.fn());
const page = vi.hoisted(() => vi.fn());
const ahead = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ usePathname: () => at.pathname }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => "queries",
}));
vi.mock("@repo/hooks", () => ({ useFrappClient: () => "client" }));
vi.mock("@repo/hooks/use-user", () => ({ useViewerUserId: () => "me" }));
vi.mock("@repo/hooks/place-reads", async (original) => ({
  ...(await original<typeof import("@repo/hooks/place-reads")>()),
  useWarmPlace: () => place,
  useWarmRecord: () => record,
}));
vi.mock("@repo/hooks/read-ahead", () => ({ useReadPagesAhead: ahead }));
vi.mock("../chat/prefetch-conversation", () => ({
  isCandidateChannelId: (id: string | null) => !!id,
  prefetchConversationMessages: channel,
}));
vi.mock("@repo/ui/web/page-move", async (actual) => ({
  ...(await actual<typeof import("@repo/ui/web/page-move")>()),
  usePrefetchPages: () => page,
}));

beforeEach(() => {
  vi.useFakeTimers();
  at.pathname = "/messages";
  for (const spy of [place, record, channel, page]) spy.mockClear();
});
afterEach(() => vi.useRealTimers());

function rows() {
  render(
    <>
      <WarmAhead />
      <a href="/events?event=e1">
        <span>Chapter meeting</span>
      </a>
      <a href="/documents">Resources</a>
      <a href="https://example.com/events">Elsewhere</a>
      <button {...warmsAddress("/chat?channel=c1")}>general</button>
    </>,
  );
  page.mockClear();
}
const rest = () => act(() => vi.advanceTimersByTime(timing.warmRest));

describe("WarmAhead", () => {
  it("starts what a row opens once the pointer rests on it, and not the place it is from", () => {
    rows();
    fireEvent.pointerOver(screen.getByText("Chapter meeting"));
    expect(record).not.toHaveBeenCalled();
    rest();
    expect(record).toHaveBeenCalledWith({ kind: "event", id: "e1" });
    // It opens over the page, so Calendar isn't drawn.
    expect(place).not.toHaveBeenCalled();
    // The whole address: Next keeps a page by its query too.
    expect(page).toHaveBeenCalledWith(["/events?event=e1"]);
  });

  it("starts a place's own lists for a row that opens the place", () => {
    rows();
    fireEvent.pointerOver(screen.getByText("Resources"));
    rest();
    expect(place).toHaveBeenCalledWith("resources");
    expect(record).not.toHaveBeenCalled();
  });

  it("starts nothing for a pointer passing over", () => {
    rows();
    fireEvent.pointerOver(screen.getByText("Chapter meeting"));
    fireEvent.pointerOver(screen.getByText("Resources"));
    fireEvent.pointerOver(document.body);
    rest();
    expect(place).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("reads only the record on the place already open", () => {
    at.pathname = "/events";
    rows();
    fireEvent.pointerOver(screen.getByText("Chapter meeting"));
    rest();
    expect(record).toHaveBeenCalledTimes(1);
    expect(place).not.toHaveBeenCalled();
    expect(page).not.toHaveBeenCalled();
  });

  it("starts a conversation's messages as its row is pressed", () => {
    rows();
    fireEvent.pointerDown(screen.getByText("general"));
    expect(channel).toHaveBeenCalledWith("queries", "client", "c1", "me");
  });

  it("looks over every page's list wherever the member goes", () => {
    rows();
    expect(ahead).toHaveBeenLastCalledWith("/messages");
  });

  // A list whose page doesn't name it would only ever load at the press.
  it("knows the page of every list it reads", () => {
    const named = [
      ...SHELL_PAGES.map((shown) => shown.reads),
      warmTargetOf(tasksWebHref("mine"))?.place,
    ];
    expect(named).toEqual(expect.arrayContaining(Object.keys(PLACE_READS)));
  });

  it("leaves another site's link alone", () => {
    rows();
    fireEvent.pointerDown(screen.getByText("Elsewhere"));
    expect(place).not.toHaveBeenCalled();
    expect(warmTargetOf("/documents?folder=House")?.record).toEqual({
      kind: "folder",
      id: "House",
    });
    expect(warmTargetOf("/messages?channel=c1")?.channelId).toBe("c1");
    expect(warmTargetOf("/settings")).toBeNull();
    // One no browser can read, as a message may hold.
    expect(warmTargetOf("https://[bad")).toBeNull();
  });
});
