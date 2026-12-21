import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  channels: undefined as unknown,
  get: vi.fn(),
  update: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: api.invalidate }),
}));

vi.mock("./use-chat", () => ({
  useChannels: () => ({ data: api.channels }),
  useUpdateChannel: () => ({ mutateAsync: api.update, isPending: false }),
}));
vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => ({ GET: api.get }),
}));

import {
  ROLE_CHANNELS_WORDS,
  roleAccessEntry,
  roleChannelChoices,
  roleChannelRows,
  useRoleChannels,
  type RoleChannelSource,
} from "./role-channels";

const ROLE = { id: "r-social", name: "Social chair" };
const SOCIAL = roleAccessEntry(ROLE.id);

const channel = (
  id: string,
  name: string,
  who_can_see: string[] | null,
  extra: Partial<RoleChannelSource> = {},
): RoleChannelSource => ({
  id,
  name,
  type: who_can_see ? "ROLE_GATED" : "PUBLIC",
  who_can_see,
  ...extra,
});

const CHANNELS: RoleChannelSource[] = [
  channel("c-general", "general", null),
  channel("c-socials", "socials", [SOCIAL, "tier:t-exec"]),
  channel("c-planning", "event-planning", [SOCIAL]),
  channel("c-exec", "exec", ["tier:t-exec"]),
  channel("c-alumni", "alumni", ["role:r-alum"]),
  channel("c-private", "side-project", null, { type: "PRIVATE" }),
  channel("c-audit", "audit-log", ["role:r-alum"], { is_audit_log: true }),
];

describe("a role's channels (#5764)", () => {
  it("lists the channels whose who can see names the role, A to Z", () => {
    expect(roleChannelRows(CHANNELS, ROLE.id)).toEqual([
      {
        id: "c-planning",
        name: "event-planning",
        onlyOne: true,
        throughTier: false,
      },
      { id: "c-socials", name: "socials", onlyOne: false, throughTier: false },
    ]);
  });

  it("lists a channel the role sees through its tier as a fact, and never offers it", () => {
    expect(roleChannelRows(CHANNELS, ROLE.id, "t-exec")).toEqual([
      {
        id: "c-planning",
        name: "event-planning",
        onlyOne: true,
        throughTier: false,
      },
      { id: "c-exec", name: "exec", onlyOne: false, throughTier: true },
      { id: "c-socials", name: "socials", onlyOne: false, throughTier: false },
    ]);
    expect(roleChannelChoices(CHANNELS, ROLE.id, "t-exec")).toEqual([
      { value: "c-alumni", label: "alumni" },
    ]);
  });

  it("offers only channels that already have a list without the role", () => {
    expect(roleChannelChoices(CHANNELS, ROLE.id)).toEqual([
      { value: "c-alumni", label: "alumni" },
      { value: "c-exec", label: "exec" },
    ]);
  });
});

