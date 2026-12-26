// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Other } from "./pages";
import { Picnic } from "./picnic";

/** Next's link, as far as a press on it: it says it's going, and doesn't in a new tab. */
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ref,
    onNavigate,
    onClick,
    "aria-current": current,
  }: React.ComponentProps<"a"> & { onNavigate?: () => void }) => (
    <a
      ref={ref}
      href={href}
      aria-current={current}
      onClick={(event) => {
        onClick?.(event);
        const stays = event.defaultPrevented || event.metaKey;
        event.preventDefault();
        if (!stays) onNavigate?.();
      }}
    >
      {children}
    </a>
  ),
}));

let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.innerHTML = "<div id='site'></div>";
  root = createRoot(document.getElementById("site")!);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const open = (page: Other | "elsewhere") =>
  act(async () =>
    root.render(
      page === "elsewhere" ? null : <Picnic key={page} other={page} />,
    ),
  );
const link = (name: string) =>
  [...document.querySelectorAll<HTMLAnchorElement>("nav a")].find(
    (a) => a.textContent === name,
  )!;
const press = (name: string, how: MouseEventInit = {}) =>
  act(async () =>
    link(name).dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, ...how }),
    ),
  );
const unfolds = () => document.querySelector("g[class*=unfolding]") !== null;

describe("the switch between the Compare pages", () => {
  it("leaves the blanket and the keyboard alone on an ordinary visit", async () => {
    await open("groupme");
    expect(link("GroupMe").getAttribute("aria-current")).toBe("page");
    expect(link("Discord").hasAttribute("aria-current")).toBe(false);
    expect(unfolds()).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });

  it("unfolds the other blanket, and keeps the keyboard on the page it went to", async () => {
    await open("groupme");
    await press("Discord");
    await open("discord");
    expect(unfolds()).toBe(true);
    expect(document.activeElement).toBe(link("Discord"));
    expect(link("Discord").getAttribute("aria-current")).toBe("page");
  });

  it("forgets the press for a visitor who comes back another way", async () => {
    await open("groupme");
    await press("Discord");
    await open("discord");
    await open("elsewhere");
    await open("groupme");
    expect(unfolds()).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });

  it("forgets a press that opened the other page in a new tab", async () => {
    await open("groupme");
    await press("Discord", { metaKey: true });
    await open("discord");
    expect(unfolds()).toBe(false);
  });
});
