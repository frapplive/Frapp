/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({ status: "uploading" }));
vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => ({
    GET: async () => ({
      response: { status: 200 },
      data: { status: server.status },
    }),
    POST: async () => ({
      error: { statusCode: 409, code: "meeting.recording_limit" },
    }),
  }),
  useActiveChapterId: () => "chapter-1",
}));

const {
  useConfirmMeetingRecording,
  useMeetingRecording,
  useStartMeetingRecording,
} = await import("./use-meetings");

/**
 * A refused recording is still on the device, and the page must stop saying
 * the server is getting it (#8890): deleting it there left "Sending
 * recording" on screen, and Start minutes gone with it.
 */
describe("a recording the server refuses", () => {
  it.each(["start", "confirm"] as const)(
    "has the page read where it stands again, refused at %s",
    async (at) => {
      server.status = "uploading";
      const client = new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false },
        },
      });
      const { result } = renderHook(
        () => ({
          read: useMeetingRecording("m1").data?.status,
          start: useStartMeetingRecording(),
          confirm: useConfirmMeetingRecording(),
        }),
        {
          wrapper: ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={client}>
              {children}
            </QueryClientProvider>
          ),
        },
      );
      await waitFor(() => expect(result.current.read).toBe("uploading"));
      server.status = "failed";
      await act(async () => {
        const sent =
          at === "start"
            ? result.current.start.mutateAsync({ id: "m1", body: {} as never })
            : result.current.confirm.mutateAsync({ id: "m1", uploadId: "u1" });
        await sent.catch(() => undefined);
      });
      await waitFor(() => expect(result.current.read).toBe("failed"));
    },
  );
});
