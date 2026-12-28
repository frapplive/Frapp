import "@testing-library/jest-dom";
import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach } from "vitest";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";

// Next's server modules read this global as they load, and Next's own server
// sets it before them. Set here, they load the same whichever spec is first.
Object.assign(globalThis, { AsyncLocalStorage });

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
  // The new tree scrolls a row within its own list (@repo/ui/web/scroll-within).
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
