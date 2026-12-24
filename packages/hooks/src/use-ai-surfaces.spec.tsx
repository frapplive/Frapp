import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The first gate is the server's: with no AI provider configured
 * `useAiConsent` reads `null` and no AI entry is drawn, so the app behaves as
 * it did before any of this. Nothing shows on a guess while a read is out.
 * One answer for web and the phone (#6455).
 */
/** What says whether a read is out for the first time (`first-try.ts`). */
interface Trying {
  fetchStatus?: string;
  failureCount?: number;
}
const state = vi.hoisted(() => ({
  consent: { data: undefined, isError: false } as {
    data: unknown;
    isError: boolean;
  } & Trying,
  settings: { data: undefined, isPending: true } as {
    data: unknown;
    isPending: boolean;
  } & Trying,
  settingsEnabled: undefined as boolean | undefined,
  permissions: { data: undefined as unknown, isPending: true },
  actEnabled: undefined as boolean | undefined,
  actions: undefined as unknown,
  chatOnly: false,
}));
vi.mock("./chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./chapter-gates")>()),
  useChatOnly: () => state.chatOnly,
}));
vi.mock("./use-ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-ai")>()),
  useAiConsent: () => state.consent,
  useAiChapterSettings: (options: { enabled: boolean }) => {
    state.settingsEnabled = options.enabled;
    return state.settings;
  },
}));
vi.mock("./use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-user")>()),
  useMyPermissions: () => state.permissions,
}));
vi.mock("./use-act", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-act")>()),
  useActStatus: (options: { enabled: boolean }) => {
    state.actEnabled = options.enabled;
    return { data: options.enabled ? state.actions : undefined };
  },
}));

import {
  useActActions,
  useAiSurfaces,
  useMayAct,
  type AiSurfaces,
} from "./use-ai-surfaces";

// The open tenant is a council (#5933) only when a case says so.
let council = false;

function read(): AiSurfaces {
  return renderHook(() => useAiSurfaces({ council })).result.current;
}

function readActions(enabled?: boolean): readonly string[] {
  return renderHook(() =>
    useActActions(enabled === undefined ? { council } : { council, enabled }),
  ).result.current;
}

function readMayAct(): boolean {
  return renderHook(() => useMayAct({ council })).result.current;
}

const CONSENT = { answer: null, sheet: { version: 2 } };

beforeEach(() => {
  state.chatOnly = false;
  state.consent = { data: CONSENT, isError: false };
  state.settings = {
    data: { ask: true, meeting_notes: true },
    isPending: false,
  };
  state.permissions = {
    data: { permissions: ["ai:use", "ai:act"] },
    isPending: false,
  };
  state.actions = ["points", "task"];
  council = false;
});

