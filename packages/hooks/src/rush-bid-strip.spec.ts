import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RushPipelineAccess } from "./rush-pipeline";
import { rushCandidateFixture, rushStageFixture } from "./rush-fixtures";
import type { RushPipelineCandidate } from "./use-rush-pipeline";

/**
 * The bid on a prospect, shared by web's and the phone's `bid-strip.tsx`:
 * the strip's line, the main button and "..." rows each bid state gets, the
 * writes behind them, and the toasts' words. Each app's own spec covers its
 * drawing.
 */
const { calls, mutation } = vi.hoisted(() => {
  const calls = {} as Record<string, ReturnType<typeof vi.fn>>;
  const mutation = (name: string) => () => {
    calls[name] ??= vi.fn();
    return { mutate: calls[name], isPending: false };
  };
  return { calls, mutation };
});

vi.mock("./use-rush", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-rush")>()),
  useBidRushCandidate: mutation("extend"),
}));
vi.mock("./use-rush-pipeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-rush-pipeline")>()),
  useRecordRushDecline: mutation("decline"),
  useRecordRushAcceptance: mutation("accept"),
  useConfirmRushAcceptance: mutation("confirm"),
  useRescindRushBid: mutation("rescind"),
}));

import {
  rushBidMenuEntry,
  rushConfirmedLine,
  rushProspectStrip,
  rushRecordedLine,
  rushReopenStage,
  rushRescindCount,
  useRushAcceptanceForm,
  useRushBidStrip,
  useRushRescindReason,
} from "./rush-bid-strip";

const TODAY = "2026-12-10";

const stage = rushStageFixture;

const STAGES = [
  stage("passed", "Passed", "closed", 0),
  stage("bid_ready", "Bid ready", "bid_ready", 0),
  stage("new", "New", "new", 0),
];

const candidate = (extra: Partial<RushPipelineCandidate> = {}) =>
  rushCandidateFixture({ stage: "bid_ready", ...extra });

const OPEN = {
  bid_state: "extended" as const,
  bid_extended_at: `${TODAY}T12:00:00Z`,
  bid_extended_by_name: "Chris",
  bid_expires_at: "2099-01-01T12:00:00Z",
};
const WAITING = {
  ...OPEN,
  bid_acceptance_recorded_at: `${TODAY}T13:00:00Z`,
  bid_acceptance_recorded_by_name: "Chris",
};

const ALL = {
  bid: true,
  manage: true,
  move: true,
} as RushPipelineAccess;

function bid(
  person: RushPipelineCandidate,
  {
    access = ALL,
    hold = null,
  }: { access?: RushPipelineAccess; hold?: string | null } = {},
) {
  const onMove = vi.fn();
  const onToast = vi.fn();
  const onError = vi.fn((title: string) => () => title);
  const { result } = renderHook(() =>
    useRushBidStrip({
      candidate: person,
      stages: STAGES,
      access,
      viewerId: "me",
      hold,
      onMove,
      onToast,
      onError,
    }),
  );
  return { result, onMove, onToast, onError };
}

const kinds = (rows: { kind: string }[]) => rows.map((row) => row.kind);

beforeEach(() => {
  for (const call of Object.values(calls)) call.mockReset();
});

