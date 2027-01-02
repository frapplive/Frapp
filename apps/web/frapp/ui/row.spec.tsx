import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { size } from "@repo/theme/tokens";
import { Group } from "@repo/ui/web/group";
import { RadioGroup, RadioPicture, RadioRow } from "@repo/ui/web/radio";
import { Row } from "@repo/ui/web/row";

type Which = "this" | "upcoming";

function Which({
  initial = "this",
  arrowsPick,
  onChange = () => {},
}: {
  initial?: Which;
  arrowsPick?: boolean;
  onChange?: (value: Which) => void;
}) {
  const [value, setValue] = useState<Which>(initial);
  return (
    <RadioGroup
      label="Change which events?"
      value={value}
      arrowsPick={arrowsPick}
      onChange={(next) => {
        onChange(next);
        setValue(next);
      }}
    >
      <RadioRow value="this" title="This event" meta="Thursday, December 10" />
      <RadioRow
        value="upcoming"
        title="All upcoming events"
        meta="Past ones stay as they were"
      />
    </RadioGroup>
  );
}

const checked = () =>
  screen
    .getAllByRole("radio")
    .map((radio) => radio.getAttribute("aria-checked"));

/**
 * A row's words stay on one line and cut off, unless it asks for a
 * second: the same for a row that is pressed as for one that isn't, as the
 * phone's `Row` has it (#8311: a chapter's name was cut before the part
 * that tells it from the next).
 */
describe("Row's title", () => {
  it("keeps to one line, pressed or not", () => {
    render(
      <Group>
        <Row title="Plain" />
        <Row title="Pressed" onOpen={() => {}} />
        <Row title="Linked" href="/chat" />
      </Group>,
    );
    for (const title of ["Plain", "Pressed", "Linked"]) {
      expect(screen.getByText(title).className).toContain("fr:truncate");
      expect(screen.getByText(title).className).not.toContain(
        "fr:line-clamp-2",
      );
    }
  });

  it("takes a second line with wrap, pressed or not", () => {
    render(
      <Group>
        <Row wrap title="Plain" />
        <Row wrap title="Pressed" onOpen={() => {}} />
        <Row wrap title="Linked" href="/chat" />
      </Group>,
    );
    for (const title of ["Plain", "Pressed", "Linked"]) {
      expect(screen.getByText(title).className).toContain("fr:line-clamp-2");
      expect(screen.getByText(title).className).not.toContain("fr:truncate");
    }
  });
});

/** The radio row (#6987): a row whose title is a radio, in a radio group. */
describe("Row", () => {
  it("drops buttons that fold under a title that keeps its floor (#8570)", () => {
    render(
      <Group aria-label="Requests">
        <Row title="Sigma Tau" trailing={<button>Accept</button>} />
        <Row
          title="Zeta Psi"
          trailing={<button>Accept</button>}
          trailingFolds
        />
      </Group>,
    );
    const [plain, folds] = screen.getAllByRole("listitem");
    expect(plain!.className).not.toContain("fr:flex-wrap");
    expect(folds!.className).toContain("fr:flex-wrap");
    expect(
      screen.getByText("Zeta Psi").closest(".fr\\:min-w-pane-title-floor"),
    ).not.toBeNull();
  });

  // jsdom lays nothing out: the width the buttons fold at is what is checked.
  it("drops them sooner beside a line that is read whole", () => {
    render(
      <Group aria-label="Waiting for review">
        <Row
          title="Sam"
          meta="Park clean-up · Monday, April 28 · 2h"
          wrap="whole"
          trailing={<button>Approve</button>}
          trailingFolds
        />
      </Group>,
    );
    const words = screen.getByText("Sam").closest(".fr\\:basis-row-reads");
    expect(words).toHaveTextContent("2h");
    expect(size.rowReads).toBeGreaterThan(size.paneTitleFloor);
  });

  it("drops a value the same way, which then has the row's whole width", () => {
    render(
      <Group aria-label="Loses access">
        <Row title="Sam" meta="sam@school.edu" value="Budget and 2 more" />
        <Row
          title="Alex"
          meta="alex@school.edu"
          value="Budget and 2 more"
          trailingFolds
        />
      </Group>,
    );
    const [beside, folds] = screen.getAllByRole("listitem");
    const half = '[class*="max-w-1/2"]';
    expect(beside!.querySelector(half)).not.toBeNull();
    expect(folds!.className).toContain("fr:flex-wrap");
    expect(folds!.querySelector(half)).toBeNull();
  });
});

describe("Row's under", () => {
  it("puts its controls in the title's own column, not under the face (#7674)", () => {
    render(
      <Group>
        <Row
          lead={<span>Face</span>}
          title="Owen"
          trailing={<span>4.5</span>}
          under={<button>Yes</button>}
        />
      </Group>,
    );
    const owen = screen.getByRole("listitem");
    // Beside the face is one column: the title's line, then the controls.
    const [face, column] = owen.children;
    expect(face).toHaveTextContent("Face");
    expect(owen.children).toHaveLength(2);
    expect([...column!.children].map((line) => line.textContent)).toEqual([
      "Owen4.5",
      "Yes",
    ]);
  });
});

