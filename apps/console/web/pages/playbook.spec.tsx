import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { LessonAnswer, LessonData, PlaybookData, ShellData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: false, agents: [], moreAgents: 0 };
const LIMITS = { text: 600, area: 40, tool: 60, where: 200 };

const LIST: PlaybookData = {
  tabs: [
    { shelf: "in_use", label: "In use", count: 0 },
    { shelf: "ready", label: "Ready for the repo", count: 1 },
    { shelf: "in_repo", label: "In the repo", count: 0 },
    { shelf: "retired", label: "Retired", count: 0 },
  ],
  title: "In use",
  count: 2,
  tail: null,
  rows: [
    { id: 3, standing: { symbol: "ok", word: "Ready for the repo" }, doNext: "Merge main with npm run merge:main.", detail: "Held for 3 · Account A · 1h ago", area: "dx", tool: "npm run merge:main" },
    { id: 4, standing: { symbol: "bad", word: "Disputed" }, doNext: "Close the realtime topic on unmount.", detail: "Did not hold for 1 · Account B · 2h ago", area: "chat", tool: null },
  ],
  empty: "No agent has left a lesson yet.",
  areas: ["dx", "chat"],
  tools: ["npm run merge:main"],
  limits: LIMITS,
};

const lesson = (over: Partial<LessonData> = {}): LessonData => ({
  id: 4,
  standing: { symbol: "bad", word: "Disputed" },
  writer: { name: "Account B", agent: true, said: "wrote this for octo-owner, 2h ago" },
  doNext: "Close the realtime topic on unmount.",
  whatHappened: "A topic was left <open>.",
  found: 1,
  verdicts: [{ held: false, standing: { symbol: "bad", word: "Did not hold" }, why: "The topic closed by itself.", detail: "Account C · #2 · 1h ago", at: "Dec 8, 2026" }],
  state: { word: "Disputed", detail: "Did not hold for 1" },
  from: { number: 7, title: "Chat drops", href: "/issues/7" },
  details: [
    { label: "Area", value: "chat", filter: { key: "area", mono: false } },
    { label: "Written by", value: "Account B, an agent" },
  ],
  acts: ["rewrite", "mark-moved", "retire"],
  waitsOn: "retire",
  fields: { doNext: "Close the realtime topic on unmount.", whatHappened: "A topic was left <open>.", area: "chat", tool: "", issue: "7" },
  limits: LIMITS,
  ...over,
});

type Write = (path: string, form: URLSearchParams) => { status: number; body: LessonAnswer } | undefined;

async function opened(at: string, write?: Write, heading = /Playbook|Lesson|New lesson|Rewrite/) {
  const reads: Record<string, unknown> = { "/shell.json": SHELL, "/playbook.json": LIST, "/playbook.json?area=chat": { ...LIST, count: 1, rows: [LIST.rows[1]] }, "/playbook/lessons/4.json": lesson() };
  const asked = answer(reads, 200, write);
  liveStream();
  const drawn = drawApp(at);
  await screen.findByRole("heading", { level: 1, name: heading });
  return { asked, reads, ...drawn };
}

const posts = (asked: readonly string[]) => asked.filter((one) => one.startsWith("POST ")).map((one) => one.replace(/&?csrf=.*$/, "").trim());

