import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { goBack, goForward, inShell, shown, spotOf } from "@/tests/in-shell";
import { Link, useOpen, usePathname } from "@repo/ui/web/page-move";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { usePaneFrame, useOwnPane } from "../ui/pane-frame";
import { isLevel, recordAt } from "./opens-as";
import { useAddress, useCameBack, useOpenId } from "./use-address";

vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));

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
  const { finish, takeMiddle, push } = useAddress();
  const open = useOpen();
  const frame = usePaneFrame();
  const [thread, setThread] = useState<string | null>(
    threadOpen ? "one" : null,
  );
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
          <p data-testid={`${name} lit`}>{useOpenId("event", "task")}</p>
          <p data-testid={`${name} came back`}>{String(useCameBack())}</p>
          <input aria-label={`${name} field`} />
          {links.map((href) => (
            <Link key={href} href={href}>
              {`${name} to ${href}`}
            </Link>
          ))}
          <button
            onClick={() => open(EVENT, "middle")}
          >{`${name} middle`}</button>
          <button onClick={() => finish()}>{`${name} done`}</button>
          <button onClick={takeMiddle}>{`${name} writes`}</button>
          <button
            onClick={() => push({ part: "tasks" })}
          >{`${name} part`}</button>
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
const leave = async (name: string, by: RegExp) => {
  await userEvent.click(within(pane(name)).getByRole("button", { name: by }));
  await act(() => new Promise((done) => setTimeout(done, 20)));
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

  it("shows a place whole, with no way out of it", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await press("event e1 to /chat");
    expect(shown()).toEqual({ address: "/chat", size: "middle", over: null });
    expect(where("/documents")).toBe("gone");
    expect(outs("/chat")).toEqual([]);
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

  it("opens the next event in the same pane, with an arrow to the first", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await press("event e1 to /events?event=e2");
    expect(where("/documents")).toBe("middle");
    expect(where("event e2")).toBe("side");
    await leave("event e2", /^Back to event e1/);
    expect(where("event e1")).toBe("side");
  });

  it("opens where the press says", async () => {
    open("/documents");
    await press("/documents middle");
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

  it("leaves with Escape, but not from a field", async () => {
    open("/documents");
    await press(`/documents to ${EVENT}`);
    await userEvent.click(screen.getByLabelText("event e1 field"));
    await userEvent.keyboard("{Escape}");
    expect(where("event e1")).toBe("side");
    act(() => (document.activeElement as HTMLElement).blur());
    await userEvent.keyboard("{Escape}");
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(where("event e1")).toBe("gone");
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
