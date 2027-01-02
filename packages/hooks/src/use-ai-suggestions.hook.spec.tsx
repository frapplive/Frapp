import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import {
  useDismissAiSuggestion,
  useSuggestionDecided,
} from "./use-ai-suggestions";

const post = vi.hoisted(() => vi.fn());
vi.mock("./use-frapp-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-frapp-client")>()),
  useActiveChapterId: () => "chapter-1",
  useFrappClient: () => ({ POST: post }),
}));

const open = () => {
  const client = new QueryClient();
  return renderHook(
    ({ waits }: { waits: boolean }) => ({
      decided: useSuggestionDecided("s1", waits),
      dismiss: useDismissAiSuggestion(),
    }),
    {
      initialProps: { waits: true },
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
};

it("tells this member's own press from someone else's answer", async () => {
  post.mockResolvedValue({ data: {}, response: new Response() });
  const hook = open();
  expect(hook.result.current.decided).toBeNull();
  hook.rerender({ waits: false });
  expect(hook.result.current.decided).toBe("elsewhere");

  act(() => hook.result.current.dismiss.mutate("another"));
  await waitFor(() => expect(hook.result.current.dismiss.isSuccess).toBe(true));
  expect(hook.result.current.decided).toBe("elsewhere");
  act(() => hook.result.current.dismiss.mutate({ id: "s1" }));
  await waitFor(() => expect(hook.result.current.decided).toBe("here"));
});

it("counts a press that was refused as someone else's answer", async () => {
  post.mockRejectedValue(new Error("Already decided"));
  const hook = open();
  hook.rerender({ waits: false });
  act(() => hook.result.current.dismiss.mutate("s1"));
  await waitFor(() => expect(hook.result.current.dismiss.isError).toBe(true));
  expect(hook.result.current.decided).toBe("elsewhere");
});
