import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const live = vi.hoisted(() => ({ chat: vi.fn(), table: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/chat" }));
vi.mock("@repo/hooks", () => ({
  useMarkNotificationScreensSeen: () => {},
  useMyChatTimeout: () => {},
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
vi.mock("../root/toast-bridge", () => ({ ToastBridge: () => null }));

import { GateOpenProvider } from "@repo/hooks/kept-gate";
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

    view.rerender(at(true));
    expect(live.chat).toHaveBeenCalled();
    expect(live.table).toHaveBeenCalled();
    expect(screen.getByText("the app")).toBe(app);
  });
});
