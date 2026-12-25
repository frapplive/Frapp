// @vitest-environment jsdom
import { act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "../../lib/posthog/client";
import { LANDING_CTA_EVENT } from "../../lib/posthog/events";
import { tick, TO_START, type Shared } from "./school";
import { SchoolRoom } from "./school-room";
import { SchoolScreen, type Space } from "./school-screen";

let root: ReturnType<typeof createRoot>;
let recorded: () => Record<string, unknown>[];
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { adapter, calls } = createMemoryPostHogAdapter();
  bindPostHogAdapterForTests(adapter);
  recorded = () =>
    calls.flatMap((c) =>
      c.type === "capture" && c.event === LANDING_CTA_EVENT
        ? [{ ...c.properties }]
        : [],
    );
  document.body.innerHTML = "<div id='school'></div>";
  root = createRoot(document.getElementById("school")!);
  await act(async () => root.render(<SchoolRoom />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  bindPostHogAdapterForTests(null);
  vi.unstubAllGlobals();
});

const box = (label: string) =>
  [...document.querySelectorAll("label")]
    .find((l) => l.textContent === label)!
    .querySelector("input")!;
const press = (label: string) => act(async () => box(label).click());
const ticked = () =>
  [...document.querySelectorAll("label")]
    .filter((l) => l.querySelector("input")!.checked)
    .map((l) => l.textContent);
const school = () => document.querySelector("[role=region]")!;
const lists = () => [...school().querySelectorAll("button")];

const NAMES = "Candidates' names and class";

describe("what the school sees is what the council has ticked", () => {
  it("starts with the numbers and the chapters, and nobody's name", () => {
    expect(ticked()).toEqual([
      "Sign-up numbers",
      "Chapters",
      "Numbers by chapter",
    ]);
    expect(school().textContent).toContain("214 signed up");
    expect(school().textContent).toContain("Delta Rho");
    expect(school().textContent).not.toContain("Owen Nguyen");
    expect(lists()).toHaveLength(0);
  });

  it("opens the list a tick is about", async () => {
    await press(NAMES);
    expect(school().textContent).toContain("Owen Nguyen");
    expect(school().textContent).not.toContain("@northfield.edu");
    expect(
      lists().map((b) => [b.textContent, b.getAttribute("aria-pressed")]),
    ).toEqual([
      ["Candidates", "true"],
      ["Chapters", "false"],
    ]);
    await act(async () => lists()[1]!.click());
    expect(school().textContent).not.toContain("Owen Nguyen");
  });

  it("turns back to a list when a part of it is cleared", async () => {
    await press(NAMES);
    await press("Numbers by chapter");
    expect(school().textContent).not.toContain("Owen Nguyen");
    expect(school().textContent).toContain("Delta Rho");
  });

  it("shares names along with a part of them, and takes both back together", async () => {
    await press("Phone numbers");
    expect(ticked()).toContain(NAMES);
    expect(school().textContent).toContain("(507) 555-0142");
    await press(NAMES);
    expect(ticked()).not.toContain("Phone numbers");
    expect(school().textContent).not.toMatch(/Owen Nguyen|555/);
  });

  it("shows nothing when nothing is ticked", async () => {
    await press("Sign-up numbers");
    await press("Chapters");
    expect(ticked()).toEqual([]);
    expect(school().textContent).toContain("Nothing to show yet");
    expect(school().textContent).not.toMatch(/signed up|Delta Rho/);
  });

  it("records each press, and never which box it was", async () => {
    await press(NAMES);
    await act(async () => lists()[1]!.click());
    expect(recorded()).toHaveLength(2);
    expect(recorded()[0]).toMatchObject({
      cta: "pick-shared",
      surface: "page",
    });
    expect(recorded()[1]).toMatchObject({ cta: "pick-list", surface: "page" });
    expect(JSON.stringify(recorded())).not.toMatch(/candidate|names/i);
  });

  it("shows a box that was ticked before the script was ready", async () => {
    await act(async () => root.unmount());
    const page = document.getElementById("school")!;
    page.innerHTML = renderToString(<SchoolRoom />);
    box("School emails").checked = true;
    box("Sign-up numbers").checked = false;
    await act(async () => {
      root = hydrateRoot(page, <SchoolRoom />);
    });
    expect(ticked()).toEqual([
      NAMES,
      "School emails",
      "Chapters",
      "Numbers by chapter",
    ]);
    expect(school().textContent).toContain("owen.nguyen@northfield.edu");
    expect(school().textContent).not.toContain("214 signed up");
  });
});

describe("where there is only room for a few rows", () => {
  const seen = (shared: Shared, space: Space) =>
    renderToString(
      <SchoolScreen shared={shared} space={space} onList={() => {}} />,
    ).replaceAll("<!-- -->", "");
  const small = ["phone", "tight", "snug"] as const;

  it("a tick for who joined changes a row that can be seen", () => {
    const names = tick(TO_START, "names", true);
    for (const space of small) {
      expect(seen(names, space)).not.toContain("joined Lambda Mu");
      expect(seen(tick(names, "joined", true), space)).toContain(
        "joined Lambda Mu",
      );
    }
  });

  it("says how many officers are left out", () => {
    const officers = tick(TO_START, "officers", true);
    expect(seen(officers, "phone")).toContain("2 more");
    expect(seen(officers, "wide")).not.toMatch(/\d more/);
  });
});
