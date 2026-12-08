import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { draw } from "../testing/render.js";
import { Button, LinkButton } from "./button.js";
import { Chip } from "./chip.js";
import { Count } from "./count.js";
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
});
