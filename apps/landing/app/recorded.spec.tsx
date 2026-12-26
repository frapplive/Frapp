// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "../lib/posthog/client";
import { LANDING_CTA_EVENT } from "../lib/posthog/events";
import AboutPage from "./about/page";
import AppsPage from "./apps/page";
import AskPage from "./ask/page";
import ChangelogPage from "./changelog/page";
import ChaptersPage from "./chapters/page";
import ChatPage from "./chat/page";
import CompareDiscordPage from "./compare/discord/page";
import CompareGroupMePage from "./compare/groupme/page";
import CouncilsPage from "./councils/page";
import DocumentsPage from "./documents/page";
import EventsPage from "./events/page";
import NotFound from "./not-found";
import Home from "./page";
import MinutesPage from "./minutes/page";
import PricingPage from "./pricing/page";
import SupportPage from "./support/page";
import TasksPage from "./tasks/page";

// The router isn't mounted here, and where a press leads is the browser
// suite's to check. What is under test is that the press left a trace.
vi.mock("next/link", () => ({
  default: ({ href, ...link }: React.ComponentProps<"a">) => (
    <a href={href} {...link} />
  ),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const PAGES: [string, () => React.ReactNode][] = [
  ["/", Home],
  ["/chat", ChatPage],
  ["/events", EventsPage],
  ["/tasks", TasksPage],
  ["/minutes", MinutesPage],
  ["/documents", DocumentsPage],
  ["/ask", AskPage],
  ["/pricing", PricingPage],
  ["/councils", CouncilsPage],
  ["/chapters", ChaptersPage],
  ["/apps", AppsPage],
  ["/about", AboutPage],
  ["/compare/groupme", CompareGroupMePage],
  ["/compare/discord", CompareDiscordPage],
  ["/changelog", ChangelogPage],
  ["/support", SupportPage],
  ["/no-such-page", NotFound],
];

/** The page view that follows a link to another page is its record. */
const leadsToAPage = (el: Element, route: string) => {
  const href = el.getAttribute("href") ?? "";
  return /^\/[^#]*$/.test(href) && href !== route;
};

const name = (el: Element) =>
  `${el.tagName.toLowerCase()} "${el.textContent!.trim()}"`;

const stay = (event: Event) => event.preventDefault();

let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("scrollTo", () => {});
  Element.prototype.scrollIntoView = () => {};
  document.body.innerHTML = "<div id='site'></div>";
  root = createRoot(document.getElementById("site")!);
  // jsdom can't follow a link or send a form.
  window.addEventListener("click", stay);
  window.addEventListener("submit", stay);
});
afterEach(async () => {
  await act(async () => root.unmount());
  window.removeEventListener("click", stay);
  window.removeEventListener("submit", stay);
  bindPostHogAdapterForTests(null);
  vi.unstubAllGlobals();
});

describe("every press leaves a trace (#8871)", () => {
  it.each(PAGES)("%s", async (route, Page) => {
    window.history.replaceState(null, "", route);
    const { adapter, calls } = createMemoryPostHogAdapter();
    bindPostHogAdapterForTests(adapter);
    await act(async () => root.render(<Page />));
    const controls = [
      ...document.querySelectorAll("a[href]:not(.skip), button, summary"),
    ].filter((el) => !leadsToAPage(el, route));
    expect(controls.length).toBeGreaterThan(3);

    const silent: string[] = [];
    for (const el of controls) {
      const before = calls.length;
      await act(async () => {
        if (el instanceof HTMLButtonElement && el.type === "submit")
          el.form!.dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
          );
        else if (el.tagName === "SUMMARY") {
          el.closest("details")!.open = true;
          el.closest("details")!.dispatchEvent(new Event("toggle"));
        } else
          el.dispatchEvent(
            new MouseEvent("click", { bubbles: true, cancelable: true }),
          );
      });
      const recorded = calls
        .slice(before)
        .some((c) => c.type === "capture" && c.event === LANDING_CTA_EVENT);
      if (!recorded) silent.push(name(el));
    }
    expect(silent).toEqual([]);
  });
});

it.each([
  [
    "/pricing",
    PricingPage,
    ["Send it to your treasurer", "Share with your exec board"],
  ],
  [
    "/councils",
    CouncilsPage,
    ["Send it to your council", "Send it to your council"],
  ],
  ["/chat", ChatPage, ["Share with your exec board"]],
  ["/events", EventsPage, ["Share with your exec board"]],
  ["/tasks", TasksPage, ["Share with your exec board"]],
  ["/minutes", MinutesPage, ["Share with your exec board"]],
  ["/documents", DocumentsPage, ["Share with your exec board"]],
  ["/ask", AskPage, ["Share with your exec board"]],
  ["/chapters", ChaptersPage, ["Share with your exec board"]],
] as const)("%s sends itself, not Home", async (route, Page, labels) => {
  const copied: string[] = [];
  vi.stubGlobal("navigator", {
    clipboard: { writeText: async (url: string) => void copied.push(url) },
  });
  await act(async () => root.render(<Page />));
  const shares = [...document.querySelectorAll("button")].filter((b) =>
    labels.some((label) => b.textContent!.includes(label)),
  );
  expect(shares).toHaveLength(labels.length);
  for (const share of shares) await act(async () => share.click());
  expect(copied).toEqual(labels.map(() => window.location.origin + route));
});
