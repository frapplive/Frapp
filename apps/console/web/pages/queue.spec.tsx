import { act, createEvent, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { QueueData, ShellData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";
import { reordered } from "./queue.js";

const SHELL: ShellData = { login: "octo-owner", inbox: 0, queue: 3, pulls: 0, incident: false, agents: [], moreAgents: 0 };

const waiting = (id: number, issue: number, over: Partial<QueueData["line"][number]> = {}): QueueData["line"][number] => ({
  id,
  kind: "Plan",
  issue,
  title: `Issue ${issue}`,
  account: "Console chooses",
  by: "octo-owner",
  words: `Waiting for a free slot, number ${id - 10} in line.`,
  symbol: "wt",
  mayMove: true,
  mayRemove: true,
  mayStartNow: true,
  confirm: null,
  mayBuild: false,
  href: `/issues/${issue}`,
  ...over,
});

const QUEUE: QueueData = {
  atATime: 5,
  owner: true,
  running: [
    { start: 1, row: 7, kind: "Build", issue: 7179, title: "The Queue page", issueHref: "/issues/7179", account: "Frapp Devs Admin", words: "Working", symbol: "run", reason: null, actions: [], lastSeenAt: "2026-12-07T20:44:00.000Z", agentHref: "/agents/abc", holdsSlot: true },
    { start: 2, row: 8, kind: "Plan", issue: 7180, title: "Agents page", issueHref: "/issues/7180", account: "Paul Personal", words: "Starting", symbol: "run", reason: null, actions: [], lastSeenAt: null, agentHref: null, holdsSlot: true },
  ],
  line: [waiting(11, 6), waiting(12, 7), waiting(13, 8)],
};

/** The page at `/queue`, with a console that keeps the line: a move or a removal changes what the next read answers. */
async function opened(data: QueueData = QUEUE, at = "/queue", refuse?: { status: number; problem: string; confirm?: true }) {
  const reads: Record<string, unknown> = { "/shell.json": SHELL, "/queue.json": data };
  const asked = answer(reads, 200, (path, form) => {
    if (refuse) return { status: refuse.status, body: { problem: refuse.problem, ...(refuse.confirm ? { confirm: true } : {}) } };
    const now = reads["/queue.json"] as QueueData;
    const moving = /^\/queue\/(\d+)\/move$/.exec(path);
    const removing = /^\/queue\/(\d+)\/cancel$/.exec(path);
    const releasing = /^\/queue\/start\/(\d+)\/release$/.exec(path);
    const startingNow = /^\/queue\/(\d+)\/start-now$/.exec(path);
    const building = /^\/queue\/(\d+)\/build$/.exec(path);
    if (startingNow) {
      const row = now.line.find((one) => one.id === Number(startingNow[1]));
      reads["/queue.json"] = { ...now, line: now.line.filter((one) => one !== row) };
      return { status: 200, body: { ok: true, notice: `Started #${row?.issue}.` } };
    }
    if (building) {
      const row = now.line.find((one) => one.id === Number(building[1]));
      reads["/queue.json"] = { ...now, line: now.line.map((one) => (one === row ? { ...one, words: "Waiting for a free slot, number 1 in line.", mayBuild: false } : one)) };
      return { status: 200, body: { ok: true, notice: "Build queued, place 1." } };
    }
    if (releasing) {
      reads["/queue.json"] = { ...now, running: now.running.filter((tile) => tile.start !== Number(releasing[1])) };
      return { status: 200, body: { ok: true, notice: `Released start ${releasing[1]}. Kept branch claude/x and PR #7319. Its slot is free; if its session calls again, it carries on.` } };
    }
    if (moving) {
      const to = form.get("to");
      const place = to === "before" ? ({ to, before: Number(form.get("before")) } as const) : to === "end" ? ({ to } as const) : ({ to: "top" } as const);
      reads["/queue.json"] = { ...now, line: reordered(now.line, Number(moving[1]), place) };
    }
    if (removing) reads["/queue.json"] = { ...now, line: now.line.filter((row) => row.id !== Number(removing[1])) };
    return { status: 200, body: { ok: true } };
  });
  const stream = liveStream();
  const drawn = drawApp(at);
  await screen.findByRole("heading", { name: "Queue" });
  await screen.findByRole("region", { name: "Running" });
  return { asked, stream, reads, ...drawn };
}

const order = () => [...document.querySelectorAll(".qr")].map((row) => Number(row.getAttribute("data-row")));
const posts = (asked: readonly string[]) => asked.filter((one) => one.startsWith("POST ")).map((one) => one.replace(/&?csrf=.*$/, "").trim());
const rowOf = (id: number) => document.querySelector(`.qr[data-row="${id}"]`) as HTMLElement;
/** Opens a row's ⋮ menu and presses one of its items. */
const pick = (row: string, item: string) => {
  fireEvent.click(screen.getByRole("button", { name: `More for ${row}` }));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
};
/** What a browser hands a drag's listeners; jsdom has none of its own. */
const dataTransfer = { effectAllowed: "", setData: () => {} };
/** A drag held over a row with the pointer at `clientY`, which jsdom's own drag event does not carry. */
const dragOver = (row: HTMLElement, clientY: number) => {
  const event = createEvent.dragOver(row);
  Object.defineProperty(event, "clientY", { value: clientY });
  fireEvent(row, event);
};

describe("the Queue page", () => {
  it("draws a tile for each slot: the running starts, then the free ones", async () => {
    await opened();
    const tiles = [...document.querySelectorAll(".tile")];
    expect(tiles).toHaveLength(5);
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      "#7179 The Queue pageBuild · Frapp Devs AdminWorking",
      "#7180 Agents pagePlan · Paul PersonalStarting",
      "Free slot",
      "Free slot",
      "Free slot",
    ]);
    expect(document.title).toBe("Queue · Frapp Console");
    // The sidebar's Queue row says this is where the page is.
    expect(document.querySelector(".sbp a[aria-current]")?.textContent).toContain("Queue");
  });

  it("opens the agent's page from a tile once it has one, and is not a link before that", async () => {
    await opened();
    const [first, second] = [...document.querySelectorAll(".tile")];
    expect(first?.querySelector("a")?.getAttribute("href")).toBe("/agents/abc");
    expect(second?.querySelector("a")).toBeNull();
  });

  it("draws every tile running when more run than the setting now allows", async () => {
    await opened({ ...QUEUE, atATime: 1 });
    expect(document.querySelectorAll(".tile")).toHaveLength(2);
    expect(screen.queryByText("Free slot")).toBeNull();
  });

  it("leaves a paused tile's slot free (#7467)", async () => {
    const [working, starting] = QUEUE.running;
    await opened({ ...QUEUE, atATime: 2, running: [working!, { ...starting!, words: "Paused by usage limit, carries on at 6:00 PM", symbol: "wt", holdsSlot: false }] });
    expect([...document.querySelectorAll(".tile")].map((tile) => tile.textContent)).toEqual([
      "#7179 The Queue pageBuild · Frapp Devs AdminWorking",
      "#7180 Agents pagePlan · Paul PersonalPaused by usage limit, carries on at 6:00 PM",
      "Free slot",
    ]);
  });

  it("lists the line in order, each row naming its issue, kind and account, and linking to its issue", async () => {
    await opened({ ...QUEUE, line: [waiting(11, 6), waiting(12, 7, { kind: "Build", account: "Frapp Devs Admin", words: "Needs your yes", href: "/inbox#card-4" })] });
    expect(order()).toEqual([11, 12]);
    expect(rowOf(11).textContent).toContain("#6 Issue 6Plan · Console chooses · Waiting for a free slot, number 1 in line. · Asked by octo-owner");
    expect(rowOf(11).querySelector(".tt a")?.getAttribute("href")).toBe("/issues/6");
    // A build waiting for its yes goes to its card.
    expect(rowOf(12).querySelector(".tt a")?.getAttribute("href")).toBe("/inbox#card-4");
    expect(screen.getByRole("link", { name: "Settings: At a time" }).getAttribute("href")).toBe("/settings#queue");
  });

  it("draws each row as its title over one line of state, with no Move to top or Remove button, and the rest in its ⋮ menu", async () => {
    await opened();
    expect(screen.queryByRole("button", { name: /Move to top/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
    expect([...rowOf(11).querySelectorAll(".bx > span")].map((one) => one.textContent)).toEqual(["#6 Issue 6", "Plan · Console chooses · Waiting for a free slot, number 1 in line. · Asked by octo-owner"]);
    expect(rowOf(11).querySelector(".bx .mt")?.getAttribute("title")).toBe("Plan · Console chooses · Waiting for a free slot, number 1 in line. · Asked by octo-owner");
    const more = screen.getByRole("button", { name: "More for #6 Issue 6" });
    expect([more.getAttribute("aria-haspopup"), more.getAttribute("aria-expanded")]).toEqual(["menu", "false"]);
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Start now", "Remove"]);
  });

  it("moves through the ⋮ menu with the arrow keys, and closes it with Escape or a press elsewhere, giving the focus back", async () => {
    await opened();
    const more = screen.getByRole("button", { name: "More for #7 Issue 7" });
    fireEvent.click(more);
    const [startItem, removeItem] = screen.getAllByRole("menuitem");
    await waitFor(() => expect(document.activeElement).toBe(startItem));
    fireEvent.keyDown(startItem as HTMLElement, { key: "ArrowDown" });
    expect(document.activeElement).toBe(removeItem);
    fireEvent.keyDown(removeItem as HTMLElement, { key: "ArrowDown" });
    expect(document.activeElement).toBe(startItem);
    fireEvent.keyDown(startItem as HTMLElement, { key: "ArrowUp" });
    expect(document.activeElement).toBe(removeItem);
    fireEvent.keyDown(removeItem as HTMLElement, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(more);
    fireEvent.click(more);
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("starts a row now from its ⋮ menu, and says so", async () => {
    const { asked } = await opened();
    pick("#8 Issue 8", "Start now");
    expect((await screen.findByRole("status")).textContent).toBe("Started #8.");
    await waitFor(() => expect(order()).toEqual([11, 12]));
    expect(posts(asked)).toEqual(["POST /queue/13/start-now"]);
  });

  it("asks first when the row waits on an issue that has not closed, and starts it only on Start anyway", async () => {
    const confirm = "#7 waits for #5 (PR #6), which hasn't merged. Start anyway?";
    const { asked } = await opened({ ...QUEUE, line: [waiting(11, 6), waiting(12, 7, { words: "Waiting on #5 to merge (PR #6)", confirm })] });
    pick("#7 Issue 7", "Start now");
    const question = screen.getByRole("group", { name: "Start #7 Issue 7 now?" });
    expect(question.textContent).toBe(`${confirm}Start anywayCancel`);
    // It sits right under its row.
    expect(rowOf(12).nextElementSibling).toBe(question);
    expect(posts(asked)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group", { name: /Start #7/ })).toBeNull();
    expect(posts(asked)).toEqual([]);

    pick("#7 Issue 7", "Start now");
    fireEvent.click(screen.getByRole("button", { name: "Start anyway: #7 Issue 7" }));
    // The question goes with the press, and the ⋮'s Start now is off until the console answers: a second press sends nothing.
    expect(screen.queryByRole("group", { name: /Start #7/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More for #6 Issue 6" }));
    expect((screen.getByRole("menuitem", { name: "Start now" }) as HTMLButtonElement).disabled).toBe(true);
    expect((await screen.findByRole("status")).textContent).toBe("Started #7.");
    expect(posts(asked)).toEqual(["POST /queue/12/start-now again=1"]);
  });

  it("asks the server's question when the row came to wait on an issue after the page was drawn", async () => {
    const question = "#6 waits for #5, which is still open. Start anyway?";
    await opened(QUEUE, "/queue", { status: 409, problem: question, confirm: true });
    pick("#6 Issue 6", "Start now");
    expect((await screen.findByRole("group", { name: "Start #6 Issue 6 now?" })).textContent).toBe(`${question}Start anywayCancel`);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says why when Start now is refused", async () => {
    await opened(QUEUE, "/queue", { status: 409, problem: "That start is no longer waiting in line." });
    pick("#6 Issue 6", "Start now");
    expect((await screen.findByRole("alert")).textContent).toBe("Not started. That start is no longer waiting in line.");
  });

  it("puts Build it and See plan on a build waiting for its yes, and Build it answers its card once", async () => {
    const yes = waiting(12, 7, { kind: "Build", words: "Needs your yes", href: "/inbox#card-4", mayStartNow: false, mayBuild: true });
    const { asked } = await opened({ ...QUEUE, line: [waiting(11, 6), yes] });
    expect(screen.getByRole("link", { name: "See plan" }).getAttribute("href")).toBe("/inbox#card-4");
    // The one visible button a row keeps; the other rows have none.
    expect(screen.getAllByRole("button", { name: /^Build it/ }).map((button) => button.getAttribute("aria-label"))).toEqual(["Build it: #7 Issue 7"]);
    // Its ⋮ has no Start now: the yes comes first.
    fireEvent.click(screen.getByRole("button", { name: "More for #7 Issue 7" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Remove"]);
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Remove" }), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Build it: #7 Issue 7" }));
    fireEvent.click(screen.getByRole("button", { name: "Build it: #7 Issue 7" }));
    expect((await screen.findByRole("status")).textContent).toBe("Build queued, place 1.");
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Build it/ })).toBeNull());
    expect(posts(asked)).toEqual(["POST /queue/12/build"]);
  });

  it("says why when Build it is refused", async () => {
    const yes = waiting(12, 7, { kind: "Build", words: "Needs your yes", href: "/inbox#card-4", mayStartNow: false, mayBuild: true });
    await opened({ ...QUEUE, line: [yes] }, "/queue", { status: 409, problem: "A newer plan was posted on #7, so nothing was started. Its card is the one to answer." });
    fireEvent.click(screen.getByRole("button", { name: "Build it: #7 Issue 7" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Not built. A newer plan was posted on #7, so nothing was started. Its card is the one to answer.");
  });

  it("moves a row one place with the arrow keys on its grip, and sends nothing at either end", async () => {
    const { asked } = await opened();
    const grip = (id: number) => rowOf(id).querySelector(".grip") as HTMLElement;
    fireEvent.keyDown(grip(11), { key: "ArrowUp" });
    fireEvent.keyDown(grip(13), { key: "ArrowDown" });
    fireEvent.keyDown(grip(11), { key: "ArrowDown" });
    await waitFor(() => expect(order()).toEqual([12, 11, 13]));
    fireEvent.keyDown(grip(11), { key: "ArrowDown" });
    await waitFor(() => expect(order()).toEqual([12, 13, 11]));
    fireEvent.keyDown(grip(11), { key: "ArrowUp" });
    await waitFor(() => expect(order()).toEqual([12, 11, 13]));
    expect(posts(asked)).toEqual(["POST /queue/11/move to=before&before=13", "POST /queue/11/move to=end", "POST /queue/11/move to=before&before=13"]);
  });

  it("keeps the keyboard on the row it moved: its grip has the focus after an arrow press", async () => {
    await opened();
    const grip = (id: number) => rowOf(id).querySelector(".grip") as HTMLElement;
    grip(11).focus();
    fireEvent.keyDown(grip(11), { key: "ArrowDown" });
    await waitFor(() => expect(order()).toEqual([12, 11, 13]));
    // A browser drops the focus of an element that is moved; a spec's DOM does not, so the focus is taken away here as a browser would.
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(grip(11), { key: "ArrowDown" });
    await waitFor(() => expect(order()).toEqual([12, 13, 11]));
    await waitFor(() => expect(document.activeElement).toBe(grip(11)));
  });

  it("does not let a read that was already on its way put the old line back over a move", async () => {
    const { client } = await opened();
    let cancelled = 0;
    const cancel = client.cancelQueries.bind(client);
    client.cancelQueries = (...args: Parameters<typeof cancel>) => {
      cancelled += 1;
      return cancel(...args);
    };
    fireEvent.keyDown(rowOf(13).querySelector(".grip") as HTMLElement, { key: "ArrowUp" });
    await waitFor(() => expect(order()).toEqual([11, 13, 12]));
    expect(cancelled).toBe(1);
  });

  it("moves a dragged row above the row it is dropped on, or under it from that row's lower half", async () => {
    const { asked } = await opened();
    // jsdom lays nothing out: every row's box is at 0 with no height, so a pointer at 0 is its upper half and one below is its lower.
    fireEvent.dragStart(rowOf(13), { dataTransfer });
    dragOver(rowOf(11), 0);
    expect(rowOf(11).className).toContain("above");
    expect(rowOf(13).className).toContain("lift");
    fireEvent.drop(rowOf(11));
    await waitFor(() => expect(order()).toEqual([13, 11, 12]));

    fireEvent.dragStart(rowOf(13), { dataTransfer });
    dragOver(rowOf(11), 4);
    expect(rowOf(11).className).toContain("under");
    fireEvent.drop(rowOf(11));
    await waitFor(() => expect(order()).toEqual([11, 13, 12]));

    // Under the last row is the end of the line.
    fireEvent.dragStart(rowOf(11), { dataTransfer });
    dragOver(rowOf(12), 4);
    fireEvent.drop(rowOf(12));
    await waitFor(() => expect(order()).toEqual([13, 12, 11]));
    expect(posts(asked)).toEqual(["POST /queue/13/move to=before&before=11", "POST /queue/13/move to=before&before=12", "POST /queue/11/move to=end"]);

    // Dropped where it already is, or on itself: nothing is sent.
    fireEvent.dragStart(rowOf(13), { dataTransfer });
    dragOver(rowOf(12), 0);
    fireEvent.drop(rowOf(12));
    fireEvent.dragStart(rowOf(13), { dataTransfer });
    dragOver(rowOf(13), 4);
    fireEvent.drop(rowOf(13));
    fireEvent.dragEnd(rowOf(13));
    expect(rowOf(13).className).not.toContain("lift");
    expect(posts(asked)).toHaveLength(3);
  });

  it("puts the line back and says why when a move is refused", async () => {
    await opened(QUEUE, "/queue", { status: 403, problem: "Only the owner reorders the line." });
    fireEvent.keyDown(rowOf(13).querySelector(".grip") as HTMLElement, { key: "ArrowUp" });
    expect((await screen.findByRole("alert")).textContent).toBe("Not moved. Only the owner reorders the line.");
    expect(order()).toEqual([11, 12, 13]);
  });

  it("removes a row from its ⋮ menu", async () => {
    const { asked } = await opened();
    pick("#7 Issue 7", "Remove");
    await waitFor(() => expect(order()).toEqual([11, 13]));
    expect(posts(asked)).toEqual(["POST /queue/12/cancel"]);
  });

  it("keeps a row whose removal the console refuses, and says why", async () => {
    await opened(QUEUE, "/queue", { status: 409, problem: "That start is no longer waiting in line." });
    pick("#7 Issue 7", "Remove");
    expect((await screen.findByRole("alert")).textContent).toBe("Not removed. That start is no longer waiting in line.");
    expect(order()).toEqual([11, 12, 13]);
  });

  it("shows anyone but the owner the line with no grip and no Start now, and a ⋮ with Remove only on their own rows", async () => {
    await opened({ ...QUEUE, owner: false, line: [waiting(11, 6, { mayMove: false, mayRemove: false, mayStartNow: false }), waiting(12, 7, { mayMove: false, mayStartNow: false })] });
    expect(document.querySelectorAll(".grip")).toHaveLength(0);
    // A row with nothing to do to it has no ⋮ at all.
    expect(screen.getAllByRole("button", { name: /^More for/ }).map((button) => button.getAttribute("aria-label"))).toEqual(["More for #7 Issue 7"]);
    fireEvent.click(screen.getByRole("button", { name: "More for #7 Issue 7" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Remove"]);
    expect(rowOf(11).getAttribute("draggable")).toBe("false");
    // A drag that starts anyway moves nothing.
    fireEvent.dragStart(rowOf(11), { dataTransfer });
    expect(rowOf(11).className).not.toContain("lift");
  });

  it("marks the row or the tile a start landed on", async () => {
    await opened(QUEUE, "/queue?row=12");
    expect(rowOf(12).className).toContain("hit");
    expect(rowOf(11).className).not.toContain("hit");
    expect(document.querySelectorAll(".tile.hit")).toHaveLength(0);
  });

  it("marks the tile when the start went at once", async () => {
    await opened(QUEUE, "/queue?row=8");
    expect([...document.querySelectorAll(".tile.hit")].map((tile) => tile.getAttribute("data-row"))).toEqual(["8"]);
  });

  it("draws no Waiting section while nothing waits", async () => {
    await opened({ ...QUEUE, line: [] });
    expect(screen.queryByRole("region", { name: "Waiting" })).toBeNull();
    expect(screen.getByRole("region", { name: "Running" })).toBeTruthy();
  });

  it("reads the line again when a plan or an agent changes, with no reload", async () => {
    const { asked, stream, reads } = await opened();
    reads["/queue.json"] = { ...QUEUE, line: [waiting(13, 8)] };
    act(() => stream.send("changed", { facts: ["plans"] }));
    await waitFor(() => expect(order()).toEqual([13]));
    expect(asked.filter((one) => one === "/queue.json")).toHaveLength(2);
    // What the Queue does not show changes nothing here.
    act(() => stream.send("changed", { facts: ["playbook"] }));
    expect(asked.filter((one) => one === "/queue.json")).toHaveLength(2);
  });

  it("draws a stuck tile's reason and Release, and Release on no tile that is working", async () => {
    const stuck: QueueData["running"][number] = {
      start: 3,
      row: 9,
      kind: "Build",
      issue: 3984,
      title: "Stuck build",
      issueHref: "/issues/3984",
      account: "Burner",
      words: "Not picked up",
      symbol: "bad",
      reason: "Burner has not picked up a start since December 7 at 3:10 PM.",
      actions: ["release"],
      lastSeenAt: null,
      agentHref: null,
      holdsSlot: true,
    };
    await opened({ ...QUEUE, running: [...QUEUE.running, stuck] });
    const tiles = [...document.querySelectorAll(".tile")];
    expect(tiles[2]?.textContent).toBe("#3984 Stuck buildBuild · BurnerNot picked upBurner has not picked up a start since December 7 at 3:10 PM.Release");
    expect(screen.getAllByRole("button", { name: /^Release/ }).map((button) => button.getAttribute("aria-label"))).toEqual(["Release the slot of Build on #3984 Stuck build"]);
  });

  it("releases a stuck tile: posts, says what was kept, and draws the slot free", async () => {
    const stuck = { ...QUEUE.running[1]!, start: 3, row: 9, words: "Did not check in", symbol: "bad" as const, reason: "Sent at Dec 7, 15:00. No session of it has reached the console.", actions: ["release" as const] };
    const { asked } = await opened({ ...QUEUE, running: [QUEUE.running[0]!, stuck] });
    // A second press while the first is on its way sends nothing.
    fireEvent.click(screen.getByRole("button", { name: /^Release/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Release/ }));
    expect((await screen.findByRole("status")).textContent).toBe("Released start 3. Kept branch claude/x and PR #7319. Its slot is free; if its session calls again, it carries on.");
    await waitFor(() => expect(document.querySelectorAll(".tile.free")).toHaveLength(4));
    expect(posts(asked)).toEqual(["POST /queue/start/3/release"]);
    // The next change says its own outcome: the release's notice goes.
    pick("#7 Issue 7", "Remove");
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("says why when a release is refused", async () => {
    const stuck = { ...QUEUE.running[1]!, start: 3, actions: ["release" as const] };
    await opened({ ...QUEUE, running: [stuck] }, "/queue", { status: 409, problem: "Only a stuck start is released: this one is not stuck." });
    fireEvent.click(screen.getByRole("button", { name: /^Release/ }));
    expect((await screen.findByRole("alert")).textContent).toBe("Not released. Only a stuck start is released: this one is not stuck.");
  });

  it("says so when the console does not answer", async () => {
    answer({ "/shell.json": SHELL });
    liveStream();
    drawApp("/queue");
    expect((await screen.findByRole("alert")).textContent).toBe("The console did not answer. Open the page again.");
    expect(screen.queryByRole("region", { name: "Running" })).toBeNull();
  });
});
