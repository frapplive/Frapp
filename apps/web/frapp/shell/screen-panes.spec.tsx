import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useContext, useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { goBack, goForward, inShell, shown, spotOf } from "@/tests/in-shell";
import {
  Link,
  useOpen,
  usePathname,
  useRouter,
  useSearchParams,
} from "@repo/ui/web/page-move";
import { Popover } from "@repo/ui/web/popover";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import {
  PanesCoveredContext,
  usePaneFrame,
  useOwnPane,
} from "../ui/pane-frame";
import { SidePaneFrame } from "../chat/side-pane-frame";
import { closeBox, type PersonBox } from "./box";
import { useListSteps } from "./list-steps";
import { isLevel, recordAt } from "./opens-as";
import { landsAs } from "./screen";
import { moveTo, nameOf } from "./screen-history";
import { useScreen } from "./screen-panes";
import {
  finishRecord,
  useAddress,
  useCameBack,
  useNamesOpener,
  useOpenId,
  useShowsResult,
} from "./use-address";

vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("./box-views", () => {
  const drawn = (words: (box: never) => string) => ({
    warm: () => Promise.resolve(),
    Draw: ({ box }: { box: object | null }) => {
      const router = useRouter();
      return box ? (
        <div role="dialog" aria-label={words(box as never)}>
          <button onClick={closeBox}>Done</button>
          <button onClick={() => router.push("/events?task=t1")}>
            Box to task
          </button>
        </div>
      ) : null;
    },
  });
  const BOXES = {
    person: drawn(
      ({ userId, anchor }: PersonBox) =>
        `Card ${userId} on ${anchor?.element.textContent ?? "nothing"}`,
    ),
    invite: drawn(() => "Invite"),
    "log-hours": drawn(() => "Log hours"),
  };
  return { BOXES, boxCode: () => BOXES.invite.warm, ALL_BOXES: [] };
});

const EVENT = "/events?event=e1";
const TASK = "/events?task=t1";
const MINUTES = "/meetings/m1";

/** Each opens a pane, and says where it stands. */
function Page({
  name,
  links,
  threadOpen = false,
}: {
  name: string;
  links: readonly string[];
  /** It comes with its thread open, as an address may name one. */
  threadOpen?: boolean;
}) {
  const { finish, placeBy, push, instead } = useAddress();
  const open = useOpen();
  const frame = usePaneFrame();
  const [kept, setThread] = useState<string | null>(threadOpen ? "one" : null);
  // As a conversation leaves its Members behind at the side.
  const thread = frame?.aside ? null : kept;
  const place = useOwnPane(thread);
  return (
    <>
      <Pane hidden={thread !== null && place === "over"}>
        <PaneHeader title={name} search={{ value: "", onChange: () => {} }} />
        <PaneBody>
          <p>{`${name} body`}</p>
          <p data-testid={`${name} spot`}>
            {frame?.taken ? "taken" : frame?.spot}
          </p>
          <p data-testid={`${name} covered`}>
            {String(useContext(PanesCoveredContext))}
          </p>
          <p data-testid={`${name} lit`}>{useOpenId("event", "task")}</p>
          <p data-testid={`${name} came back`}>{String(useCameBack())}</p>
          <input aria-label={`${name} field`} />
          {links.map((href) => (
            <Link key={href} href={href}>
              {`${name} to ${href}`}
            </Link>
          ))}
          <button
            onClick={() => open(EVENT, "open-in-calendar")}
          >{`${name} in Calendar`}</button>
          <button onClick={() => finish()}>{`${name} done`}</button>
          <button onClick={() => placeBy("take-notes")}>
            {`${name} writes`}
          </button>
          <button
            onClick={() => push({ part: "tasks" })}
          >{`${name} part`}</button>
          <button
            onClick={() => push({ part: "tasks", item: "i1" })}
          >{`${name} item`}</button>
          <button
            onClick={() => instead({ part: "notes" }, ["part", "item"])}
          >{`${name} notes`}</button>
          <p data-testid={`${name} found`}>{String(useShowsResult())}</p>
          <button
            onClick={() => open("/chat?channel=c2", "result")}
          >{`${name} result`}</button>
          <button onClick={() => setThread("one")}>{`${name} thread`}</button>
        </PaneBody>
      </Pane>
      {thread ? (
        <Pane
          width={place === "over" ? undefined : "side"}
          hidden={place === "hidden"}
        >
          <PaneHeader
            title="Thread"
            onClose={place === "over" ? undefined : () => setThread(null)}
            back={
              place === "over"
                ? { to: name, onBack: () => setThread(null) }
                : undefined
            }
          />
        </Pane>
      ) : null}
    </>
  );
}

const ALL = [
  EVENT,
  "/events?event=e2",
  TASK,
  MINUTES,
  `${MINUTES}/notes`,
  `${MINUTES}/transcript`,
  "/documents",
  "/settings",
  "/chat",
];

function Drawn({ address }: { address: string }) {
  usePathname();
  const record = recordAt(address);
  return (
    <Page
      name={
        record && !isLevel(record.kind)
          ? `${record.kind} ${record.id}`.trim()
          : address.split("?")[0]!
      }
      links={ALL}
    />
  );
}

const open = (
  at: string,
  options: Partial<Parameters<typeof inShell>[0]> = {},
) => inShell({ at, draw: (of) => <Drawn {...of} />, ...options });

const press = (name: string) =>
  userEvent.click(screen.getByText(name, { exact: true }));
const pane = (name: string) =>
  screen.getByText(`${name} body`).closest("section")!;
