/** @vitest-environment jsdom */
import { readdirSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import path from "node:path";
import type { ReactElement, ReactNode } from "react";
import { FrappClientProvider } from "@repo/hooks";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { useLocalSearchParams } from "expo-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { arrivalOf, minutesIdOf, type ReadMinutes } from "@/frapp/flip-map";
import { moveScreenFor } from "@/frapp/shell/move-screen";
import { notificationPath } from "@/frapp/shell/notification-path";
import { DESTINATIONS, PUSHES } from "@/test/notifications-told";
import { notificationHref, resolveNotificationTarget } from "./targets";

// What the screens load that this suite can't run, and nothing here uses.
vi.mock("expo-crypto", () => ({}));
vi.mock("expo-keep-awake", () => ({}));
vi.mock("expo-updates", () => ({}));
vi.mock("react-native-qrcode-svg", () => ({ default: () => null }));
vi.mock("@/lib/auth-session", () => ({}));

/**
 * Every place a notification opens on the phone, from its list or from a push,
 * against the app as it is: expo-router's own reading of the path finds a
 * screen's file, and that screen reads every parameter the path carries. The
 * router of every other spec is a stand-in, which goes wherever it is sent.
 */
const APP = path.resolve(import.meta.dirname, "../../app");
const FILES = readdirSync(APP, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx"))
  .map((file) => `./${file.split(path.sep).join("/")}`);

/** What the router makes of a path, by the app's own files. */
function realRouter(): (path: string) => RouteState | undefined {
  const load = createRequire(import.meta.url);
  // Its build asks for react-native, whose source Node can't read.
  const hooks = registerHooks({
    resolve: (name, context, next) =>
      next(name === "react-native" ? "react-native-web" : name, context),
  });
  try {
    const { getStateFromPath } = load(
      "expo-router/build/fork/getStateFromPath",
    );
    const { getExactRoutes } = load("expo-router/build/getRoutes");
    const { getReactNavigationConfig } = load(
      "expo-router/build/getReactNavigationConfig",
    );
    const files = Object.assign(() => ({ default: () => null }), {
      keys: () => FILES,
      resolve: (file: string) => file,
      id: "app",
    });
    const config = getReactNavigationConfig(getExactRoutes(files), true);
    return (at) => getStateFromPath(at, config);
  } finally {
    hooks.deregister();
  }
}

type RouteState = {
  index?: number;
  routes: {
    name: string;
    params?: Record<string, string>;
    state?: RouteState;
  }[];
};
const stateAt = realRouter();

/** The screen in front once a path is opened: its file, and what it is given. */
function screenAt(at: string) {
  const names: string[] = [];
  let params: Record<string, string> = {};
  for (let state = stateAt(at); state;) {
    const route = state.routes[state.index ?? state.routes.length - 1]!;
    names.push(...route.name.split("/"));
    params = route.params ?? {};
    state = route.state;
  }
  return { names, file: `./${names.join("/")}.tsx`, params };
}

const client = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>
    <FrappClientProvider client={{} as never}>{children}</FrappClientProvider>
  </QueryClientProvider>
);

/** The parameters a screen is given and never asks for. */
async function unread(file: string, given: Record<string, string>) {
  const left = new Set(Object.keys(given));
  vi.mocked(useLocalSearchParams).mockImplementation(
    () =>
      new Proxy(given, {
        get(params, name) {
          left.delete(String(name));
          return params[String(name)];
        },
      }),
  );
  const { default: Route } = (await import(
    /* @vite-ignore */ path.join(APP, file)
  )) as { default: () => ReactElement };
  const { result } = renderHook(() => Route(), { wrapper });
  // The Directory reads whose card to open itself, under its route.
  const { type: Screen, props } = result.current;
  if (left.size > 0 && typeof Screen === "function") {
    renderHook(() => (Screen as (given: unknown) => unknown)(props), {
      wrapper,
    });
  }
  return [...left];
}

/** Every path, by what opens it. */
const paths = new Map<string, string>();
for (const opens of DESTINATIONS) {
  const at = notificationPath(opens);
  if (at) paths.set(at, `${opens.to}'s row`);
}
const MINUTES: (ReadMinutes | undefined)[] = [
  undefined,
  { event_id: "e-1", status: "draft" },
  { event_id: "e-1", status: "posted" },
  { event_id: null, status: "posted" },
];
for (const [about, data] of PUSHES) {
  const target = resolveNotificationTarget(data);
  for (const minutes of minutesIdOf(target) ? MINUTES : [undefined]) {
    const arrival = arrivalOf(target, minutes);
    for (const at of [
      arrival?.path ?? notificationHref(target),
      arrival?.under,
    ]) {
      if (at) paths.set(at, `${about}'s push`);
    }
  }
}

describe("where a notification lands on the phone", () => {
  afterEach(() => {
    vi.mocked(useLocalSearchParams).mockImplementation(() => ({}));
  });

  it.each([...paths].map(([at, whose]) => ({ at, whose })))(
    "$at, $whose, is a screen that reads all of it",
    async ({ at }) => {
      const { names, file, params } = screenAt(at);
      expect(names).not.toContain("[...missing]");
      expect(FILES).toContain(file);
      const [pathname = "", query] = at.split("?");
      expect(params).toEqual(Object.fromEntries(new URLSearchParams(query)));
      // A posting opens Tasks by itself.
      expect(await unread(file, params)).toEqual(
        params.posting ? ["view"] : [],
      );
      // The other specs name a screen by its path alone.
      expect(moveScreenFor(names, pathname, params).screen).toBe(
        moveScreenFor([pathname.slice(1)], pathname, params).screen,
      );
    },
    // The first to need a screen loads it, which a busy machine does slowly.
    30_000,
  );

  it("finds no screen for an address the app doesn't have", () => {
    expect(screenAt("/event-details?id=e-1").names).toContain("[...missing]");
  });
});
