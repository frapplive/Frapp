/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { PostingPage } from "./posting-page";
import type { OpenTask } from "./use-open-tasks";

const claim = vi.hoisted(() => ({
  mutateAsync: vi.fn(() => new Promise(() => {})),
  isPending: false,
}));
vi.mock("./use-open-tasks", () => ({ useClaimOpenTask: () => claim }));
vi.mock("./open-task-officer", () => ({ useOpenTaskOfficer: () => ({}) }));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({ nameFor: () => null }),
}));

import { usePostingMoves } from "./posting-moves";

it("keeps the posting on its page while its claim is out", () => {
  const ready = { status: "ready", posting: { id: "p1" } } as PostingPage;
  const gone: PostingPage = { status: "gone" };
  const { result, rerender } = renderHook(
    ({ read }: { read: PostingPage }) =>
      usePostingMoves({
        read,
        say: vi.fn(),
        openTask: vi.fn(),
        leave: vi.fn(),
      }),
    { initialProps: { read: ready } },
  );
  act(() => void result.current.claim({ id: "p1" } as OpenTask));
  claim.isPending = true;
  rerender({ read: gone });
  expect(result.current.page).toBe(ready);
  claim.isPending = false;
  rerender({ read: gone });
  expect(result.current.page).toBe(gone);
});