const outs = (name: string) =>
  within(pane(name))
    .queryAllByRole("button", { name: /^(Back to|Close|Expand|Shrink)/ })
    .map((button) => button.getAttribute("aria-label"));
const where = (name: string) =>
  screen.queryByText(`${name} body`)
    ? (spotOf(screen.getByText(`${name} body`)) ?? "hidden")
    : "gone";
/** What goes Back lands a little later. */
const settled = () => act(() => new Promise((done) => setTimeout(done, 20)));
const leave = async (name: string, by: RegExp) => {
  await userEvent.click(within(pane(name)).getByRole("button", { name: by }));
  await settled();
};

describe("what opens where", () => {
  it("opens what is checked at the side, over whatever page it was pressed on", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    expect(where("/documents")).toBe("middle");
    expect(where("event e1")).toBe("side");
    expect(window.location.search).toBe("?event=e1");
    expect(screen.getByTestId("/documents lit")).toHaveTextContent("e1");
    expect(screen.getByTestId("/documents spot")).toHaveTextContent("taken");
  });

  it("opens what is read in the middle, with the page moved to the side", async () => {
    open("/documents");
    await press(`/documents to ${MINUTES}`);
    expect(where("minutes m1")).toBe("middle");
    expect(where("/documents")).toBe("side");
  });

  it("names the tab for what was opened last", async () => {
    document.title = "Chat · Frapp";
    open("/chat");
    const opens = async (link: string, title: string) => {
      await press(link);
      await waitFor(() => expect(document.title).toBe(`${title} · Frapp`));
    };
    await opens(`/chat to ${MINUTES}`, "Minutes");
    await opens(`minutes m1 to ${EVENT}`, "Event");
    await opens(`event e1 to ${MINUTES}/transcript`, "Transcript");
    await opens(`transcript m1 to ${MINUTES}/notes`, "Your notes");
    await opens("minutes m1 to /documents", "Resources");
  });

  it("keeps the tab's name when the route's own title is written after it", async () => {
    document.title = "Calendar · Frapp";
    open("/events?minutes=m1");
    await waitFor(() => expect(document.title).toBe("Minutes · Frapp"));
    document.title = "Calendar · Frapp";
    await waitFor(() => expect(document.title).toBe("Minutes · Frapp"));
  });

  it("shows a place whole, with no way out of it", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await press("event e1 to /chat");
    expect(shown()).toEqual({ address: "/chat", size: "middle", over: null });
    expect(where("/documents")).toBe("gone");
    expect(outs("/chat")).toEqual([]);
  });

  it("tells its pages when nobody sees them: under Settings, or under Frapp Intelligence", async () => {
    const covered = (name: string) =>
      screen.getByTestId(`${name} covered`).textContent;
    const page = open("/documents");
    await press(`/documents to ${EVENT}`);
    expect(covered("/documents")).toBe("false");
    await press("/documents to /settings");
    expect(covered("/documents")).toBe("true");
    expect(covered("event e1")).toBe("true");
    expect(covered("settings")).toBe("false");
    await press("settings done");
    await settled();
    expect(covered("/documents")).toBe("false");
    page.unmount();

    open("/documents", { panel: "beside" });
    expect(covered("/documents")).toBe("false");
    cleanup();
    open("/documents", { form: "narrow", panel: "over" });
    expect(covered("/documents")).toBe("true");
  });

  it("opens Settings in a window over both", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await press("/documents to /settings");
    expect(where("/documents")).toBe("middle");
    expect(where("event e1")).toBe("side");
    expect(screen.getByText("settings body")).toBeInTheDocument();
    await press("settings done");
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(window.location.search).toBe("?event=e1");
  });

  it("opens a place from Settings with an arrow, and Escape, back to it", async () => {
    open("/documents");
    await press("/documents to /settings");
    await press("settings to /chat");
    expect(where("/chat")).toBe("middle");
    expect(where("/documents")).toBe("gone");
    await leave("/chat", /^Back to/);
    expect(screen.getByText("settings body")).toBeInTheDocument();
    expect(where("/documents")).toBe("middle");
    await press("settings to /chat");
    await userEvent.keyboard("{Escape}");
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(screen.getByText("settings body")).toBeInTheDocument();
  });

  it("keeps two at most: a third takes the place of the page", async () => {
    open("/documents");
    await press(`/documents to ${MINUTES}`);
    await press(`minutes m1 to ${TASK}`);
    expect(where("minutes m1")).toBe("middle");
    expect(where("task t1")).toBe("side");
    expect(where("/documents")).toBe("gone");
    await leave("task t1", /^Close/);
    expect(where("minutes m1")).toBe("middle");
    expect(where("/documents")).toBe("side");
  });

  it("opens another item of the page in the place of the first", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await press(`/documents to ${TASK}`);
    expect(where("event e1")).toBe("gone");
    expect(where("task t1")).toBe("side");
    await goBack();
    expect(window.location.pathname).toBe("/documents");
  });

  it("goes back to the page at the side from anything opened in the middle beside it", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await press("event e1 part");
    await leave("event e1", /^Expand/);
    await press("/documents to /events?event=e2");
    await settled();
    expect(where("event e2")).toBe("middle");
    expect(outs("event e2")[0]).toBe("Back to /documents");
    await goBack();
    expect(shown()).toMatchObject({ address: "/documents", over: null });
    await goForward();
    expect(where("event e2")).toBe("middle");
  });

  it("goes back to both pages from what took the middle from them", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await press(`/documents to ${MINUTES}`);
    expect(outs("minutes m1")[0]).toBe("Back to /documents");
    await leave("minutes m1", /^Back to/);
    expect(where("/documents")).toBe("middle");
    expect(where("event e1")).toBe("side");
  });

  it("opens the next event in the same pane, with an arrow to the first", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await press("event e1 to /events?event=e2");
    expect(where("/documents")).toBe("middle");
    expect(where("event e2")).toBe("side");
    await leave("event e2", /^Back to event e1/);
    expect(where("event e1")).toBe("side");
  });

  it("opens where the press it says it is puts it", async () => {
    open("/documents");
    await press("/documents in Calendar");
    expect(where("event e1")).toBe("middle");
    expect(where("/documents")).toBe("side");
  });
});