describe("rushProspectStrip", () => {
  it("is nothing before a bid on an open prospect", () => {
    expect(rushProspectStrip(candidate(), STAGES, TODAY)).toBeNull();
  });

  it("says where an open bid stands, waiting", () => {
    const view = rushProspectStrip(candidate(OPEN), STAGES, TODAY);
    expect(view?.status).toBe("waiting");
    expect(view?.word).toBe("Bid extended");
  });

  it("says why a closed prospect was closed, in the Stage row's words", () => {
    expect(
      rushProspectStrip(candidate({ stage: "passed" }), STAGES, TODAY),
    ).toEqual({
      status: "excused",
      word: "Passed",
      lead: "Passed",
      detail: null,
      aside: null,
    });
  });

  it("tells the chair the prospect said a recorded yes wasn't them (#6561)", () => {
    const view = rushProspectStrip(
      candidate({
        ...OPEN,
        display_name: "Leo Park",
        bid_disowned_at: "2026-11-25T12:00:00Z",
      }),
      STAGES,
      TODAY,
    );
    expect(view?.aside).toBe("Leo said it wasn't them");
    expect(rushProspectStrip(candidate(OPEN), STAGES, TODAY)?.aside).toBeNull();
  });

  it("shows the note a prospect left with their no, under Declined", () => {
    const declined = {
      bid_state: "declined" as const,
      bid_answered_at: "2026-11-25T12:00:00Z",
      bid_answered_via: "pnm" as const,
    };
    expect(
      rushProspectStrip(
        candidate({ ...declined, bid_decline_note: " Going elsewhere " }),
        STAGES,
        TODAY,
      )?.aside,
    ).toBe("Their note: “Going elsewhere”");
    // Absent for anyone without rush:manage: the API leaves it off.
    expect(
      rushProspectStrip(candidate(declined), STAGES, TODAY)?.aside,
    ).toBeNull();
  });
});

describe("the bid's words", () => {
  it("reopens to the first working stage", () => {
    expect(rushReopenStage(STAGES)?.key).toBe("new");
    expect(
      rushReopenStage([stage("passed", "Passed", "closed", 0)]),
    ).toBeNull();
  });

  it("words the toasts and the reason's count", () => {
    expect(rushConfirmedLine("Owen", true)).toBe(
      "Owen accepted. Their room is saved. They join from their bid.",
    );
    expect(rushConfirmedLine("Owen", false)).toBe(
      "Owen accepted. No invite went out. Invite them from Members.",
    );
    expect(rushRecordedLine("Owen", true)).toBe(
      "Acceptance recorded. Owen was emailed a link to confirm.",
    );
    expect(rushRecordedLine("Owen", false)).toBe(
      "Acceptance recorded. Someone who manages recruitment confirms it.",
    );
    expect(rushRescindCount("Grades")).toBe("6 of 200");
  });
});

describe("rushBidMenuEntry", () => {
  const ICONS = {
    accepted: "a",
    declined: "d",
    rescind: "r",
    extend: "e",
    close: "c",
    reopen: "o",
  };
  it("gives a row its app's symbol, and danger only when it has it", () => {
    const onSelect = vi.fn();
    expect(
      rushBidMenuEntry(
        { kind: "extend", label: "Extend bid", onSelect },
        ICONS,
      ),
    ).toEqual({
      label: "Extend bid",
      track: "Bid: extend",
      icon: "e",
      onSelect,
    });
    expect(
      rushBidMenuEntry(
        { kind: "rescind", label: "Rescind the bid", onSelect, danger: true },
        ICONS,
      ),
    ).toEqual({
      label: "Rescind the bid",
      track: "Bid: rescind",
      icon: "r",
      onSelect,
      danger: true,
    });
  });
});