describe("useAiSurfaces", () => {
  it("offers nothing, and asks nothing more, where the server has no AI", () => {
    state.consent = { data: null, isError: false };
    expect(read()).toEqual({
      available: false,
      ask: false,
      askAccess: "no",
      askReads: "in",
      catchUp: false,
      meetingNotes: false,
      ready: true,
    });
    expect(state.settingsEnabled).toBe(false);
  });

  it("offers nothing while the chapter is chat only (#8877)", () => {
    state.chatOnly = true;
    expect(read()).toEqual({
      available: false,
      ask: false,
      askAccess: "no",
      askReads: "in",
      catchUp: false,
      meetingNotes: false,
      ready: true,
    });
  });

  it("offers nothing in a council, whose AI routes refuse it (#5933)", () => {
    council = true;
    expect(read()).toEqual({
      available: false,
      ask: false,
      askAccess: "no",
      askReads: "in",
      catchUp: false,
      meetingNotes: false,
      ready: true,
    });
    expect(state.settingsEnabled).toBe(false);
  });

  it("says when it does not yet know whether the member has Ask (#4713)", () => {
    // A composer holds a message naming `@Frapp` on `unknown`: posting a
    // question meant for Frapp can't be taken back.
    expect(read().askAccess).toBe("yes");

    state.consent = { data: undefined, isError: false };
    expect(read().askAccess).toBe("unknown");

    // A failed read settles the entry points (`ready`), but it is not an
    // answer to whether this member has Ask.
    state.consent = { data: undefined, isError: true };
    expect(read()).toMatchObject({ ready: true, askAccess: "unknown" });

    state.consent = { data: CONSENT, isError: false };
    state.settings = { data: undefined, isPending: true };
    expect(read().askAccess).toBe("unknown");

    state.settings = {
      data: { ask: true, meeting_notes: true },
      isPending: false,
    };
    state.permissions = { data: undefined, isPending: true };
    expect(read().askAccess).toBe("unknown");
  });

  // The review of #8548: the phone's chat list held a place for it offline.
  it("says a read is on its way only the first time, so nothing waits on one that failed", () => {
    const out = { data: undefined, fetchStatus: "fetching", failureCount: 0 };
    expect(read().askReads).toBe("in");
    state.consent = { ...out, isError: false };
    state.settings = { data: undefined, isPending: true };
    expect(read()).toMatchObject({ askAccess: "unknown", askReads: "coming" });
    // Tried again, offline, and failed.
    state.consent = { ...out, failureCount: 1, isError: false };
    expect(read().askReads).toBe("missing");
    state.consent = { ...out, fetchStatus: "paused", isError: false };
    expect(read().askReads).toBe("missing");
    state.consent = { data: undefined, isError: true };
    expect(read().askReads).toBe("missing");
    // Its switch is asked for once there is AI at all.
    state.consent = { data: CONSENT, isError: false };
    state.settings = { ...out, isPending: true };
    expect(read().askReads).toBe("coming");
  });

  it("knows a member has no Ask as soon as one read rules it out", () => {
    // The usual member holds no `ai:use`: their `@Frapp` is ordinary text
    // from the moment their permissions are in, whatever the AI reads say.
    state.consent = { data: undefined, isError: false };
    state.settings = { data: undefined, isPending: true };
    state.permissions = {
      data: { permissions: ["chat:send"] },
      isPending: false,
    };
    expect(read().askAccess).toBe("no");

    state.consent = { data: CONSENT, isError: false };
    state.permissions = { data: { permissions: ["ai:use"] }, isPending: false };
    state.settings = {
      data: { ask: false, meeting_notes: true },
      isPending: false,
    };
    expect(read().askAccess).toBe("no");
  });

  it("offers nothing until the server has answered", () => {
    state.consent = { data: undefined, isError: false };
    const surfaces = read();
    expect(surfaces).toMatchObject({ ask: false, meetingNotes: false });
    expect(surfaces.ready).toBe(false);

    state.consent = { data: CONSENT, isError: false };
    state.settings = { data: undefined, isPending: true };
    expect(read()).toMatchObject({ ask: false, ready: false });
  });

  it("settles as no Ask when the consent read fails", () => {
    state.consent = { data: undefined, isError: true };
    expect(read()).toMatchObject({ ask: false, ready: true });
  });

  it("follows the president's switch for each feature", () => {
    state.settings = {
      data: { ask: false, meeting_notes: true },
      isPending: false,
    };
    expect(read()).toMatchObject({
      available: true,
      ask: false,
      meetingNotes: true,
      ready: true,
    });
  });

  it("keeps Ask from a member whose role can't use AI, but not drafting, which the server gates on `meetings:record`", () => {
    state.permissions = { data: { permissions: [] }, isPending: false };
    expect(read()).toMatchObject({
      available: true,
      ask: false,
      meetingNotes: true,
    });
  });

  it("doesn't need the member's own yes: Meet Frapp Intelligence is asked at first use", () => {
    expect(read()).toMatchObject({ ask: true, meetingNotes: true });
  });

  it("offers Catch me up only where Ask is on and chat is a source", () => {
    expect(read().catchUp).toBe(false);
    state.settings = {
      data: { ask: true, meeting_notes: true, chat_source: true },
      isPending: false,
    };
    expect(read().catchUp).toBe(true);
    state.settings = {
      data: { ask: false, meeting_notes: true, chat_source: true },
      isPending: false,
    };
    expect(read().catchUp).toBe(false);
  });

  it("keeps Catch me up from a member whose role can't use AI, and from a server with none", () => {
    state.settings = {
      data: { ask: true, meeting_notes: true, chat_source: true },
      isPending: false,
    };
    state.permissions = { data: { permissions: [] }, isPending: false };
    expect(read().catchUp).toBe(false);

    state.permissions = { data: { permissions: ["ai:use"] }, isPending: false };
    state.consent = { data: null, isError: false };
    expect(read().catchUp).toBe(false);
  });
});

describe("useActActions", () => {
  it("lists what the server says this member can ask Frapp to do", () => {
    expect(readActions()).toEqual(["points", "task"]);
    expect(state.actEnabled).toBe(true);
  });

  it("asks nothing while Ask is closed", () => {
    expect(readActions(false)).toEqual([]);
    expect(state.actEnabled).toBe(false);
  });

  it("asks nothing for a member without ai:act: the server would only refuse", () => {
    state.permissions = { data: { permissions: ["ai:use"] }, isPending: false };
    expect(readActions()).toEqual([]);
    expect(state.actEnabled).toBe(false);
  });

  it("asks nothing, and offers nothing, for a member without Ask", () => {
    state.permissions = { data: { permissions: [] }, isPending: false };
    expect(readActions()).toEqual([]);
    expect(state.actEnabled).toBe(false);
  });
});

describe("useMayAct", () => {
  it("is the permission alone, before the list of actions has been read", () => {
    state.actions = undefined;
    expect(readMayAct()).toBe(true);
  });

  it("is false without ai:act, without Ask, and while the permissions are still out", () => {
    state.permissions = { data: { permissions: ["ai:use"] }, isPending: false };
    expect(readMayAct()).toBe(false);
    state.permissions = { data: { permissions: ["ai:act"] }, isPending: false };
    expect(readMayAct()).toBe(false);
    state.permissions = { data: undefined, isPending: true };
    expect(readMayAct()).toBe(false);
  });
});
