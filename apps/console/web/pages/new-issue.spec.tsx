import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ItemData, NewIssueData, ShellData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: false, agents: [], moreAgents: 0 };

const FORM: NewIssueData = {
  can: true,
  why: "",
  asker: "Paul",
  where: [
    { value: "triage", word: "Triage" },
    { value: "backlog", word: "Backlog" },
  ],
  priorities: [
    { value: "", word: "No priority" },
    { value: "P2", word: "High" },
  ],
  epics: [
    { value: "", word: "No epic" },
    { value: "10", word: "The console" },
  ],
  areas: [
    { value: "", word: "No area" },
    { value: "area:console", word: "console" },
  ],
  kinds: [
    { value: "", word: "No kind" },
    { value: "bug", word: "Bug" },
  ],
  titleMost: 256,
  textMost: 65_536,
  home: "/roadmap?tab=issues",
};

/** The issue it gives way to once filed. */
const FILED: ItemData = {
  number: 77,
  pull: false,
  title: "Sign-in breaks",
  kind: "Issue",
  href: "/issues/77",
  githubHref: "https://github.com/frapplive/Frapp/issues/77",
  home: "/roadmap?tab=issues",
  byline: { author: "frapp-console", words: "opened this for Paul, just now" },
  now: null,
  pulls: null,
  children: null,
  description: { title: "Description", html: "<p>It breaks.</p>", empty: "Nothing was written." },
  notes: [],
  comments: 0,
  state: [],
  merge: null,
  agents: null,
  linked: { title: "Pull requests", count: null, rows: [], empty: "None yet." },
  details: [],
  priority: null,
  ending: { close: true, reopen: false },
  write: { can: true, why: "" },
  textMost: 65_536,
};

type Write = (path: string, form: URLSearchParams) => { status: number; body: unknown } | undefined;

async function opened(form: NewIssueData = FORM, write?: Write) {
  const asked = answer({ "/shell.json": SHELL, "/issues/new.json": form, "/issues/related.json?title=Sign-in+breaks": { results: [{ number: 12, title: "Sign-in page", href: "/issues/12" }] }, "/issues/77.json": FILED }, 200, write);
  liveStream();
  const drawn = drawApp("/issues/new");
  await screen.findByRole("heading", { level: 1, name: "New issue" });
  return { asked, ...drawn };
}

const posts = (asked: readonly string[]) => asked.filter((one) => one.startsWith("POST ")).map((one) => one.replace(/&?csrf=.*$/, "").trim());

describe("New issue in React (#7400)", () => {
  it("files what was typed with where it goes, shows what looks related, and gives way to the issue it made", async () => {
    const { asked, router } = await opened(FORM, (path) => (path === "/issues/new" ? { status: 201, body: { href: "/issues/77", notice: "Filed #77" } } : undefined));
    fireEvent.change(await screen.findByRole("textbox", { name: "Title" }), { target: { value: "Sign-in breaks" } });
    expect((await screen.findByRole("link", { name: /Sign-in page/ })).getAttribute("href")).toBe("/issues/12");
    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), { target: { value: "It breaks." } });
    fireEvent.change(screen.getByRole("combobox", { name: "Where it goes" }), { target: { value: "backlog" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Priority" }), { target: { value: "P2" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Epic" }), { target: { value: "10" } });
    expect(screen.getByText("Paul")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create issue" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/issues/77"));
    expect(await screen.findByText("Filed #77")).toBeTruthy();
    expect(posts(asked)).toEqual(["POST /issues/new title=Sign-in+breaks&text=It+breaks.&where=backlog&priority=P2&epic=10&area=&kind="]);
  });

  it("keeps everything typed and says why when the console refuses it", async () => {
    await opened(FORM, () => ({ status: 422, body: { problem: "A title is needed." } }));
    const title = (await screen.findByRole("textbox", { name: "Title" })) as HTMLInputElement;
    fireEvent.change(title, { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Create issue" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Not filed. A title is needed.");
    expect(title.value).toBe("x");
  });

  it("says why nothing can be filed, with no form, and leads to All issues", async () => {
    await opened({ ...FORM, can: false, why: "The console is not connected to GitHub" });
    expect((await screen.findByText(/no issue can be filed/)).textContent).toBe("The console is not connected to GitHub, so no issue can be filed from here now. Open All issues");
    expect(screen.queryByRole("button", { name: "Create issue" })).toBeNull();
    expect(screen.getByRole("link", { name: "Open All issues" }).getAttribute("href")).toBe("/roadmap?tab=issues");
  });

  it("goes Back to All issues from Cancel when it was opened from outside", async () => {
    const { router } = await opened();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe("/roadmap?tab=issues"));
  });
});