describe("the ways out", () => {
  it("names the arrow for the page it goes back to, and closes only the side", async () => {
    open("/documents");
    await press(`/documents to ${MINUTES}`);
    expect(outs("minutes m1")).toEqual([
      "Back to /documents",
      "Expand minutes m1",
    ]);
    expect(outs("/documents")).toEqual([
      "Expand /documents",
      "Close /documents",
    ]);
    await leave("minutes m1", /^Back to/);
    expect(shown()).toEqual({
      address: "/documents",
      size: "middle",
      over: null,
      title: "/documents",
    });
  });

  it("goes back where Back does, so Forward opens it again", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    const opened = window.history.length;
    await leave("event e1", /^Close/);
    expect(window.location.pathname).toBe("/documents");
    expect(window.history.length).toBe(opened);
    await goForward();
    expect(where("event e1")).toBe("side");
    expect(where("/documents")).toBe("middle");
  });

  it("leaves with Escape, after the one that leaves a field typed in", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await userEvent.type(screen.getByLabelText("event e1 field"), "Hi");
    await userEvent.keyboard("{Escape}");
    await settled();
    expect(where("event e1")).toBe("side");
    await userEvent.keyboard("{Escape}");
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(where("event e1")).toBe("gone");
  });

  it("leaves one thing however fast it is pressed again", async () => {
    open("/documents");
    await press("/documents to /chat");
    await press(`/chat to ${EVENT}`);
    const close = within(pane("event e1")).getByRole("button", {
      name: "Close event e1",
    });
    const went = vi.spyOn(window.history, "go");
    // Each before the browser has gone back. jsdom keeps only one of them,
    // where a browser goes as far as they add up to.
    act(() => {
      close.click();
      close.click();
    });
    expect(went).toHaveBeenCalledTimes(1);
    went.mockRestore();
    await settled();
    expect(where("event e1")).toBe("gone");
    expect(where("/chat")).toBe("middle");
  });

  it("closes the page at the side and leaves the record alone, its arrow still back", async () => {
    open("/documents");
    await press(`/documents to ${MINUTES}`);
    await leave("/documents", /^Close/);
    expect(where("minutes m1")).toBe("middle");
    expect(where("/documents")).toBe("hidden");
    await leave("minutes m1", /^Back to/);
    expect(where("/documents")).toBe("middle");
  });

  it("opens a link from outside in its own place, with that place's name to go back to", async () => {
    open(MINUTES);
    expect(where("minutes m1")).toBe("middle");
    expect(where("/documents")).toBe("hidden");
    await leave("minutes m1", /^Back to/);
    expect(window.location.pathname).toBe("/documents");
  });

  it("names an arrow for a page that isn't on screen yet as that page does", () => {
    open("/chat");
    for (const [address, name] of [
      ["/documents?type=minutes", "Meetings"],
      ["/documents?view=backwork", "Backwork"],
      ["/events?view=tasks", "Tasks"],
      ["/events", "Calendar"],
    ] as const)
      expect(nameOf(landsAs(address))).toBe(name);
  });

  it("goes back from a page under its place's own to where it was pressed", async () => {
    const TASKS = "/events?view=tasks";
    open("/documents", {
      draw: ({ address }) => <Page name={address} links={[TASKS]} />,
    });
    for (const way of ["arrow", "Escape", "Back"]) {
      await press(`/documents to ${TASKS}`);
      expect(outs(TASKS)).toEqual(["Back to /documents"]);
      if (way === "arrow") await leave(TASKS, /^Back to/);
      else if (way === "Escape") {
        act(() => (document.activeElement as HTMLElement).blur());
        await userEvent.keyboard("{Escape}");
        await settled();
      } else await goBack();
      expect(shown().address, way).toBe("/documents");
    }
  });
});