describe("the Playbook (#7404)", () => {
  it("draws its tabs with the one count that waits on a person, and each row opens its lesson", async () => {
    await opened("/playbook");
    const tabs = screen.getByRole("navigation", { name: "Playbook views" });
    expect(within(tabs).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["In use", "/playbook"],
      ["Ready for the repo1", "/playbook?shelf=ready"],
      ["In the repo", "/playbook?shelf=in_repo"],
      ["Retired", "/playbook?shelf=retired"],
    ]);
    expect(within(tabs).getByRole("link", { name: "In use" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /Merge main with npm run merge:main/ }).getAttribute("href")).toBe("/playbook/3");
    expect(screen.getByText("Held for 3 · Account A · 1h ago")).toBeTruthy();
    expect(screen.getByRole("link", { name: /New lesson/ }).getAttribute("href")).toBe("/playbook/new");
  });

  it("filters by area as an address, shows the filter as a chip that takes itself off, and Back undoes it", async () => {
    const { router } = await opened("/playbook");
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const panel = screen.getByRole("group", { name: "Filter lessons" });
    expect(within(panel).getByRole("link", { name: "chat" }).getAttribute("href")).toBe("/playbook?area=chat");
    fireEvent.click(within(panel).getByRole("link", { name: "chat" }));
    await waitFor(() => expect(router.state.location.search).toBe("?area=chat"));
    expect(await screen.findByRole("link", { name: "Remove the filter chat" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")).toBe("/playbook");
    await act(() => router.navigate(-1));
    expect(router.state.location.search).toBe("");
    expect(screen.queryByRole("link", { name: "Remove the filter chat" })).toBeNull();
  });
});

describe("one lesson (#7404)", () => {
  it("draws its words, what agents found, its state and details, and Back returns where the person came from", async () => {
    const { router } = await opened("/playbook");
    fireEvent.click(screen.getByRole("link", { name: /Close the realtime topic/ }));
    await screen.findByRole("heading", { level: 1, name: "Lesson 4" });
    expect(screen.getByText("A topic was left <open>.")).toBeTruthy();
    expect(screen.getByText("wrote this for octo-owner, 2h ago")).toBeTruthy();
    expect(screen.getByText("The topic closed by itself.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "chat" }).getAttribute("href")).toBe("/playbook?area=chat");
    expect(screen.getByRole("link", { name: "Chat drops" }).getAttribute("href")).toBe("/issues/7");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/playbook"));
  });

  it("opened from outside, Back goes to the Playbook", async () => {
    const { router } = await opened("/playbook/4");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/playbook"));
  });

  it("retires a disputed lesson from its State box and says so in its toast; a refusal says why", async () => {
    let refuse = false;
    const { asked } = await opened("/playbook/4", (path) => (path === "/playbook/4/retire" ? { status: refuse ? 422 : 200, body: refuse ? { problem: "Not now." } : { notice: "Lesson retired" } } : undefined));
    const state = screen.getByRole("region", { name: "State" });
    const tray = screen.getByRole("log", { name: "Presses" });
    fireEvent.click(within(state).getByRole("button", { name: "Retire" }));
    expect(await within(tray).findByText("Lesson retired")).toBeTruthy();
    expect(posts(asked)).toEqual(["POST /playbook/4/retire"]);
    refuse = true;
    fireEvent.click(within(state).getByRole("button", { name: "Retire" }));
    expect(await within(tray).findByText("Not now.")).toBeTruthy();
    expect(within(tray).getByText("Not sent: Retire: lesson 4")).toBeTruthy();
  });

  it("keeps the lesson live while Retire is on its way: Mark as moved still posts (#7647)", async () => {
    const held: { release?: () => void } = {};
    const { asked } = await opened("/playbook/4?move=1", (path) => (path === "/playbook/4/moved" ? { status: 200, body: { notice: "Marked as moved into the repo" } } : undefined));
    const answered = globalThis.fetch;
    // Retire hangs until released; the answer table answers the rest.
    vi.stubGlobal("fetch", (input: string, init?: RequestInit) =>
      input === "/playbook/4/retire"
        ? new Promise<Response>((resolve) => {
            held.release = () => resolve(new Response(JSON.stringify({ notice: "Lesson retired" }), { status: 200 }));
          })
        : answered(input, init),
    );
    const state = screen.getByRole("region", { name: "State" });
    fireEvent.click(within(state).getByRole("button", { name: "Retire" }));
    await waitFor(() => expect(within(state).getByRole("button", { name: "Retire" }).getAttribute("aria-busy")).toBe("true"));
    const mark = within(state).getByRole("button", { name: "Mark as moved" }) as HTMLButtonElement;
    expect(mark.disabled).toBe(false);
    fireEvent.change(within(state).getByLabelText("Where it is in the repo"), { target: { value: "AGENTS.md" } });
    fireEvent.click(mark);
    await waitFor(() => expect(posts(asked)).toEqual(["POST /playbook/4/moved where=AGENTS.md"]));
    held.release?.();
    expect(await within(screen.getByRole("log", { name: "Presses" })).findByText("Lesson retired")).toBeTruthy();
  });

  it("asks where a lesson is in the repo from its menu, and posts it", async () => {
    const { asked, router } = await opened("/playbook/4", (path) => (path === "/playbook/4/moved" ? { status: 200, body: { notice: "Marked as moved into the repo" } } : undefined));
    expect(screen.queryByLabelText("Where it is in the repo")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More for lesson 4" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Rewrite", "Mark as moved to the repo", "Retire"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Mark as moved to the repo" }));
    await waitFor(() => expect(router.state.location.search).toBe("?move=1"));
    // The address moves before React draws the form, so wait for the form itself (#7805's CI run).
    fireEvent.change(await screen.findByLabelText("Where it is in the repo"), { target: { value: "AGENTS.md, Gotchas" } });
    fireEvent.click(screen.getByRole("button", { name: "Mark as moved" }));
    expect((await screen.findByRole("status")).textContent).toBe("Marked as moved into the repo");
    expect(posts(asked)).toEqual(["POST /playbook/4/moved where=AGENTS.md%2C+Gotchas"]);
    // The form's address is gone, so Back does not open it again.
    await waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("steps back off the moved form to the list it came from", async () => {
    const { router } = await opened("/playbook", (path) => (path === "/playbook/4/moved" ? { status: 202, body: { notice: "Marked as moved into the repo" } } : undefined));
    fireEvent.click(screen.getByRole("link", { name: /Close the realtime topic/ }));
    await screen.findByRole("heading", { level: 1, name: "Lesson 4" });
    fireEvent.click(screen.getByRole("button", { name: "More for lesson 4" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Mark as moved to the repo" }));
    fireEvent.change(await screen.findByLabelText("Where it is in the repo"), { target: { value: "AGENTS.md" } });
    fireEvent.click(screen.getByRole("button", { name: "Mark as moved" }));
    await waitFor(() => expect(`${router.state.location.pathname}${router.state.location.search}`).toBe("/playbook/4"));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/playbook"));
  });

  it("offers a lesson ready for the repo the one thing it waits on, in its State box", async () => {
    const { asked, reads } = await opened("/playbook", (path) => (path === "/playbook/4/moved" ? { status: 202, body: { notice: "Marked as moved into the repo" } } : undefined));
    reads["/playbook/lessons/4.json"] = lesson({ standing: { symbol: "ok", word: "Ready for the repo" }, state: { word: "Ready for the repo", detail: "Held for 3" }, acts: ["rewrite", "retire"], waitsOn: "moved" });
    fireEvent.click(screen.getByRole("link", { name: /Close the realtime topic/ }));
    await screen.findByRole("heading", { level: 1, name: "Lesson 4" });
    const state = screen.getByRole("region", { name: "State" });
    expect(within(state).queryByRole("button", { name: "Retire" })).toBeNull();
    fireEvent.change(within(state).getByLabelText("Where it is in the repo"), { target: { value: "AGENTS.md" } });
    fireEvent.click(within(state).getByRole("button", { name: "Mark as moved" }));
    expect((await screen.findByRole("status")).textContent).toBe("Marked as moved into the repo");
    expect(posts(asked)).toEqual(["POST /playbook/4/moved where=AGENTS.md"]);
  });

  it("opened from outside, Rewrite's Save gives way to the lesson, whose Back goes to the Playbook", async () => {
    const { router } = await opened("/playbook/4/edit", (path) => (path === "/playbook/4/edit" ? { status: 202, body: { notice: "Lesson saved" } } : undefined));
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    await screen.findByRole("heading", { level: 1, name: "Lesson 4" });
    expect((await screen.findByRole("status")).textContent).toBe("Lesson saved");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/playbook"));
  });

  it("says when there is no such lesson, with the way to the Playbook", async () => {
    await opened("/playbook/9", undefined, /Lesson 9/);
    expect(await screen.findByText(/The playbook has no lesson 9\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the Playbook" }).getAttribute("href")).toBe("/playbook");
  });

  it("rewrites from the menu, and Save steps back to the lesson with what came of it", async () => {
    const { asked, router } = await opened("/playbook/4", (path) => (path === "/playbook/4/edit" ? { status: 200, body: { notice: "Lesson saved" } } : undefined));
    fireEvent.click(screen.getByRole("button", { name: "More for lesson 4" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rewrite" }));
    await screen.findByRole("heading", { level: 1, name: "Rewrite lesson 4" });
    expect((screen.getByLabelText("Next time") as HTMLTextAreaElement).value).toBe("Close the realtime topic on unmount.");
    fireEvent.change(screen.getByLabelText("Next time"), { target: { value: "Close the topic." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("heading", { level: 1, name: "Lesson 4" });
    expect(router.state.location.pathname).toBe("/playbook/4");
    expect((await screen.findByRole("status")).textContent).toBe("Lesson saved");
    expect(posts(asked)[0]).toContain("POST /playbook/4/edit doNext=Close+the+topic.");
  });
});

describe("New lesson (#7404)", () => {
  it("keeps what was typed when it is refused, and once added opens the lesson in the form's place", async () => {
    let refuse = true;
    const { asked, router, reads } = await opened("/playbook", (path) => {
      if (path !== "/playbook/new") return undefined;
      if (refuse) return { status: 422, body: { problem: "Lesson 3 already says this under \"Next time\", so nothing was added." } };
      reads["/playbook/lessons/5.json"] = lesson({ id: 5 });
      return { status: 201, body: { href: "/playbook/5", notice: "Lesson added" } };
    });
    fireEvent.click(screen.getByRole("link", { name: /New lesson/ }));
    await screen.findByRole("heading", { level: 1, name: "New lesson" });
    fireEvent.change(screen.getByLabelText("Next time"), { target: { value: "Do the thing." } });
    fireEvent.change(screen.getByLabelText("What happened"), { target: { value: "It happened." } });
    // Ctrl+Enter in a text box saves.
    fireEvent.keyDown(screen.getByLabelText("What happened"), { key: "Enter", ctrlKey: true });
    expect((await screen.findByRole("alert")).textContent).toContain("Lesson 3 already says this");
    expect((screen.getByLabelText("Next time") as HTMLTextAreaElement).value).toBe("Do the thing.");
    refuse = false;
    fireEvent.click(screen.getByRole("button", { name: "Add lesson" }));
    await screen.findByRole("heading", { level: 1, name: "Lesson 5" });
    expect((await screen.findByRole("status")).textContent).toBe("Lesson added");
    expect(posts(asked).at(-1)).toBe("POST /playbook/new doNext=Do+the+thing.&whatHappened=It+happened.&area=&tool=&issue=");
    // Back from the lesson goes to the list the form was opened from, not the form.
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/playbook"));
  });

  it("Cancel goes back without sending anything", async () => {
    const { asked, router } = await opened("/playbook");
    fireEvent.click(screen.getByRole("link", { name: /New lesson/ }));
    await screen.findByRole("heading", { level: 1, name: "New lesson" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/playbook"));
    expect(posts(asked)).toEqual([]);
  });
});
