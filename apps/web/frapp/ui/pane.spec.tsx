import { createRef, useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FormPane, useFocusFirst } from "./form-pane";
import { FormTitle } from "@repo/ui/web/form-title";
import { Pane, PaneBody } from "./pane";
import {
  PaneFrameContext,
  type OwnPanePlace,
  type PaneFrame,
} from "./pane-frame";
import { useUnsavedGuard } from "@repo/ui/web/unsaved-guard";

/** Closing a pane puts the focus back on what opened it (#8888). */
afterEach(cleanup);

function SidePane({ onClose }: { onClose: () => void }) {
  return (
    <Pane width="side" aria-label="Beside">
      <button type="button" onClick={onClose}>
        Close
      </button>
    </Pane>
  );
}

function NewThing({
  onClose,
  place = "beside",
}: {
  onClose: () => void;
  place?: OwnPanePlace;
}) {
  const guard = useUnsavedGuard({ changed: false });
  const title = useFocusFirst();
  return (
    <FormPane
      heading="New thing"
      actionLabel="Create"
      unmet={null}
      pending={false}
      onAction={onClose}
      onClose={onClose}
      back={{ to: "List", onBack: onClose }}
      restored={false}
      onDiscard={() => undefined}
      failure={null}
      guard={guard}
      place={place}
      title={
        <FormTitle
          ref={title}
          label="Title"
          value=""
          maxLength={80}
          onChange={vi.fn()}
        />
      }
    />
  );
}

/** A page with two rows, the second of which opens `Opened`. */
function Page({
  Opened,
  covers = false,
}: {
  Opened: (props: { onClose: () => void }) => React.ReactNode;
  covers?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <main>
      <Pane hidden={covers && open} aria-label="List">
        <button type="button">First row</button>
        <button type="button" onClick={() => setOpen(true)}>
          Second row
        </button>
      </Pane>
      {open ? <Opened onClose={() => setOpen(false)} /> : null}
    </main>
  );
}

const pressSecondRow = async () => {
  await userEvent.tab();
  await userEvent.tab();
  await userEvent.keyboard("{Enter}");
};