describe("a part of the page at the side", () => {
  const EDITOR = "/events?minutes=m1";
  const PEOPLE = `${EVENT}&tab=people`;

  /** An event, and who was there drawn in its place with an arrow back to it. */
  function Event() {
    const { closeTo } = useAddress();
    return useSearchParams().has("tab") ? (
      <Pane>
        <PaneHeader
          title="People"
          titleHidden
          back={{ to: "event e1", onBack: () => closeTo(EVENT) }}
        />
        <p>People body</p>
      </Pane>
    ) : (
      <Page name="event e1" links={[EDITOR]} />
    );
  }

  const openPeople = async (options = {}) => {
    open("/documents", {
      ...options,
      draw: ({ address }) =>
        address === EVENT ? (
          <Event />
        ) : address === EDITOR ? (
          <Page name="editor" links={[PEOPLE]} />
        ) : (
          <Drawn address={address} />
        ),
    });
    await press(`/documents to ${EVENT}`);
    await press(`event e1 to ${EDITOR}`);
    await userEvent.type(screen.getByLabelText("editor field"), "Hi");
    await press(`editor to ${PEOPLE}`);
  };
  const both = () => {
    expect(where("editor")).toBe("middle");
    expect(where("event e1")).toBe("side");
  };

  it("leaves the page in the middle its way back, by that page's name", async () => {
    await openPeople();
    expect(where("People")).toBe("side");
    expect(where("editor")).toBe("middle");
    expect(outs("editor")[0]).toBe("Back to event e1");
    await leave("editor", /^Back to/);
    expect(where("event e1")).toBe("side");
    expect(where("/documents")).toBe("middle");
  });

  it("goes back to the two by its arrow, by Escape and by Back alike", async () => {
    await openPeople();
    await leave("People", /^Back to event e1/);
    both();
    await press(`editor to ${PEOPLE}`);
    act(() => (document.activeElement as HTMLElement).blur());
    await userEvent.keyboard("{Escape}");
    await settled();
    both();
    await press(`editor to ${PEOPLE}`);
    await goBack();
    both();
  });

  it.each([{ form: "narrow" }, { form: "rail" }, { panel: "beside" }] as const)(
    "opens over the page being written in, which every way back goes to (%o)",
    async (options) => {
      await openPeople(options);
      const ways = [
        () => leave("People", /^Back to event e1/),
        () => userEvent.keyboard("{Escape}"),
        goBack,
      ];
      for (const [at, back] of ways.entries()) {
        if (at > 0) await press(`editor to ${PEOPLE}`);
        expect(where("People")).toBe("middle");
        expect(where("editor")).toBe("hidden");
        act(() => (document.activeElement as HTMLElement).blur());
        await back();
        await settled();
        expect(where("editor")).toBe("middle");
        expect(screen.getByLabelText("editor field")).toHaveValue("Hi");
      }
      await leave("editor", /^Back to event e1/);
      expect(where("event e1")).toBe("middle");
    },
  );
});

describe("a part of a page that wasn't open", () => {
  const EDITOR = "/events?minutes=m1";
  const PEOPLE = `${EVENT}&tab=people`;
  const TASKS_PART = `${MINUTES}?part=tasks`;

  /** A part of the record at `of`, whose arrow is its own, up to that. */
  function Part({ name, of }: { name: string; of: string }) {
    const { closeTo } = useAddress();
    return (
      <Pane>
        <PaneHeader
          title={name}
          titleHidden
          back={{ to: of, onBack: () => closeTo(of) }}
        />
        <p>{`${name} body`}</p>
      </Pane>
    );
  }
  const openAt = (at: string, options = {}) =>
    open(at, {
      ...options,
      draw: ({ address }) => {
        if (address === PEOPLE) return <Part name="People" of={EVENT} />;
        if (address === TASKS_PART) return <Part name="Tasks" of={MINUTES} />;
        return address === EDITOR ? (
          <Page name="editor" links={[PEOPLE]} />
        ) : address === "/documents" ? (
          <Page name="/documents" links={[EDITOR, TASKS_PART]} />
        ) : (
          <Drawn address={address} />
        );
      },
    });
  const ways = (name: string) => [
    () => leave(name, /^Back to/),
    () => userEvent.keyboard("{Escape}"),
    goBack,
  ];

  it.each([
    ["opened from a list", false, {}],
    ["opened by a link", true, {}],
    ["opened from a list, with room for one", false, { form: "narrow" }],
    ["opened by a link, with room for one", true, { form: "narrow" }],
  ] as const)(
    "goes back every way to the minutes it was pressed in, %s",
    async (_, link, options) => {
      openAt(link ? EDITOR : "/documents", options);
      if (!link) await press(`/documents to ${EDITOR}`);
      await userEvent.type(screen.getByLabelText("editor field"), "Hi");
      const editor = shown();
      for (const back of ways("People")) {
        await press(`editor to ${PEOPLE}`);
        act(() => (document.activeElement as HTMLElement).blur());
        await back();
        await settled();
        expect(shown()).toMatchObject({
          address: EDITOR,
          size: editor.size,
          over: { address: editor.over!.address },
        });
        expect(screen.getByLabelText("editor field")).toHaveValue("Hi");
      }
    },
  );

  it("goes back every way to the list a part of the minutes was pressed in", async () => {
    openAt("/documents");
    for (const back of ways("Tasks")) {
      await press(`/documents to ${TASKS_PART}`);
      expect(where("Tasks")).toBe("middle");
      act(() => (document.activeElement as HTMLElement).blur());
      await back();
      await settled();
      expect(shown()).toMatchObject({ address: "/documents", over: null });
    }
  });

  it("goes up to its record from a link to it", async () => {
    openAt(PEOPLE);
    await leave("People", /^Back to/);
    expect(shown()).toMatchObject({
      address: EVENT,
      over: { address: "/events" },
    });
  });
});

describe("a record deleted from somewhere else", () => {
  it("closes under Settings, which stays", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await press("event e1 to /settings");
    await act(async () => finishRecord("task", "e1"));
    expect(where("event e1")).toBe("side");
    await act(async () => finishRecord("event", "e1"));
    expect(where("event e1")).toBe("gone");
    expect(screen.getByText("settings body")).toBeInTheDocument();
  });

  it("goes back to the one it was opened from in the same pane", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await press("event e1 to /events?event=e2");
    await act(async () => finishRecord("event", "e2"));
    await settled();
    expect(where("event e1")).toBe("side");
  });

  it("closes another of several that went at once, and steps back past the rest", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await act(async () => finishRecord("event", "e2", "e3"));
    expect(where("event e1")).toBe("side");
    await press("event e1 to /events?event=e2");
    await act(async () => finishRecord("event", "e3", "e1", "e2"));
    await settled();
    expect(shown()).toMatchObject({ address: "/documents", over: null });
  });

  it("closes its form with it", async () => {
    open("/events");
    await press(`/events to ${EVENT}`);
    await act(async () =>
      moveTo(`${EVENT}&edit=1`, { key: "event:e1", mode: "push" }),
    );
    await act(async () => finishRecord("event", "e1"));
    await settled();
    expect(shown()).toMatchObject({ address: "/events", over: null });
  });
});

