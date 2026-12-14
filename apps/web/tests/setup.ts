import "@testing-library/jest-dom";
import { afterEach, vi } from "vitest";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";

// Kept form drafts live in module memory for the tab (#4593); one test's
// draft must not open in the next test's form.
afterEach(() => {
  dropAllKeptDrafts();
});

// Radix UI primitives (Dialog, Switch, Select) and cmdk rely on a handful of
// DOM APIs that jsdom does not implement. Stub them (only when missing,
// except matchMedia below) so component tests can render these primitives
// without throwing.
if (typeof window !== "undefined") {
  if (typeof window.ResizeObserver === "undefined") {
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    window.ResizeObserver =
      ResizeObserverStub as unknown as typeof ResizeObserver;
  }
  // Always replaced, not only when missing: jsdom 31.1 implements
  // `matchMedia` and evaluates it against its 1024x768 window, so every `lg`
  // query would match and the suites written for a narrow window (where a
  // test that wants a wide one stubs its own) would render the desktop shell.
  {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = function scrollIntoView() {};
  }
  // The new tree scrolls a row within its own list (frapp/ui/scroll-within).
  if (!Element.prototype.scrollTo) {
    Element.prototype.scrollTo = function scrollTo() {};
  }
  if (!HTMLElement.prototype.hasPointerCapture) {
    HTMLElement.prototype.hasPointerCapture = function hasPointerCapture() {
      return false;
    };
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture =
      function releasePointerCapture() {};
  }
}

// The Holiday season's flair (#6149) and Hanukkah's menorah (#6521) read the
// chapter's season switch; off in every spec unless one turns it on.
vi.mock("@/components/chat/holiday-flair", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/chat/holiday-flair")>()),
  useHolidayFlairOn: vi.fn(() => false),
  useHanukkahCandlesOn: vi.fn((): number | null => null),
}));
