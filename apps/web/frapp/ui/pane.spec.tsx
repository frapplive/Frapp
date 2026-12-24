import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { FormPane, FormTitle, useFocusFirst } from "./form-pane";
import { Pane } from "./pane";
import { useUnsavedGuard } from "./unsaved-guard";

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

function NewThing({ onClose }: { onClose: () => void }) {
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
      restored={false}
      onDiscard={() => undefined}
      failure={null}
      guard={guard}
      width="fill"
      title={<FormTitle ref={title} aria-label="Title" />}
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
    render(<Page Opened={NewThing} covers />);
    await pressSecondRow();
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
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

  it("leaves the sidebar alone when a page's own pane goes", async () => {
    function App() {
      const [page, setPage] = useState(0);
      return (
        <>
          <button type="button" onClick={() => setPage(1)}>
            Calendar
          </button>
          <main>
            {page === 1 ? (
              <Pane aria-label="Calendar">
                <button type="button" onClick={() => setPage(2)}>
                  Leave
                </button>
              </Pane>
            ) : null}
          </main>
        </>
      );
    }
    render(<App />);
    await userEvent.click(screen.getByText("Calendar"));
    await userEvent.click(screen.getByText("Leave"));
    expect(document.activeElement).toBe(document.body);
  });
});
