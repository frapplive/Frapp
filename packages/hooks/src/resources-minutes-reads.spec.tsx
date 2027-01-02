// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  documentRow,
  folderRow,
  meetingRow,
  recordingMinutesRow,
} from "./resources-fixtures";
import { buildResourceIndex } from "./resources-browse";
import {
  useLastMeeting,
  useLastMeetingPlace,
  useMinutesList,
  useStillPlaceName,
} from "./resources-minutes";
import { keptDocuments } from "./kept-lists";
import { KeptShellContextProvider, type KeptShell } from "./kept-shell";

type Read = { data?: unknown; isError: boolean; fetchStatus: string };

const reads = vi.hoisted(() => ({
  meetings: {} as unknown,
  types: {} as unknown,
  reread: vi.fn(),
}));
vi.mock("./use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-meetings")>()),
  useMeetings: ({ enabled }: { enabled?: boolean } = {}) => ({
    ...(enabled === false
      ? { isError: false, fetchStatus: "idle" }
      : (reads.meetings as Read)),
    refetch: reads.reread,
  }),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQuery: () => reads.types,
}));
vi.mock("./use-frapp-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-frapp-client")>()),
  useFrappClient: () => ({}),
  useActiveChapterId: () => "chapter-1",
}));
vi.mock("./chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./chapter-gates")>()),
  useMeetingsOn: () => true,
}));
vi.mock("./use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-user")>()),
  usePermissionList: () => [],
  useViewerUserId: () => "user-viewer",
}));
vi.mock("./use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-members")>()),
  useMemberDisplayNames: () => ({ nameFor: () => null }),
}));
vi.mock("./use-activity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-activity")>()),
  useActivity: () => ({ isError: false, fetchStatus: "idle" }),
}));

const NOW = new Date(2026, 11, 8, 12, 0);
const index = buildResourceIndex(
  [folderRow("Minutes", { minutes_series_key: "root" })],
  [recordingMinutesRow(), documentRow("Old.pdf", { folder: "Minutes" })],
);
const place = index.byFolderName.get("Minutes")!;
const waiting: Read = { isError: false, fetchStatus: "fetching" };
/** React Query's own state for a first read with no connection. */
const paused: Read = { isError: false, fetchStatus: "paused" };

const list = () =>
  renderHook(() =>
    useMinutesList({ place, filter: "all", query: "", now: NOW }),
  ).result.current;
const last = () => renderHook(() => useLastMeeting(index, NOW)).result.current;

describe("the minutes the library already holds", () => {
  beforeEach(() => {
    reads.meetings = waiting;
    reads.types = waiting;
  });

  it("wait for the reads their tickets are drawn from", () => {
    expect(list().reads).toBe("waiting");
    expect(last().waiting).toBe(true);
  });

  it("show with no connection, not a placeholder that never ends", () => {
    reads.meetings = paused;
    reads.types = paused;
    expect(list().reads).toBe("failed");
    expect(list().list?.posted).toHaveLength(1);
    expect(last().waiting).toBe(false);
    expect(last().row?.kind).toBe("posted");
  });
});

describe("the last meeting of a library with no minutes", () => {
  const empty = buildResourceIndex([], []);
  const draw = (writes: boolean) =>
    renderHook(() => useLastMeeting(empty, NOW, { writes })).result.current;
  const draft = meetingRow("m-draft", {
    event_name: "Chapter",
    event_start_time: new Date(2026, 11, 7, 19, 0).toISOString(),
    status: "draft",
    posted_at: null,
    created_by: "user-viewer",
  });

  beforeEach(() => {
    reads.meetings = { data: [draft], isError: false, fetchStatus: "idle" };
    reads.types = { data: [], isError: false, fetchStatus: "idle" };
  });

  it("is the draft of someone who writes minutes, and nothing is read for anyone else", () => {
    expect(draw(true).row?.kind).toBe("draft");
    expect(draw(false)).toMatchObject({
      row: null,
      waiting: false,
      failed: false,
    });
  });

  it("says the meetings didn't load, which isn't that there are none", () => {
    reads.meetings = { isError: true, fetchStatus: "idle" };
    const last = draw(true);
    expect(last).toMatchObject({ row: null, waiting: false, failed: true });
    last.reread();
    expect(reads.reread).toHaveBeenCalled();
  });
});

describe("the last meeting's place", () => {
  const out = { row: null, all: 0, waiting: true };
  const none = { row: null, all: 0, waiting: false };
  const here = { ...none, row: { kind: "posted" } };
  const draw = (first: object, kept?: number, stuck = false) => {
    const keep = vi.fn();
    const view = renderHook(
      ({ last }) => useLastMeetingPlace(last as never, keep, stuck),
      {
        initialProps: { last: first },
        wrapper: ({ children }) => (
          <KeptShellContextProvider
            value={{ lastMeeting: kept } as unknown as KeptShell}
          >
            {children}
          </KeptShellContextProvider>
        ),
      },
    );
    return { keep, ...view };
  };

  it("stands at the height it had, or not at all where there was none", () => {
    expect(draw(out, 96).result.current).toMatchObject({
      place: 96,
      holds: false,
      shown: true,
    });
    expect(draw(out, 0).result.current).toMatchObject({
      holds: false,
      shown: false,
    });
  });

  it("holds the page with no height kept, until the read fails or can't go", () => {
    expect(draw(out).result.current.holds).toBe(true);
    expect(draw(out, undefined, true).result.current).toMatchObject({
      holds: false,
      shown: true,
    });
  });

  it("keeps its height once a visit, the same one again on the next", () => {
    for (let visit = 0; visit < 2; visit++) {
      const { keep, result, unmount } = draw(here, 96);
      result.current.tell(96);
      result.current.tell(96);
      expect(keep.mock.calls).toEqual([[96]]);
      unmount();
    }
  });

  it("keeps nothing when the meetings didn't load", () => {
    expect(draw({ ...none, failed: true }, 96).keep).not.toHaveBeenCalled();
  });

  it("keeps that there was none, once that is known", () => {
    const { keep, rerender } = draw(out, 96);
    expect(keep).not.toHaveBeenCalled();
    rerender({ last: none });
    expect(keep.mock.calls).toEqual([[0]]);
  });
});

describe("a kept folder's name", () => {
  const house = folderRow("Drive files / House");
  const documents = keptDocuments({
    folders: [folderRow("Drive files"), house],
    documents: [documentRow("Lease", { folder: house.name })],
  });
  const named = (folder: string | null) =>
    renderHook(() => useStillPlaceName(folder), {
      wrapper: ({ children }) => (
        <KeptShellContextProvider value={{ documents } as unknown as KeptShell}>
          {children}
        </KeptShellContextProvider>
      ),
    }).result.current;

  it("is its own, not its path, and none for one that wasn't kept", () => {
    expect(named(house.id)).toBe("House");
    expect(named("nothing-kept")).toBeUndefined();
    expect(named(null)).toBeUndefined();
  });
});
