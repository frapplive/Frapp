import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShellLive } from "./shell-live";

/**
 * What keeps the new shell live, mounted once on every page. The desktop
 * app's runtime is one of them (#6723): without it the new look lost the
 * icon's count, system notifications and the update reports.
 */
const { pass } = vi.hoisted(() => ({
  pass: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/providers/chapter-presence-provider", () => ({
  ChapterPresenceProvider: pass,
}));
vi.mock("@/lib/chat/chat-provider", () => ({ ChatProvider: pass }));
vi.mock("@/lib/chat/use-chat-realtime-binding", () => ({
  useChatRealtimeBinding: () => {},
}));
vi.mock("@/lib/auth/use-frapp-user", () => ({
  useFrappUser: () => ({ userId: "u1" }),
}));
vi.mock("@/lib/realtime/use-realtime-table", () => ({
  useRealtimeTable: () => {},
}));
vi.mock("../root/toast-bridge", () => ({ ToastBridge: () => null }));
vi.mock("@/lib/desktop/desktop-runtime", () => ({
  DesktopRuntime: () => <span data-testid="desktop-runtime" />,
}));

afterEach(cleanup);

describe("ShellLive", () => {
  it("mounts the desktop app's runtime with the page", () => {
    render(
      <ShellLive>
        <p>page</p>
      </ShellLive>,
    );
    expect(screen.getByText("page")).toBeTruthy();
    expect(screen.getByTestId("desktop-runtime")).toBeTruthy();
  });
});
