import { act, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { setAddress } from "@/tests/address-search-params";
import { goBack, goForward, inShell, shown } from "@/tests/in-shell";
import { useMovePage, useStillHere } from "@repo/hooks/still-here";
import { Link, useRouter } from "@repo/ui/web/page-move";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { finishOwn, leave, moveTo, openLarge } from "./screen-history";
import {
  showInstead,
  useAddress,
  useCameBack,
  type PageAddressMoves,
} from "./use-address";

vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));

/**
 * Where each move leaves the window and the browser's history, with room for
 * two pages and for one. What stands where is `screen-panes.spec.tsx`.
 */
const CALENDAR = "/events";
const DAY_2 = "/events?day=2026-04-02";
const TASKS = "/events?view=tasks";
const EVENT = "/events?event=e1";
const EVENT_2 = "/events?event=e2";
const TASK = "/events?task=t1";
const FORM = "/events?new=event";

/** What each page moves by, kept as an answer on its way keeps it. */
const moves = new Map<
  string,
  {
    address: PageAddressMoves;
    replace: ReturnType<typeof useRouter>["replace"];
    /** What a form here runs once its save has landed. */
    landed: ReturnType<typeof useMovePage>;
  }
>();
const of = (address: string) => moves.get(address)!;

const LINKS = [
  CALENDAR,
  TASKS,
  EVENT,
  EVENT_2,
  TASK,
  FORM,
  "/chat",
  "/documents",
];

function Page({ at }: { at: string }) {
  const address = useAddress();
  const { replace } = useRouter();
  const landed = useMovePage(useStillHere());
  moves.set(at, { address, replace, landed });
  return (
    <Pane>
      <PaneHeader title={at} />
      <PaneBody>
        <p data-testid={`${at} came back`}>{String(useCameBack())}</p>
        {LINKS.map((href) => (
          <Link key={href} href={href}>{`${at} to ${href}`}</Link>
        ))}
      </PaneBody>
    </Pane>
  );
}

const ROOMS = [
  ["two", {}],
  ["one", { form: "narrow" }],
] as const;
const open = (at: string, options: (typeof ROOMS)[number][1]) => {
  moves.clear();
  return inShell({
    at,
    draw: ({ address }) => <Page key={address} at={address} />,
    sidebar: (go) => (
      <>
        {[TASK, "/chat", "/settings", EVENT].map((to) => (
          <button key={to} onClick={() => go(to)}>{`Sidebar ${to}`}</button>
        ))}
      </>
    ),
    ...options,
  });
};
const press = (name: string) =>
  userEvent.click(screen.getByText(name, { exact: true }));
const settled = () => act(() => new Promise((done) => setTimeout(done, 20)));
const move = async (by: () => void) => {
  act(by);
  await settled();
};
/** What is open and what it is over, from the top down. */
const chain = () => {
  const addresses: string[] = [];
  for (let at = shown() as ReturnType<typeof shown> | null; at; at = at.over)
    addresses.push(at.address);
  return addresses;
};
const arrow = () => move(() => leave(null));

