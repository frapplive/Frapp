// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  documentRow,
  folderRow,
  recordingMinutesRow,
} from "./resources-fixtures";
import { buildResourceIndex } from "./resources-browse";
import { useLastMeeting, useMinutesList } from "./resources-minutes";

type Read = { data?: unknown; isError: boolean; fetchStatus: string };

const reads = vi.hoisted(() => ({
  meetings: {} as unknown,
  types: {} as unknown,
}));
vi.mock("./use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-meetings")>()),
  useMeetings: () => ({ ...(reads.meetings as Read), refetch: vi.fn() }),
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
