import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { WhoChoice } from "@repo/hooks/event-who-choices";
import { WhoFinder } from "./who-finder";

/**
 * The finder's lines (2026-12-17, Paul: "adding photos or role colors or
 * name colors might add to the experience. can we make the selection
 * process feel more natural?"): a face or a set's mark, the name in its
 * colour with the person's title, the whole line the press, and Enter in
 * the search picking the first line found.
 */
const CHOICES: WhoChoice[] = [
  {
    kind: "role",
    id: "rush",
    name: "Rush Chair",
    detail: "3 people",
    mark: "role",
    color: "#3b82f6",
    section: "Roles and tiers",
  },
  {
    kind: "person",
    id: "u-sam",
    name: "Sam Lee",
    section: "People",
    look: { src: null, tint: null, color: "#ef4444", title: "Treasurer" },
  },
  { kind: "person", id: "u-maya", name: "Maya Kim", section: "People" },
];

function Harness() {
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <>
      <WhoFinder
        defaultOpen
        label="People"
        trigger={<button type="button">Add</button>}
        choices={CHOICES}
        loading={false}
        picked={(choice) => picked.includes(choice.id)}
        onToggle={(choice, on) =>
          setPicked((now) =>
            on ? [...now, choice.id] : now.filter((id) => id !== choice.id),
          )
        }
      />
      <output>{picked.join(",")}</output>
    </>
  );
}

afterEach(cleanup);

describe("WhoFinder's lines", () => {
  it("draws a person's name in their colour with their title, and a role's count", () => {
    render(<Harness />);
    const sam = screen.getByRole("checkbox", { name: /Sam Lee/ });
    expect(sam.textContent).toContain("Treasurer");
    const name = Array.from(sam.querySelectorAll("span")).find(
      (span) => span.textContent === "Sam Lee",
    ) as HTMLElement;
    expect(name.style.color).toBe("rgb(239, 68, 68)");
    expect(
      screen.getByRole("checkbox", { name: /Rush Chair/ }).textContent,
    ).toContain("3 people");
  });

  it("ticks and unticks a line with a press anywhere on it", async () => {
    render(<Harness />);
    const maya = screen.getByRole("checkbox", { name: /Maya Kim/ });
    expect(maya.getAttribute("aria-checked")).toBe("false");
    await userEvent.click(maya);
    expect(
      screen.getByRole("checkbox", { name: /Maya Kim/ }).getAttribute(
        "aria-checked",
      ),
    ).toBe("true");
    await userEvent.click(screen.getByRole("checkbox", { name: /Maya Kim/ }));
    expect(document.querySelector("output")?.textContent).toBe("");
  });

  it("picks the first line found on Enter and clears the search for the next", async () => {
    render(<Harness />);
    const search = screen.getByRole("searchbox", { name: "Find a name or a role" });
    await userEvent.type(search, "sa{Enter}");
    expect(document.querySelector("output")?.textContent).toBe("u-sam");
    expect((search as HTMLInputElement).value).toBe("");
    await userEvent.type(search, "ma{Enter}");
    expect(document.querySelector("output")?.textContent).toBe("u-sam,u-maya");
  });

  it("lights the line Enter will take, and moves the light with the arrows", async () => {
    render(<Harness />);
    const search = screen.getByRole("searchbox", { name: "Find a name or a role" });
    const lit = () =>
      document.getElementById(search.getAttribute("aria-activedescendant") ?? "");
    await userEvent.type(search, "s");
    // The first match is lit before Enter takes it.
    expect(lit()).toBe(screen.getByRole("checkbox", { name: /Sam Lee/ }));
    await userEvent.clear(search);
    expect(search.getAttribute("aria-activedescendant")).toBeNull();
    await userEvent.keyboard("{ArrowDown}");
    expect(lit()).toBe(screen.getByRole("checkbox", { name: /Rush Chair/ }));
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(lit()).toBe(screen.getByRole("checkbox", { name: /Maya Kim/ }));
    await userEvent.keyboard("{ArrowUp}{Enter}");
    expect(document.querySelector("output")?.textContent).toBe("u-sam");
    // The focus never left the search.
    expect(document.activeElement).toBe(search);
  });

  it("finds a person by their title", async () => {
    render(<Harness />);
    await userEvent.type(
      screen.getByRole("searchbox", { name: "Find a name or a role" }),
      "treas",
    );
    expect(screen.getByRole("checkbox", { name: /Sam Lee/ })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /Maya Kim/ })).toBeNull();
  });
});
