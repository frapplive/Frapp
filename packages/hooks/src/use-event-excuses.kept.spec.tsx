// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  chapters: { data: undefined, isError: false } as Record<string, unknown>,
  roles: { data: undefined, isError: false } as Record<string, unknown>,
}));
vi.mock("./use-chapters", async (original) => ({
  ...(await original<object>()),
  useListChapters: () => state.chapters,
}));
vi.mock("./use-roles", async (original) => ({
  ...(await original<object>()),
  useRoles: () => state.roles,
}));
vi.mock("./use-user", async (original) => ({
  ...(await original<object>()),
  useViewerUserId: () => undefined,
}));
vi.mock("./use-frapp-client", async (original) => ({
  ...(await original<object>()),
  useActiveChapterId: () => "chapter-1",
}));

import { keptShellFrom } from "./kept-shell";
import { useAttendanceOfViewer } from "./use-event-excuses";

const keeping = (rows: Record<string, unknown>) =>
  keptShellFrom((part) => rows[part], null);
const invited = (rows: Record<string, unknown> | null, event: object) =>
  renderHook(() =>
    useAttendanceOfViewer(rows && keeping(rows)),
  ).result.current.invited(event as never);

const FOR_CHAIRS = { is_mandatory: false, required_role_ids: ["chair"] };
const FOR_ALL = { is_mandatory: true, required_role_ids: [] };

/** Which kept events are the viewer's own, before their roles are read (#8691). */
describe("useAttendanceOfViewer from the kept copy", () => {
  beforeEach(() => {
    state.chapters = { data: undefined, isError: false };
    state.roles = { data: undefined, isError: false };
  });

  it("invites a member by the role this device kept", () => {
    expect(invited({ roles: ["chair"] }, FOR_CHAIRS)).toBe(true);
    expect(invited({ roles: ["member"] }, FOR_CHAIRS)).toBe(false);
  });

  it("holds a kept alumnus to nothing the default alone asks", () => {
    expect(invited({ roles: ["member"], alumni: "alum" }, FOR_ALL)).toBe(true);
    expect(invited({ roles: ["alum"], alumni: "alum" }, FOR_ALL)).toBe(false);
  });

  it("goes by the live roles once they answer", () => {
    state.chapters = {
      data: [{ chapter_id: "chapter-1", role_ids: ["member"] }],
      isError: false,
    };
    expect(invited({ roles: ["chair"] }, FOR_CHAIRS)).toBe(false);
  });
});