describe("opened by the keyboard", () => {
  const TICKET = { name: "Up next" };
  /** The sidebar folds for a page with the whole window, and is drawn afresh. */
  function Sidebar({ go }: { go: (address: string) => void }) {
    const full = useScreen().size === "full";
    return full ? null : (
      <button {...pressAttributes("Up next event")} onClick={() => go(EVENT)}>
        Up next
      </button>
    );
  }
  const openTicket = async (options = {}) => {
    open("/documents", {
      sidebar: (go) => <Sidebar go={go} />,
      ...options,
    });
    screen.getByRole("button", TICKET).focus();
    await userEvent.keyboard("{Enter}");
  };
  const group = (name: string) => screen.getByRole("group", { name });

  it("takes the focus, so the next Tab is in it, and gives it back", async () => {
    await openTicket();
    expect(where("event e1")).toBe("side");
    expect(group("event e1")).toHaveFocus();
    await userEvent.tab();
    expect(pane("event e1")).toContainElement(
      document.activeElement as HTMLElement,
    );
    await userEvent.keyboard("{Escape}");
    await settled();
    expect(screen.getByRole("button", TICKET)).toHaveFocus();
  });

  it("gives it back to what was pressed though that was drawn again since", async () => {
    await openTicket();
    const expand = async () => {
      within(pane("event e1"))
        .getByRole("button", { name: /^Expand/ })
        .focus();
      await userEvent.keyboard("{Enter}");
    };
    await expand();
    await expand();
    expect(shown().size).toBe("full");
    await userEvent.keyboard("{Escape}");
    await settled();
    expect(screen.getByRole("button", TICKET)).toHaveFocus();
  });

  it("gives it back to a button its pane put away while the form was open", async () => {
    const EDIT = `${EVENT}&edit=1`;
    function Ticket() {
      const { push } = useAddress();
      // A pane with a form over it keeps only its name.
      return (
        <Pane>
          <PaneHeader title="Formal" />
          {usePaneFrame()?.aside ? null : (
            <button
              {...pressAttributes("Edit event")}
              onClick={() => push({ edit: "1" })}
            >
              Edit event
            </button>
          )}
        </Pane>
      );
    }
    function Form() {
      const [read, setRead] = useState(false);
      useEffect(() => {
        void Promise.resolve().then(() => setRead(true));
      }, []);
      return (
        <Pane key={String(read)} aria-label="Edit event">
          <PaneHeader title="Edit event" />
          {read ? <input aria-label="Event name" autoFocus /> : null}
        </Pane>
      );
    }
    await openTicket({
      draw: ({ address }: { address: string }) =>
        address === EDIT ? (
          <Form />
        ) : address === EVENT ? (
          <Ticket />
        ) : (
          <Drawn address={address} />
        ),
    });
    const edit = () => screen.getByRole("button", { name: "Edit event" });
    edit().focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByLabelText("Event name")).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Edit event" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await settled();
    expect(edit()).toHaveFocus();
  });

  describe("where something took the page's place", () => {
    const VOTE = "/rush?vote=v1";
    const PROSPECT = "/rush?prospect=p1";
    /** Its part is a level of its pane, its form and the vote another page. */
    function Record() {
      const { push, close } = useAddress();
      const part = useSearchParams().get("part");
      return (
        <Pane>
          <PaneHeader
            title="The record"
            back={
              part
                ? { to: "the record", onBack: () => close(["part"]) }
                : undefined
            }
          />
          {part ? null : (
            <>
              <button onClick={() => push({ part: "tasks" })}>Tasks</button>
              <button onClick={() => push({ edit: "1" })}>Edit</button>
              <Popover trigger={<button>The chapter voted</button>}>
                <Link href={VOTE}>Open vote</Link>
              </Popover>
            </>
          )}
        </Pane>
      );
    }
    /** Drawn a moment after its pane, as a page is whose code is on its way. */
    function Other({ field }: { field: boolean }) {
      const [came, setCame] = useState(false);
      useEffect(() => {
        void Promise.resolve().then(() => setCame(true));
      }, []);
      return came ? (
        <Pane>
          <PaneHeader title="What took its place" />
          {field ? <input aria-label="Its name" autoFocus /> : null}
        </Pane>
      ) : null;
    }
    const draw = ({ address }: { address: string }) =>
      address === VOTE || address.endsWith("&edit=1") ? (
        <Other key={address} field={address !== VOTE} />
      ) : address.includes("=") ? (
        <Record />
      ) : (
        <Drawn address={address} />
      );
    const WAYS = {
      Escape: () => userEvent.keyboard("{Escape}"),
      "the arrow": async () => {
        screen
          .getAllByRole("button", { name: /^Back to/ })
          .at(-1)!
          .focus();
        await userEvent.keyboard("{Enter}");
      },
      Back: goBack,
    };
    const by = async (name: string) => {
      screen.getByText(name).focus();
      await userEvent.keyboard("{Enter}");
      await settled();
    };

    it.each([
      ["a part of it", TASK, ["Tasks"], "Tasks"],
      ["its form", TASK, ["Edit"], "Edit"],
      [
        "a page a panel of it opens",
        PROSPECT,
        ["The chapter voted", "Open vote"],
        "The chapter voted",
      ],
    ])(
      "gives it back to what opened %s, and then to what opened the page",
      async (_what, at, presses, pressed) => {
        for (const leaveIt of Object.values(WAYS)) {
          open("/documents", {
            sidebar: (go) => <button onClick={() => go(at)}>Up next</button>,
            draw,
          });
          await by("Up next");
          for (const name of presses) await by(name);
          expect(shown().address).not.toBe(at);
          await leaveIt();
          await settled();
          expect(screen.getByText(pressed)).toHaveFocus();
          await userEvent.keyboard("{Escape}");
          await settled();
          expect(shown().address).toBe("/documents");
          expect(screen.getByText("Up next")).toHaveFocus();
          cleanup();
        }
      },
    );

    it("leaves it on a row of the sidebar that goes back to a place", async () => {
      open("/documents", {
        sidebar: (go) => (
          <button onClick={() => go("/documents")}>Files</button>
        ),
      });
      await by("/documents to /chat");
      await by("Files");
      expect(where("/documents")).toBe("middle");
      expect(screen.getByText("Files")).toHaveFocus();
    });
  });

  it("leaves it in a field the page opens with", async () => {
    await openTicket({
      draw: ({ address }: { address: string }) =>
        address === EVENT ? (
          <Pane>
            <PaneHeader title="New event" />
            <input aria-label="Event name" autoFocus />
          </Pane>
        ) : (
          <Drawn address={address} />
        ),
    });
    expect(screen.getByLabelText("Event name")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await settled();
    expect(screen.getByRole("button", TICKET)).toHaveFocus();
  });

  it("leaves it on a row walked with the arrow keys while its list is beside", async () => {
    const draw = ({ address }: { address: string }) =>
      address === EVENT ? <Drawn address={address} /> : <Steps />;
    function Steps() {
      const steps = useListSteps(["event"]);
      return (
        <Pane {...steps}>
          <PaneHeader title="Calendar" />
          <Link href={EVENT}>The event</Link>
        </Pane>
      );
    }
    const row = async (form: "wide" | "narrow") => {
      open("/events", { draw, form });
      screen.getByText("The event").focus();
      await userEvent.keyboard("{Enter}");
    };
    await row("wide");
    expect(screen.getByText("The event")).toHaveFocus();
    cleanup();
    // With room for one the list is out of sight.
    await row("narrow");
    expect(group("event e1")).toHaveFocus();
  });

  it("moves no focus for a mouse, for Back or for a place", async () => {
    open("/documents", { sidebar: (go) => <Sidebar go={go} /> });
    await userEvent.click(screen.getByRole("button", TICKET));
    expect(screen.getByRole("button", TICKET)).toHaveFocus();
    await goBack();
    await userEvent.keyboard("{Tab}");
    await goForward();
    expect(group("event e1")).not.toHaveFocus();
    screen.getByText("/documents to /chat").focus();
    await userEvent.keyboard("{Enter}");
    expect(group("/chat")).not.toHaveFocus();
  });
});

