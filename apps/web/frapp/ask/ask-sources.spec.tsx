import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AskSource } from "@repo/validation";
import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));

vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => ({ point: "point", points: "points" }),
}));

import { AskSourceList } from "./ask-sources";

const source = (
  title: string,
  target: Record<string, unknown>,
  kind = "document",
): AskSource =>
  ({ id: title, kind, title, detail: null, date: null, target }) as AskSource;

const BYLAWS = source("Bylaws", { type: "document", document_id: "d1" });
const MINUTES = source(
  "Chapter",
  { type: "meeting", meeting_id: "m1" },
  "minutes",
);
const EXAM = source(
  "Exam 2",
  { type: "backwork", backwork_id: "b1" },
  "backwork",
);
const MESSAGE = source(
  "#cabinet",
  { type: "message", channel_id: "c1", message_id: "x1" },
  "chat",
);
const TASKS = source("Tasks", { type: "page", page: "tasks" }, "tasks");

const sources = (
  <AskSourceList
    id="sources"
    sources={[BYLAWS, MINUTES, EXAM, MESSAGE, TASKS]}
  />
);
const press = (name: string) =>
  userEvent.click(screen.getByRole("link", { name: new RegExp(name) }));

/** Where a source opens: in the panel, and under an answer in a channel. */
describe("an answer's sources", () => {
  const ALONE = [
    ["Bylaws", "/documents?document=d1"],
    ["Chapter", "/meetings/m1"],
    ["Exam 2", "/documents?view=backwork&document=b1"],
    ["#cabinet", "/chat?channel=c1&message=x1"],
  ] as const;

  it.each(ALONE)(
    "reads %s alone in the middle, the answer beside it, and Back goes to the page",
    async (name, address) => {
      inShell({
        at: "/members",
        panel: "beside",
        draw: (page) => <h1>{page.address}</h1>,
        sidebar: () => sources,
      });
      await press(name);
      await waitFor(() =>
        expect(spotOf(screen.getByText(address))).toBe("middle"),
      );
      expect(spotOf(screen.getByText("/members"))).toBeNull();
      await goBack();
      expect(shown()).toMatchObject({ address: "/members", over: null });
    },
  );

  it("goes to Calendar's Tasks, whole, from live data", async () => {
    inShell({
      at: "/members",
      panel: "beside",
      draw: (page) => <h1>{page.address}</h1>,
      sidebar: () => sources,
    });
    await press("Tasks");
    expect(shown()).toMatchObject({
      address: "/events?view=tasks",
      over: null,
    });
  });

  it("keeps the channel at the side of what an answer posted there opens", async () => {
    inShell({
      at: "/chat?channel=c9",
      draw: (page) =>
        page.address === "/chat?channel=c9" ? sources : <h1>{page.address}</h1>,
    });
    await press("Bylaws");
    await waitFor(() =>
      expect(spotOf(screen.getByText("/documents?document=d1"))).toBe("middle"),
    );
    expect(spotOf(screen.getByRole("list"))).toBe("side");
  });
});