describe("RadioGroup and RadioRow", () => {
  it("is one named radio group of rows, each radio named by its title and described by its line", () => {
    render(<Which />);
    const group = screen.getByRole("radiogroup", {
      name: "Change which events?",
    });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((radio) => radio.textContent)).toEqual([
      "This event",
      "All upcoming events",
    ]);
    expect(
      screen.getByRole("radio", { name: "All upcoming events" }),
    ).toHaveAccessibleDescription("Past ones stay as they were");
    expect(checked()).toEqual(["true", "false"]);
    // Only the checked one is a Tab stop.
    expect(radios.map((radio) => radio.tabIndex)).toEqual([0, -1]);
  });

  it("draws one check, on the checked row", () => {
    const { container } = render(<Which initial="upcoming" />);
    const checks = container.querySelectorAll("[data-symbol=check]");
    expect(checks).toHaveLength(1);
    expect(checks[0]!.closest('[role="listitem"]')!.textContent).toContain(
      "All upcoming events",
    );
  });

  it("picks on a press, and a press on the checked row picks nothing", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Which onChange={onChange} />);
    await user.click(screen.getByRole("radio", { name: "This event" }));
    expect(onChange).not.toHaveBeenCalled();
    await user.click(screen.getByText("All upcoming events"));
    expect(onChange).toHaveBeenCalledWith("upcoming");
    expect(checked()).toEqual(["false", "true"]);
  });

  it("moves and picks with the arrows, round the ends, as a radio group does", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Which onChange={onChange} />);
    await user.tab();
    expect(screen.getByRole("radio", { name: "This event" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(
      screen.getByRole("radio", { name: "All upcoming events" }),
    ).toHaveFocus();
    expect(checked()).toEqual(["false", "true"]);
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("radio", { name: "This event" })).toHaveFocus();
    await user.keyboard("{End}");
    expect(onChange.mock.calls).toEqual([["upcoming"], ["this"], ["upcoming"]]);
  });

  it("with arrowsPick off, the arrows only move and Space or Enter picks", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Which arrowsPick={false} onChange={onChange} />);
    await user.tab();
    await user.keyboard("{ArrowRight}");
    expect(
      screen.getByRole("radio", { name: "All upcoming events" }),
    ).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
    await user.keyboard(" ");
    expect(onChange).toHaveBeenCalledWith("upcoming");
  });

  it("holds a control in its row, whose press is its own, and keeps the check's room (#7674)", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onTime = vi.fn();
    const { container } = render(
      <RadioGroup label="Start a vote" plain value="room" onChange={onChange}>
        <RadioRow value="room" title="In the room" />
        <RadioRow
          value="until"
          title="Open until"
          control={<button onClick={onTime}>8:00 PM</button>}
        />
      </RadioGroup>,
    );
    // Neither boxed nor ruled: the popover round it is the box.
    for (const row of screen.getAllByRole("listitem")) {
      expect(row.className).not.toContain("fr:border-t");
    }
    expect(container.querySelector(".ui-group-group")).toBeNull();
    const time = screen.getByRole("button", { name: "8:00 PM" });
    expect(time.parentElement!.nextElementSibling).toHaveClass("fr:size-icon");
    await user.click(time);
    expect(onTime).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("leaves a key held with a modifier to the browser", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Which onChange={onChange} />);
    await user.tab();
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(screen.getByRole("radio", { name: "This event" })).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("Row's wrap", () => {
  it("gives a title that opens something its second line too", () => {
    render(
      <Group>
        <Row title="Long name" href="/a" wrap />
        <Row title="Short name" href="/b" />
      </Group>,
    );
    // On a box inside it: a button doesn't clamp its own words.
    expect(screen.getByText("Long name").className).toContain("line-clamp-2");
    expect(
      screen.getByRole("link", { name: "Long name" }).className,
    ).not.toContain("truncate");
    expect(
      screen.getByRole("link", { name: "Short name" }).className,
    ).toContain("truncate");
  });
});

describe("RadioGroup of pictures", () => {
  const Density = ({ onChange }: { onChange: (value: string) => void }) => (
    <RadioGroup label="Density" value="soft" onChange={onChange} pictures>
      <RadioPicture value="soft" title="Comfortable" picture={<i />} />
      <RadioPicture value="crisp" title="Compact" picture={<i />} />
    </RadioGroup>
  );

  it("is one named group, each choice read by its name, with one Tab stop", () => {
    render(<Density onChange={vi.fn()} />);
    const group = screen.getByRole("radiogroup", { name: "Density" });
    expect(
      within(group)
        .getAllByRole("radio")
        .map((radio) => [
          radio.textContent,
          radio.getAttribute("aria-checked"),
          radio.tabIndex,
        ]),
    ).toEqual([
      ["Comfortable", "true", 0],
      ["Compact", "false", -1],
    ]);
  });

  it("picks on a press or an arrow, and not the one already picked", async () => {
    const onChange = vi.fn();
    render(<Density onChange={onChange} />);
    await userEvent.click(screen.getByRole("radio", { name: "Comfortable" }));
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("radio", { name: "Compact" }));
    expect(onChange).toHaveBeenLastCalledWith("crisp");
    screen.getByRole("radio", { name: "Comfortable" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("radio", { name: "Compact" })).toHaveFocus();
  });
});

/**
 * A row's title stretches its press over the whole row, and the trailing slot
 * lies over that: a press on "Plain ›" did nothing. jsdom lays nothing out, so
 * this holds the classes that let it through.
 */
describe("what trails a row", () => {
  const slot = (value: string) => screen.getByText(value).parentElement!;

  it("passes a press on, unless something there can be pressed", () => {
    render(
      <Row title="Chat background" trailing={<i>Plain</i>} onOpen={vi.fn()} />,
    );
    // No rule turns presses back on: an open menu takes them from the whole
    // page, and a button here must not take one through it.
    const passes = slot("Plain")
      .className.split(" ")
      .filter((name) => name.includes("pointer-events"));
    expect(passes).toEqual([
      "fr:[&:not(:has(a,button,input,label,[tabindex]))]:pointer-events-none",
    ]);
  });

  it("keeps its words selectable on a row that opens nothing", () => {
    render(<Row title="Email" trailing={<i>sam@example.com</i>} />);
    expect(slot("sam@example.com").className).not.toContain("pointer-events");
  });
});
