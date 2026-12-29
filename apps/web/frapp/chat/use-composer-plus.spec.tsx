import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SLASH_WORDS } from "@repo/validation";
import { useComposerPlus } from "./use-composer-plus";

const page = vi.hoisted(() => ({
  offline: false,
  chatOnly: false,
  permissions: [] as string[],
  capture: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("@repo/ui/web/toast", () => ({ toast: page.toast }));
vi.mock("@sentry/nextjs", () => ({ captureException: page.capture }));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: page.offline }),
}));
vi.mock("./chapter-modules", () => ({
  useChapterModules: () => ({ status: "ready", isEnabled: () => true }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChannels: () => ({ data: undefined }),
  useChapterRoster: () => ({ data: [] }),
  useChatOnly: () => page.chatOnly,
  useMyPermissions: () => ({
    data: { permissions: page.permissions },
    isError: false,
  }),
}));

const openForm = vi.fn();
const dispatchSlash = vi.fn();
const open = (between = false) =>
  renderHook(
    ({ channelId }) =>
      useComposerPlus({
        channelId,
        viewerId: "me",
        between,
        dispatchSlash: dispatchSlash as never,
        openForm,
      }),
    { initialProps: { channelId: "c1" } },
  );

beforeEach(() => {
  vi.clearAllMocks();
  page.offline = false;
  page.chatOnly = false;
  page.permissions = [];
});

describe("useComposerPlus", () => {
  it("opens a form as it was left, and afresh on what a command filled in", () => {
    const { result } = open();
    act(() => result.current.create.onOpen("task"));
    expect(openForm).toHaveBeenCalledWith("task");
    expect(result.current.seeded).toBe(0);
    act(() => result.current.create.onOpen("task", { title: "Ice" } as never));
    expect(openForm).toHaveBeenCalledTimes(2);
    // The form is keyed by this, so an open one starts again on the new draft.
    expect(result.current.seeded).toBe(1);
    expect([...result.current.create.drafts]).toEqual(["task"]);
  });

  it("offers Task to a role that can make one", () => {
    const task = () =>
      open().result.current.create.context.forms.find(
        (form) => form.command === "task",
      )?.roleAllows;
    expect(task()).toBe(false);
    page.permissions = ["tasks:manage", "members:view"];
    expect(task()).toBe(true);
  });

  it("keeps the poll alone in a chapter that is chat only", () => {
    page.chatOnly = true;
    expect(
      open().result.current.create.context.forms.map((form) => form.command),
    ).toEqual(["poll"]);
  });

  it("makes only a poll between chapters", () => {
    page.permissions = ["tasks:manage", "members:view"];
    expect(
      open(true).result.current.create.context.forms.map(
        (form) => form.command,
      ),
    ).toEqual(["poll"]);
  });

  it("says when the app is offline, in the plus and in slash commands", () => {
    const offline = () => {
      const { create, slash } = open().result.current;
      return [create.context.offline, slash.gate.offline];
    };
    expect(offline()).toEqual([false, false]);
    page.offline = true;
    expect(offline()).toEqual([true, true]);
  });

  it("answers a command the outbox refused as not run, and reports it", async () => {
    const refused = new Error("full");
    dispatchSlash.mockRejectedValue(refused);
    const { slash } = open().result.current;
    const command = { name: "announce" } as never;
    const answer = await slash.run(command, "Dues Friday");
    expect(answer?.failure).toEqual(expect.any(String));
    expect(page.capture).toHaveBeenCalledWith(refused, {
      tags: { slash_command: "announce" },
    });
  });

  it("says a lost answer over another conversation, where its message isn't seen", async () => {
    const lost = { ok: true, unconfirmed: true, onRow: true };
    const command = { name: "points" } as never;
    const { result, rerender } = open();
    dispatchSlash.mockResolvedValue(lost);
    await result.current.slash.run(command, "grant @Theo 5");
    expect(page.toast).not.toHaveBeenCalled();

    let answer!: (result: typeof lost) => void;
    dispatchSlash.mockReturnValue(new Promise((done) => (answer = done)));
    const run = result.current.slash.run(command, "grant @Theo 5");
    rerender({ channelId: "c2" });
    answer(lost);
    await run;
    expect(page.toast).toHaveBeenCalledWith({
      line: SLASH_WORDS.unconfirmed("points"),
      track: "conversation: lasting",
      lasting: true,
    });
  });
});
