/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_CARD_WORDS } from "@repo/validation";
import type { EventPayload } from "@repo/chat-core/cards";
import { useChatEventCard } from "./use-chat-event-card";

/**
 * The event card's rules, shared by web's card and the phone's, whose own
 * specs draw it. These hold what is read for it, and what an event that is
 * gone, or only slow to answer, says.
 */
const api = vi.hoisted(() => ({
  event: { data: undefined, error: null } as { data: unknown; error: unknown },
  permissions: [] as string[],
  rosterAsked: [] as string[],
  typesAsked: [] as unknown[],
}));
vi.mock("./use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-events")>()),
  useEvent: () => api.event,
}));
vi.mock("./use-event-types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-event-types")>()),
  useEventTypes: (options?: { enabled?: boolean }) => {
    api.typesAsked.push(options?.enabled);
    return {
      data: options?.enabled
        ? [
            { id: "k0", name: "Study", color_key: "amber" },
            { id: "k1", name: "Service", color_key: "teal" },
          ]
        : undefined,
    };
  },
}));
vi.mock("./use-attendance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-attendance")>()),
  useAttendance: (id: string) => {
    api.rosterAsked.push(id);
    return {
      data: id
        ? ["u1", "u2", "u3", "u4"].map((user_id) => ({
            user_id,
            status: "PRESENT",
          }))
        : undefined,
    };
  },
}));
vi.mock("./use-event-excuses", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-event-excuses")>()),
  useRequiredOfViewer: () => () => false,
}));
vi.mock("./use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-members")>()),
  useMemberDisplayNames: () => ({
    avatarFor: (id: string) => `/${id}.png`,
    avatarTintFor: () => null,
  }),
}));
vi.mock("./use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-user")>()),
  useMyPermissions: () => ({ data: { permissions: api.permissions } }),
}));
vi.mock("./use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-chapters")>()),
  useCurrentChapter: () => ({ data: {} }),
}));

const payload: EventPayload = {
  event_id: "e1",
  name: "5K setup",
  start_time: "2027-01-08T15:00:00Z",
  end_time: "2027-01-08T17:00:00Z",
  location: "Old hall",
  point_value: 0,
  is_mandatory: false,
  check_in_opens_minutes: 15,
  created_at: "2026-12-01T00:00:00Z",
};
const now = {
  name: "5K setup crew",
  start_time: "2027-01-09T15:00:00Z",
  end_time: "2027-01-09T17:00:00Z",
  location: "The green",
  point_value: 5,
  event_type_id: "k1",
};
const refused = (statusCode: number) => ({ statusCode, message: "no" });
const card = () =>
  renderHook(() => useChatEventCard(payload, (id) => `name of ${id}`)).result
    .current;

beforeEach(() => {
  api.event = { data: now, error: null };
  api.permissions = ["events:update"];
  api.rosterAsked = [];
  api.typesAsked = [];
});

describe("the event as it is now", () => {
  it("has its own name, facts, type and colour", () => {
    const shown = card();
    expect(shown.name).toBe("5K setup crew");
    expect(shown.facts).toContain("The green");
    expect(shown.type).toContain("Service");
    expect(shown.stripe).toBe("teal");
  });

  it("is the posted card, plain, until it is read, and asks for no types", () => {
    api.event = { data: undefined, error: null };
    const shown = card();
    expect(shown.name).toBe("5K setup");
    expect(shown.facts).toContain("Old hall");
    expect(shown.stripe).toBe("plain");
    expect(new Set(api.typesAsked)).toEqual(new Set([false]));
  });
});

describe("an event that can't be read", () => {
  it("is gone only when the API says there is none", () => {
    api.event = { data: undefined, error: refused(500) };
    expect(card().gone).toBe(false);
    api.event = { data: undefined, error: refused(404) };
    expect(card().gone).toBe(true);
  });

  it("goes back to the posted card and reads no roster", () => {
    api.event = { data: now, error: refused(404) };
    const shown = card();
    expect(shown.name).toBe("5K setup");
    expect(new Set(api.rosterAsked)).toEqual(new Set([""]));
    expect(shown.checkedIn).toBeNull();
  });
});

describe("who checked in", () => {
  it("is three faces and the count, for whoever may read the roster", () => {
    const shown = card();
    expect(shown.faces).toEqual(
      ["u1", "u2", "u3"].map((userId) => ({
        userId,
        name: `name of ${userId}`,
        src: `/${userId}.png`,
        tint: null,
      })),
    );
    expect(shown.checkedIn).toBe(CHAT_CARD_WORDS.checkedIn(4));
  });

  it("is never asked for, or counted, for a member", () => {
    api.permissions = [];
    const shown = card();
    expect(new Set(api.rosterAsked)).toEqual(new Set([""]));
    expect(shown.checkedIn).toBeNull();
    expect(shown.faces).toEqual([]);
  });
});
