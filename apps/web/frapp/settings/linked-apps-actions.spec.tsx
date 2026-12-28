import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  chapterId: "c1" as string | null,
  confirmGoogle: vi.fn(),
  confirmDiscord: vi.fn(),
  readLink: vi.fn(),
  write: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/ui/web/copy", async () => {
  const { useCopyState } = await import("@repo/hooks/use-copy-state");
  return {
    useCopying: () =>
      useCopyState(async (value, target) => {
        await state.write(await value(), target);
      }, 2000),
  };
});
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@repo/chat-core/discord-author-reads", () => ({
  discordAuthorsMovedByLink: () => ["d1"],
  refreshTimelinesForDiscordAuthor: refresh,
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  const idle = { mutateAsync: vi.fn(), isPending: false };
  return {
    ...actual,
    useActiveChapterId: () => state.chapterId,
    useGoogleCalendarStatus: () => ({ data: undefined }),
    useStartGoogleCalendarConnect: () => idle,
    useDisconnectGoogleCalendar: () => idle,
    useConfirmGoogleCalendarConnect: () => ({
      mutateAsync: state.confirmGoogle,
    }),
    useCalendarFeedLink: () => ({ data: undefined, refetch: state.readLink }),
    useResetCalendarFeedLink: () => idle,
    useDiscordAuthorLink: () => ({ data: undefined }),
    useBeginDiscordAuthorLink: () => idle,
    useConfirmDiscordAuthorLink: () => ({
      mutateAsync: state.confirmDiscord,
      isPending: false,
    }),
    useUnlinkDiscordAuthor: () => idle,
  };
});

import { CALENDAR_LINK_COPY } from "@repo/hooks";
import {
  useCalendarLinkRow,
  useDiscordRow,
  useGoogleCalendarRow,
} from "./linked-apps-actions";

function arriveAt(search: string) {
  window.history.replaceState(null, "", `/preferences${search}`);
}

/**
 * The two sign-ins' returns to Settings › Linked apps (3F3, #7445): read
 * once, taken out of the address at once, finished once.
 */
describe("Linked apps' returns", () => {
  beforeEach(() => {
    state.chapterId = "c1";
    for (const fn of [
      state.confirmGoogle,
      state.confirmDiscord,
      toast,
      refresh,
    ]) {
      fn.mockReset();
    }
    state.confirmGoogle.mockResolvedValue(undefined);
    state.confirmDiscord.mockResolvedValue({
      discord_user_id: "d1",
      messages_linked: 2,
    });
  });
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("finishes Google's sign-in once and strips its code", async () => {
    arriveAt("?section=apps&gcal=confirm&gcal_code=code&gcal_state=st");
    const { rerender } = renderHook(() => useGoogleCalendarRow());
    expect(window.location.search).toBe("?section=apps");
    await waitFor(() =>
      expect(state.confirmGoogle).toHaveBeenCalledWith({
        code: "code",
        state: "st",
      }),
    );
    rerender();
    expect(state.confirmGoogle).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        line: expect.stringContaining("Google Calendar connected"),
      }),
    );
  });

  it("waits for a chapter before finishing", async () => {
    state.chapterId = null;
    arriveAt("?section=apps&gcal=confirm&gcal_code=code&gcal_state=st");
    const { rerender } = renderHook(() => useGoogleCalendarRow());
    expect(state.confirmGoogle).not.toHaveBeenCalled();
    state.chapterId = "c1";
    rerender();
    await waitFor(() => expect(state.confirmGoogle).toHaveBeenCalledTimes(1));
  });

  it("spends Discord's handshake once and strips it", async () => {
    arriveAt("?section=apps&discord=pending&handshake=h1");
    renderHook(() => useDiscordRow());
    expect(window.location.search).toBe("?section=apps");
    await waitFor(() =>
      expect(state.confirmDiscord).toHaveBeenCalledWith({ handshake: "h1" }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(state.confirmDiscord).toHaveBeenCalledTimes(1);
  });

  it("says a sign-in that came back without connecting, and strips it", () => {
    arriveAt("?section=apps&gcal=denied");
    renderHook(() => useGoogleCalendarRow());
    expect(window.location.search).toBe("?section=apps");
    expect(toast).toHaveBeenCalledWith({
      line: "Google Calendar wasn't connected.",
    });
    expect(state.confirmGoogle).not.toHaveBeenCalled();
  });

  it("says a Discord sign-in that was declined, and strips it", () => {
    arriveAt("?section=apps&discord=declined");
    renderHook(() => useDiscordRow());
    expect(window.location.search).toBe("?section=apps");
    expect(toast).toHaveBeenCalledTimes(1);
    expect(state.confirmDiscord).not.toHaveBeenCalled();
  });

  it("does nothing on an ordinary visit", () => {
    arriveAt("?section=apps");
    renderHook(() => useGoogleCalendarRow());
    renderHook(() => useDiscordRow());
    expect(state.confirmGoogle).not.toHaveBeenCalled();
    expect(state.confirmDiscord).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
});

describe("Copying the calendar link (#8600)", () => {
  beforeEach(() => {
    for (const fn of [state.readLink, state.write, toast]) fn.mockReset();
  });

  it("copies the link it just read, and the button can say so", async () => {
    state.readLink.mockResolvedValue({ data: { url: "https://x.test/c.ics" } });
    const { result } = renderHook(() => useCalendarLinkRow());
    act(() => result.current.copy());
    await waitFor(() => expect(result.current.copyShown).toBe("copied"));
    expect(state.write).toHaveBeenCalledWith(
      "https://x.test/c.ics",
      "Copy calendar link",
    );
    expect(toast).not.toHaveBeenCalled();
  });

  it("says a link that won't load, and nothing about the clipboard", async () => {
    state.readLink.mockResolvedValue({ data: undefined });
    const { result } = renderHook(() => useCalendarLinkRow());
    act(() => result.current.copy());
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: CALENDAR_LINK_COPY.loadFailed }),
      ),
    );
    expect(state.write).not.toHaveBeenCalled();
    expect(result.current.copyShown).toBeNull();
  });
});
