import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AskAccess } from "@repo/validation";

const state = vi.hoisted(() => ({
  askAccess: "yes" as AskAccess,
  previewing: false,
  statusEnabled: [] as (boolean | undefined)[],
}));

vi.mock("@repo/hooks/use-ai-surfaces", () => ({
  useAiSurfaces: () => ({ askAccess: state.askAccess }),
}));
vi.mock("@repo/hooks", () => ({
  AskConversationProvider: ({ children }: { children: React.ReactNode }) =>
    children,
  useActiveChapterId: () => "chapter-1",
  useAsk: () => ({ working: false, threadWorking: false, reset: vi.fn() }),
  useAskStatus: (options?: { enabled?: boolean }) => {
    state.statusEnabled.push(options?.enabled);
    return {};
  },
}));
// The channel's half of the conversation has its own spec.
vi.mock("./ask-in-channel", () => ({
  AskInChannelBridge: ({ children }: { children: React.ReactNode }) =>
    children,
}));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({ access: { kind: "chapter" } }),
}));
vi.mock("@/lib/stores/role-preview-store", () => ({
  useIsRolePreviewActive: () => state.previewing,
}));

import { AskHost, useAskHost } from "./ask-host";

function Probe() {
  const host = useAskHost();
  return <p data-testid="access">{host?.access ?? "none"}</p>;
}

/** Who has Frapp Intelligence in the new app, held above every page (3E4). */
describe("AskHost", () => {
  beforeEach(() => {
    state.askAccess = "yes";
    state.previewing = false;
    state.statusEnabled = [];
  });

  it("passes on the server's answer, and reads the saved line early once it is yes", () => {
    render(
      <AskHost>
        <Probe />
      </AskHost>,
    );
    expect(screen.getByTestId("access")).toHaveTextContent("yes");
    expect(state.statusEnabled).toContain(true);
  });

  it("says no to an officer viewing the chapter as a role, whose questions the preview refuses", () => {
    state.previewing = true;
    render(
      <AskHost>
        <Probe />
      </AskHost>,
    );
    expect(screen.getByTestId("access")).toHaveTextContent("no");
    expect(state.statusEnabled).not.toContain(true);
  });

  it("keeps what was typed for the next visit to the page", () => {
    const seen: ReturnType<typeof useAskHost>[] = [];
    function Keeper({
      onHost,
    }: {
      onHost: (host: ReturnType<typeof useAskHost>) => void;
    }) {
      onHost(useAskHost());
      return null;
    }
    render(
      <AskHost>
        <Keeper onHost={(host) => seen.push(host)} />
      </AskHost>,
    );
    const host = seen.at(-1);
    host?.keepDraft("who owes hours");
    expect(host?.keptDraft()).toBe("who owes hours");
  });
});
