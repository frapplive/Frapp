import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useClaudeLink } from "./ai-connections";

const h = vi.hoisted(() => ({
  serves: true,
  mine: { data: undefined as { permissions: string[] } | undefined },
  get: vi.fn(),
}));
vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => ({ GET: h.get }),
  useActiveChapterId: () => "c1",
}));
vi.mock("./tenant-kind", () => ({ useServesChapterFeatures: () => h.serves }));
vi.mock("./use-user", () => ({ useMyPermissions: () => h.mine }));

const draw = () => {
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(() => useClaudeLink(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queries}>{children}</QueryClientProvider>
    ),
  }).result;
};
const holding = (...permissions: string[]) => {
  h.mine = { data: { permissions } };
};
const apps = (...connected: string[]) =>
  h.get.mockResolvedValue({
    data: {
      address: "https://api.frapp.live/mcp",
      apps: connected.map((app) => ({ app, connected_at: "2026-12-29" })),
    },
  });

/** Who has Claude in Linked apps (#9371). */
describe("useClaudeLink", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.serves = true;
    apps();
  });

  it.each([["ai:connect"], ["*"]])(
    "is for a member who holds %s",
    async (permission) => {
      holding(permission);
      apps("claude");
      const link = draw();
      expect(link.current.allowed).toBe(true);
      await waitFor(() => expect(link.current.connected).toBe(true));
    },
  );

  it.each([
    ["without the permission", ["ai:use", "members:view"], true],
    ["in a council", ["*"], false],
  ])("is not for a member %s, and asks nothing", (_, permissions, serves) => {
    holding(...permissions);
    h.serves = serves;
    const link = draw();
    expect(link.current).toMatchObject({ allowed: false, known: true });
    expect(h.get).not.toHaveBeenCalled();
  });

  it("says nothing of a member whose roles aren't read yet", () => {
    h.mine = { data: undefined };
    const link = draw();
    expect(link.current).toMatchObject({ allowed: false, known: false });
    expect(link.current.read).toBe(h.mine);
  });

  it("opens Claude with the server's own address, for another app connected", async () => {
    holding("ai:connect");
    apps("chatgpt");
    const link = draw();
    await waitFor(() => expect(link.current.connected).toBe(false));
    expect(link.current.addUrl).toContain(
      encodeURIComponent("https://api.frapp.live/mcp"),
    );
  });
});
