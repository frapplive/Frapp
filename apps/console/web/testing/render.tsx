import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";

import { App, hashGoingTo, routesFor } from "../app.js";
import type { LiveSource } from "../live.js";
import { createClient } from "../query.js";

const modalDialogs: HTMLDialogElement[] = [];
let dialogEscapeListening = false;

/** Installs a minimal HTMLDialogElement shim for jsdom (showModal, show, close, and Escape -> cancel). */
export function installDialogShim() {
  if (typeof HTMLDialogElement === "undefined") return;
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & {
    showModal?: () => void;
    show?: () => void;
    close?: (returnValue?: string) => void;
  };
  if (typeof proto.showModal !== "function") {
    proto.showModal = function showModal(this: HTMLDialogElement) {
      if (this.hasAttribute("open")) {
        throw new DOMException("Failed to execute 'showModal' on 'HTMLDialogElement': The element already has an 'open' attribute, and therefore cannot be opened modally.", "InvalidStateError");
      }
      this.setAttribute("open", "");
      modalDialogs.push(this);
    };
  }
  if (typeof proto.show !== "function") {
    proto.show = function show(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
  }
  if (typeof proto.close !== "function") {
    proto.close = function close(this: HTMLDialogElement, returnValue?: string) {
      if (!this.hasAttribute("open")) return;
      this.removeAttribute("open");
      if (returnValue !== undefined) this.returnValue = returnValue;
      const index = modalDialogs.lastIndexOf(this);
      if (index !== -1) modalDialogs.splice(index, 1);
      this.dispatchEvent(new Event("close"));
    };
  }
  if (!dialogEscapeListening && typeof window !== "undefined") {
    dialogEscapeListening = true;
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      while (modalDialogs.length > 0) {
        const top = modalDialogs[modalDialogs.length - 1]!;
        if (!top.isConnected || !top.open) {
          modalDialogs.pop();
          continue;
        }
        const cancel = new Event("cancel", { cancelable: true });
        top.dispatchEvent(cancel);
        if (!cancel.defaultPrevented) top.close();
        break;
      }
    });
  }
}

installDialogShim();

type MemoryRouter = ReturnType<typeof createMemoryRouter>;
const routers: MemoryRouter[] = [];

/** Keeps a router a spec made, so `disposeRouters` can stop it once the spec is done. */
function kept(router: MemoryRouter): MemoryRouter {
  routers.push(router);
  return router;
}

/**
 * Stops every router a spec drew (setup.ts, after each spec): unmounting leaves a router listening, with its navigation
 * and fetchers in flight, and `dispose` aborts them (#7805). It does not stop a later `navigate` on a router a spec still
 * holds, which runs its loader anyway: what keeps one spec's open out of the next is `resetOpens` and its generation guard.
 */
export function disposeRouters(): void {
  for (const router of routers.splice(0)) router.dispose();
}

/** Draws one piece of the kit as a page would hold it: inside the query cache and a router, at an address. */
export function draw(ui: ReactNode, { at = "/", client = createClient() }: { at?: string; client?: QueryClient } = {}) {
  const router = kept(createMemoryRouter([{ path: "*", element: ui }], { initialEntries: [at] }));
  const drawn = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...drawn, client, router };
}

/** The whole app at an address, with a history kept in memory. */
export function drawApp(at: string) {
  const client = createClient();
  const made: { router?: MemoryRouter } = {};
  const hash = hashGoingTo(() => made.router);
  const router = (made.router = kept(createMemoryRouter(routesFor(client, () => (made.router ? hash() : new URL(at, "http://console.test").hash)), { initialEntries: [at] })));
  return { ...render(<App client={client} router={router} />), client, router };
}

/**
 * The console's JSON reads, answered from a table by path and query. Returns every address asked for, in order.
 * `write` answers a POST by its path (and may change the table, as a real write changes the next read); left out, a POST is answered with `{}`.
 */
export function answer(reads: Record<string, unknown>, status = 200, write?: (path: string, form: URLSearchParams) => { status: number; body: unknown } | undefined): string[] {
  const asked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      asked.push(init?.method === "POST" ? `POST ${url} ${String(init.body)}` : url);
      const written = init?.method === "POST" ? write?.(url, new URLSearchParams(String(init.body))) : undefined;
      if (written) return new Response(JSON.stringify(written.body), { status: written.status });
      const body = reads[url];
      return new Response(JSON.stringify(body ?? {}), { status: body === undefined && init?.method !== "POST" ? 404 : status });
    }),
  );
  return asked;
}

/** Holds every POST to `path` unanswered until the returned release is called; everything else is answered as before. */
export function hold(path: string) {
  const answered = globalThis.fetch;
  let release = () => undefined as void;
  const held = new Promise<void>((resolve) => (release = resolve));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "POST" && String(input) === path) await held;
      return answered(input, init);
    }),
  );
  return release;
}

/** A live stream that sends what a spec tells it to. */
export function liveStream() {
  const heard = new Map<string, ((event: MessageEvent<string>) => void)[]>();
  const stream = {
    url: "",
    /** How many streams were opened: one, and one more for each time the browser gave one up. */
    opened: 0,
    closed: false,
    /** What the browser reports: 2 once it has given the stream up for good. */
    readyState: 1,
    send(type: string, data: unknown = {}) {
      for (const one of heard.get(type) ?? []) one(new MessageEvent(type, { data: JSON.stringify(data) }));
    },
    source: (url: string): LiveSource => {
      stream.url = url;
      stream.opened += 1;
      // Only the newest stream is heard, as a closed one sends nothing more.
      heard.clear();
      return {
        get readyState() {
          return stream.readyState;
        },
        addEventListener: (type, listener) => void heard.set(type, [...(heard.get(type) ?? []), listener]),
        close: () => void (stream.closed = true),
      };
    },
  };
  // The shell opens the stream itself: what it gets is this one.
  vi.stubGlobal(
    "EventSource",
    class {
      constructor(url: string) {
        return stream.source(url);
      }
    },
  );
  return stream;
}
