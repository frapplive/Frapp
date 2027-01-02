import type { ReactNode } from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const live = vi.hoisted(() => ({
  chat: vi.fn(),
  table: vi.fn(),
  bidVote: vi.fn(),
  recorder: vi.fn(() => null),
  notSent: vi.fn(() => null),
  reports: vi.fn(),
  access: { kind: "chapter", enabledModules: { rush: true } } as {
    kind?: string;
    enabledModules?: Record<string, boolean>;
  },
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/chat",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("./use-shell-access", () => ({
  useShellAccess: () => ({ access: live.access, places: new Set() }),
}));
vi.mock("./use-bid-vote-live", () => ({
  useBidVoteLive: live.bidVote,
}));
vi.mock("@repo/hooks", () => ({
  useMarkNotificationScreensSeen: () => {},
  useMyChatTimeout: () => {},
  useReportQueueFollowsNotices: live.reports,
}));
vi.mock("@/lib/auth/use-frapp-user", () => ({
  useFrappUser: () => ({ userId: "user-1" }),
}));
vi.mock("./use-page-visible", () => ({ usePageVisible: () => true }));
vi.mock("@/lib/chat/chat-provider", () => ({
  ChatProvider: ({ children }: { children: ReactNode }) => (
    <div data-testid="chat">{children}</div>
  ),
}));
vi.mock("@/lib/chat/use-chat-realtime-binding", () => ({
  useChatRealtimeBinding: live.chat,
}));
vi.mock("@/lib/providers/chapter-presence-provider", () => ({
  ChapterPresenceProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/realtime/use-realtime-table", () => ({
  useRealtimeTable: live.table,
}));
vi.mock("./recorder-host", () => ({ RecorderHost: live.recorder }));
vi.mock("../chat/not-sent-notice", () => ({ NotSentNotice: live.notSent }));

import { GateOpenProvider } from "@repo/hooks/kept-gate";
import { countsPickedFiles } from "@repo/hooks/picked-files";
import { ShellLive } from "./shell-live";

/** Nothing new loads until the access check passes (Paul, 2026-12-22, #8691). */
describe("the shell's live bindings", () => {
  it("start once the check passes, over chat that was already drawn", () => {
    const at = (checked: boolean) => (
      <GateOpenProvider value={checked}>
        <ShellLive>
          <p>the app</p>
        </ShellLive>
      </GateOpenProvider>
    );
    const view = render(at(false));
    const app = screen.getByText("the app");
    expect(live.chat).not.toHaveBeenCalled();
    expect(live.table).not.toHaveBeenCalled();
    expect(live.reports).not.toHaveBeenCalled();
    expect(live.recorder).not.toHaveBeenCalled();
    expect(live.notSent).not.toHaveBeenCalled();

    view.rerender(at(true));
    expect(live.chat).toHaveBeenCalled();
    expect(live.table).toHaveBeenCalled();
    expect(live.reports).toHaveBeenCalled();
    // The meeting recorder runs above every page (#8011).
    expect(live.recorder).toHaveBeenCalled();
    // A message that wasn't sent says so on every page (#9543).
    expect(live.notSent).toHaveBeenCalled();
    expect(screen.getByText("the app")).toBe(app);
  });

  it("asks before the tab goes while a picked file isn't up, whichever page is open", () => {
    let held = 1;
    const moved = countsPickedFiles(() => held);
    render(
      <GateOpenProvider value={true}>
        <ShellLive>{null}</ShellLive>
      </GateOpenProvider>,
    );
    const asks = () => {
      const leaving = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(leaving);
      return leaving.defaultPrevented;
    };
    expect(asks()).toBe(true);
    held = 0;
    act(moved);
    expect(asks()).toBe(false);
  });

  /** #7674: a council votes on no bids, and nor does a chapter without it. */
  it("listen for the vote on bids in a chapter with Recruitment on", () => {
    const listens = (access: typeof live.access) => {
      live.access = access;
      live.bidVote.mockClear();
      render(
        <GateOpenProvider value={true}>
          <ShellLive>{null}</ShellLive>
        </GateOpenProvider>,
      ).unmount();
      expect(live.bidVote).toHaveBeenCalled();
      return live.bidVote.mock.lastCall?.[0];
    };
    expect(listens({ kind: "chapter", enabledModules: {} })).toBe(true);
    expect(listens({ kind: "chapter", enabledModules: { rush: false } })).toBe(
      false,
    );
    expect(listens({ kind: "council", enabledModules: {} })).toBe(false);
    // Nothing is listened to until the chapter is read.
    expect(listens({})).toBe(false);
  });
});
