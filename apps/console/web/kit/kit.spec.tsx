import { useState } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { draw } from "../testing/render.js";
import { Button, LinkButton } from "./button.js";
import { Chip } from "./chip.js";
import { Count } from "./count.js";
import { Dialog, DialogBody, DialogFoot } from "./dialog.js";
import { Icon } from "./icon.js";
import { Menu } from "./menu.js";
import { PageHeader } from "./page-header.js";
import { Row } from "./row.js";
import { Section } from "./section.js";
import { StatusMark } from "./status-mark.js";

describe("Icon", () => {
  it("is decoration beside words, and an image with a name when it stands alone", () => {
    const { container } = draw(
      <>
        <Icon name="find" />
        <Icon name="out" label="Opens in a new tab" />
      </>,
    );
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("img", { name: "Opens in a new tab" })).toBeTruthy();
  });
});

describe("StatusMark", () => {
  it("is a symbol named by the server's word, and nothing a person could press", () => {
    draw(<StatusMark symbol="wt" word="In review" />);
    const mark = screen.getByRole("img", { name: "In review" });
    expect(mark.className).toBe("s wt");
    expect(mark.getAttribute("title")).toBe("In review");
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("Count", () => {
  it("draws no badge at zero or before the number is known", () => {
    const { container } = draw(
      <>
        <Count value={0} />
        <Count value={undefined} />
      </>,
    );
    expect(container.innerHTML).toBe("");
  });

  it("draws the number, and stops at 99", () => {
    draw(
      <>
        <Count value={3} />
        <Count value={120} />
      </>,
    );
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("99+").getAttribute("title")).toBe("120");
  });
});

describe("Chip", () => {
  it("is plain words when it is a label: no button, no link", () => {
    draw(<Chip>Draft</Chip>);
    expect(screen.getByText("Draft").tagName).toBe("SPAN");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("is a pressed or unpressed button when it switches something on the page", () => {
    const press = vi.fn();
    draw(
      <Chip on onPress={press}>
        Burner
      </Chip>,
    );
    const chip = screen.getByRole("button", { name: "Burner" });
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(chip);
    expect(press).toHaveBeenCalledOnce();
  });

  it("is a link when it is a filter with an address, and the picked one says it is current", () => {
    draw(
      <>
        <Chip to="/find?q=a" on>
          All
        </Chip>
        <Chip to="/find?q=a&kind=issues">Issues</Chip>
      </>,
    );
    expect(screen.getByRole("link", { name: "All" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Issues" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("link", { name: "Issues" }).getAttribute("href")).toBe("/find?q=a&kind=issues");
  });
});

describe("Button and LinkButton", () => {
  it("a button does what its label says when pressed, and nothing while disabled", () => {
    const press = vi.fn();
    draw(
      <>
        <Button onPress={press}>Sign out</Button>
        <Button onPress={press} disabled quiet>
          Give back
        </Button>
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    fireEvent.click(screen.getByRole("button", { name: "Give back" }));
    expect(press).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Give back" }).className).toBe("btn gh");
  });

  it("a link button that leaves the console opens a new tab and carries the symbol that says so", () => {
    draw(<LinkButton to="https://github.com/frapplive/Frapp/pull/7176">Open the pull request on GitHub</LinkButton>);
    const link = screen.getByRole("link", { name: /Open the pull request on GitHub/ });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByRole("img", { name: "Opens in a new tab" })).toBeTruthy();
  });

  it("a link button inside the console carries no symbol, and a page not moved yet is a plain link", () => {
    draw(
      <>
        <LinkButton to="/roadmap">Open the Roadmap</LinkButton>
        <LinkButton to="/find?q=queue">Find queue</LinkButton>
      </>,
    );
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("link", { name: "Open the Roadmap" }).getAttribute("target")).toBeNull();
    expect(screen.getByRole("link", { name: "Find queue" }).getAttribute("href")).toBe("/find?q=queue");
  });
});

describe("Row", () => {
  it("is one link when it has an address, with its mark, title, detail and end", () => {
    draw(<Row to="/issues/12" mark={<StatusMark symbol="ok" word="Done" />} title="Sign-in page" detail="#12" end={<Count value={2} />} />);
    const row = screen.getByRole("link");
    expect(row.getAttribute("href")).toBe("/issues/12");
    expect(row.textContent).toBe("Sign-in page#122");
    expect(screen.getByRole("img", { name: "Done" })).toBeTruthy();
  });

  it("is not a link without an address, so a button at its end is the only thing to press", () => {
    draw(<Row title="Burner Account" end={<Button>Restart</Button>} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("button", { name: "Restart" })).toBeTruthy();
  });
});

describe("Section", () => {
  it("is not drawn when it has no rows: no title, no line saying nothing is here", () => {
    const { container } = draw(
      <>
        <Section title="Stuck" />
        <Section title="Found">{[]}</Section>
        <Section title="Waiting on you">{false}</Section>
      </>,
    );
    expect(container.innerHTML).toBe("");
  });

  it("draws its title over its rows", () => {
    draw(
      <Section title="Found">
        <Row title="Sign-in page" />
        <Row title="Sign-out page" />
      </Section>,
    );
    const section = screen.getByRole("region", { name: "Found" });
    expect(screen.getByRole("heading", { name: "Found" })).toBeTruthy();
    expect(section.querySelectorAll(".r")).toHaveLength(2);
  });
});

describe("PageHeader", () => {
  it("names the page, and draws no tab row for a page with one view", () => {
    draw(<PageHeader title="Find" />);
    expect(screen.getByRole("heading", { level: 1, name: "Find" })).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("draws each tab as a link to its own address, marks the one being shown, and keeps what the page adds", () => {
    draw(
      <PageHeader
        title="Find"
        tabs={[
          { label: "All", to: "/find?q=a" },
          { label: "Issues", to: "/find?q=a&kind=issues" },
        ]}
      >
        <Button>File an issue</Button>
      </PageHeader>,
      { at: "/find?q=a&kind=issues" },
    );
    expect(screen.getByRole("navigation", { name: "Find views" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Issues" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "All" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("button", { name: "File an issue" })).toBeTruthy();
  });
});

describe("Menu", () => {
  it("is a ⋮ named for its row that opens a menu of its items, presses one and closes, and draws nothing with no items", () => {
    const pressed = vi.fn();
    const { container } = draw(
      <>
        <Menu
          label="More for #7"
          items={[
            { label: "Start now", onPress: pressed },
            { label: "Remove", onPress: () => {}, disabled: true },
          ]}
        />
        <Menu label="More for #8" items={[]} />
      </>,
    );
    expect(container.querySelectorAll(".rmenu")).toHaveLength(1);
    const more = screen.getByRole("button", { name: "More for #7" });
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(more);
    expect(screen.getByRole("menu", { name: "More for #7" })).toBeTruthy();
    expect(more.getAttribute("aria-controls")).toBe(screen.getByRole("menu").id);
    // A disabled item is drawn but skipped by the keys.
    expect((screen.getByRole("menuitem", { name: "Remove" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Start now" }), { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Start now" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Start now" }));
    expect(pressed).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(more);
  });

  it("closes without refocusing the trigger on Tab or Shift+Tab", () => {
    draw(
      <>
        <Menu
          label="More for #7"
          items={[
            { label: "Start now", onPress: () => {} },
            { label: "Edit", onPress: () => {} },
          ]}
        />
        <button type="button">Next control</button>
      </>,
    );
    const more = screen.getByRole("button", { name: "More for #7" });

    // Tab closes without pulling focus back to the ⋮ trigger.
    fireEvent.click(more);
    const first = screen.getByRole("menuitem", { name: "Start now" });
    expect(document.activeElement).toBe(first);
    const tabNotPrevented = fireEvent.keyDown(first, { key: "Tab" });
    expect(tabNotPrevented).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).not.toBe(more);

    // Shift+Tab also closes without refocusing the trigger.
    fireEvent.click(more);
    const again = screen.getByRole("menuitem", { name: "Start now" });
    expect(fireEvent.keyDown(again, { key: "Tab", shiftKey: true })).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).not.toBe(more);
  });
});

describe("Dialog", () => {
  it("opens a native modal <dialog> via showModal(), labels it from its heading, focuses the container by default, and restores focus to its trigger on close", () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <main>
          <h1>Settings</h1>
          <button type="button" onClick={() => setOpen(true)}>
            Open dialog
          </button>
          {open ? (
            <Dialog title="Confirm action" onClose={() => setOpen(false)}>
              <DialogBody>
                <p>Are you sure?</p>
              </DialogBody>
              <DialogFoot>
                <Button onPress={() => setOpen(false)}>Done</Button>
              </DialogFoot>
            </Dialog>
          ) : null}
        </main>
      );
    }
    draw(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open dialog" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Confirm action" }) as HTMLDialogElement;
    expect(dialog.tagName).toBe("DIALOG");
    expect(dialog.open).toBe(true);
    expect(showModal).toHaveBeenCalledTimes(1);
    const heading = screen.getByRole("heading", { level: 2, name: "Confirm action" });
    expect(dialog.getAttribute("aria-labelledby")).toBe(heading.id);
    expect(document.activeElement).toBe(dialog);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("preserves child autoFocus while still restoring focus to the original trigger on close", () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Replace key
          </button>
          {open ? (
            <Dialog title="Replace key" onClose={() => setOpen(false)}>
              <DialogBody>
                <input aria-label="Token" autoFocus />
              </DialogBody>
            </Dialog>
          ) : null}
        </>
      );
    }
    draw(<Harness />);
    const trigger = screen.getByRole("button", { name: "Replace key" });
    trigger.focus();
    fireEvent.click(trigger);

    const input = screen.getByLabelText("Token");
    expect(document.activeElement).toBe(input);

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("respects unsaved confirmation on repeated Escape, non-cancelable native close, and backdrop clicks without closing on drag-out", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const onClose = vi.fn();
    draw(
      <Dialog title="Paste token" onClose={onClose} unsaved="Leave without keeping it?">
        <DialogBody>
          <p>Secret</p>
        </DialogBody>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Paste token" }) as HTMLDialogElement;

    // Repeated Escape is prevented at keydown and keeps asking without bypassing confirm.
    expect(fireEvent.keyDown(document, { key: "Escape" })).toBe(false);
    expect(fireEvent.keyDown(document, { key: "Escape" })).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);

    // Non-cancelable cancel followed by native close() must not bypass unsaved confirm, and reopens the dialog.
    dialog.dispatchEvent(new Event("cancel", { cancelable: false }));
    dialog.close();
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);

    // Dragging from inside the dialog and releasing on the backdrop does not close it.
    fireEvent.pointerDown(screen.getByText("Secret"));
    fireEvent.click(dialog);
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(onClose).not.toHaveBeenCalled();

    // Clicking inside the dialog body does not close it.
    fireEvent.pointerDown(screen.getByText("Secret"));
    fireEvent.click(screen.getByText("Secret"));
    expect(confirm).toHaveBeenCalledTimes(3);

    // Pressing down and releasing on the backdrop triggers leave() and closes once confirmed.
    confirm.mockReturnValueOnce(true);
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(confirm).toHaveBeenCalledTimes(4);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("restores focus to the page heading fallback when the prior trigger unmounted", () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <main>
          <h1>Starting agents</h1>
          {!open ? (
            <button type="button" onClick={() => setOpen(true)}>
              Replace
            </button>
          ) : (
            <Dialog title="Replace" onClose={() => setOpen(false)}>
              <DialogBody>
                <p>Body</p>
              </DialogBody>
            </Dialog>
          )}
        </main>
      );
    }
    draw(<Harness />);
    const trigger = screen.getByRole("button", { name: "Replace" });
    trigger.focus();
    fireEvent.click(trigger);

    expect(screen.getByRole("dialog", { name: "Replace" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Starting agents" }));
  });
});
