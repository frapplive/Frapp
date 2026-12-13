import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BID_WORDS } from "@repo/validation";
import { BID_NIGHT_WORDS } from "./bid-night-page";

/**
 * Bid night on the projector (Cutover 4.3, #6561): counts only, never a
 * name or a face; off when the chair turned it off.
 */
const state = vi.hoisted(() => ({
  permissions: ["rush:manage", "rush:view", "members:view"] as string[],
  night: {} as Record<string, unknown>,
  enabled: [] as boolean[],
  qr: vi.fn((url: string) =>
    Promise.resolve(`data:image/png;base64,${url.length}`),
  ),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMyPermissions: () => ({
    data: { permissions: state.permissions },
    isPending: false,
  }),
  useActiveChapterId: () => "ch1",
  useCurrentChapter: () => ({ data: { name: "Northfield" } }),
  useChapterAccent: () => null,
  useBidNight: (enabled: boolean) => {
    state.enabled.push(enabled);
    return state.night;
  },
}));
vi.mock("qrcode", () => ({
  default: { toDataURL: (url: string) => state.qr(url) },
}));

const { BidNightPage } = await import("./bid-night-page");

const NIGHT = {
  class: { id: "s27", name: "Spring 2027" },
  yes: 3,
  out: 2,
  expired: 1,
  house: {
    classes: [{ id: "f26", name: "Fall 2026" }],
    members: [
      {
        id: "m1",
        initials: "MH",
        avatar_url: "https://cdn.test/mh.png",
        pledge_class_id: "f26",
        joined_at: "2026-09-01T00:00:00.000Z",
      },
    ],
    invited_pending: 0,
  },
  bid_url: "https://frapp.live/bid",
};

const read = (data: unknown, extra: Record<string, unknown> = {}) => ({
  data,
  isPending: false,
  isError: false,
  isFetching: false,
  error: null,
  refetch: vi.fn(),
  ...extra,
});

// jsdom lays nothing out: give the house's half of the screen a width.
Object.defineProperty(HTMLElement.prototype, "clientWidth", {
  configurable: true,
  get: () => 1600,
});
Object.defineProperty(HTMLElement.prototype, "clientHeight", {
  configurable: true,
  get: () => 900,
});

beforeEach(() => {
  state.permissions = ["rush:manage", "rush:view", "members:view"];
  state.night = read(NIGHT);
  state.enabled = [];
  state.qr.mockClear();
});
afterEach(cleanup);

describe("bid night", () => {
  it("shows the class, the count and the code: counts only", () => {
    const { container } = render(<BidNightPage />);
    expect(
      screen.getByText(BID_NIGHT_WORDS.eyebrow("Northfield")),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Spring 2027" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      BID_WORDS.classYes(3, 5, null),
    );
    expect(screen.getByText(BID_WORDS.openBid)).toBeInTheDocument();
    expect(screen.getByText("frapp.live/bid")).toBeInTheDocument();
    expect(state.qr).toHaveBeenCalledWith("https://frapp.live/bid");
    // The house is drawn, with the class's floor: three lit, two dashed.
    expect(container.querySelector("[data-house-state]")).not.toBeNull();
    expect(container.querySelectorAll('[data-room="waiting"]')).toHaveLength(2);
    // No face, no photo, no initials anywhere on the screen.
    expect(container.querySelector('img[src*="mh.png"]')).toBeNull();
    expect(screen.queryByText("MH")).toBeNull();
  });

  it("says the chair turned it off", () => {
    state.night = read(undefined, { isError: true, error: { status: 403 } });
    render(<BidNightPage />);
    expect(
      screen.getByRole("heading", { name: BID_NIGHT_WORDS.offTitle }),
    ).toBeInTheDocument();
    expect(screen.getByText(BID_NIGHT_WORDS.offLine)).toBeInTheDocument();
  });

  it("asks nothing of the API for someone who doesn't run recruitment", () => {
    state.permissions = ["rush:view", "members:view"];
    render(<BidNightPage />);
    expect(state.enabled.every((on) => on === false)).toBe(true);
    expect(
      screen.getByRole("heading", { name: BID_NIGHT_WORDS.notYoursTitle }),
    ).toBeInTheDocument();
  });
});
