/** @vitest-environment jsdom */
import React, { act } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { create, type ReactTestRenderer } from "react-test-renderer";
import * as Sentry from "@sentry/react-native";
import { usePathname } from "expo-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { signetDarkTokens } from "@repo/theme/signet";
import { readRatingRecord } from "@/lib/rating/rating-record";
import { tint } from "@/lib/theme";

import {
  APP_ERROR_COPY,
  AppErrorScreen,
} from "./route-error";

/**
 * #3378: a render error used to take the whole app down, with no recovery
 * screen and no route on the Sentry event. These pin the fallback the root
 * layout's boundary draws, that the error reaches Sentry exactly once with the
 * boundary and route on it, and that the layout mounts it. The screens' own
 * boundaries are covered in `frapp/root/frapp-error.spec.tsx`.
 */

const captureException = vi.mocked(Sentry.captureException);

function texts(tree: ReactTestRenderer): string[] {
  return tree.root
    .findAllByType("Text" as unknown as React.ComponentType)
    .flatMap((node) =>
      node.children.filter((child): child is string => typeof child === "string"),
    );
}

function buttonLabels(tree: ReactTestRenderer): string[] {
  return tree.root
    .findAllByType("Pressable" as unknown as React.ComponentType)
    .map((node) => node.props.accessibilityLabel as string);
}

function press(tree: ReactTestRenderer, label: string) {
  const button = tree.root
    .findAllByType("Pressable" as unknown as React.ComponentType)
    .find((node) => node.props.accessibilityLabel === label);
  if (!button) throw new Error(`No control labelled ${label}`);
  act(() => {
    button.props.onPress();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  // React logs every caught render error; the boundary is the thing under test.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the root layout's boundary", () => {
  it("renders with no provider above it, as the root's does", () => {
    // No FrappThemeProvider here on purpose: expo-router renders the root's
    // boundary in place of the layout that mounts every provider.
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <AppErrorScreen error={new Error("provider")} retry={vi.fn()} boundary="root" />,
      );
    });

    expect(texts(tree)).toEqual(
      expect.arrayContaining([APP_ERROR_COPY.title, APP_ERROR_COPY.body]),
    );
    expect(buttonLabels(tree)).toEqual([APP_ERROR_COPY.retry]);
  });

  it("draws the red edge and a 44pt Retry, the mark hidden from screen readers", () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <AppErrorScreen error={new Error("x")} retry={vi.fn()} boundary="root" />,
      );
    });
    const [, card, tile] = tree.root.findAllByType(
      "View" as unknown as React.ComponentType,
    );
    expect(card!.props.style.borderColor).toBe(
      tint(signetDarkTokens.color.semantic.destructive, 0.28),
    );
    expect(tile!.props.accessibilityElementsHidden).toBe(true);
    const button = tree.root.findByType(
      "Pressable" as unknown as React.ComponentType,
    );
    expect(button.props.style({ pressed: false })[0].minHeight).toBe(
      signetDarkTokens.touch.minimum,
    );
  });

  it("reports once with the boundary and the path, and Retry calls expo-router's retry", async () => {
    vi.mocked(usePathname).mockReturnValue("/sign-in");
    const error = new Error("navigator");
    const retry = vi.fn().mockResolvedValue(undefined);
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(<AppErrorScreen error={error} retry={retry} boundary="root" />);
    });
    act(() => {
      tree.update(<AppErrorScreen error={error} retry={retry} boundary="root" />);
    });

    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(error, {
      tags: { error_boundary: "root", route_path: "/sign-in" },
    });

    // The rating prompt sits out the week after (#9409).
    expect((await readRatingRecord("me"))?.crashedAt).toBeTypeOf("number");

    press(tree, APP_ERROR_COPY.retry);
    expect(retry).toHaveBeenCalledTimes(1);
    vi.mocked(usePathname).mockReturnValue("/");
  });
});

describe("the root layout mounts it", () => {
  // Importing a layout runs its module scope (Sentry and PostHog init, the
  // splash hold), so this reads the source. It fails if the layout loses its
  // boundary, which nothing else would notice until a provider broke.
  const app = path.resolve(__dirname, "../app");
  const source = (file: string) => readFileSync(path.join(app, file), "utf8");

  it("the root layout exports expo-router's ErrorBoundary as the root boundary", () => {
    expect(source("_layout.tsx")).toMatch(
      /^export function ErrorBoundary\([^)]*\)\s*\{\s*return <AppErrorScreen \{\.\.\.props\} boundary="root" \/>;/m,
    );
  });
  // The signed-in layout and its tabs mount the new look's boundaries
  // (`frapp/app-layout.spec.tsx`).
});