describe("useRushBidStrip", () => {
  it("offers Extend bid and Close prospect before a bid", () => {
    const { result } = bid(candidate());
    expect(result.current.button).toBeNull();
    expect(kinds(result.current.entries)).toEqual(["extend", "close"]);
    expect(result.current.danger).toEqual([]);
  });

  it("puts the answers and Rescind, last, in Record an answer's menu", () => {
    const { result } = bid(candidate(OPEN));
    expect(result.current.button).toBe("answer");
    expect(
      result.current.answerMenu.map((row) =>
        row === "separator" ? row : row.kind,
      ),
    ).toEqual(["accepted", "declined", "separator", "rescind"]);
    expect(kinds(result.current.entries)).toEqual(["close"]);
    expect(result.current.danger).toEqual([]);
  });

  it("confirms a recorded acceptance, with the answers in the menu", () => {
    const { result, onToast } = bid(candidate(WAITING));
    expect(result.current.button).toBe("confirm");
    expect(kinds(result.current.entries)).toEqual(["declined", "close"]);
    expect(kinds(result.current.danger)).toEqual(["rescind"]);
    act(() => result.current.confirm.run());
    const options = calls.confirm!.mock.calls[0]![1];
    options.onSuccess({ invite_sent: true });
    expect(onToast).toHaveBeenCalledWith(
      "Owen Bradley accepted. Their room is saved. They join from their bid.",
    );
  });

  it("extends again on an expired bid", () => {
    const { result, onError } = bid(candidate({ bid_state: "expired" }));
    expect(result.current.button).toBe("extendAgain");
    expect(kinds(result.current.entries)).toEqual(["close"]);
    act(() => result.current.extend.run());
    expect(calls.extend).toHaveBeenCalledWith("p1", expect.anything());
    expect(onError).toHaveBeenCalledWith("Couldn't extend the bid");
  });

  it("reopens a closed prospect to the first working stage", () => {
    const person = candidate({ stage: "passed" });
    const { result, onMove } = bid(person);
    expect(result.current.button).toBe("reopen");
    act(() => result.current.reopen());
    expect(onMove).toHaveBeenCalledWith(person, [STAGES[2]]);
  });

  it("takes every row away while paid writes are held", () => {
    const { result } = bid(candidate(WAITING), { hold: "Paused" });
    expect(result.current.writable).toBe(false);
    expect(result.current.button).toBe("confirm");
    expect(result.current.entries).toEqual([]);
    expect(result.current.danger).toEqual([]);
  });

  it("closes the question before declining or rescinding", () => {
    const { result } = bid(candidate(OPEN));
    act(() => result.current.setAsking("decline"));
    act(() => result.current.decline.run());
    expect(result.current.asking).toBeNull();
    expect(calls.decline!.mock.calls[0]![0]).toEqual({ candidateId: "p1" });
    act(() => result.current.setAsking("rescind"));
    act(() => result.current.rescind("Grades"));
    expect(result.current.asking).toBeNull();
    expect(calls.rescind!.mock.calls[0]![0]).toEqual({
      candidateId: "p1",
      reason: "Grades",
    });
  });
});

describe("useRushAcceptanceForm", () => {
  it("says a mistyped address and clears it on the next keystroke", () => {
    const { result } = renderHook(() =>
      useRushAcceptanceForm({
        candidate: candidate(OPEN),
        onClose: vi.fn(),
        onToast: vi.fn(),
        onError: () => () => undefined,
      }),
    );
    act(() => result.current.change("owen@"));
    act(() => result.current.submit());
    expect(result.current.problem).toBe("Check the email address");
    expect(calls.accept).not.toHaveBeenCalled();
    act(() => result.current.change("owen@example.com"));
    expect(result.current.problem).toBeNull();
  });

  it("sends a trimmed address, or none, then closes and toasts", () => {
    const onClose = vi.fn();
    const onToast = vi.fn();
    const { result } = renderHook(() =>
      useRushAcceptanceForm({
        candidate: candidate(OPEN),
        onClose,
        onToast,
        onError: () => () => undefined,
      }),
    );
    act(() => result.current.change("  owen@example.com "));
    act(() => result.current.submit());
    const [vars, options] = calls.accept!.mock.calls[0]!;
    expect(vars).toEqual({ candidateId: "p1", email: "owen@example.com" });
    options.onSuccess({ bid_confirm_emailed: true });
    expect(onClose).toHaveBeenCalled();
    expect(onToast).toHaveBeenCalledWith(
      "Acceptance recorded. Owen Bradley was emailed a link to confirm.",
    );
  });
});

describe("useRushRescindReason", () => {
  it("greys Rescind until a reason is written", () => {
    const { result } = renderHook(() => useRushRescindReason());
    expect(result.current.unmet).toBe("Reason needed");
    act(() => result.current.setReason("  "));
    expect(result.current.unmet).not.toBeNull();
    act(() => result.current.setReason(" Grades "));
    expect(result.current.typed).toBe("Grades");
    expect(result.current.unmet).toBeNull();
    expect(result.current.count).toBe("8 of 200");
  });
});
