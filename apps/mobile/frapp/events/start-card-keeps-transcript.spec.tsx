import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notesServer } from "@repo/hooks/meeting-notes-fixtures";
import { MINUTES_NOT_YET_COPY } from "@repo/validation";

/**
 * The start card on the phone while the same officer's notes are written
 * somewhere else (#8475): a transcript sent through Start minutes, here or
 * from the web. The phone hides the card while its own Start minutes shows,
 * so the send runs beside it. The real hooks run; only the API client is
 * faked.
 */
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/frapp/minutes/transcript-file", () => ({
  pickMeetingTranscript: async () => null,
}));
vi.mock("../../../../packages/hooks/src/use-frapp-client", async (original) => {
  const { notesServer: client } =
    await import("@repo/hooks/meeting-notes-fixtures");
  return {
    ...(await original<object>()),
    useFrappClient: () => client,
    useActiveChapterId: () => "ch-1",
  };
});
vi.mock("@repo/hooks/chapter-gates", async (original) => ({
  ...(await original<object>()),
  useMeetingsOn: () => true,
}));
vi.mock("@repo/hooks/use-user", async (original) => ({
  ...(await original<object>()),
  useViewerUserId: () => "me",
  usePermissionList: () => ["meetings:record"],
}));
vi.mock("@repo/hooks/use-members", async (original) => ({
  ...(await original<object>()),
  useMemberDisplayNames: () => ({ nameFor: () => null }),
  useChapterRoster: () => ({ isLoading: false, isSuccess: true, data: [] }),
}));
vi.mock("@repo/hooks/use-chapters", async (original) => ({
  ...(await original<object>()),
  useCurrentChapter: () => ({ data: undefined }),
}));

import { useSendMeetingTranscript } from "@repo/hooks/meeting-transcript";
import { MinutesNotYet } from "@/frapp/events/minutes-not-yet";
import { FrappUi } from "@/frapp/ui/provider";

const START = "2026-12-15T23:00:00Z";
type Send = ReturnType<typeof useSendMeetingTranscript>["send"];
/** Start minutes' upload, held where the spec can reach it. */
function Sending({ children }: { send: Send; children?: never }) {
  return children ?? null;
}
function Sender() {
  return <Sending send={useSendMeetingTranscript().send} />;
}

describe("the phone's start card, when a transcript is sent beside it", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.useFakeTimers();
    notesServer.reset("Dues talk");
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });
  const settle = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });

  it("keeps the transcript when the officer types after it", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    await act(async () => {
      tree = create(
        <QueryClientProvider client={client}>
          <FrappUi>
            <Sender />
            <MinutesNotYet
              eventId="e1"
              eventName="Chapter"
              eventStart={START}
            />
          </FrappUi>
        </QueryClientProvider>,
      );
    });
    await settle(50);
    const box = () =>
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === MINUTES_NOT_YET_COPY.notesLabel &&
          typeof node.props.onChangeText === "function",
      )[0]!;
    expect(box().props.value).toBe("Dues talk");

    await act(async () => {
      const sent = tree!.root.findByType(Sending).props.send({
        meetingId: "m1",
        eventStart: START,
        transcript: "Tess: Call to order",
      });
      await vi.advanceTimersByTimeAsync(50);
      expect(await sent).toMatchObject({ ok: false });
    });
    await settle(50);

    act(() => box().props.onChangeText(`${box().props.value} and crews`));
    await settle(1000);
    expect(notesServer.notes).toBe(
      "Dues talk\n\nTess: Call to order and crews",
    );
  });
});