describe("expand and swap", () => {
  it("trades the two, takes the window, and gives it back", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await leave("event e1", /^Expand/);
    expect(where("event e1")).toBe("middle");
    expect(where("/documents")).toBe("side");
    await leave("event e1", /^Expand/);
    expect(shown().size).toBe("full");
    expect(where("/documents")).toBe("hidden");
    await leave("event e1", /^Shrink/);
    expect(where("/documents")).toBe("side");
    await leave("/documents", /^Expand/);
    expect(where("/documents")).toBe("middle");
    expect(where("event e1")).toBe("side");
  });

  it("keeps what is typed as the two trade places", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    const field = screen.getByLabelText("event e1 field");
    await userEvent.type(field, "half a line");
    await leave("event e1", /^Expand/);
    expect(screen.getByLabelText("event e1 field")).toBe(field);
    expect(field).toHaveValue("half a line");
  });

  it("gives the middle to a record that is now written in", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await press("event e1 writes");
    expect(where("event e1")).toBe("middle");
  });

  it("keeps its size through its own parts", async () => {
    open("/documents");
    await press(`/documents to ${MINUTES}`);
    await leave("minutes m1", /^Expand/);
    await press("minutes m1 part");
    expect(window.location.search).toBe("?part=tasks");
    expect(shown().size).toBe("full");
  });
});

describe("with room for one", () => {
  for (const options of [
    { form: "narrow" },
    { form: "rail" },
    { panel: "beside" },
  ] as const) {
    it(`shows one at a time, with a named arrow (${JSON.stringify(options)})`, async () => {
      open("/documents", options);
      await press(`/documents to ${EVENT}`);
      expect(where("event e1")).toBe("middle");
      expect(where("/documents")).toBe("hidden");
      expect(outs("event e1")[0]).toBe("Back to /documents");
      expect(outs("event e1").join()).not.toContain("Close");
      await leave("event e1", /^Back to/);
      expect(where("/documents")).toBe("middle");
    });
  }
});

