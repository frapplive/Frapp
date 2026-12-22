import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AwayCardModel, AwayLine } from "@repo/hooks";
import { AWAY_CARD_WORDS, CHANNELS_HOME_WORDS } from "@repo/validation";

/**
 * "While you were away" as the sidebar draws it (#8298). What it shows and
 * when is `useAwayCard`'s, tested in `packages/hooks`.
 */
const data = vi.hoisted(() => ({
  stretch: { at: 1 } as { at: number } | null,
  card: null as AwayCardModel | null,
  asked: vi.fn(),
  go: vi.fn(),
  report: vi.fn(),
  previewing: false,
}));

vi.mock("./away-host", () => ({
  useAway: () => ({ hold: { stretch: data.stretch }, report: data.report }),
}));
vi.mock("./open-channel", () => ({ useGoToConversation: () => data.go }));
vi.mock("./use-shell-access", () => ({
  useShellAccess: () => ({ access: { kind: "chapter" } }),
}));
vi.mock("@/lib/stores/role-preview-store", () => ({
  useIsRolePreviewActive: () => data.previewing,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useAwayCard: (input: unknown) => {
    data.asked(input);
    return data.card;
  },
}));

import { AwayCard } from "./away-card";

const line = (id: string, over: Partial<AwayLine> = {}): AwayLine => ({
  key: id,
  kind: "date",
  text: `About ${id}`,
  from: "social · Jordan Park",
  channelId: "c-social",
  messageId: id,
  threadRootId: null,
  ...over,
});
const opened = vi.fn();
const reported = vi.fn();
const close = vi.fn();
function shows(value: AwayCardModel["shows"]) {
  data.card = {
    since: "since yesterday 9:40 PM",
    shows: value,
    close,
    opened,
    reported,
  };
}

beforeEach(() => {
  data.stretch = { at: 1 };
  data.card = null;
  data.previewing = false;
  vi.clearAllMocks();
});

describe("While you were away in the sidebar", () => {
  it("draws nothing with no time away, and reads nothing for it", () => {
    data.stretch = null;
    const { container } = render(<AwayCard />);
    expect(container.innerHTML).toBe("");
    expect(data.asked).not.toHaveBeenCalled();
  });

  it("holds its place while the summary is made", () => {
    shows({ kind: "loading" });
    render(<AwayCard />);
    expect(
      screen.getByRole("status", { name: AWAY_CARD_WORDS.loading }),
    ).toBeTruthy();
  });

  it("shows three lines, and the rest behind Show 2 more", async () => {
    shows({
      kind: "lines",
      lines: ["a", "b", "c", "d", "e"].map((id) => line(id)),
      report: null,
    });
    render(<AwayCard />);
    expect(screen.getAllByText(/^About/)).toHaveLength(3);
    await userEvent.click(screen.getByText(CHANNELS_HOME_WORDS.showMore(2)));
    expect(screen.getAllByText(/^About/)).toHaveLength(5);
    expect(screen.getByText(CHANNELS_HOME_WORDS.showLess)).toBeTruthy();
  });

  it("opens a line's message in its thread, and tells the card", async () => {
    const threaded = line("a", { threadRootId: "root" });
    shows({ kind: "lines", lines: [threaded], report: null });
    render(<AwayCard />);
    await userEvent.click(screen.getByText("About a"));
    expect(data.go).toHaveBeenCalledWith(
      "/chat?channel=c-social&thread=root&message=a",
    );
    expect(opened).toHaveBeenCalledWith(threaded);
  });

  it("reports the summary from a line's right click", async () => {
    shows({
      kind: "lines",
      lines: [line("a")],
      report: { summaryId: "s1", receipt: "sealed" },
    });
    render(<AwayCard />);
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: screen.getByText("About a"),
    });
    const menu = await screen.findByRole("menu");
    await userEvent.click(within(menu).getByText(AWAY_CARD_WORDS.report));
    expect(data.report).toHaveBeenCalledWith({
      summaryId: "s1",
      receipt: "sealed",
      onReported: reported,
    });
  });

  it("lists channels by their last message without a summary", async () => {
    shows({
      kind: "plain",
      rows: [
        {
          channelId: "c-exec",
          name: "exec",
          kind: "mention",
          mentions: 2,
          unread: 3,
          preview: "Jordan: Is the budget final?",
        },
      ],
    });
    render(<AwayCard />);
    await userEvent.click(screen.getByText("Jordan: Is the budget final?"));
    expect(data.go).toHaveBeenCalledWith("/chat?channel=c-exec");
  });

  it("closes, and asks for no summary while viewing as a role", async () => {
    data.previewing = true;
    shows({ kind: "loading" });
    render(<AwayCard />);
    expect(data.asked).toHaveBeenCalledWith(
      expect.objectContaining({ ai: { council: false, off: true } }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: AWAY_CARD_WORDS.close }),
    );
    expect(close).toHaveBeenCalled();
  });
});