describe("closing gives the focus back", () => {
  it("Pane: to the row that opened it", async () => {
    render(<Page Opened={SidePane} />);
    await pressSecondRow();
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe("Close");
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement?.textContent).toBe("Second row");
  });

  it("FormPane: to the row that opened it, from the title it took the focus to", async () => {
    render(<Page Opened={NewThing} />);
    await pressSecondRow();
    expect(document.activeElement).toBe(screen.getByLabelText("Title"));
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    expect(document.activeElement?.textContent).toBe("Second row");
  });

  it("to a row under it, in a window too narrow for both", async () => {
    render(
      <Page
        Opened={({ onClose }) => <NewThing onClose={onClose} place="over" />}
        covers
      />,
    );
    await pressSecondRow();
    await userEvent.click(screen.getByRole("button", { name: "Back to List" }));
    expect(document.activeElement?.textContent).toBe("Second row");
  });

  it("leaves the focus where a close put it", async () => {
    render(
      <Page
        Opened={({ onClose }) => (
          <SidePane
            onClose={() => {
              screen.getByText("First row").focus();
              onClose();
            }}
          />
        )}
      />,
    );
    await pressSecondRow();
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement?.textContent).toBe("First row");
  });

  it("leaves the sidebar alone when one page follows another", async () => {
    function App() {
      const [page, setPage] = useState("");
      return (
        <>
          <button type="button" onClick={() => setPage("Calendar")}>
            Calendar
          </button>
          <main>
            {page ? (
              <Pane key={page} aria-label={page}>
                <button type="button" onClick={() => setPage("Chat")}>
                  Leave
                </button>
              </Pane>
            ) : null}
          </main>
        </>
      );
    }
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "Calendar" }));
    await userEvent.click(screen.getByText("Leave"));
    expect(document.activeElement).toBe(document.body);
  });

  it("takes the focus to no one when another pane takes its place, and back to the first one's opener when that closes", async () => {
    function Record({ onClose }: { onClose: () => void }) {
      const [editing, setEditing] = useState(false);
      return editing ? (
        <Pane key="edit" width="side" aria-label="Edit">
          <button type="button" onClick={onClose}>
            Close edit
          </button>
        </Pane>
      ) : (
        <Pane key="record" width="side" aria-label="Record">
          <button type="button" onClick={() => setEditing(true)}>
            Edit
          </button>
        </Pane>
      );
    }
    render(<Page Opened={Record} />);
    await pressSecondRow();
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByLabelText("Edit")).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
    screen.getByText("Close edit").focus();
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement?.textContent).toBe("Second row");
  });

  it("gives the focus back when the pane it covered comes back", async () => {
    function App() {
      const [side, setSide] = useState("none");
      return (
        <>
          <button type="button" onClick={() => setSide("Members")}>
            Show members
          </button>
          <button type="button" onClick={() => setSide("Thread")}>
            Reply in a thread
          </button>
          {side === "none" ? null : (
            <Pane key={side} width="side" aria-label={side}>
              <button
                type="button"
                onClick={() => setSide(side === "Thread" ? "Members" : "none")}
              >
                Close {side}
              </button>
            </Pane>
          )}
        </>
      );
    }
    render(<App />);
    await userEvent.click(screen.getByText("Show members"));
    await userEvent.click(screen.getByText("Reply in a thread"));
    await userEvent.click(screen.getByText("Close Thread"));
    expect(screen.getByLabelText("Members")).toBeTruthy();
    expect(screen.getByText("Reply in a thread")).toHaveFocus();
    // And the members' own close still knows what opened them.
    await userEvent.click(screen.getByText("Close Members"));
    expect(screen.getByText("Show members")).toHaveFocus();
  });

  it("gives the focus back when the page it covered is drawn afresh, and its panes with it", async () => {
    function App() {
      const [at, setAt] = useState<"page" | "thread" | "back">("page");
      return (
        <>
          <button type="button" onClick={() => setAt("thread")}>
            Notifications
          </button>
          <PaneFrameContext
            value={{ cameBack: () => at === "back" } as PaneFrame}
          >
            {at === "thread" ? (
              <Pane width="side" aria-label="Thread" key="thread">
                <button type="button" onClick={() => setAt("back")}>
                  Close thread
                </button>
              </Pane>
            ) : null}
            {at === "back" ? (
              <Pane width="side" aria-label="Members" key="members" />
            ) : null}
          </PaneFrameContext>
        </>
      );
    }
    render(<App />);
    await userEvent.click(screen.getByText("Notifications"));
    await userEvent.click(screen.getByText("Close thread"));
    expect(screen.getByLabelText("Members")).toBeTruthy();
    expect(screen.getByText("Notifications")).toHaveFocus();
  });

  it("shows a row's hover controls again to give one its focus back", async () => {
    function App() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <div className="fr:group">
            <button type="button">A name</button>
            <button type="button" onClick={() => setOpen(true)}>
              In the bar
            </button>
          </div>
          {open ? (
            <Pane aria-label="Thread">
              <button type="button" onClick={() => setOpen(false)}>
                Close
              </button>
            </Pane>
          ) : null}
        </>
      );
    }
    render(<App />);
    const inBar = screen.getByText("In the bar");
    const name = screen.getByText("A name");
    await userEvent.click(inBar);
    // jsdom draws nothing, so the bar's button refuses the focus by hand
    // until its row has it, as one that is hidden does.
    const focus = HTMLElement.prototype.focus;
    vi.spyOn(inBar, "focus").mockImplementation(function (this: HTMLElement) {
      if (document.activeElement === name) focus.call(inBar);
    });
    await userEvent.click(screen.getByText("Close"));
    expect(inBar).toHaveFocus();
  });
});

describe("a pane's body", () => {
  it("hands its box to whoever scrolls it", () => {
    const box = createRef<HTMLDivElement>();
    const view = render(<PaneBody ref={box}>Photos</PaneBody>);
    expect(box.current).toBe(screen.getByText("Photos"));
    expect(box.current).toHaveAttribute("data-scroll-gutter");
    view.unmount();
    expect(box.current).toBeNull();
  });
});