describe("what an arrow is named for", () => {
  const TASKS = "/events?view=tasks";

  it.each([
    [{}, "/documents"],
    [{ form: "narrow" }, "event e1"],
    [{ panel: "beside" }, "event e1"],
  ] as const)(
    "is the page that shows again, pressed in no pane (%o)",
    async (options, name) => {
      open("/documents", {
        sidebar: (go) => <button onClick={() => go(TASKS)}>Tasks</button>,
        ...options,
      });
      await press(`/documents to ${EVENT}`);
      await press("Tasks");
      expect(outs("/events")[0]).toBe(`Back to ${name}`);
      await leave("/events", /^Back to/);
      expect(where(name)).toBe("middle");
    },
  );

  it("is the record a form opened by a link changes, once that is read", async () => {
    function Form({ of }: { of?: string }) {
      useNamesOpener(of);
      return <Page name="form" links={[]} />;
    }
    const edit = (of?: string) => {
      cleanup();
      open(`${TASK}&edit=1`, {
        draw: ({ address }) =>
          address === `${TASK}&edit=1` ? (
            <Form of={of} />
          ) : (
            <Drawn address={address} />
          ),
      });
      return outs("form")[0];
    };
    expect(edit()).toBe("Back to Task");
    expect(edit("Bring the tables")).toBe("Back to Bring the tables");
    await leave("form", /^Back to/);
    expect(where("task t1")).not.toBe("gone");
  });

  it("is the place at the bottom by what it says it is, under two pages a link opened", async () => {
    /** Chat, which says which conversation it is once it is drawn. */
    function Chat() {
      const { replace } = useAddress();
      const channel = useSearchParams().get("channel");
      useEffect(() => {
        if (!channel) replace({ channel: "c1" });
      }, [channel, replace]);
      return channel ? <Page name="# general" links={[]} /> : null;
    }
    open("/suggestions?panel=new", {
      draw: ({ address }) =>
        address.startsWith("/chat") ? (
          <Chat />
        ) : address === "/suggestions" ? (
          <Page name="board" links={[]} />
        ) : (
          <Page name="new" links={[]} />
        ),
    });
    await settled();
    expect(where("new")).toBe("side");
    expect(outs("board")[0]).toBe("Back to # general");
    await leave("board", /^Back to/);
    expect(shown().address).toBe("/chat?channel=c1");
  });

  it("is the page's own pane where that covers it, and the page where it is beside", async () => {
    function Talk() {
      const [pinned, setPinned] = useState(false);
      const place = useOwnPane(pinned ? "pinned" : null);
      return (
        <>
          <Pane hidden={pinned && place === "over"}>
            <PaneHeader title="talk" />
            <p>talk body</p>
            <button onClick={() => setPinned(true)}>talk pins</button>
          </Pane>
          {pinned ? (
            <SidePaneFrame
              place={place}
              heading="talk"
              onClose={() => setPinned(false)}
            >
              <Pane>
                <PaneHeader title="Pinned" />
                <p>Pinned body</p>
              </Pane>
            </SidePaneFrame>
          ) : null}
        </>
      );
    }
    const tasksArrow = async (options: { form?: "narrow" }, pins = true) => {
      cleanup();
      open("/documents", {
        draw: ({ address }) =>
          address === "/documents" ? <Talk /> : <Drawn address={address} />,
        sidebar: (go) => <button onClick={() => go(TASKS)}>Tasks</button>,
        ...options,
      });
      if (pins) await press("talk pins");
      await press("Tasks");
      return outs("/events")[0];
    };
    expect(await tasksArrow({ form: "narrow" })).toBe("Back to Pinned");
    expect(await tasksArrow({ form: "narrow" }, false)).toBe("Back to talk");
    expect(await tasksArrow({})).toBe("Back to talk");
  });
});

describe("a pane of the page's own", () => {
  it("takes the side from the page under it, and gives it back", async () => {
    open("/documents");
    await press(`/documents to ${MINUTES}`);
    await press("minutes m1 thread");
    expect(screen.getByRole("heading", { name: "Thread" })).toBeVisible();
    expect(where("/documents")).toBe("hidden");
    await userEvent.click(
      screen.getByRole("button", { name: /^Close Thread/ }),
    );
    expect(where("/documents")).toBe("side");
  });

  it("gives way to what is opened after it, and takes its place when it is opened after", async () => {
    open("/documents");
    await press("/documents thread");
    await press(`/documents to ${EVENT}`);
    expect(where("event e1")).toBe("side");
    expect(
      screen
        .getByRole("heading", { name: "Thread", hidden: true })
        .closest("section"),
    ).not.toBeVisible();
  });

  it("closes nothing when the page comes back to the middle with it open", async () => {
    open("/documents");
    await press("/documents thread");
    await press(`/documents to ${MINUTES}`);
    await leave("/documents", /^Expand/);
    expect(where("/documents")).toBe("middle");
    expect(where("minutes m1")).toBe("side");
  });

  it("waits under what is at the side when the page comes with it open", async () => {
    inShell({
      at: EVENT,
      draw: ({ address }) => (
        <Page
          name={address === EVENT ? "event" : "calendar"}
          links={[]}
          threadOpen={address !== EVENT}
        />
      ),
    });
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(where("event")).toBe("side");
    await leave("event", /^Close/);
    expect(screen.getByRole("heading", { name: "Thread" })).toBeVisible();
  });

  it("is left alone with Escape where it covers what was opened", async () => {
    open("/documents", { form: "narrow" });
    await press(`/documents to ${EVENT}`);
    await press("event e1 thread");
    await userEvent.keyboard("{Escape}");
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(where("event e1")).toBe("middle");
  });

  it("covers the page with an arrow back where there is room for one", async () => {
    open("/documents", { form: "narrow" });
    await press("/documents thread");
    expect(
      screen.getByRole("button", { name: "Back to /documents" }),
    ).toBeVisible();
  });
});

