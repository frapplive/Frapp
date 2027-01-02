import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventPage } from "@repo/hooks/event-page";
import { notesServer } from "@repo/hooks/meeting-notes-fixtures";
import { MINUTES_NOT_YET_COPY } from "@repo/validation";

/**
 * The start card and the head's Start minutes on one page (#8475): a card
 * that started the minutes before the meeting stays up beside the head's menu
 * once the meeting is on, and both write this officer's notes. The real
 * hooks run; only the API client is faked.
 */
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
  useMyPermissions: () => ({ data: { permissions: ["meetings:record"] } }),
}));
vi.mock("@repo/hooks/use-members", async (original) => ({
  ...(await original<object>()),
  useMemberDisplayNames: () => ({
    byId: {},
    nameFor: () => null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-ai-surfaces", () => ({
  useAiSurfaces: () => ({ meetingNotes: true }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/events",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({ access: { kind: "chapter" } }),
}));

import { MinutesNotYet } from "./minutes-not-yet";
import { useMinutesStartButton } from "./minutes-start";

type Ready = Extract<EventPage, { status: "ready" }>;
const START = "2026-12-15T23:00:00Z";
const page = (phase: "upcoming" | "live") =>
  ({
    status: "ready",
    phase,
    event: { id: "e1", name: "Chapter", start_time: START },
  }) as unknown as Ready;

function Page({ phase }: { phase: "upcoming" | "live" }) {
  const start = useMinutesStartButton(page(phase));
  return (
    <>
      {start.node}
      <MinutesNotYet
        event={{ id: "e1", name: "Chapter", start: START }}
        startElsewhere={start.shown}
      />
    </>
  );
}

beforeEach(() => notesServer.reset("", false));
afterEach(cleanup);

describe("the start card beside the head's Start minutes", () => {
  it("keeps an uploaded transcript when the officer types after it", async () => {
    const user = userEvent.setup();
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const at = (phase: "upcoming" | "live") => (
      <QueryClientProvider client={client}>
        <Page phase={phase} />
      </QueryClientProvider>
    );
    const view = render(at("upcoming"));
    await user.click(
      await screen.findByRole("button", {
        name: MINUTES_NOT_YET_COPY.takeNotes,
      }),
    );
    const box = () =>
      screen.getByLabelText<HTMLTextAreaElement>(
        MINUTES_NOT_YET_COPY.notesLabel,
      );
    await user.type(box(), "Dues talk");
    await waitFor(() => expect(notesServer.notes).toBe("Dues talk"), {
      timeout: 3000,
    });

    // The meeting begins: the head's menu shows, and the card stays.
    view.rerender(at("live"));
    await user.click(await screen.findByRole("button", { name: "Minutes" }));
    await user.click(
      await screen.findByRole("menuitem", {
        name: "Upload a transcript",
      }),
    );
    await user.upload(
      view.container.querySelector<HTMLInputElement>("input[type=file]")!,
      new File(["Tess: Call to order"], "call.txt", { type: "text/plain" }),
    );
    await waitFor(() =>
      expect(notesServer.notes).toContain("Tess: Call to order"),
    );

    await user.type(box(), " and crews");
    await waitFor(() => expect(notesServer.notes).toContain("and crews"), {
      timeout: 3000,
    });
    expect(notesServer.notes).toContain("Dues talk");
    expect(notesServer.notes).toContain("Tess: Call to order");
  });

  it("leaves the caret where the officer was typing when notes arrive under it", async () => {
    notesServer.reset("Dues talk");
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <Page phase="upcoming" />
      </QueryClientProvider>,
    );
    const box = await screen.findByLabelText<HTMLTextAreaElement>(
      MINUTES_NOT_YET_COPY.notesLabel,
    );
    await waitFor(() => expect(box.value).toBe("Dues talk"));
    await userEvent.type(box, " and", {
      initialSelectionStart: 4,
      initialSelectionEnd: 4,
    });
    expect(box.value).toBe("Dues and talk");
    notesServer.notes = "Dues talk\n\nTess: Call to order";
    await client.invalidateQueries();
    await waitFor(() =>
      expect(box.value).toBe("Dues and talk\n\nTess: Call to order"),
    );
    expect(box.selectionStart).toBe(8);
    await userEvent.keyboard(" crews");
    expect(box.value).toBe("Dues and crews talk\n\nTess: Call to order");
  });
});
