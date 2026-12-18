/** @vitest-environment jsdom */
/*
  `useChatViewerId`: the cached `users.id` stands in while `GET /v1/users/me`
  has not answered, the live id wins once it has, and with neither the answer
  stays unknown, so a surface withholds rather than paints a row as not mine
  (#2249, #2255).
*/
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { liveViewerId } = vi.hoisted(() => ({
  liveViewerId: { current: null as string | null },
}));

vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, useViewerUserId: () => liveViewerId.current };
});

const { CachedViewerIdProvider, useChatViewerId } = await import("./viewer-id");

const VIEWER = "11111111-1111-4111-8111-111111111111";

function Probe() {
  return <span data-testid="resolved">{useChatViewerId() ?? "unknown"}</span>;
}

function renderProbe(cached: string | null) {
  return render(
    <CachedViewerIdProvider value={cached}>
      <Probe />
    </CachedViewerIdProvider>,
  );
}

const resolved = () => screen.getByTestId("resolved").textContent;

describe("useChatViewerId", () => {
  it("prefers the live id over the cached one", () => {
    /*
      The cached id is this member's — its key is the auth uid of the session in
      hand — but it is a round trip old, and the one way it goes stale without
      that key changing is an account deleted and recreated under the same uid.
      A resolved live value settles every such case, so it wins outright.
    */
    liveViewerId.current = "live-id";
    renderProbe("stale-cached-id");

    expect(resolved()).toBe("live-id");
  });

  it("serves the cached id while the live one has not arrived", () => {
    liveViewerId.current = null;
    renderProbe(VIEWER);

    expect(resolved()).toBe(VIEWER);
  });

  it("is still unknown when neither half has an answer", () => {
    // The half #2255 must keep. No id means *withhold* — never "not mine".
    liveViewerId.current = null;
    renderProbe(null);

    expect(resolved()).toBe("unknown");
  });

  it("falls back to the live id with no provider above it", () => {
    /*
      Why the context carries the cached half rather than the resolved one. A
      consumer rendered outside `ChatProvider` reads the default — and if that
      default were the whole answer it would have lost the *live* id too, which
      it used to get for free. A misplaced component would then hold a permanent
      skeleton, which is the failure this change exists to remove.
    */
    liveViewerId.current = "live-id";
    render(<Probe />);

    expect(resolved()).toBe("live-id");
  });
});