describe("something of the page's own in the place of others", () => {
  const notes = async (name: string) => {
    await press(`${name} notes`);
    await settled();
  };

  it("is one step over the page, however many were open", async () => {
    open("/documents");
    await press("/documents part");
    await press("/documents item");
    await notes("/documents");
    expect(shown().address).toBe("/documents?part=notes");
    await goBack();
    expect(shown().address).toBe("/documents");
    await goForward();
    expect(shown().address).toBe("/documents?part=notes");
  });

  it("goes back to the page from a link that came with one open", async () => {
    open("/documents?part=tasks");
    await press("/documents item");
    await notes("/documents");
    expect(shown().address).toBe("/documents?part=notes");
  });

  it("takes the side from what is open there", async () => {
    open("/documents");
    await press("/documents part");
    await press(`/documents to ${EVENT}`);
    expect(where("event e1")).toBe("side");
    await notes("/documents");
    expect(where("event e1")).toBe("gone");
    await goBack();
    expect(shown().address).toBe("/documents");
  });
});

describe("a result of a search the page has open", () => {
  it("stands in the middle, and says so to the page through Back and Forward", async () => {
    open("/documents");
    const found = () =>
      screen.getByTestId("/documents found").textContent === "true";
    await press("/documents result");
    expect(where("/documents")).toBe("side");
    expect(found()).toBe(true);
    await goBack();
    expect(found()).toBe(false);
    await goForward();
    expect(found()).toBe(true);
  });
});

describe("what opens over a page", () => {
  const CARD = "/members?member=u1";
  const INVITE = "/members?new=1";
  const LOG_HOURS = "/profile?open=service&new=1";
  const box = () =>
    screen.queryByRole("dialog")?.getAttribute("aria-label") ?? null;

  /** A page with each of the three, and the sidebar with them too. */
  const openAt = (
    at: string,
    options: Partial<Parameters<typeof inShell>[0]> = {},
  ) => {
    const links = [EVENT, CARD, INVITE, LOG_HOURS];
    return inShell({
      at,
      draw: ({ address }) => {
        const record = recordAt(address);
        const name = record ? `${record.kind} ${record.id}` : address;
        return <Page name={name} links={links} />;
      },
      ...options,
    });
  };

  it.each([
    [CARD, `Card u1 on /documents to ${CARD}`],
    [INVITE, "Invite"],
    [LOG_HOURS, "Log hours"],
  ])(
    "opens %s over the page, whose address and Back stay",
    async (to, name) => {
      openAt("/documents");
      const steps = window.history.length;
      await press(`/documents to ${to}`);
      expect(box()).toBe(name);
      expect(shown()).toMatchObject({ address: "/documents", over: null });
      expect(window.history.length).toBe(steps);
      await press("Done");
      expect(box()).toBeNull();
      expect(where("/documents")).toBe("middle");
    },
  );

  it("opens from a record at the side, and sends what it opens from there", async () => {
    openAt("/documents");
    await press(`/documents to ${EVENT}`);
    await press(`event e1 to ${CARD}`);
    expect(box()).toBe(`Card u1 on event e1 to ${CARD}`);
    expect(where("event e1")).toBe("side");
    await press("Box to task");
    expect(where("task t1")).toBe("side");
    // The page it was over changed, so it goes.
    expect(box()).toBeNull();
  });

  it.each(["narrow", "rail"] as const)(
    "opens over the page in a %s window",
    async (form) => {
      openAt("/documents", { form });
      await press(`/documents to ${CARD}`);
      expect(box()).toBe(`Card u1 on /documents to ${CARD}`);
      expect(where("/documents")).toBe("middle");
    },
  );

  it.each([
    [CARD, "/members", "Card u1 on nothing"],
    [INVITE, "/members", "Invite"],
    [LOG_HOURS, "/profile?open=service", "Log hours"],
  ])("lands a link to %s on %s with it open, once", async (at, home, name) => {
    openAt(at);
    expect(box()).toBe(name);
    expect(shown().address).toBe(home);
    await press("Done");
    expect(shown().address).toBe(home);
    expect(box()).toBeNull();
  });

  it("opens a card nothing was pressed for over the Directory", () => {
    function Notice() {
      const router = useRouter();
      useEffect(() => {
        window.addEventListener("focus", () => router.push(CARD), {
          once: true,
        });
      }, [router]);
      return null;
    }
    inShell({
      at: "/documents",
      draw: ({ address }) =>
        address === "/documents" ? <Notice /> : <p>At {address}</p>,
    });
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(shown().address).toBe("/members");
    expect(box()).toBe("Card u1 on nothing");
  });

  it.each([CARD, LOG_HOURS])(
    "keeps %s as the page beside is finished with, until another is opened",
    async (to) => {
      openAt("/documents");
      await press(`/documents to ${EVENT}`);
      await press(`/documents to ${to}`);
      const name = box();
      await press("event e1 done");
      await settled();
      expect(where("event e1")).toBe("gone");
      expect(box()).toBe(name);
      await press("Box to task");
      expect(where("task t1")).toBe("side");
      expect(box()).toBeNull();
    },
  );

  it("closes on Back", async () => {
    openAt("/documents");
    await press(`/documents to ${EVENT}`);
    await press(`event e1 to ${INVITE}`);
    expect(box()).toBe("Invite");
    await goBack();
    expect(box()).toBeNull();
  });

  it("closes on a Back that stays on the page it was over", async () => {
    openAt("/documents");
    await press(`/documents to ${EVENT}`);
    await press("event e1 part");
    await press(`event e1 to ${CARD}`);
    expect(box()).toBe(`Card u1 on event e1 to ${CARD}`);
    await goBack();
    expect(shown().address).toBe(EVENT);
    expect(box()).toBeNull();
  });
});