describe("useRoleChannels", () => {
  const tell = vi.fn();
  const failed = vi.fn();
  const draw = (permissions: string[], isOffline = false) =>
    renderHook(() =>
      useRoleChannels(ROLE, { permissions, isOffline, tell, failed }),
    ).result;

  beforeEach(() => {
    api.channels = CHANNELS;
    api.get.mockReset();
    api.update.mockReset().mockResolvedValue({});
    api.invalidate.mockReset();
    tell.mockReset();
    failed.mockReset();
  });

  it("gives the President's role and a locked role nothing to change", () => {
    const president = renderHook(() =>
      useRoleChannels(ROLE, {
        permissions: ["*"],
        isOffline: false,
        tell,
        failed,
        wildcard: true,
      }),
    ).result;
    expect(president.current.canManage).toBe(false);
    expect(president.current.rows).toEqual([]);
    const locked = renderHook(() =>
      useRoleChannels(ROLE, {
        permissions: ["channels:manage"],
        isOffline: false,
        tell,
        failed,
        lockedReason: "Your rank or higher",
      }),
    ).result;
    expect(locked.current.canManage).toBe(false);
    expect(locked.current.choices).toEqual([]);
    expect(locked.current.viewOnlyWhy).toBe("Your rank or higher");
  });

  it("says the empty list is what the viewer can see, unless they see all", () => {
    api.channels = [];
    expect(draw(["channels:manage"]).current.none).toBe(
      "None among the channels you can see",
    );
    expect(draw(["*"]).current.none).toBe("Only the channels open to everyone");
  });

  it("reads the list again when a fresh read refuses the write", async () => {
    api.get.mockResolvedValue({ data: { who_can_see: null } });
    const result = draw(["channels:manage"]);
    await act(() => result.current.add("c-exec"));
    expect(api.update).not.toHaveBeenCalled();
    expect(api.invalidate).toHaveBeenCalledWith({ queryKey: ["channels"] });
  });

  it("without channels:manage, lists the channels as facts and offers nothing", async () => {
    const result = draw(["members:view", "roles:manage"]);
    expect(result.current.canManage).toBe(false);
    expect(result.current.rows.map((row) => row.name)).toEqual([
      "event-planning",
      "socials",
    ]);
    expect(result.current.choices).toEqual([]);
    await act(() => result.current.remove("c-socials"));
    expect(api.get).not.toHaveBeenCalled();
    expect(api.update).not.toHaveBeenCalled();
  });

  it("with channels:manage, adds the role to the list it reads fresh", async () => {
    // Another officer added a pledge class since the list was drawn.
    api.get.mockResolvedValue({
      data: { who_can_see: ["tier:t-exec", "group:g-fall"] },
    });
    const result = draw(["channels:manage"]);
    expect(result.current.choices.map((choice) => choice.value)).toEqual([
      "c-alumni",
      "c-exec",
    ]);
    await act(() => result.current.add("c-exec"));
    expect(api.get).toHaveBeenCalledWith("/v1/channels/{id}", {
      params: { path: { id: "c-exec" } },
    });
    expect(api.update).toHaveBeenCalledWith({
      id: "c-exec",
      body: { who_can_see: ["tier:t-exec", "group:g-fall", SOCIAL] },
    });
    expect(tell).toHaveBeenCalledWith(
      ROLE_CHANNELS_WORDS.added("Social chair", "exec"),
    );
  });

  it("the wildcard manages too, and removes the role keeping the rest", async () => {
    api.get.mockResolvedValue({
      data: { who_can_see: [SOCIAL, "tier:t-exec"] },
    });
    const result = draw(["*"]);
    await act(() => result.current.remove("c-socials"));
    expect(api.update).toHaveBeenCalledWith({
      id: "c-socials",
      body: { who_can_see: ["tier:t-exec"] },
    });
    expect(tell).toHaveBeenCalledWith(
      ROLE_CHANNELS_WORDS.removed("Social chair", "socials"),
    );
  });

  it("never sends an empty list or closes a channel opened since", async () => {
    const result = draw(["channels:manage"]);
    api.get.mockResolvedValueOnce({ data: { who_can_see: [SOCIAL] } });
    await act(() => result.current.remove("c-planning"));
    expect(tell).toHaveBeenLastCalledWith(
      ROLE_CHANNELS_WORDS.lastEntry("Social chair", "event-planning"),
    );
    api.get.mockResolvedValueOnce({ data: { who_can_see: null } });
    await act(() => result.current.add("c-alumni"));
    expect(tell).toHaveBeenLastCalledWith(
      ROLE_CHANNELS_WORDS.nowOpen("alumni"),
    );
    expect(api.update).not.toHaveBeenCalled();
  });

  it("says a refused write through the app's failure line", async () => {
    api.get.mockResolvedValue({ data: { who_can_see: ["tier:t-exec"] } });
    const refusal = new Error("refused");
    api.update.mockRejectedValue(refusal);
    const result = draw(["channels:manage"]);
    await act(() => result.current.add("c-exec"));
    expect(failed).toHaveBeenCalledWith(ROLE_CHANNELS_WORDS.failed, refusal);
  });

  it("preserves user:<id> entries when adding or removing a role (#8451)", async () => {
    api.get.mockResolvedValueOnce({
      data: { who_can_see: ["tier:t-exec", "user:u-1"] },
    });
    const result = draw(["channels:manage"]);
    await act(() => result.current.add("c-exec"));
    expect(api.update).toHaveBeenCalledWith({
      id: "c-exec",
      body: { who_can_see: ["tier:t-exec", "user:u-1", SOCIAL] },
    });
    api.get.mockResolvedValueOnce({
      data: { who_can_see: [SOCIAL, "user:u-1"] },
    });
    await act(() => result.current.remove("c-socials"));
    expect(api.update).toHaveBeenCalledWith({
      id: "c-socials",
      body: { who_can_see: ["user:u-1"] },
    });
  });

  it("writes nothing while offline", async () => {
    const result = draw(["channels:manage"], true);
    expect(result.current.writable).toBe(false);
    await act(() => result.current.add("c-exec"));
    expect(api.get).not.toHaveBeenCalled();
  });
});
