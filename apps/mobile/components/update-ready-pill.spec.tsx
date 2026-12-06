/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as expoRouter from "expo-router";
import { CONTROL_WORDS, RESTART_TO_UPDATE_WORDS } from "@repo/validation";
import type { RecorderState } from "@/lib/minutes/recorder/machine";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";

/**
 * Today's app's Restart to update pill: where it sits and what a press
 * does. When it is offered is `lib/updates/update-ready.spec.ts`'s.
 */
const update = vi.hoisted(() => ({
  shown: true,
  restart: vi.fn(),
  dismiss: vi.fn(),
}));
vi.mock("@/lib/updates/update-ready", () => ({
  useRestartToUpdate: () => update,
}));
const session = vi.hoisted(() => ({
  state: { phase: "idle", refusal: null } as unknown,
}));
vi.mock("@/lib/minutes/recorder/session", () => ({
  useMeetingRecorder: () => ({ state: session.state, recorder: null }),
}));
const connection = vi.hoisted(() => ({ state: "ONLINE" }));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ state: connection.state }),
}));

import { UpdateReadyPill } from "./update-ready-pill";

// Any state the recording pill shows for; the hook (mocked) owns whether a
// recording holds the update pill back.
const RECORDING: RecorderState = {
  phase: "recording",
  subject: { meetingId: "m1", eventName: "Chapter meeting", maxSeconds: 7200 },
  seconds: 60,
  paused: null,
};

function render(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <UpdateReadyPill />
      </FrappThemeProvider>,
    );
  });
  return tree;
}
const pressables = (tree: ReactTestRenderer) =>
  tree.root.findAll((node) => (node.type as unknown) === "Pressable");
const topOf = (tree: ReactTestRenderer) =>
  (
    [tree.root.findAllByType("View" as never)[0]?.props.style].flat(
      Infinity,
    ) as { top?: number }[]
  ).find((style) => style?.top !== undefined)?.top;

beforeEach(() => {
  vi.clearAllMocks();
  update.shown = true;
  session.state = { phase: "idle", refusal: null };
  connection.state = "ONLINE";
  vi.mocked(expoRouter.usePathname).mockReturnValue("/chat");
});

describe("UpdateReadyPill", () => {
  it("says Restart to update, restarts on a press, and can be dismissed", () => {
    const tree = render();
    expect(screenText(tree)).toBe(RESTART_TO_UPDATE_WORDS.restart);
    const [restart, dismiss] = pressables(tree);
    expect(restart!.props.accessibilityHint).toBe(
      RESTART_TO_UPDATE_WORDS.restartHint,
    );
    act(() => restart!.props.onPress());
    expect(update.restart).toHaveBeenCalledTimes(1);
    expect(dismiss!.props.accessibilityLabel).toBe(CONTROL_WORDS.dismiss);
    act(() => dismiss!.props.onPress());
    expect(update.dismiss).toHaveBeenCalledTimes(1);
  });

  it("draws nothing when there is nothing to offer", () => {
    update.shown = false;
    expect(render().toJSON()).toBeNull();
  });

  it("steps aside under the new Frapp, which draws its own", () => {
    vi.mocked(expoRouter.usePathname).mockReturnValue("/x/chat");
    expect(render().toJSON()).toBeNull();
  });

  it("sits under the connection and recording pills when they show", () => {
    const alone = topOf(render())!;
    connection.state = "OFFLINE";
    const underOne = topOf(render())!;
    session.state = RECORDING;
    const underTwo = topOf(render())!;
    expect(underOne).toBeGreaterThan(alone);
    expect(underTwo - underOne).toBe(underOne - alone);
  });
});