describe.each(ROOMS)("with room for %s", (_, room) => {
  describe("a page that has gone", () => {
    it.each([
      ["closes", (at: string) => of(at).address.close(["event"])],
      ["steps up a level", (at: string) => of(at).address.closeTo(CALENDAR)],
      ["leaves", (at: string) => of(at).address.leave()],
      ["finishes", (at: string) => of(at).address.finish()],
      ["gives its place up", (at: string) => of(at).replace(EVENT_2)],
      ["moves", (at: string) => of(at).address.replace({ tab: "people" })],
      ["opens its part", (at: string) => of(at).address.push({ tab: "x" })],
      [
        "opens one pane for another",
        (at: string) => of(at).address.instead({ tab: "x" }, ["tab"]),
      ],
      [
        "takes the middle",
        (at: string) => of(at).address.placeBy("take-notes"),
      ],
    ])("moves nothing when it %s late", async (_name, late) => {
      open(CALENDAR, room);
      await press(`${CALENDAR} to ${EVENT}`);
      for (const onTo of ["/chat", TASK]) {
        await press(`Sidebar ${onTo}`);
        const before = shown();
        const steps = window.history.length;
        // The record, and the place it was over, which closed with it.
        await move(() => late(EVENT));
        if (!["finishes", "leaves"].includes(_name)) {
          await move(() => late(CALENDAR));
        }
        expect(shown()).toEqual(before);
        expect(window.history.length).toBe(steps);
      }
    });
  });

  describe("while a step back is on its way", () => {
    /** Leaves the event, and does `more` before the browser is there. */
    const leavingAnd = async (more: () => void) => {
      open(CALENDAR, room);
      await press(`${CALENDAR} to ${EVENT}`);
      await move(() => {
        leave(null);
        more();
      });
    };
    it.each([
      ["a link", () => screen.getByText(`Sidebar ${TASK}`).click(), TASK],
      ["a place", () => screen.getByText("Sidebar /chat").click(), "/chat"],
    ])("opens %s once it lands", async (_name, more, on) => {
      await leavingAnd(more);
      expect(chain()[0]).toBe(on);
      await goBack();
      expect(chain()).toEqual([CALENDAR]);
    });

    it("leaves once, pressed twice or finished with too", async () => {
      await leavingAnd(() => {
        leave(null);
        of(EVENT).address.finish();
      });
      expect(chain()).toEqual([CALENDAR]);
    });
  });

  describe("a form still under what was opened since", () => {
    const covered = async () => {
      open("/documents", room);
      await press("Sidebar /chat");
      await press(`/chat to ${FORM}`);
      await press(`Sidebar ${TASK}`);
      expect(chain()).toEqual([TASK, FORM, "/chat"]);
    };

    it("is replaced by what it made in its own place, and nothing on top moves", async () => {
      for (const way of [arrow, goBack]) {
        cleanup();
        await covered();
        const steps = window.history.length;
        await move(() => of(FORM).replace(EVENT));
        expect(chain()).toEqual([TASK, EVENT, "/chat"]);
        expect(window.history.length).toBe(steps);
        await way();
        await settled();
        // As it opens from anywhere: at the side, over the same page.
        expect(shown()).toMatchObject({ address: EVENT, size: "side" });
        expect(chain()).toEqual([EVENT, "/chat"]);
        await way();
        await settled();
        expect(chain()).toEqual(["/chat"]);
      }
    });

    it("is out of the way back once it is finished with", async () => {
      for (const way of [arrow, goBack]) {
        cleanup();
        await covered();
        await move(() => of(FORM).address.finish());
        expect(chain()).toEqual([TASK, "/chat"]);
        await way();
        await settled();
        expect(chain()).toEqual(["/chat"]);
        // The form's own step is gone, not pressed through.
        await goBack();
        expect(chain()).toEqual(["/documents"]);
      }
    });

    it("leads back to the record it changed", async () => {
      const EDIT = `${EVENT}&edit=1`;
      for (const way of [arrow, goBack]) {
        cleanup();
        open(CALENDAR, room);
        await press(`${CALENDAR} to ${EVENT}`);
        await move(() => of(EVENT).address.push({ edit: "1" }));
        await press(`Sidebar ${TASK}`);
        expect(chain()[1]).toBe(EDIT);
        await move(() => of(EDIT).address.finish());
        expect(chain()).toEqual([TASK, EVENT, CALENDAR]);
        await way();
        await settled();
        expect(chain()).toEqual([EVENT, CALENDAR]);
        await way();
        await settled();
        expect(chain()).toEqual([CALENDAR]);
      }
    });
  });

  describe("a record at the side that another has taken the place of since", () => {
    const covered = async () => {
      open(CALENDAR, room);
      await press(`${CALENDAR} to ${EVENT}`);
      await press(`Sidebar ${TASK}`);
      expect(chain()).toEqual([TASK, CALENDAR]);
    };

    it("gives its place in the way back to what it made", async () => {
      for (const way of [arrow, goBack]) {
        cleanup();
        await covered();
        await move(() => of(EVENT).replace(EVENT_2));
        expect(chain()).toEqual([TASK, CALENDAR]);
        await way();
        await settled();
        expect(chain()).toEqual([EVENT_2, CALENDAR]);
      }
    });

    it("is out of the way back once it is finished with", async () => {
      for (const way of [arrow, goBack]) {
        cleanup();
        await covered();
        await move(() => of(EVENT).address.finish());
        expect(chain()).toEqual([TASK, CALENDAR]);
        await way();
        await settled();
        expect(chain()).toEqual([CALENDAR]);
      }
    });
  });

  describe("a form whose save lands late", () => {
    const opened = async () => {
      open(CALENDAR, room);
      await press(`${CALENDAR} to ${EVENT}`);
      const { address, landed } = of(EVENT);
      return () => landed(() => address.finish());
    };

    it("leaves while it is drawn, and under what was opened over it", async () => {
      await move(await opened());
      expect(chain()).toEqual([CALENDAR]);

      cleanup();
      const land = await opened();
      await press(`Sidebar ${TASK}`);
      await move(land);
      expect(chain()).toEqual([TASK, CALENDAR]);
      await arrow();
      expect(chain()).toEqual([CALENDAR]);
    });

    it("moves nothing once it was closed, or is there again to type in", async () => {
      for (const meanwhile of [
        arrow,
        () => press("Sidebar /chat"),
        async () => {
          await press(`Sidebar ${TASK}`);
          await arrow();
        },
        async () => {
          await arrow();
          await press(`${CALENDAR} to ${EVENT}`);
        },
      ]) {
        cleanup();
        const land = await opened();
        await meanwhile();
        const before = shown();
        await move(land);
        expect(shown()).toEqual(before);
      }
    });
  });

  describe("a page that moves in place under what is open", () => {
    const onDay2 = async () => {
      open("/chat", room);
      await press(`/chat to ${CALENDAR}`);
      await press(`${CALENDAR} to ${EVENT}`);
      await move(() => of(CALENDAR).address.replace({ day: "2026-04-01" }));
      await move(() => of(CALENDAR).address.replace({ day: "2026-04-02" }));
      expect(chain()).toEqual([EVENT, DAY_2]);
    };

    it("is where it moved to by the record's way out and by Back alike", async () => {
      for (const way of [arrow, goBack]) {
        cleanup();
        await onDay2();
        const steps = window.history.length;
        await way();
        await settled();
        expect(chain()).toEqual([DAY_2]);
        expect(window.history.length).toBe(steps);
        await goForward();
        expect(chain()).toEqual([EVENT, DAY_2]);
        await way();
        await settled();
        await goBack();
        expect(chain()).toEqual(["/chat"]);
      }
    });

    it("goes back a step at a time through what it was pushed on to", async () => {
      open("/documents", room);
      await press(`/documents to ${EVENT}`);
      await move(() => of("/documents").address.push({ folder: "Rush" }));
      await goBack();
      expect(chain()).toEqual([EVENT, "/documents"]);
    });

    it("closes its own level and leaves what was opened over it since", async () => {
      open("/photos", room);
      await move(() => of("/photos").address.push({ album: "a" }));
      await press(`Sidebar ${TASK}`);
      await move(() => of("/photos").address.closeTo("/photos"));
      expect(chain()).toEqual([TASK, "/photos"]);
      await goBack();
      await settled();
      expect(chain()).toEqual(["/photos"]);
    });
  });

  describe("a page that came under what was open already", () => {
    it.each([
      ["pressed on the page before it", CALENDAR],
      ["that a link opened", EVENT],
    ])(
      "is there by itself under what takes the place of an event %s",
      async (_name, at) => {
        for (const part of [false, true]) {
          for (const way of [goBack, arrow]) {
            cleanup();
            open(at, room);
            if (at === CALENDAR) await press(`${CALENDAR} to ${EVENT}`);
            await press(`${CALENDAR} to ${TASKS}`);
            expect(chain()).toEqual([EVENT, TASKS]);
            if (part) {
              await move(() => of(EVENT).address.push({ tab: "people" }));
            }
            // Tasks is drawn in Calendar's own pane.
            await press(`${CALENDAR} to ${TASK}`);
            await settled();
            expect(chain()).toEqual([TASK, TASKS]);
            await way();
            await settled();
            expect(chain()).toEqual([TASKS]);
            await goForward();
            expect(chain()).toEqual([TASK, TASKS]);
            await goBack();
            await goBack();
            expect(chain()).toEqual([EVENT, CALENDAR]);
          }
        }
      },
    );
  });

  describe("whether a page was come back to", () => {
    const cameBack = (at: string) =>
      screen.getByTestId(`${at} came back`).textContent;

    it("isn't so of the next one opened in the place of one that was", async () => {
      for (const next of [
        () => press(`${CALENDAR} to ${EVENT_2}`),
        () => move(() => showInstead(EVENT_2)),
      ]) {
        cleanup();
        open(CALENDAR, room);
        await press(`${CALENDAR} to ${EVENT}`);
        await press(`Sidebar ${TASK}`);
        await goBack();
        expect(shown().address).toBe(EVENT);
        await next();
        await settled();
        expect(shown().address).toBe(EVENT_2);
        expect(cameBack(EVENT_2)).toBe("false");
      }
    });
  });

  describe("what a page had open of its own, finished with after it was left", () => {
    const FILLS = "/chat?pane=form&item=m1";
    const post = () =>
      finishOwn((address) => address === FILLS, { pane: null, item: null });

    it("is out of every step back, past the places between", async () => {
      open("/documents", room);
      await press("Sidebar /chat");
      await move(() => of("/chat").address.push({ pane: "form", item: "m1" }));
      await press(`/chat to ${EVENT}`);
      expect(chain()).toEqual([EVENT, FILLS]);
      await move(() => of(EVENT).address.leave());
      expect(chain()).toEqual([FILLS]);
      await press("/chat to /documents");
      await press(`/documents to ${TASK}`);
      const before = shown();
      const steps = window.history.length;
      await move(post);
      expect(shown()).toEqual(before);
      expect(window.history.length).toBe(steps);
      await goBack();
      expect(chain()).toEqual(["/documents"]);
      await goBack();
      await settled();
      // Once: its own step shows the page it was opened in, as the one before.
      expect(chain()).toEqual(["/chat"]);
      await goBack();
      expect(chain()).toEqual(["/documents"]);
    });

    it("stays where it is open again, to type in", async () => {
      open("/chat", room);
      await move(() => of("/chat").address.push({ pane: "form", item: "m1" }));
      await press(`Sidebar ${TASK}`);
      const before = shown();
      await move(post);
      expect(shown()).toEqual(before);
      await arrow();
      expect(chain()).toEqual([FILLS]);
    });
  });

  describe("something large over the page", () => {
    it("stays as what is beside that page is saved, and Back closes it alone", async () => {
      open("/documents", room);
      await press("Sidebar /chat");
      await press(`/chat to ${FORM}`);
      const gone = vi.fn();
      await move(() => void openLarge("/chat", "photo", gone));
      await move(() => of(FORM).address.finish());
      expect(gone).not.toHaveBeenCalled();
      expect(chain()).toEqual(["/chat"]);
      await goBack();
      await settled();
      expect(gone).toHaveBeenCalledTimes(1);
      expect(chain()).toEqual(["/chat"]);
      await goBack();
      expect(chain()).toEqual(["/documents"]);
    });

    it("goes with the page it was opened in", async () => {
      open("/chat", room);
      await press(`/chat to ${FORM}`);
      const gone = vi.fn();
      await move(() => void openLarge("new-event", "photo", gone));
      await move(() => of(FORM).address.finish());
      expect(gone).toHaveBeenCalled();
      expect(chain()).toEqual(["/chat"]);
    });
  });

  it("gives a record the room it had before it was given the window", async () => {
    open(CALENDAR, room);
    await press(`${CALENDAR} to ${EVENT}`);
    const before = shown();
    const size = async (name: RegExp) => {
      await userEvent.click(screen.getByRole("button", { name }));
      return shown().size;
    };
    if ("form" in room) {
      expect(await size(/^Expand/)).toBe("full");
      expect(await size(/^Shrink/)).toBe("side");
      expect(shown()).toEqual(before);
    } else {
      expect(await size(new RegExp(`^Expand ${EVENT.replace("?", ".")}`))).toBe(
        "middle",
      );
      expect(await size(new RegExp(`^Expand ${EVENT.replace("?", ".")}`))).toBe(
        "full",
      );
      expect(await size(/^Shrink/)).toBe("middle");
    }
  });

  it("goes back to Settings from what Search opened over it, by every way", async () => {
    for (const way of [arrow, goBack]) {
      cleanup();
      open("/chat", room);
      await press("Sidebar /settings");
      await press(`Sidebar ${EVENT}`);
      expect(chain()).toEqual([EVENT, "/chat"]);
      await way();
      await settled();
      expect(chain()).toEqual(["/settings", "/chat"]);
    }
  });
});

it("doesn't wait for a step back to land outside the shell, which is what sees it", async () => {
  setAddress("/photos?album=a");
  const to = (href: string, mode: "push" | "replace") =>
    moveTo(href, { key: null, mode });
  to("/photos?album=a&photo=p1", "push");
  const landed = new Promise((resolve) =>
    window.addEventListener("popstate", resolve, { once: true }),
  );
  to("/photos?album=a", "replace");
  await landed;
  to("/photos?album=a&photo=p2", "push");
  expect(window.location.search).toBe("?album=a&photo=p2");
});
